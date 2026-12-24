import { createHmac, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'

const scryptAsync = promisify(scryptCallback)

export const ORGANISER_COOKIE_NAME = 'orbit_organiser_session'
export const ORGANISER_SESSION_TTL_SECONDS = 8 * 60 * 60 // 8 hours
const SCRYPT_KEYLEN = 64
const SCRYPT_COST = 16384 // N=2^14, r=8, p=1
const PASSWORD_CHARSET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*-_'

// Precomputed valid scrypt hash used when a username is not found so timing stays uniform.
const DUMMY_SALT = '00000000000000000000000000000000'
const DUMMY_HASH_PROMISE = scryptAsync('dummy-password-for-timing', DUMMY_SALT, SCRYPT_KEYLEN, { N: SCRYPT_COST, r: 8, p: 1 })
  .then((buf) => `${DUMMY_SALT}:${buf.toString('hex')}`)

export function generateOrganiserPassword(length = 20) {
  const safeLength = Math.max(16, length)
  const chars = []
  // Rejection sampling to avoid modulo bias
  const limit = 256 - (256 % PASSWORD_CHARSET.length)
  while (chars.length < safeLength) {
    const bytes = randomBytes(safeLength * 2)
    for (const b of bytes) {
      if (b < limit) {
        chars.push(PASSWORD_CHARSET[b % PASSWORD_CHARSET.length])
        if (chars.length === safeLength) break
      }
    }
  }
  return chars.join('')
}

export async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex')
  const derived = await scryptAsync(String(password), salt, SCRYPT_KEYLEN, { N: SCRYPT_COST, r: 8, p: 1 })
  return `${salt}:${derived.toString('hex')}`
}

export async function verifyPassword(password, storedHash) {
  if (typeof storedHash !== 'string' || !storedHash.includes(':')) {
    const dummy = await DUMMY_HASH_PROMISE
    const [dSalt, dHex] = dummy.split(':')
    const derived = await scryptAsync(String(password), dSalt, SCRYPT_KEYLEN, { N: SCRYPT_COST, r: 8, p: 1 })
    timingSafeEqual(derived, Buffer.from(dHex, 'hex'))
    return false
  }
  const [salt, expectedHex] = storedHash.split(':')
  if (!salt || !expectedHex) return false
  const expectedBuf = Buffer.from(expectedHex, 'hex')
  if (expectedBuf.length !== SCRYPT_KEYLEN) return false
  const derived = await scryptAsync(String(password), salt, SCRYPT_KEYLEN, { N: SCRYPT_COST, r: 8, p: 1 })
  return timingSafeEqual(derived, expectedBuf)
}

export function getOrganiserSessionSecret() {
  const secret = process.env.ORGANISER_SESSION_SECRET?.trim() || ''
  if (secret.length < 32) return null
  return secret
}

export function signOrganiserToken(account, secret = getOrganiserSessionSecret()) {
  if (!secret) throw new Error('ORGANISER_SESSION_SECRET is not configured.')
  const nowSec = Math.floor(Date.now() / 1000)
  const payload = {
    sub: account.id,
    cid: account.community_id,
    tv: account.token_version,
    iat: nowSec,
    exp: nowSec + ORGANISER_SESSION_TTL_SECONDS,
  }
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString('base64url')
  const sig = createHmac('sha256', secret).update(encodedPayload).digest('base64url')
  return `${encodedPayload}.${sig}`
}

export function verifyOrganiserToken(token, secret = getOrganiserSessionSecret()) {
  if (!secret || typeof token !== 'string' || !token.includes('.')) return null
  const parts = token.split('.')
  if (parts.length !== 2) return null
  const [encodedPayload, providedSig] = parts
  if (!encodedPayload || !providedSig) return null

  const expectedSig = createHmac('sha256', secret).update(encodedPayload).digest('base64url')
  const providedBuf = Buffer.from(providedSig)
  const expectedBuf = Buffer.from(expectedSig)
  if (providedBuf.length !== expectedBuf.length || !timingSafeEqual(providedBuf, expectedBuf)) {
    return null
  }

  try {
    const payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'))
    const nowSec = Math.floor(Date.now() / 1000)
    if (
      !payload
      || typeof payload.sub !== 'string'
      || typeof payload.cid !== 'string'
      || !Number.isInteger(payload.tv)
      || !Number.isInteger(payload.exp)
      || payload.exp <= nowSec
    ) {
      return null
    }
    return payload
  } catch {
    return null
  }
}

export function parseCookieHeader(headerValue) {
  const cookies = {}
  if (typeof headerValue !== 'string' || !headerValue) return cookies
  for (const part of headerValue.split(';')) {
    const idx = part.indexOf('=')
    if (idx <= 0) continue
    const key = part.slice(0, idx).trim()
    const val = part.slice(idx + 1).trim()
    try {
      cookies[key] = decodeURIComponent(val)
    } catch {
      cookies[key] = val
    }
  }
  return cookies
}

export function setOrganiserSessionCookie(response, token) {
  response.cookie(ORGANISER_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/api/organiser',
    maxAge: ORGANISER_SESSION_TTL_SECONDS * 1000,
  })
}

export function clearOrganiserSessionCookie(response) {
  response.clearCookie(ORGANISER_COOKIE_NAME, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/api/organiser',
  })
}
