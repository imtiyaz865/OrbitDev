import { TZ } from '../config/timezone.js'
import { parseEventDate, platformFromUrl, publicUrl, validLocalDateTime } from './extractEvent.js'
import { predictEventType } from './eventType.js'
import { normalizeRegistrationStatus } from './registrationStatus.js'
import { validatePublicUrl } from './safeFetch.js'
import { HttpError } from '../utils/httpError.js'

const DEFAULT_FIRECRAWL_URL = 'https://api.firecrawl.dev/v2/scrape'
const DEFAULT_TIMEOUT_MS = 15_000

const PLACEHOLDER_PATTERN = /^(?:not[\s_-]?specified|not[\s_-]?announced|unknown|n\/?a|none|null|undefined|tbd|tba|to be (?:announced|confirmed)|nil|-+|\/(?:null|email|undefined|none))$/i
const VENUE_PLACEHOLDER_PATTERN = /\b(?:to be (?:announced|confirmed|decided|shared)|will be (?:shared|announced|confirmed)|venue\s+(?:tba|tbd)|schedule will be shared)\b/i
const CONTROL_CHARS_PATTERN = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g
const HTML_TAG_PATTERN = /<[^>]*>/g

export const FIRECRAWL_EVENT_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'The official event title or name.' },
    description: { type: 'string', description: 'Summary or full description of the event.' },
    start_datetime: { type: 'string', description: 'Event start date and time in ISO 8601 format with timezone offset if known (e.g. 2026-10-17T10:00:00+05:30).' },
    end_datetime: { type: 'string', description: 'Event end date and time in ISO 8601 format with timezone offset if known.' },
    venue_name: { type: 'string', description: 'Name of the venue or building (null if online-only or unknown).' },
    venue_address: { type: 'string', description: 'Street address, locality, or city of the venue.' },
    is_online: { type: 'boolean', description: 'True if the event is online or virtual, false if in-person.' },
    registration_status: {
      type: 'string',
      enum: ['open', 'closed', 'sold_out', 'waitlist', 'cancelled'],
      description: 'Current registration or ticket availability status.',
    },
    registration_url: { type: 'string', description: 'Direct URL to register or buy tickets.' },
    banner_image_url: { type: 'string', description: 'Main event banner, cover, or hero image URL.' },
    organizer_name: { type: 'string', description: 'Name of the organizing community, company, or host.' },
    price: { type: 'string', description: 'Ticket price or fee (e.g. "Free", "₹499", "$25").' },
  },
}

export function isEmptyOrPlaceholder(value) {
  if (value === null || value === undefined) return true
  if (typeof value === 'string') {
    const trimmed = value.trim()
    return !trimmed || PLACEHOLDER_PATTERN.test(trimmed) || VENUE_PLACEHOLDER_PATTERN.test(trimmed)
  }
  if (Array.isArray(value)) return value.length === 0
  return false
}

export function sanitizeText(value, { maxLength = 2000, multiline = false } = {}) {
  if (typeof value !== 'string') return null
  const stripped = value
    .replace(HTML_TAG_PATTERN, ' ')
    .replace(CONTROL_CHARS_PATTERN, '')
  const normalized = multiline
    ? stripped
        .replace(/\r\n?/g, '\n')
        .split('\n')
        .map((line) => line.replace(/[ \t]+/g, ' ').trim())
        .join('\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
    : stripped.replace(/\s+/g, ' ').trim()
  if (isEmptyOrPlaceholder(normalized)) return null
  return normalized.slice(0, maxLength)
}

export function sanitizePublicHttpUrl(value, baseUrl) {
  if (isEmptyOrPlaceholder(value) || typeof value !== 'string') return null
  const cleaned = value.trim()
  const resolved = publicUrl(cleaned, baseUrl)
  if (!resolved) return null
  try {
    const parsed = new URL(resolved)
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '')
    if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) return null
    return parsed.href.slice(0, 2048)
  } catch {
    return null
  }
}

