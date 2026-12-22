import { getRequestContext } from '../utils/requestContext.js'

const REDACT_KEY_PATTERN = /(key|token|secret|password|pass|authorization|cookie|email|smtp)/i

function sanitizeValue(value, depth = 0) {
  if (value == null || typeof value === 'number' || typeof value === 'boolean') return value
  if (typeof value === 'string') return value.slice(0, 400)
  if (depth > 3) return '[truncated]'
  if (Array.isArray(value)) return value.slice(0, 10).map((item) => sanitizeValue(item, depth + 1))
  if (typeof value === 'object') {
    const out = {}
    for (const [key, item] of Object.entries(value)) {
      if (REDACT_KEY_PATTERN.test(key)) continue
      out[key] = sanitizeValue(item, depth + 1)
    }
    return out
  }
  return String(value)
}

export function logStructured(level, payload = {}) {
  const ctx = getRequestContext()
  const safe = sanitizeValue(payload)
  const ms = Number.isFinite(safe.ms)
    ? safe.ms
    : (ctx?.startedAt ? Math.max(0, Date.now() - ctx.startedAt) : 0)
  const entry = JSON.stringify({
    level,
    timestamp: new Date().toISOString(),
    route: safe.route ?? ctx?.path ?? null,
    status: safe.status ?? null,
    ms,
    ...safe,
  })
  if (level === 'error') {
    console.error(entry)
  } else if (level === 'warn') {
    console.warn(entry)
  } else {
    console.info(entry)
  }
}
