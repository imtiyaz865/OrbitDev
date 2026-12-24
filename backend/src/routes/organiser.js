import { Router } from 'express'
import { z } from 'zod'
import { resolveAllowedOrigins } from '../middleware/security.js'
import { requireOrganiser } from '../middleware/requireOrganiser.js'
import {
  clearOrganiserSessionCookie,
  getOrganiserSessionSecret,
  setOrganiserSessionCookie,
  signOrganiserToken,
  verifyPassword,
} from '../services/organiserAuthService.js'
import {
  getCommunityPastSponsors,
  getOrganiserDashboard,
  listOrganiserUpcomingEvents,
  serializeOrganiserVenue,
} from '../services/organiserDataService.js'
import { listVenuesWithStats, parseVenueListQuery } from '../services/venueService.js'
import { getSupabase } from '../services/supabase.js'
import { asyncHandler } from '../utils/asyncHandler.js'

export const organiserRouter = Router()

const loginSchema = z.object({
  username: z.string().trim().min(1, 'Username and password are required.').max(64),
  password: z.string().min(1, 'Username and password are required.').max(256),
})

// Short progressive delay per username (2s -> 4s -> 8s -> 16s -> max 30s)
// so an attacker cannot lock out an entire community for long.
const MAX_TRACKED_USERNAMES = 2000
const usernameAttempts = new Map()

function trimUsernameMap() {
  while (usernameAttempts.size >= MAX_TRACKED_USERNAMES) {
    const oldest = usernameAttempts.keys().next().value
    if (oldest === undefined) break
    usernameAttempts.delete(oldest)
  }
}

function checkUsernameCooldown(username) {
  const entry = usernameAttempts.get(username)
  if (!entry || !entry.blockedUntil) return 0
  const remainingMs = entry.blockedUntil - Date.now()
  if (remainingMs <= 0) return 0
  return Math.ceil(remainingMs / 1000)
}

function recordUsernameFailure(username) {
  const existing = usernameAttempts.get(username) || { failures: 0, blockedUntil: 0 }
  const failures = existing.failures + 1
  let blockedUntil = 0
  if (failures >= 3) {
    const delaySec = Math.min(30, 2 * (2 ** (failures - 3)))
    blockedUntil = Date.now() + delaySec * 1000
  }
  if (!usernameAttempts.has(username)) trimUsernameMap()
  usernameAttempts.set(username, { failures, blockedUntil })
  return blockedUntil ? Math.ceil((blockedUntil - Date.now()) / 1000) : 0
}

function clearUsernameFailures(username) {
  usernameAttempts.delete(username)
}

function normalizeOrigin(value) {
  return String(value || '').trim().replace(/\/+$/, '')
}

function extractOrigin(request) {
  const origin = request.get('origin')
  if (origin) return normalizeOrigin(origin)
  const referer = request.get('referer')
  if (!referer) return ''
  try {
    return normalizeOrigin(new URL(referer).origin)
  } catch {
    return ''
  }
}

// CSRF protection: verify Origin / Referer on all state-changing organiser requests.
organiserRouter.use((request, response, next) => {
  response.setHeader('Cache-Control', 'private, no-store')
  if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return next()

  const requestOrigin = extractOrigin(request)
  if (!requestOrigin) {
    return response.status(403).json({ error: { message: 'Origin header is required.' } })
  }

  const allowed = resolveAllowedOrigins(process.env)
  const host = request.get('x-forwarded-host') || request.get('host')
  const proto = (request.get('x-forwarded-proto') || request.protocol || 'https').split(',')[0].trim()
  const sameHostOrigin = host ? normalizeOrigin(`${proto}://${host}`) : ''

  if (allowed.includes(requestOrigin) || (sameHostOrigin && requestOrigin === sameHostOrigin)) {
    return next()
  }
  return response.status(403).json({ error: { message: 'Cross-origin request rejected.' } })
})