export function parsePrice(value) {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
    return {
      registration_fee_type: value === 0 ? 'free' : 'paid',
      registration_amount: value,
      registration_currency: null,
    }
  }
  const text = sanitizeText(value, { maxLength: 120 })
  if (!text) return null
  if (/\bfree\b|\bno fee\b|\bcomplimentary\b/i.test(text)) {
    return { registration_fee_type: 'free', registration_amount: 0, registration_currency: null }
  }
  if (/\bdonation\b|\bpay what you\b/i.test(text)) {
    return { registration_fee_type: 'donation', registration_amount: null, registration_currency: null }
  }
  const currencyMatch = text.match(/\b(INR|USD|EUR|GBP|SGD|AUD|CAD)\b/i)
  let currency = currencyMatch ? currencyMatch[1].toUpperCase() : null
  if (!currency) {
    if (text.includes('₹') || /\bRs\.?/i.test(text)) currency = 'INR'
    else if (text.includes('$')) currency = 'USD'
    else if (text.includes('€')) currency = 'EUR'
    else if (text.includes('£')) currency = 'GBP'
  }
  const amountMatch = text.replace(/,/g, '').match(/(\d+(?:\.\d{1,2})?)/)
  if (!amountMatch) return null
  const amount = Number(amountMatch[1])
  if (!Number.isFinite(amount) || amount < 0) return null
  return {
    registration_fee_type: amount === 0 ? 'free' : 'paid',
    registration_amount: amount,
    registration_currency: currency,
  }
}

function indiaToday(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}

function extractCityFromAddress(address) {
  if (!address) return null
  if (/\bhyderabad\b/i.test(address)) return 'Hyderabad'
  const parts = address.split(',').map((part) => part.trim()).filter(Boolean)
  if (parts.length >= 2) {
    const candidate = parts[parts.length - 2]
    if (candidate && candidate.length <= 80 && !/^\d+$/.test(candidate)) return candidate
  }
  return null
}

function parseRetryAfterMs(response, errMsg) {
  const header = response?.headers?.get?.('retry-after')
  if (header) {
    const seconds = Number(header)
    if (Number.isFinite(seconds) && seconds > 0) return Math.ceil(seconds * 1000) + 500
    const dateMs = Date.parse(header)
    if (Number.isFinite(dateMs) && dateMs > Date.now()) return dateMs - Date.now() + 500
  }
  const msg = String(errMsg || '')
  const match = msg.match(/retry\s*(?:after|in)\s*(\d+(?:\.\d+)?)\s*(?:s|sec|seconds?)\b/i)
    || msg.match(/try again in\s*(\d+(?:\.\d+)?)\s*(?:s|sec|seconds?)\b/i)
    || msg.match(/wait\s*(\d+(?:\.\d+)?)\s*(?:s|sec|seconds?)\b/i)
  if (match) {
    const seconds = Number(match[1])
    if (Number.isFinite(seconds) && seconds > 0) return Math.ceil(seconds * 1000) + 500
  }
  return null
}

function redactSecrets(message, apiKey) {
  let safe = String(message || 'Unknown Firecrawl error')
  if (apiKey) safe = safe.replaceAll(apiKey, '[REDACTED]')
  return safe
    .replace(/\bfc-[0-9A-Za-z_-]{12,}\b/g, '[REDACTED]')
    .replace(/(api[_-]?key|authorization|bearer)\s*[:=]\s*[^\s,;]+/ig, '$1=[REDACTED]')
    .slice(0, 500)
}

export function detectCancellationIndicator(raw = {}, metadata = {}) {
  const rawStatus = typeof raw?.registration_status === 'string'
    ? raw.registration_status.trim().toLowerCase()
    : ''
  if (rawStatus === 'cancelled' || rawStatus === 'canceled') return true
  const title = sanitizeText(raw?.title || metadata?.title, { maxLength: 300 }) || ''
  return /^\s*(?:\[?\s*cancell?ed\s*\]?|cancell?ed\s*[:\-–—])/i.test(title)
    || /\bevent\s+(?:has\s+been\s+|is\s+)?cancell?ed\b/i.test(title)
}

