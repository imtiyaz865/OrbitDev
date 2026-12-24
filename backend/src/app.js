import express from 'express'
import compression from 'compression'
import cors from 'cors'
import helmet from 'helmet'
import { eventsRouter } from './routes/events.js'
import { communitiesRouter } from './routes/communities.js'
import { collaborationsRouter } from './routes/collaborations.js'
import { adminRouter } from './routes/admin.js'
import { cronRouter } from './routes/cron.js'
import { authRouter } from './routes/auth.js'
import { organiserRouter } from './routes/organiser.js'
import {
  createSecurityLimiters,
  parseTrustProxy,
  requestTimeoutMiddleware,
  resolveAllowedOrigins,
  whenQueryHasSearch,
} from './middleware/security.js'
import { requestContextMiddleware } from './utils/requestContext.js'
import { getCircuitBreakerSnapshot } from './services/circuitBreaker.js'
import { logStructured } from './services/logger.js'
import { clearCachesIfMemoryHigh, getPublicCacheStats } from './services/publicCache.js'
import { getSupabase } from './services/supabase.js'

const MAX_IN_FLIGHT_REQUESTS = 50

function applyCorsHeadersIfAllowed(request, response, allowedOrigins) {
  const origin = request.headers?.origin
  if (!origin) return
  const normalized = origin.trim().replace(/\/+$/, '')
  if (!allowedOrigins.includes(normalized)) return
  if (!response.getHeader('Access-Control-Allow-Origin')) {
    response.setHeader('Access-Control-Allow-Origin', origin)
    response.setHeader('Access-Control-Allow-Credentials', 'true')
    response.append('Vary', 'Origin')
  }
}

export function createApp() {
  const app = express()
  const allowedOrigins = resolveAllowedOrigins(process.env)
  const limiters = createSecurityLimiters()

  app.set('trust proxy', parseTrustProxy(process.env.TRUST_PROXY))
  app.set('etag', 'weak')
  app.disable('x-powered-by')
  app.use(requestContextMiddleware)

  const corsMiddleware = cors({
    origin(origin, callback) {
      const normalized = origin ? origin.trim().replace(/\/+$/, '') : ''
      if (!origin || allowedOrigins.includes(normalized)) return callback(null, true)
      return callback(new Error('Origin is not allowed by CORS'))
    },
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Cron-Secret'],
    // Every admin call sends an Authorization header, which triggers a CORS preflight
    // when the API is on another origin. Let browsers reuse an allowed preflight for
    // 10 minutes instead of repeating it before each request. Origins are still checked.
    maxAge: 600,
  })
  app.use(corsMiddleware)
  app.options('*', corsMiddleware)

  app.use(compression())
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'none'"],
        frameAncestors: ["'none'"],
        baseUri: ["'none'"],
        formAction: ["'none'"],
      },
    },
    frameguard: { action: 'deny' },
    hsts: { maxAge: 31_536_000, includeSubDomains: true },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  }))
  app.use((_request, response, next) => {
    response.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), interest-cohort=()')
    next()
  })
  app.use(requestTimeoutMiddleware())

  app.get('/api/health', async (request, response) => {
    response.setHeader('Cache-Control', 'no-store')
    if (request.query.deep === '1' || request.query.verbose === '1') {
      const mem = process.memoryUsage()
      const details = {
        status: 'ok',
        uptime_s: Math.round(process.uptime()),
        memory_mb: Math.round(mem.rss / (1024 * 1024)),
        cache: getPublicCacheStats(),
        circuits: getCircuitBreakerSnapshot(),
      }
      if (request.query.deep === '1') {
        try {
          const { error } = await getSupabase()
            .from('events')
            .select('id')
            .limit(1)
            .abortSignal(AbortSignal.timeout(3000))
          if (error) throw error
          return response.json({ data: { ...details, db: 'ok' } })
        } catch {
          return response.status(503).json({
            data: { ...details, db: 'unavailable' },
            error: { message: 'Database health check failed.' },
          })
        }
      }
      return response.json({ data: details })
    }
    return response.json({ data: { status: 'ok' } })
  })

  let inFlightRequests = 0
  app.use((_request, response, next) => {
    if (inFlightRequests >= MAX_IN_FLIGHT_REQUESTS) {
      response.setHeader('Retry-After', '5')
      return response.status(503).json({ error: { message: 'Server is busy. Please retry shortly.' } })
    }
    inFlightRequests += 1
    let done = false
    const release = () => {
      if (done) return
      done = true
      inFlightRequests = Math.max(0, inFlightRequests - 1)
    }
    response.once('finish', release)
    response.once('close', release)
    clearCachesIfMemoryHigh()
    return next()
  })

  const defaultJsonParser = express.json({ limit: '100kb' })
  app.use((request, response, next) => {
    if (
      request.path === '/api/admin/communities/logo'
      || request.path === '/api/admin/collaborations/image'
      || request.path === '/api/admin/sponsors/logo'
    ) {
      return next()
    }
    return defaultJsonParser(request, response, next)
  })

  app.use('/api/auth/login', ...limiters.adminLogin)
  app.use('/api/auth', authRouter)

  app.use('/api/organiser/login', ...limiters.organiserLogin)
  app.use('/api/organiser', organiserRouter)

  app.use('/api/events', ...limiters.publicRead, ...whenQueryHasSearch(limiters.searchHeavy), eventsRouter)
  app.use('/api/communities/:slug', ...limiters.searchHeavy)
  app.use('/api/communities', ...limiters.publicRead, ...whenQueryHasSearch(limiters.searchHeavy), communitiesRouter)
  app.use('/api/collaborations', ...limiters.publicRead, collaborationsRouter)

  app.use('/api/admin/import', ...limiters.adminImport)
  app.use('/api/admin/events/:id/refresh', ...limiters.searchHeavy)
  app.use('/api/admin/events/:id/banner', ...limiters.adminUpload)
  app.use('/api/admin/export', ...limiters.searchHeavy)
  app.use('/api/admin/reports', ...limiters.adminEmail)
  app.use('/api/admin/communities/logo', ...limiters.adminUpload)
  app.use('/api/admin/collaborations/image', ...limiters.adminUpload)
  app.use('/api/admin/sponsors/logo', ...limiters.adminUpload)
  app.use('/api/admin', ...limiters.adminApi, ...whenQueryHasSearch(limiters.searchHeavy), adminRouter)

  app.use('/api/cron', ...limiters.cron, cronRouter)

  app.use((error, request, response, next) => {
    if (response.headersSent) return next(error)
    if (error?.message === 'Origin is not allowed by CORS') {
      return response.status(403).json({ error: { message: error.message } })
    }
    applyCorsHeadersIfAllowed(request, response, allowedOrigins)
    if (error?.type === 'entity.too.large') {
      return response.status(413).json({ error: { message: 'Request body is too large.' } })
    }
    if (error?.type === 'entity.parse.failed') {
      return response.status(400).json({ error: { message: 'Malformed JSON request body.' } })
    }
    if (Number.isInteger(error?.status) && error.status >= 400 && error.status < 500) {
      return response.status(error.status).json({ error: { message: error.message } })
    }
    logStructured('error', {
      event: 'unhandled_error',
      method: request.method,
      route: request.originalUrl || request.url,
      status: 500,
      message: error?.message || String(error),
    })
    return response.status(500).json({ error: { message: 'An unexpected server error occurred.' } })
  })

  return app
}
