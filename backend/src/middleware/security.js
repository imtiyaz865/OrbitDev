import { rateLimit } from 'express-rate-limit'
import { slowDown } from 'express-slow-down'
import { logStructured } from '../services/logger.js'

const RATE_LIMIT_WINDOW_MS = 60_000
const LOGIN_WINDOW_MS = 15 * 60_000
const LOGIN_MAX_ATTEMPTS = 5
const LOGIN_LOCKOUT_MS = 15 * 60_000
const MAX_TRACKED_KEYS = 2_000

const rateLimitHits = new Map()
const loginLockouts = new Map()

function trimMapSize(map, maxEntries = MAX_TRACKED_KEYS) {
  while (map.size >= maxEntries) {
    const oldestKey = map.keys().next().value
    if (oldestKey === undefined) break
    map.delete(oldestKey)
  }
}

export function parseTrustProxy(raw = process.env.TRUST_PROXY) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return 1
  const normalized = String(raw).trim().toLowerCase()
  if (normalized === 'false' || normalized === '0') return false
  if (normalized === 'true') return 1
  const parsed = Number.parseInt(normalized, 10)
  if (Number.isFinite(parsed) && parsed >= 0) return parsed
  return 1
}

function normalizeOrigin(origin) {
  return String(origin || '').trim().replace(/\/+$/, '')
}

export function resolveAllowedOrigins(env = process.env) {
  const configured = env.ALLOWED_ORIGINS?.trim() || env.FRONTEND_ORIGIN?.trim() || ''
  if (configured) {
    const parsed = configured
      .split(',')
      .map(normalizeOrigin)
      .filter(Boolean)
    return [...new Set(parsed)]
  }
  return ['http://localhost:5173', 'http://127.0.0.1:5173']
}

export function getClientIp(request) {
  return request.ip || request.socket?.remoteAddress || 'unknown'
}

export function recordRateLimitHit({ limiter, ip, method, path }) {
  const key = `${limiter}:${ip}:${path}`
  const existing = rateLimitHits.get(key)
  const count = (existing?.count || 0) + 1
  if (!existing) trimMapSize(rateLimitHits)
  rateLimitHits.set(key, { count, lastSeenAt: new Date().toISOString() })
  logStructured('warn', {
    event: 'rate_limit_blocked',
    limiter,
    method,
    route: path,
    status: 429,
    count,
  })
  return count
}

function computeRetryAfterSeconds(request, fallbackWindowMs) {
  const resetTime = request.rateLimit?.resetTime
  if (resetTime instanceof Date) {
    return Math.max(1, Math.ceil((resetTime.getTime() - Date.now()) / 1000))
  }
  return Math.max(1, Math.ceil(fallbackWindowMs / 1000))
}

export function createTierRateLimit({
  name,
  windowMs = RATE_LIMIT_WINDOW_MS,
  limit,
  delayAfter,
  delayStepMs = 40,
  maxDelayMs = 600,
  skip,
}) {
  const shouldDelayAfter = typeof delayAfter === 'number' ? delayAfter : Math.max(1, Math.floor(limit * 0.6))
  const delayMiddleware = slowDown({
    windowMs,
    delayAfter: shouldDelayAfter,
    // Apply progressive delay only in the buffer before hard block so 429s fail fast without holding sockets.
    delayMs: (used) => {
      if (used > limit) return 0
      return Math.min(maxDelayMs, Math.max(0, (used - shouldDelayAfter) * delayStepMs))
    },
    maxDelayMs,
    skip,
    validate: { delayMs: false },
  })

  const limitMiddleware = rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip,
    handler(request, response) {
      const retryAfterSeconds = computeRetryAfterSeconds(request, windowMs)
      recordRateLimitHit({
        limiter: name,
        ip: getClientIp(request),
        method: request.method,
        path: request.originalUrl || request.path,
      })
      response.setHeader('Retry-After', String(retryAfterSeconds))
      return response.status(429).json({
        error: {
          message: 'Too many requests. Please slow down and try again later.',
          code: 'rate_limited',
          retry_after_seconds: retryAfterSeconds,
        },
      })
    },
  })

  return [delayMiddleware, limitMiddleware]
}