export function normalizeFirecrawlExtraction(raw = {}, { sourceUrl, finalUrl = sourceUrl, metadata = {} } = {}) {
  const title = sanitizeText(raw.title || metadata.ogTitle || metadata.title, { maxLength: 240 })
  const description = sanitizeText(raw.description || metadata.ogDescription || metadata.description, { maxLength: 8000, multiline: true })
  const venueName = sanitizeText(raw.venue_name, { maxLength: 240 })
  const venueAddress = sanitizeText(raw.venue_address, { maxLength: 500 })
  const organizerName = sanitizeText(raw.organizer_name, { maxLength: 240 })
  const registrationUrl = sanitizePublicHttpUrl(raw.registration_url, finalUrl)
  const bannerUrl = sanitizePublicHttpUrl(raw.banner_image_url || metadata.ogImage, finalUrl)

  const startRaw = sanitizeText(raw.start_datetime, { maxLength: 100 })
  const endRaw = sanitizeText(raw.end_datetime, { maxLength: 100 })
  const start = parseEventDate(startRaw || '', TZ)
  const end = parseEventDate(endRaw || '', TZ)

  let attendanceMode = null
  if (raw.is_online === true) {
    attendanceMode = venueName || venueAddress ? 'mixed' : 'online'
  } else if (raw.is_online === false) {
    attendanceMode = 'offline'
  }

  const rawStatusText = sanitizeText(raw.registration_status, { maxLength: 60 })
  const isCancelled = detectCancellationIndicator(raw, metadata)
  const normalizedRegistrationStatus = isCancelled
    ? 'closed'
    : normalizeRegistrationStatus(rawStatusText)

  const priceInfo = parsePrice(raw.price)

  const fields = {
    name: title,
    description,
    start_at: start.startAt,
    end_at: end.startAt,
    start_date: start.date,
    start_time: start.time,
    end_date: end.date,
    end_time: end.time,
    timezone: TZ,
    attendance_mode: attendanceMode,
    venue_name: venueName,
    address: venueAddress,
    city: extractCityFromAddress(venueAddress),
    organizer_name: organizerName,
    registration_url: registrationUrl,
    registration_fee_type: priceInfo?.registration_fee_type || null,
    registration_amount: priceInfo?.registration_amount ?? null,
    registration_currency: priceInfo?.registration_currency || null,
    registration_status: normalizedRegistrationStatus,
    banner_url: bannerUrl,
    original_banner_url: bannerUrl,
    source_url: sourceUrl,
    source_platform: platformFromUrl(sourceUrl),
    source_title: sanitizeText(metadata.title || title, { maxLength: 300 }),
  }

  const hasMeaningfulContent = Boolean(
    fields.name
    || fields.description
    || fields.start_date
    || fields.venue_name
    || fields.address
    || fields.registration_status
    || fields.registration_url
    || fields.banner_url
    || fields.organizer_name,
  )

  return {
    fields,
    rawStatus: rawStatusText ? rawStatusText.toLowerCase() : null,
    isCancelled,
    isEmpty: !hasMeaningfulContent,
  }
}

export async function recordFirecrawlUsage(supabase, { success = true, dryRun = false, now = new Date() } = {}) {
  const usageDate = indiaToday(now)
  console.info(`[firecrawl] api_call date=${usageDate} success=${Boolean(success)} dry_run=${Boolean(dryRun)}`)
  if (!supabase || dryRun) return
  try {
    const { error } = await supabase.rpc('record_firecrawl_usage', {
      p_usage_date: usageDate,
      p_success: Boolean(success),
    })
    if (error) {
      // Fallback if migration/RPC has not been applied yet; never break scraping over telemetry.
      console.warn('Could not persist Firecrawl usage metric:', error.message)
    }
  } catch (error) {
    console.warn('Could not persist Firecrawl usage metric:', error.message)
  }
}

