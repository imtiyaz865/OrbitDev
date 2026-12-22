import dns from 'node:dns/promises'
import http from 'node:http'
import https from 'node:https'
import net from 'node:net'
import { Transform } from 'node:stream'
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib'
import ipaddr from 'ipaddr.js'
import { executeWithBreaker } from './circuitBreaker.js'
import { HttpError } from '../utils/httpError.js'

const MAX_BYTES = 2 * 1024 * 1024
const MAX_IMAGE_BYTES = 10 * 1024 * 1024
const DEFAULT_MAX_REDIRECTS = 4
const IMAGE_MAX_REDIRECTS = 3
const DEFAULT_TIMEOUT_MS = 10_000
const IMAGE_TIMEOUT_MS = 8_000
const DNS_TIMEOUT_MS = 5_000
const ALLOWED_IMAGE_MIME = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/avif',
  'image/gif',
])

function isPublicAddress(address) {
  if (!ipaddr.isValid(address)) return false
  const parsed = ipaddr.parse(address)
  return parsed.range() === 'unicast'
}

export function validatePublicHostLiteral(hostname) {
  const host = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '')
  if (!host) {
    throw new HttpError(400, 'Enter a valid public URL.')
  }
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) {
    throw new HttpError(400, 'Local and internal URLs are not allowed.')
  }
  if (host === 'metadata.google.internal' || host === 'metadata.google' || host === '169.254.169.254') {
    throw new HttpError(400, 'Cloud metadata URLs are not allowed.')
  }
  if (net.isIP(host)) {
    if (!isPublicAddress(host)) throw new HttpError(400, 'Private and reserved IP addresses are not allowed.')
    return { address: host, family: net.isIP(host) }
  }
  return null
}

async function resolvePublicHost(hostname) {
  const literal = validatePublicHostLiteral(hostname)
  if (literal) return literal
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '')

  let addresses
  let timeout
  try {
    addresses = await Promise.race([
      dns.lookup(host, { all: true, verbatim: true }),
      new Promise((_resolve, reject) => {
        timeout = setTimeout(() => reject(new HttpError(408, 'The URL host took too long to resolve.')), DNS_TIMEOUT_MS)
      }),
    ])
  } catch (error) {
    if (error instanceof HttpError) throw error
    throw new HttpError(400, 'The URL host could not be resolved.')
  } finally {
    clearTimeout(timeout)
  }
  if (!addresses.length || addresses.some(({ address }) => !isPublicAddress(address))) {
    throw new HttpError(400, 'The URL resolves to a private or reserved address.')
  }
  return addresses[0]
}

function requestUrl(url, resolvedAddress, acceptHeader, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const isHttps = url.protocol === 'https:'
  const requestModule = isHttps ? https : http
  const hostname = url.hostname.replace(/^\[|\]$/g, '')
  const request = requestModule.request({
    protocol: url.protocol,
    hostname,
    port: url.port || (isHttps ? 443 : 80),
    path: `${url.pathname}${url.search}`,
    method: 'GET',
    agent: false,
    servername: isHttps && !net.isIP(hostname) ? hostname : undefined,
    lookup: (_hostname, options, callback) => {
      if (options?.all) callback(null, [resolvedAddress])
      else callback(null, resolvedAddress.address, resolvedAddress.family)
    },
    headers: {
      'User-Agent': 'TheOrbitEventIndexer/1.0 (+public event metadata retrieval)',
      Accept: acceptHeader,
      'Accept-Encoding': 'identity',
      Host: url.host,
    },
  })

  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      const error = new Error('Source request timed out.')
      error.code = 'ETIMEDOUT'
      request.destroy(error)
    }, timeoutMs)
    request.once('response', (response) => resolve({ request, response, timeout }))
    request.once('error', (error) => {
      clearTimeout(timeout)
      reject(error)
    })
    request.end()
  })
}

function decoderFor(encoding) {
  switch (encoding.toLowerCase()) {
    case '':
    case 'identity':
      return null
    case 'gzip':
    case 'x-gzip':
      return createGunzip()
    case 'deflate':
      return createInflate()
    case 'br':
      return createBrotliDecompress()
    default:
      throw new HttpError(422, 'The source page uses an unsupported content encoding.')
  }
}

async function readHtml(response) {
  const contentType = response.headers['content-type'] || ''
  if (!contentType.toLowerCase().includes('text/html')) {
    throw new HttpError(422, 'The source URL did not return an HTML page.')
  }
  const declaredLength = Number(response.headers['content-length'] || 0)
  if (declaredLength > MAX_BYTES) throw new HttpError(413, 'The source page is larger than the supported limit.')
  const decoder = decoderFor(response.headers['content-encoding'] || '')
  let rawSize = 0
  const rawLimit = new Transform({
    transform(chunk, _encoding, callback) {
      rawSize += chunk.length
      if (rawSize > MAX_BYTES) callback(new HttpError(413, 'The source page is larger than the supported limit.'))
      else callback(null, chunk)
    },
  })
  const content = decoder ? response.pipe(rawLimit).pipe(decoder) : response.pipe(rawLimit)
  const chunks = []
  let decodedSize = 0
  try {
    for await (const chunk of content) {
      decodedSize += chunk.length
      if (decodedSize > MAX_BYTES) {
        content.destroy()
        throw new HttpError(413, 'The source page is larger than the supported limit.')
      }
      chunks.push(chunk)
    }
  } catch (error) {
    content.destroy()
    if (error instanceof HttpError) throw error
    if (error.code === 'ETIMEDOUT') throw error
    throw new HttpError(422, 'The source page could not be decoded.')
  }
  return Buffer.concat(chunks).toString('utf8')
}