organiserRouter.post('/login', asyncHandler(async (request, response) => {
  const secret = getOrganiserSessionSecret()
  if (!secret) {
    return response.status(503).json({ error: { message: 'Organiser authentication is not configured.' } })
  }

  const parsed = loginSchema.safeParse(request.body || {})
  if (!parsed.success) {
    return response.status(400).json({ error: { message: 'Invalid username or password.' } })
  }

  const username = parsed.data.username.trim().toLowerCase()
  const { password } = parsed.data

  const retryAfter = checkUsernameCooldown(username)
  if (retryAfter > 0) {
    response.setHeader('Retry-After', String(retryAfter))
    return response.status(429).json({
      error: {
        message: 'Too many sign-in attempts. Please wait a few seconds and try again.',
        retry_after_seconds: retryAfter,
      },
    })
  }

  const supabase = getSupabase()
  const escaped = username.replace(/[\\%_]/g, (ch) => `\\${ch}`)
  const { data: account, error } = await supabase
    .from('organiser_accounts')
    .select('id,community_id,username,password_hash,is_active,token_version')
    .ilike('username', escaped)
    .maybeSingle()
  if (error) throw error

  // Always run scrypt verification (using a dummy hash if account is absent) so timing does not leak usernames.
  const passwordMatches = await verifyPassword(password, account?.password_hash || null)

  if (!account || !account.is_active || !passwordMatches) {
    const cooldownSec = recordUsernameFailure(username)
    if (cooldownSec > 0) {
      response.setHeader('Retry-After', String(cooldownSec))
    }
    return response.status(401).json({ error: { message: 'Invalid username or password.' } })
  }

  clearUsernameFailures(username)

  const now = new Date().toISOString()
  await supabase
    .from('organiser_accounts')
    .update({ last_login_at: now, updated_at: now })
    .eq('id', account.id)

  const token = signOrganiserToken(account, secret)
  setOrganiserSessionCookie(response, token)

  return response.json({
    data: {
      id: account.id,
      username: account.username,
      community_id: account.community_id,
    },
  })
}))

organiserRouter.post('/logout', (_request, response) => {
  clearOrganiserSessionCookie(response)
  return response.json({ data: { logged_out: true } })
})

organiserRouter.get('/me', asyncHandler(requireOrganiser), asyncHandler(async (request, response) => {
  const { data: community, error } = await getSupabase()
    .from('communities')
    .select('id,name,slug,logo_url')
    .eq('id', request.organiser.community_id)
    .maybeSingle()
  if (error) throw error

  return response.json({
    data: {
      id: request.organiser.id,
      username: request.organiser.username,
      community_id: request.organiser.community_id,
      community_name: community?.name || null,
      community_slug: community?.slug || null,
      community_logo_url: community?.logo_url || null,
    },
  })
}))

organiserRouter.use(['/dashboard', '/venues', '/events', '/sponsors', '/me'], (request, response, next) => {
  if (request.method === 'GET' || request.method === 'HEAD') return next()
  return response.status(405).json({ error: { message: 'Organiser routes are read-only.' } })
})

organiserRouter.get('/dashboard', asyncHandler(requireOrganiser), asyncHandler(async (request, response) => {
  const data = await getOrganiserDashboard(getSupabase(), request.organiser.community_id)
  return response.json({ data })
}))

organiserRouter.get('/venues', asyncHandler(requireOrganiser), asyncHandler(async (request, response) => {
  const parsed = parseVenueListQuery({
    ...request.query,
    page: request.query.page ?? '1',
    page_size: request.query.page_size ?? '20',
  })
  if (parsed.error) {
    return response.status(400).json({ error: { message: parsed.error } })
  }
  const result = await listVenuesWithStats(getSupabase(), parsed)
  return response.json({
    data: (result.data || []).map(serializeOrganiserVenue),
    pagination: result.pagination,
  })
}))

organiserRouter.get('/events', asyncHandler(requireOrganiser), asyncHandler(async (request, response) => {
  const data = await listOrganiserUpcomingEvents(getSupabase(), request.organiser.community_id)
  return response.json({ data })
}))

organiserRouter.get('/sponsors', asyncHandler(requireOrganiser), asyncHandler(async (request, response) => {
  const search = typeof request.query.search === 'string' ? request.query.search.trim().slice(0, 200) : ''
  const industry = typeof request.query.industry === 'string' ? request.query.industry.trim().slice(0, 120) : ''
  const result = await getCommunityPastSponsors(getSupabase(), request.organiser.community_id, { search, industry })
  return response.json(result)
}))
