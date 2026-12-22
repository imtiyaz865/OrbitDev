import crypto from 'node:crypto'
import { Router } from 'express'
import { getSupabase } from '../services/supabase.js'
import { isRefreshJobRunning, runAutoRefreshJob } from '../services/eventRefreshService.js'
import { invalidatePublicCache } from '../services/publicCache.js'
import { rebuildPublicSnapshot } from '../services/publicSnapshot.js'
import { logStructured } from '../services/logger.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { sendError } from '../utils/httpError.js'

export const cronRouter = Router()

function secretsMatch(provided, expected) {
  if (!provided || !expected) return false
  const a = Buffer.from(String(provided), 'utf8')
  const b = Buffer.from(String(expected), 'utf8')
  if (a.length !== b.length) return false
  return crypto.timingSafeEqual(a, b)
}

function requireCronSecret(request, response, next) {
  const expected = process.env.CRON_SECRET?.trim()
  if (!expected) {
    return response.status(503).json({ error: { message: 'Cron authentication is not configured.' } })
  }
  const headerSecret = request.headers['x-cron-secret']
  const authHeader = request.headers.authorization
  const bearerSecret = typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
    ? authHeader.slice('Bearer '.length).trim()
    : null
  const provided = typeof headerSecret === 'string' ? headerSecret.trim() : bearerSecret

  if (!secretsMatch(provided, expected)) {
    return response.status(401).json({ error: { message: 'Unauthorized cron request.' } })
  }
  return next()
}

cronRouter.use(requireCronSecret)

cronRouter.post('/refresh-events', asyncHandler(async (request, response) => {
  response.setHeader('Cache-Control', 'no-store')
  if (isRefreshJobRunning()) {
    return response.status(409).json({
      error: {
        message: 'A refresh job is already running.',
        code: 'refresh_in_progress',
      },
    })
  }

  const dryRun = request.query.dry_run === 'true' || request.body?.dry_run === true
  const force = request.query.force === 'true' || request.body?.force === true
  const waitForCompletion = request.query.sync === 'true' || request.query.wait === 'true'

  if (waitForCompletion) {
    try {
      const summary = await runAutoRefreshJob({
        supabase: getSupabase(),
        dryRun,
        force,
      })
      if (!dryRun && summary?.updatedCount > 0) {
        invalidatePublicCache()
      }
      if (!dryRun) {
        rebuildPublicSnapshot({ supabase }).catch(() => {})
      }
      return response.json({ data: summary })
    } catch (error) {
      if (error?.code === 'refresh_in_progress' || error?.status === 409) {
        return response.status(409).json({ error: { message: error.message, code: 'refresh_in_progress' } })
      }
      return sendError(response, error)
    }
  }

  const startedAt = new Date().toISOString()
  let supabase
  try {
    supabase = getSupabase()
  } catch (error) {
    return sendError(response, error)
  }

  const jobStartedMs = Date.now()
  // Trigger in background immediately so external schedulers / Render never time out on multi-minute runs.
  const jobPromise = runAutoRefreshJob({
    supabase,
    dryRun,
    force,
  })
    .then((summary) => {
      if (!dryRun && summary?.updatedCount > 0) {
        invalidatePublicCache()
      }
      if (!dryRun) {
        rebuildPublicSnapshot({ supabase }).catch(() => {})
      }
      logStructured('info', {
        event: 'cron_refresh_complete',
        route: '/api/cron/refresh-events',
        status: 200,
        ms: Date.now() - jobStartedMs,
        dryRun,
        checked: summary.dueCount,
        updated: summary.updatedCount,
        unchanged: summary.unchangedCount,
        failed: summary.failedCount,
        needsReview: summary.needsReviewCount,
        firecrawlCallsUsed: summary.firecrawlCallsUsed,
      })
    })
    .catch((error) => {
      logStructured('error', {
        event: 'cron_refresh_failed',
        route: '/api/cron/refresh-events',
        status: 500,
        ms: Date.now() - jobStartedMs,
        message: error?.message || String(error),
      })
    })

  // Keep reference attached for test environments without delaying HTTP response.
  jobPromise.catch(() => {})

  return response.status(202).json({
    data: {
      status: 'accepted',
      startedAt,
      dryRun,
      force,
    },
  })
}))