async function readImageBuffer(response) {
  const rawType = String(response.headers['content-type'] || '').split(';')[0].trim().toLowerCase()
  if (!ALLOWED_IMAGE_MIME.has(rawType)) {
    throw new HttpError(422, `Unsupported image content type: ${rawType || 'unknown'}.`)
  }
  const declaredLength = Number(response.headers['content-length'] || 0)
  if (declaredLength > MAX_IMAGE_BYTES) {
    throw new HttpError(413, 'The source image exceeds the 10 MB limit.')
  }
  const decoder = decoderFor(response.headers['content-encoding'] || '')
  let rawSize = 0
  const rawLimit = new Transform({
    transform(chunk, _encoding, callback) {
      rawSize += chunk.length
      if (rawSize > MAX_IMAGE_BYTES) callback(new HttpError(413, 'The source image exceeds the 10 MB limit.'))
      else callback(null, chunk)
    },
  })
  const content = decoder ? response.pipe(rawLimit).pipe(decoder) : response.pipe(rawLimit)
  const chunks = []
  let decodedSize = 0
  try {
    for await (const chunk of content) {
      decodedSize += chunk.length
      if (decodedSize > MAX_IMAGE_BYTES) {
        content.destroy()
        throw new HttpError(413, 'The source image exceeds the 10 MB limit.')
      }
      chunks.push(chunk)
    }
  } catch (error) {
    content.destroy()
    if (error instanceof HttpError) throw error
    if (error.code === 'ETIMEDOUT') throw error
    throw new HttpError(422, 'The source image could not be decoded.')
  }
  return { buffer: Buffer.concat(chunks), contentType: rawType }
}

async function fetchWithSsrfProtection(
  input,
  {
    accept,
    readResponse,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    maxRedirects = DEFAULT_MAX_REDIRECTS,
  },
) {
  let current
  try {
    current = new URL(input)
  } catch {
    throw new HttpError(400, 'Enter a valid public URL.')
  }
  if (!['http:', 'https:'].includes(current.protocol) || current.username || current.password) {
    throw new HttpError(400, 'Only public HTTP or HTTPS URLs are supported.')
  }

  for (let redirect = 0; redirect <= maxRedirects; redirect += 1) {
    const resolvedAddress = await resolvePublicHost(current.hostname)
    let activeRequest
    try {
      const { request, response, timeout } = await requestUrl(current, resolvedAddress, accept, timeoutMs)
      activeRequest = request
      if ([301, 302, 303, 307, 308].includes(response.statusCode)) {
        const location = response.headers.location
        response.destroy()
        clearTimeout(timeout)
        if (!location || redirect === maxRedirects) throw new HttpError(422, 'The source redirected too many times.')
        current = new URL(location, current)
        if (!['http:', 'https:'].includes(current.protocol) || current.username || current.password) {
          throw new HttpError(400, 'Redirects to unsupported URLs are not allowed.')
        }
        continue
      }
      if (response.statusCode < 200 || response.statusCode >= 300) {
        const status = response.statusCode
        response.destroy()
        clearTimeout(timeout)
        const httpErr = new HttpError(status >= 500 ? 502 : 422, `The source returned HTTP ${status}.`)
        httpErr.isUpstreamFailure = status >= 500
        throw httpErr
      }
      if (!response.readable) {
        clearTimeout(timeout)
        throw new HttpError(422, 'The source did not include readable content.')
      }
      try {
        const payload = await readResponse(response)
        clearTimeout(timeout)
        return { payload, finalUrl: current.href }
      } finally {
        clearTimeout(timeout)
      }
    } catch (error) {
      activeRequest?.destroy()
      if (error instanceof HttpError) throw error
      if (error.code === 'ETIMEDOUT') {
        const timeoutErr = new HttpError(408, 'The source took too long to respond.')
        timeoutErr.isUpstreamFailure = true
        throw timeoutErr
      }
      const fetchErr = new HttpError(422, 'The source could not be retrieved.')
      fetchErr.isUpstreamFailure = true
      throw fetchErr
    }
  }
  throw new HttpError(422, 'The source could not be retrieved.')
}

export async function validatePublicUrl(input, { skipDns = false } = {}) {
  let parsed
  try {
    parsed = new URL(input)
  } catch {
    throw new HttpError(400, 'Enter a valid public URL.')
  }
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) {
    throw new HttpError(400, 'Only public HTTP or HTTPS URLs are supported.')
  }
  if (skipDns) {
    validatePublicHostLiteral(parsed.hostname)
  } else {
    await resolvePublicHost(parsed.hostname)
  }
  return parsed.href
}

export async function safeFetchPage(input) {
  const { payload, finalUrl } = await fetchWithSsrfProtection(input, {
    accept: 'text/html,application/xhtml+xml;q=0.9',
    readResponse: readHtml,
  })
  return { html: payload, finalUrl }
}

export async function safeFetchImage(input) {
  const { payload, finalUrl } = await executeWithBreaker(
    'image_fetch',
    () => fetchWithSsrfProtection(input, {
      accept: 'image/avif,image/webp,image/png,image/jpeg,image/gif;q=0.8',
      readResponse: readImageBuffer,
      timeoutMs: IMAGE_TIMEOUT_MS,
      maxRedirects: IMAGE_MAX_REDIRECTS,
    }),
    { isFailure: (err) => Boolean(err?.isUpstreamFailure) },
  )
  return { ...payload, finalUrl }
}
