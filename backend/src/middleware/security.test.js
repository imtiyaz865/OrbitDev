import assert from 'node:assert/strict'
import { createServer as createHttpServer } from 'node:http'
import { once } from 'node:events'
import { after, before, test } from 'node:test'
import { createApp } from '../app.js'
import { invalidatePublicCache } from '../services/publicCache.js'
import { resetSecurityState } from './security.js'

let appServer
let supabaseServer
let baseUrl
let supabaseUrl
let supabaseCommunityHits = 0
let supabaseEventHits = 0
let lastEventLimitParam = null

const ownerAccount = {
  id: 'owner-user-1',
  email: 'owner@example.com',
  password: 'correct-owner-password',
}

const sampleCommunities = [
  { id: 'c-1', name: 'HydPy', slug: 'hydpy', website: 'https://hydpy.org', logo_url: null },
]

const sampleEvents = [
  {
    id: 'e-1',
    slug: 'hydpy-dec-2026',
    name: 'HydPy December 2026',
    description: 'Monthly Python meetup.',
    event_type: 'Meetup',
    start_at: '2026-12-19T04:30:00.000Z',
    end_at: '2026-12-19T07:00:00.000Z',
    start_date: '2026-12-19',
    start_time: '10:00:00',
    end_time: '12:30:00',
    timezone: 'Asia/Kolkata',
    attendance_mode: 'offline',
    venue_name: 'T-Hub',
    address: 'Raidurg, Hyderabad',
    city: 'Hyderabad',
    organizer_name: 'HydPy',
    organizer_logo_url: null,
    community_id: 'c-1',
    banner_url: null,
    registration_status: 'open',
    status: 'published',
    deleted_at: null,
    // Internal / sensitive fields that must never leak on public endpoints:
    needs_review: true,
    review_reason: 'Internal moderator flag',
    suggested_status: 'cancelled',
    refresh_fail_count: 2,
    manually_edited_fields: ['venue_name'],
    auto_update_enabled: false,
    admin_notes: 'Internal note',
    contact_email: 'private@example.com',
    speakers: [{ name: 'Speaker A', email: 'speaker-secret@example.com' }],
  },
]

function respond(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json' })
  response.end(JSON.stringify(body))
}

async function readBody(request) {
  const chunks = []
  for await (const chunk of request) chunks.push(chunk)
  return chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}
}

before(async () => {
  supabaseServer = createHttpServer(async (request, response) => {
    const url = new URL(request.url, 'http://127.0.0.1')
    if (url.pathname === '/auth/v1/token') {
      const body = await readBody(request)
      if (body.email === ownerAccount.email && body.password === ownerAccount.password) {
        return respond(response, 200, {
          access_token: 'mock-owner-access-token',
          refresh_token: 'mock-owner-refresh-token',
          expires_in: 3600,
          token_type: 'bearer',
          user: { id: ownerAccount.id, email: ownerAccount.email },
        })
      }
      if (body.email === 'member@example.com' && body.password === 'member-password') {
        return respond(response, 200, {
          access_token: 'mock-member-token',
          refresh_token: 'mock-member-refresh',
          expires_in: 3600,
          token_type: 'bearer',
          user: { id: 'member-1', email: 'member@example.com' },
        })
      }
      return respond(response, 400, { error: 'invalid_grant', error_description: 'Invalid login credentials' })
    }
    if (url.pathname === '/rest/v1/profiles') {
      const userId = url.searchParams.get('id')?.replace(/^eq\./, '')
      if (userId === ownerAccount.id) return respond(response, 200, { role: 'owner' })
      return respond(response, 200, { role: 'viewer' })
    }
    if (url.pathname === '/rest/v1/communities') {
      supabaseCommunityHits += 1
      const slug = url.searchParams.get('slug')?.replace(/^eq\./, '')
      const rows = slug ? sampleCommunities.filter((item) => item.slug === slug) : sampleCommunities
      if (request.headers.accept?.includes('vnd.pgrst.object+json')) {
        return rows[0] ? respond(response, 200, rows[0]) : respond(response, 406, { code: 'PGRST116' })
      }
      return respond(response, 200, rows)
    }
    if (url.pathname === '/rest/v1/events') {
      supabaseEventHits += 1
      lastEventLimitParam = url.searchParams.get('limit') || null
      const slug = url.searchParams.get('slug')?.replace(/^eq\./, '')
      const rows = slug ? sampleEvents.filter((item) => item.slug === slug) : sampleEvents
      if (request.headers.accept?.includes('vnd.pgrst.object+json')) {
        return rows[0] ? respond(response, 200, rows[0]) : respond(response, 406, { code: 'PGRST116' })
      }
      return respond(response, 200, rows)
    }
    return respond(response, 404, { message: 'Not found' })
  })

  supabaseServer.listen(0, '127.0.0.1')
  await once(supabaseServer, 'listening')
  supabaseUrl = `http://127.0.0.1:${supabaseServer.address().port}`

  process.env.SUPABASE_URL = supabaseUrl
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-key'
  process.env.OWNER_EMAIL = ownerAccount.email
  process.env.ALLOWED_ORIGINS = 'https://theorbit.in,http://localhost:5173'

  resetSecurityState()
  invalidatePublicCache()

  appServer = createApp().listen(0, '127.0.0.1')
  await once(appServer, 'listening')
  baseUrl = `http://127.0.0.1:${appServer.address().port}`
})

