import { createHash } from 'node:crypto'

const MAX_REVOKED_TOKENS = 2_000
const DEFAULT_TTL_MS = 60 * 60_000
const revokedTokens = new Map()

function hashToken(token) {
  return createHash('sha256').update(String(token)).digest('hex')
}

function decodeJwtExpiryMs(token) {
  try {
    const parts = String(token).split('.')
    if (parts.length !== 3) return Date.now() + DEFAULT_TTL_MS
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'))
    if (Number.isFinite(payload?.exp)) return payload.exp * 1000
  } catch {
    // Fallback to default window when token isn't a standard JWT (e.g. test tokens)
  }
  return Date.now() + DEFAULT_TTL_MS
}

function pruneExpired(now = Date.now()) {
  for (const [key, expiresAt] of revokedTokens.entries()) {
    if (expiresAt <= now) revokedTokens.delete(key)
  }
}

export function revokeToken(token, now = Date.now()) {
  if (!token || typeof token !== 'string') return
  pruneExpired(now)
  while (revokedTokens.size >= MAX_REVOKED_TOKENS) {
    const oldest = revokedTokens.keys().next().value
    if (oldest === undefined) break
    revokedTokens.delete(oldest)
  }
  revokedTokens.set(hashToken(token), Math.max(now + 60_000, decodeJwtExpiryMs(token)))
}

export function isTokenRevoked(token, now = Date.now()) {
  if (!token || typeof token !== 'string') return false
  const key = hashToken(token)
  const expiresAt = revokedTokens.get(key)
  if (!expiresAt) return false
  if (expiresAt <= now) {
    revokedTokens.delete(key)
    return false
  }
  return true
}

export function clearRevokedTokens() {
  revokedTokens.clear()
}