export function createSecurityLimiters() {
  return {
    publicRead: createTierRateLimit({
      name: 'public_read',
      windowMs: RATE_LIMIT_WINDOW_MS,
      limit: 100,
      delayAfter: 60,
      delayStepMs: 25,
      maxDelayMs: 500,
    }),
    searchHeavy: createTierRateLimit({
      name: 'search_heavy',
      windowMs: RATE_LIMIT_WINDOW_MS,
      limit: 30,
      delayAfter: 15,
      delayStepMs: 50,
      maxDelayMs: 750,
    }),
    adminLogin: createTierRateLimit({
      name: 'admin_login',
      windowMs: LOGIN_WINDOW_MS,
      limit: LOGIN_MAX_ATTEMPTS,
      delayAfter: 2,
      delayStepMs: 250,
      maxDelayMs: 1_000,
    }),
    adminApi: createTierRateLimit({
      name: 'admin_api',
      windowMs: RATE_LIMIT_WINDOW_MS,
      limit: 60,
      delayAfter: 40,
      delayStepMs: 25,
      maxDelayMs: 500,
    }),
    adminImport: createTierRateLimit({
      name: 'admin_import',
      windowMs: RATE_LIMIT_WINDOW_MS,
      limit: 10,
      delayAfter: 5,
      delayStepMs: 100,
      maxDelayMs: 1_000,
    }),
    adminUpload: createTierRateLimit({
      name: 'admin_upload',
      windowMs: RATE_LIMIT_WINDOW_MS,
      limit: 10,
      delayAfter: 4,
      delayStepMs: 100,
      maxDelayMs: 1_000,
    }),
    adminEmail: createTierRateLimit({
      name: 'admin_email',
      windowMs: RATE_LIMIT_WINDOW_MS,
      limit: 5,
      delayAfter: 2,
      delayStepMs: 250,
      maxDelayMs: 1_000,
    }),
    cron: createTierRateLimit({
      name: 'cron',
      windowMs: RATE_LIMIT_WINDOW_MS,
      limit: 10,
      delayAfter: 5,
      delayStepMs: 100,
      maxDelayMs: 1_000,
    }),
    organiserLogin: createTierRateLimit({
      name: 'organiser_login',
      windowMs: LOGIN_WINDOW_MS,
      limit: 25,
      delayAfter: 5,
      delayStepMs: 250,
      maxDelayMs: 1_500,
      message: 'Too many sign-in attempts from this network. Try again shortly.',
    }),
  }
}

export function whenQueryHasSearch(middlewares) {
  return middlewares.map((middleware) => (request, response, next) => {
    const hasSearch = Boolean(
      (typeof request.query?.search === 'string' && request.query.search.trim())
      || (typeof request.query?.q === 'string' && request.query.q.trim()),
    )
    if (!hasSearch) return next()
    return middleware(request, response, next)
  })
}

function normalizeAccountKey(email) {
  return String(email || '').trim().toLowerCase()
}

export function checkAccountLockout(email, now = Date.now()) {
  const key = normalizeAccountKey(email)
  if (!key) return { locked: false, retryAfterSeconds: 0 }
  const entry = loginLockouts.get(key)
  if (!entry) return { locked: false, retryAfterSeconds: 0 }
  if (entry.lockedUntil && entry.lockedUntil > now) {
    return {
      locked: true,
      retryAfterSeconds: Math.max(1, Math.ceil((entry.lockedUntil - now) / 1000)),
    }
  }
  if (entry.lockedUntil && entry.lockedUntil <= now) {
    loginLockouts.delete(key)
    return { locked: false, retryAfterSeconds: 0 }
  }
  if (now - entry.firstFailureAt > LOGIN_WINDOW_MS) {
    loginLockouts.delete(key)
    return { locked: false, retryAfterSeconds: 0 }
  }
  return { locked: false, retryAfterSeconds: 0 }
}

export function recordFailedLogin(email, ip = 'unknown', now = Date.now()) {
  const key = normalizeAccountKey(email)
  if (!key) return { locked: false, failures: 0, retryAfterSeconds: 0 }
  const existing = loginLockouts.get(key)
  const withinWindow = existing && now - existing.firstFailureAt <= LOGIN_WINDOW_MS
  const failures = withinWindow ? existing.failures + 1 : 1
  const firstFailureAt = withinWindow ? existing.firstFailureAt : now
  const locked = failures >= LOGIN_MAX_ATTEMPTS
  const lockedUntil = locked ? now + LOGIN_LOCKOUT_MS : null
  if (!existing) trimMapSize(loginLockouts)
  loginLockouts.set(key, { failures, firstFailureAt, lockedUntil })

  if (locked) {
    logStructured('warn', {
      event: 'account_locked',
      route: '/api/auth/login',
      status: 429,
      failures,
      lockout_minutes: LOGIN_LOCKOUT_MS / 60_000,
    })
  }

  return {
    locked,
    failures,
    retryAfterSeconds: locked ? Math.ceil(LOGIN_LOCKOUT_MS / 1000) : 0,
  }
}

export function clearAccountLockout(email) {
  const key = normalizeAccountKey(email)
  if (key) loginLockouts.delete(key)
}

export function resetSecurityState() {
  rateLimitHits.clear()
  loginLockouts.clear()
}

export function requestTimeoutMiddleware({
  defaultTimeoutMs = Number(process.env.REQUEST_TIMEOUT_MS || 15_000),
  heavyTimeoutMs = 60_000,
  cronTimeoutMs = 180_000,
} = {}) {
  return (request, response, next) => {
    const path = request.path || ''
    let timeoutMs = defaultTimeoutMs
    if (path.startsWith('/api/cron')) {
      timeoutMs = cronTimeoutMs
    } else if (
      path.startsWith('/api/admin/import')
      || path.startsWith('/api/admin/export')
      || path.startsWith('/api/admin/reports')
      || /\/(refresh|banner\/(refetch|upload))$/.test(path)
    ) {
      timeoutMs = heavyTimeoutMs
    }

    if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) return next()

    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      if (!response.headersSent) {
        response.status(503).json({
          error: {
            message: 'Request timed out. Please try again.',
            code: 'request_timeout',
          },
        })
      }
    }, timeoutMs)
    timer.unref?.()

    response.on('finish', () => clearTimeout(timer))
    response.on('close', () => clearTimeout(timer))
    request.timedOut = () => timedOut
    return next()
  }
}