after(async () => {
  await Promise.all([appServer, supabaseServer].map((srv) => new Promise((resolve) => srv.close(resolve))))
})

test('CORS uses ALLOWED_ORIGINS allowlist and rejects unknown origins', async () => {
  const allowed = await fetch(`${baseUrl}/api/health`, {
    headers: { Origin: 'https://theorbit.in', 'X-Forwarded-For': '198.51.100.100' },
  })
  assert.equal(allowed.status, 200)
  assert.equal(allowed.headers.get('access-control-allow-origin'), 'https://theorbit.in')

  const rejected = await fetch(`${baseUrl}/api/health`, {
    headers: { Origin: 'https://attacker.example', 'X-Forwarded-For': '198.51.100.100' },
  })
  assert.equal(rejected.status, 403)
  assert.equal((await rejected.json()).error.message, 'Origin is not allowed by CORS')
})

test('hardening sets helmet headers, disables x-powered-by, enforces 100kb JSON limit, and sanitizes public responses & queries', async () => {
  invalidatePublicCache()
  lastEventLimitParam = null

  const detailRes = await fetch(`${baseUrl}/api/events/hydpy-dec-2026`, {
    headers: { 'X-Forwarded-For': '198.51.100.101' },
  })
  assert.equal(detailRes.status, 200)
  assert.equal(detailRes.headers.get('x-powered-by'), null)
  assert.equal(detailRes.headers.get('x-frame-options'), 'DENY')
  assert.equal(detailRes.headers.get('x-content-type-options'), 'nosniff')
  assert.equal(detailRes.headers.get('cache-control'), 'public, max-age=60, s-maxage=60, stale-while-revalidate=300')
  assert.ok(detailRes.headers.get('etag'))

  const detailBody = (await detailRes.json()).data
  assert.equal(detailBody.needs_review, undefined)
  assert.equal(detailBody.review_reason, undefined)
  assert.equal(detailBody.suggested_status, undefined)
  assert.equal(detailBody.refresh_fail_count, undefined)
  assert.equal(detailBody.manually_edited_fields, undefined)
  assert.equal(detailBody.auto_update_enabled, undefined)
  assert.equal(detailBody.admin_notes, undefined)
  assert.equal(detailBody.contact_email, undefined)
  assert.equal(detailBody.speakers?.[0]?.email, undefined)
  assert.equal(detailBody.speakers?.[0]?.name, 'Speaker A')

  // ETag 304 Not Modified support (override undici fetch's default cache-control: no-cache)
  const notModified = await fetch(`${baseUrl}/api/events/hydpy-dec-2026`, {
    headers: {
      'X-Forwarded-For': '198.51.100.101',
      'If-None-Match': detailRes.headers.get('etag'),
      'Cache-Control': 'max-age=0',
    },
  })
  assert.equal(notModified.status, 304)

  // Oversized > 100kb JSON body must be rejected with 413
  const bigRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '198.51.100.101' },
    body: JSON.stringify({ email: 'a@b.com', password: 'x'.repeat(120 * 1024) }),
  })
  assert.equal(bigRes.status, 413)

  // Excessive limit=100000 and bad slug must be clamped / rejected safely
  await fetch(`${baseUrl}/api/events/weekends?start=2026-12-19&end=2026-12-20&limit=100000&page=999999`, {
    headers: { 'X-Forwarded-For': '198.51.100.101' },
  })
  assert.ok(Number(lastEventLimitParam) <= 100)

  const badLimit = await fetch(`${baseUrl}/api/events/weekends?start=2026-12-19&end=2026-12-20&limit=-5`, {
    headers: { 'X-Forwarded-For': '198.51.100.101' },
  })
  assert.equal(badLimit.status, 400)

  const badSlug = await fetch(`${baseUrl}/api/events/bad slug!!`, {
    headers: { 'X-Forwarded-For': '198.51.100.101' },
  })
  assert.equal(badSlug.status, 400)
})

test('public in-memory cache serves repeated GET /api/communities/:slug and /api/communities without extra Supabase hits', async () => {
  invalidatePublicCache()
  supabaseCommunityHits = 0
  supabaseEventHits = 0

  const first = await fetch(`${baseUrl}/api/communities/hydpy`, {
    headers: { 'X-Forwarded-For': '198.51.100.102' },
  })
  assert.equal(first.status, 200)
  assert.equal(first.headers.get('cache-control'), 'public, max-age=60, stale-while-revalidate=300')
  assert.ok(first.headers.get('etag'))
  assert.equal(supabaseCommunityHits, 1)
  assert.equal(supabaseEventHits, 1)

  const second = await fetch(`${baseUrl}/api/communities/hydpy`, {
    headers: { 'X-Forwarded-For': '198.51.100.102' },
  })
  assert.equal(second.status, 200)
  assert.equal(supabaseCommunityHits, 1)
  assert.equal(supabaseEventHits, 1)
})