export async function scrapeEventWithFirecrawl(
  sourceUrl,
  {
    apiKey = process.env.FIRECRAWL_API_KEY?.trim(),
    apiUrl = process.env.FIRECRAWL_API_URL?.trim() || DEFAULT_FIRECRAWL_URL,
    timeoutMs = Number(process.env.FIRECRAWL_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS,
    fetchImpl = fetch,
    supabase = null,
    dryRun = false,
    skipDns = false,
  } = {},
) {
  const validatedUrl = await validatePublicUrl(sourceUrl, { skipDns })
  if (!apiKey) {
    const error = new Error('FIRECRAWL_API_KEY is not configured.')
    error.code = 'firecrawl_not_configured'
    throw error
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(new Error('Firecrawl request timed out.')), timeoutMs)
  let response
  let payload
  try {
    response = await fetchImpl(apiUrl, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        url: validatedUrl,
        formats: [
          {
            type: 'json',
            schema: FIRECRAWL_EVENT_SCHEMA,
            prompt: 'Extract event metadata accurately. Use null for missing fields. For registration_status use one of open, closed, sold_out, waitlist, cancelled.',
          },
        ],
        onlyMainContent: false,
        timeout: timeoutMs,
      }),
    })
    payload = await response.json().catch(() => null)
  } catch (error) {
    await recordFirecrawlUsage(supabase, { success: false, dryRun })
    if (error?.name === 'AbortError' || /timed out/i.test(error?.message || '')) {
      const timeoutError = new HttpError(408, 'Firecrawl extraction timed out.')
      timeoutError.code = 'ETIMEDOUT'
      throw timeoutError
    }
    const networkError = new HttpError(502, `Firecrawl request failed: ${redactSecrets(error?.message, apiKey)}`)
    networkError.code = error?.code || 'FIRECRAWL_NETWORK_ERROR'
    throw networkError
  } finally {
    clearTimeout(timer)
  }

  if (!response.ok || !payload?.success) {
    await recordFirecrawlUsage(supabase, { success: false, dryRun })
    const status = response.status || 502
    const errMsg = redactSecrets(payload?.error || payload?.message || `Firecrawl returned HTTP ${status}`, apiKey)
    const err = new HttpError(status >= 400 && status < 600 ? status : 502, errMsg)
    err.status = status
    err.isRateLimit = status === 429 || /rate limit/i.test(errMsg)
    if (err.isRateLimit) {
      err.retryAfterMs = parseRetryAfterMs(response, errMsg)
    }
    throw err
  }

  await recordFirecrawlUsage(supabase, { success: true, dryRun })

  const data = payload.data || {}
  const metadata = data.metadata || {}
  const statusCode = Number(metadata.statusCode) || 200
  const finalUrl = sanitizePublicHttpUrl(metadata.sourceURL, validatedUrl) || validatedUrl

  if (statusCode === 404 || statusCode === 410) {
    return {
      statusCode,
      notFound: true,
      isCancelled: false,
      isEmpty: true,
      rawStatus: null,
      fields: null,
      metadata,
      finalUrl,
    }
  }

  if (statusCode >= 400) {
    const pageError = new HttpError(422, `Target page returned HTTP ${statusCode}.`)
    pageError.statusCode = statusCode
    throw pageError
  }

  const rawJson = data.json && typeof data.json === 'object' ? data.json : {}
  const normalized = normalizeFirecrawlExtraction(rawJson, { sourceUrl: validatedUrl, finalUrl, metadata })

  return {
    statusCode,
    notFound: false,
    finalUrl,
    metadata,
    raw: rawJson,
    ...normalized,
  }
}