test('rate limiting enforces 100/min public, 30/min heavy, 60/min admin, and isolates client IPs via trust proxy', async () => {
  // Public read: 100 allowed for IP A, 101st returns 429 with Retry-After, IP B stays unaffected.
  for (let i = 0; i < 100; i += 1) {
    const res = await fetch(`${baseUrl}/api/communities`, {
      headers: { 'X-Forwarded-For': '198.51.100.110' },
    })
    assert.equal(res.status, 200)
  }
  const blockedPublic = await fetch(`${baseUrl}/api/communities`, {
    headers: { 'X-Forwarded-For': '198.51.100.110' },
  })
  assert.equal(blockedPublic.status, 429)
  assert.ok(Number(blockedPublic.headers.get('retry-after')) >= 1)
  assert.equal((await blockedPublic.json()).error.code, 'rate_limited')

  const differentIp = await fetch(`${baseUrl}/api/communities`, {
    headers: { 'X-Forwarded-For': '198.51.100.111' },
  })
  assert.equal(differentIp.status, 200)

  // Search / heavy limit: 30 allowed on /api/communities/:slug, 31st blocked with 429.
  for (let i = 0; i < 30; i += 1) {
    const res = await fetch(`${baseUrl}/api/communities/hydpy`, {
      headers: { 'X-Forwarded-For': '198.51.100.112' },
    })
    assert.equal(res.status, 200)
  }
  const blockedHeavy = await fetch(`${baseUrl}/api/communities/hydpy`, {
    headers: { 'X-Forwarded-For': '198.51.100.112' },
  })
  assert.equal(blockedHeavy.status, 429)

  // Admin API limit: 60 allowed per minute per IP (all 60 require auth -> 401), 61st returns 429.
  for (let i = 0; i < 60; i += 1) {
    const res = await fetch(`${baseUrl}/api/admin/dashboard`, {
      headers: { 'X-Forwarded-For': '198.51.100.113' },
    })
    assert.equal(res.status, 401)
  }
  const blockedAdmin = await fetch(`${baseUrl}/api/admin/dashboard`, {
    headers: { 'X-Forwarded-For': '198.51.100.113' },
  })
  assert.equal(blockedAdmin.status, 429)
  assert.ok(Number(blockedAdmin.headers.get('retry-after')) >= 1)
})

test('admin login enforces 5/15m IP rate limit, per-account lockout, and owner role check', async () => {
  resetSecurityState()

  // 1. Per-account lockout across different IPs after 5 failed attempts on owner@example.com
  for (let i = 1; i <= 5; i += 1) {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': `198.51.100.${120 + i}`,
      },
      body: JSON.stringify({ email: ownerAccount.email, password: 'wrong-password' }),
    })
    assert.equal(res.status, i < 5 ? 401 : 429)
  }

  // Even a correct password from a brand new IP is blocked while account is locked
  const lockedAttempt = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '198.51.100.140' },
    body: JSON.stringify({ email: ownerAccount.email, password: ownerAccount.password }),
  })
  assert.equal(lockedAttempt.status, 429)
  assert.ok(Number(lockedAttempt.headers.get('retry-after')) >= 1)
  assert.equal((await lockedAttempt.json()).error.code, 'account_locked')

  // 2. Per-IP limit of 5 attempts per 15 min on different accounts
  resetSecurityState()
  for (let i = 0; i < 5; i += 1) {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '198.51.100.150' },
      body: JSON.stringify({ email: `other-${i}@example.com`, password: 'bad' }),
    })
    assert.equal(res.status, 401)
  }
  const ipLimited = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '198.51.100.150' },
    body: JSON.stringify({ email: 'sixth@example.com', password: 'bad' }),
  })
  assert.equal(ipLimited.status, 429)
  assert.ok(Number(ipLimited.headers.get('retry-after')) >= 1)

  // 3. Valid non-owner account gets 403; valid owner gets session tokens
  const nonOwner = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '198.51.100.151' },
    body: JSON.stringify({ email: 'member@example.com', password: 'member-password' }),
  })
  assert.equal(nonOwner.status, 403)

  const validOwner = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '198.51.100.152' },
    body: JSON.stringify({ email: ownerAccount.email, password: ownerAccount.password }),
  })
  assert.equal(validOwner.status, 200)
  const loginBody = (await validOwner.json()).data
  assert.equal(loginBody.session.access_token, 'mock-owner-access-token')
  assert.equal(loginBody.user.email, ownerAccount.email)
})