export function buildImportResultFromFirecrawl(scrapeResult, sourceUrl, { now = new Date() } = {}) {
  const fields = { ...scrapeResult.fields }
  const provenance = {}
  const warnings = []

  for (const [key, value] of Object.entries(fields)) {
    if (!isEmptyOrPlaceholder(value)) {
      provenance[key] = 'extracted'
    }
  }

  const prediction = predictEventType(fields, { pageText: fields.description || '' })
  if (prediction) {
    fields.event_type = prediction.type
    provenance.event_type = {
      method: prediction.method,
      confirmed: prediction.confirmed,
      confidence: prediction.confidence,
      signals: prediction.signals,
      source_url: scrapeResult.finalUrl || sourceUrl,
    }
  } else {
    fields.event_type = null
  }

  if (scrapeResult.isCancelled) {
    fields.registration_status = 'closed'
    provenance.registration_status = { method: 'firecrawl', evidence: 'cancelled' }
    warnings.push({
      field: 'registration_status',
      message: 'The source page indicates this event may be cancelled. Review before publishing.',
    })
  } else if (fields.registration_status) {
    provenance.registration_status = { method: 'ai_page_reading', evidence: scrapeResult.rawStatus || fields.registration_status }
  } else {
    fields.registration_status = 'not_announced'
    provenance.registration_status = { method: 'not_found' }
    warnings.push({
      field: 'registration_status',
      message: 'The source page does not show whether registration is open. It is set to "Not announced"; update it if you know the status.',
    })
  }

  let scheduleConcern = false
  if (fields.start_date && fields.start_date < indiaToday(now)) {
    scheduleConcern = true
    warnings.push({
      field: 'start_date',
      message: 'The event date is in the past. Check that the source page shows the current edition of this event.',
    })
  }
  if (fields.start_at && fields.end_at && Date.parse(fields.end_at) < Date.parse(fields.start_at)) {
    scheduleConcern = true
    warnings.push({ field: 'end_time', message: 'The end time is before the start time.' })
  }
  if (!fields.start_date) {
    warnings.push({ field: 'start_date', message: 'No event start date was found on the page.' })
  }
  if (!fields.start_time) {
    warnings.push({ field: 'start_time', message: 'No event start time was found; enter it manually if known.' })
  }

  const missingFields = [
    !fields.name && 'name',
    !fields.start_date && 'start_date',
    !fields.start_time && 'start_time',
    !fields.end_date && 'end_date',
    !fields.end_time && 'end_time',
    !fields.description && 'description',
    !fields.registration_url && 'registration_url',
    !fields.banner_url && 'banner_url',
  ].filter(Boolean)

  const verified = Boolean(fields.name?.trim())
    && /^\d{4}-\d{2}-\d{2}$/.test(fields.start_date || '')
    && /^\d{2}:\d{2}/.test(fields.start_time || '')
    && Boolean(fields.timezone)
    && Boolean(fields.start_at)
    && !scheduleConcern
    && !scrapeResult.isCancelled

  fields.verification_status = verified ? 'verified' : 'needs_review'
  fields.last_verified_at = verified ? now.toISOString() : null

  return {
    fields,
    field_provenance: provenance,
    missing_fields: missingFields,
    warnings,
    research: {
      status: 'succeeded',
      provider: 'firecrawl',
      model: 'firecrawl-v2',
      source_urls: [...new Set([sourceUrl, scrapeResult.finalUrl].filter(Boolean))],
    },
    extracted_field_count: Object.values(fields).filter((value) => !isEmptyOrPlaceholder(value)).length,
    extracted_at: now.toISOString(),
  }
}

export async function extractEventWithFallback(
  sourceUrl,
  {
    firecrawlScrape = scrapeEventWithFirecrawl,
    fallbackExtract,
    supabase = null,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    skipDns = false,
  } = {},
) {
  const validatedUrl = await validatePublicUrl(sourceUrl, { skipDns })
  let firecrawlFailure = null

  try {
    const result = await firecrawlScrape(validatedUrl, { supabase, timeoutMs, skipDns })
    if (result && !result.notFound && !result.isEmpty) {
      return buildImportResultFromFirecrawl(result, validatedUrl)
    }
    firecrawlFailure = result?.notFound ? 'Source page returned HTTP 404.' : 'Firecrawl returned empty fields.'
  } catch (error) {
    firecrawlFailure = error?.message || 'Firecrawl extraction failed.'
    if (error?.code !== 'firecrawl_not_configured') {
      console.warn('Firecrawl extraction failed; falling back to extractEvent.js:', firecrawlFailure)
    }
  }

  if (typeof fallbackExtract === 'function') {
    try {
      const fallbackResult = await fallbackExtract(validatedUrl)
      return {
        ...fallbackResult,
        research: {
          ...(fallbackResult.research || {}),
          provider: 'extractEvent',
          fallback_reason: firecrawlFailure,
        },
      }
    } catch (fallbackError) {
      console.warn('Fallback extractEvent.js also failed; returning editable blank draft:', fallbackError.message)
      const nowIso = new Date().toISOString()
      return {
        fields: {
          name: null,
          description: null,
          timezone: TZ,
          registration_status: 'not_announced',
          source_url: validatedUrl,
          source_platform: platformFromUrl(validatedUrl),
          verification_status: 'needs_review',
        },
        field_provenance: {},
        missing_fields: ['name', 'start_date', 'start_time', 'end_date', 'end_time', 'description', 'registration_url', 'banner_url'],
        warnings: [
          {
            field: 'extraction',
            message: 'Automatic extraction could not read this page. You can still enter the event details manually and save.',
          },
        ],
        research: {
          status: 'failed',
          provider: 'none',
          fallback_reason: firecrawlFailure,
          source_urls: [validatedUrl],
        },
        extracted_field_count: 0,
        extracted_at: nowIso,
      }
    }
  }

  throw new HttpError(422, firecrawlFailure || 'Event extraction failed.')
}
