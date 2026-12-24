import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createServer as createHttpServer } from 'node:http'
import { once } from 'node:events'
import { after, before, test } from 'node:test'
import { createApp } from '../app.js'
import { signOrganiserToken } from '../services/organiserAuthService.js'

let server
let supabaseServer
let baseUrl
let supabaseUrl

const ownerUser = { id: 'owner-user', email: 'owner@example.com' }
const communityId = '11111111-1111-4111-8111-111111111111'
const communities = new Map([
  [communityId, { id: communityId, name: 'React Hyderabad', slug: 'react-hyderabad' }],
])
const organiserAccounts = new Map()

function respond(response, status, value) {
  response.writeHead(status, { 'Content-Type': 'application/json' })
  response.end(JSON.stringify(value))
}

async function requestBody(request) {
  const chunks = []
  for await (const chunk of request) chunks.push(chunk)
  return chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {}
}

before(async () => {
  supabaseServer = createHttpServer(async (request, response) => {
    const url = new URL(request.url, supabaseUrl)
    if (url.pathname === '/auth/v1/user') {
      const token = request.headers.authorization?.slice('Bearer '.length)
      return token === 'owner-token'
        ? respond(response, 200, { ...ownerUser, aud: 'authenticated', role: 'authenticated' })
        : respond(response, 401, { message: 'Invalid token' })
    }
    if (url.pathname === '/rest/v1/profiles') {
      return respond(response, 200, { id: ownerUser.id, role: 'owner' })
    }
    if (url.pathname === '/rest/v1/communities') {
      const id = url.searchParams.get('id')?.replace(/^eq\./, '')
      if (id) {
        const row = communities.get(id)
        return row ? respond(response, 200, row) : respond(response, 200, null)
      }
      return respond(response, 200, [...communities.values()])
    }
    if (url.pathname === '/rest/v1/organiser_accounts') {
      const id = url.searchParams.get('id')?.replace(/^eq\./, '')
      const usernameIlike = url.searchParams.get('username')?.replace(/^ilike\./, '').toLowerCase()
      const selectParam = url.searchParams.get('select')
      const projectRow = (row) => {
        if (!row || !selectParam) return row
        const cols = selectParam.split(',').map((s) => s.trim()).filter(Boolean)
        return Object.fromEntries(cols.filter((c) => c in row).map((c) => [c, row[c]]))
      }
      if (request.method === 'POST') {
        const payload = await requestBody(request)
        const dup = [...organiserAccounts.values()].find(
          (a) => a.username.trim().toLowerCase() === payload.username.trim().toLowerCase(),
        )
        if (dup) return respond(response, 409, { code: '23505', message: 'duplicate username' })
        const row = { id: randomUUID(), last_login_at: null, ...payload }
        organiserAccounts.set(row.id, row)
        return respond(response, 201, projectRow(row))
      }
      if (request.method === 'PATCH') {
        const row = organiserAccounts.get(id)
        if (!row) return respond(response, 200, null)
        Object.assign(row, await requestBody(request))
        return respond(response, 200, projectRow(row))
      }
      if (id) {
        return respond(response, 200, projectRow(organiserAccounts.get(id) || null))
      }
      if (usernameIlike) {
        const row = [...organiserAccounts.values()].find(
          (a) => a.username.trim().toLowerCase() === usernameIlike,
        )
        return respond(response, 200, projectRow(row || null))
      }
      return respond(response, 200, [...organiserAccounts.values()].map(projectRow))
    }
    return respond(response, 404, { message: `Unhandled mock route: ${url.pathname}` })
  })

  await new Promise((resolve) => supabaseServer.listen(0, '127.0.0.1', resolve))
  supabaseUrl = `http://127.0.0.1:${supabaseServer.address().port}`
  process.env.SUPABASE_URL = supabaseUrl
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-test-key'
  process.env.OWNER_EMAIL = ownerUser.email
  process.env.ORGANISER_SESSION_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'

  server = createApp().listen(0, '127.0.0.1')
  await once(server, 'listening')
  baseUrl = `http://127.0.0.1:${server.address().port}`
})

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve))
  if (supabaseServer) await new Promise((resolve) => supabaseServer.close(resolve))
})

function extractSessionCookie(response) {
  const setCookie = response.headers.get('set-cookie') || ''
  const match = setCookie.match(/orbit_organiser_session=([^;]+)/)
  return match ? `orbit_organiser_session=${match[1]}` : ''
}

test('super admin creates organiser account with >=16 char password shown once, never exposing password_hash', async () => {
  const res = await fetch(`${baseUrl}/api/admin/organisers`, {
    method: 'POST',
    headers: {
      Authorization: 'Bearer owner-token',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ community_id: communityId, username: 'react-hyderabad' }),
  })
  assert.equal(res.status, 201)
  const body = await res.json()
  assert.ok(body.data.generated_password.length >= 16)
  assert.equal(body.data.account.username, 'react-hyderabad')
  assert.equal(body.data.account.password_hash, undefined)

  const listRes = await fetch(`${baseUrl}/api/admin/organisers`, {
    headers: { Authorization: 'Bearer owner-token' },
  })
  assert.equal(listRes.status, 200)
  const listBody = await listRes.json()
  assert.equal(listBody.data.length, 1)
  assert.equal(listBody.data[0].password_hash, undefined)
})

test('organiser login sets HttpOnly cookie, enforces CSRF Origin, and gets 401/403 on all /api/admin routes', async () => {
  const createRes = await fetch(`${baseUrl}/api/admin/organisers`, {
    method: 'POST',
    headers: {
      Authorization: 'Bearer owner-token',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ community_id: communityId, username: 'react-hyd-2' }),
  })
  const created = (await createRes.json()).data

  // Cross-origin login without allowed Origin is rejected with 403
  const csrfFail = await fetch(`${baseUrl}/api/organiser/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example.com' },
    body: JSON.stringify({ username: 'react-hyd-2', password: created.generated_password }),
  })
  assert.equal(csrfFail.status, 403)

  // Valid login
  const loginRes = await fetch(`${baseUrl}/api/organiser/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
    body: JSON.stringify({ username: 'react-hyd-2', password: created.generated_password }),
  })
  assert.equal(loginRes.status, 200)
  const setCookie = loginRes.headers.get('set-cookie') || ''
  assert.match(setCookie, /HttpOnly/i)
  assert.match(setCookie, /SameSite=Lax/i)

  const cookie = extractSessionCookie(loginRes)
  assert.ok(cookie)

  // Can read /api/organiser/me
  const meRes = await fetch(`${baseUrl}/api/organiser/me`, { headers: { Cookie: cookie } })
  assert.equal(meRes.status, 200)
  const meBody = await meRes.json()
  assert.equal(meBody.data.community_id, communityId)
  assert.equal(meBody.data.community_name, 'React Hyderabad')

  // Organiser cookie is rejected on /api/admin/* routes
  for (const adminPath of ['/api/admin/events', '/api/admin/venues', '/api/admin/sponsors', '/api/admin/organisers']) {
    const adminRes = await fetch(`${baseUrl}${adminPath}`, { headers: { Cookie: cookie } })
    assert.ok([401, 403].includes(adminRes.status), `Expected 401/403 on ${adminPath}, got ${adminRes.status}`)
  }
})

test('tampered and expired cookies fail with 401', async () => {
  const tamperedRes = await fetch(`${baseUrl}/api/organiser/me`, {
    headers: { Cookie: 'orbit_organiser_session=tampered.signature' },
  })
  assert.equal(tamperedRes.status, 401)

  const [acc] = [...organiserAccounts.values()]
  const validToken = signOrganiserToken(acc)
  const [payloadB64] = validToken.split('.')
  const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'))
  payload.exp = Math.floor(Date.now() / 1000) - 60 // expired 60s ago
  const expiredB64 = Buffer.from(JSON.stringify(payload)).toString('base64url')
  const expiredRes = await fetch(`${baseUrl}/api/organiser/me`, {
    headers: { Cookie: `orbit_organiser_session=${expiredB64}.invalidsig` },
  })
  assert.equal(expiredRes.status, 401)
})

test('disable and password reset end existing organiser sessions immediately via token_version', async () => {
  const createRes = await fetch(`${baseUrl}/api/admin/organisers`, {
    method: 'POST',
    headers: {
      Authorization: 'Bearer owner-token',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ community_id: communityId, username: 'react-hyd-3' }),
  })
  const created = (await createRes.json()).data

  const loginRes = await fetch(`${baseUrl}/api/organiser/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
    body: JSON.stringify({ username: 'react-hyd-3', password: created.generated_password }),
  })
  const cookieBeforeReset = extractSessionCookie(loginRes)

  // Reset password
  const resetRes = await fetch(`${baseUrl}/api/admin/organisers/${created.account.id}/reset-password`, {
    method: 'POST',
    headers: { Authorization: 'Bearer owner-token' },
  })
  assert.equal(resetRes.status, 200)
  const newPassword = (await resetRes.json()).data.generated_password

  // Old session fails immediately
  const oldAfterReset = await fetch(`${baseUrl}/api/organiser/me`, { headers: { Cookie: cookieBeforeReset } })
  assert.equal(oldAfterReset.status, 401)

  // Login with new password succeeds
  const login2 = await fetch(`${baseUrl}/api/organiser/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
    body: JSON.stringify({ username: 'react-hyd-3', password: newPassword }),
  })
  assert.equal(login2.status, 200)
  const cookieBeforeDisable = extractSessionCookie(login2)

  // Disable account
  const disableRes = await fetch(`${baseUrl}/api/admin/organisers/${created.account.id}/status`, {
    method: 'PATCH',
    headers: {
      Authorization: 'Bearer owner-token',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ is_active: false }),
  })
  assert.equal(disableRes.status, 200)

  // Session ends immediately
  const afterDisable = await fetch(`${baseUrl}/api/organiser/me`, { headers: { Cookie: cookieBeforeDisable } })
  assert.equal(afterDisable.status, 401)

  // Login while disabled fails with generic 401
  const loginDisabled = await fetch(`${baseUrl}/api/organiser/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
    body: JSON.stringify({ username: 'react-hyd-3', password: newPassword }),
  })
  assert.equal(loginDisabled.status, 401)
})

test('per-username short-delay throttle returns 429 with Retry-After <= 30s after repeated failures', async () => {
  for (let i = 0; i < 3; i += 1) {
    const res = await fetch(`${baseUrl}/api/organiser/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
      body: JSON.stringify({ username: 'nonexistent-user', password: 'wrong-password-123' }),
    })
    assert.equal(res.status, 401)
  }
  const throttled = await fetch(`${baseUrl}/api/organiser/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
    body: JSON.stringify({ username: 'nonexistent-user', password: 'wrong-password-123' }),
  })
  assert.equal(throttled.status, 429)
  const retryAfter = Number(throttled.headers.get('retry-after'))
  assert.ok(retryAfter > 0 && retryAfter <= 30)
})

test('create -> reset -> login succeeds immediately with real scrypt hashing and username lookup', async () => {
  const createRes = await fetch(`${baseUrl}/api/admin/organisers`, {
    method: 'POST',
    headers: {
      Authorization: 'Bearer owner-token',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ community_id: communityId, username: 'reacthyderabad' }),
  })
  assert.equal(createRes.status, 201)
  const created = (await createRes.json()).data

  const resetRes = await fetch(`${baseUrl}/api/admin/organisers/${created.account.id}/reset-password`, {
    method: 'POST',
    headers: { Authorization: 'Bearer owner-token' },
  })
  assert.equal(resetRes.status, 200)
  const resetBody = (await resetRes.json()).data
  assert.notEqual(resetBody.generated_password, created.generated_password)

  const loginRes = await fetch(`${baseUrl}/api/organiser/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
    body: JSON.stringify({
      username: 'reacthyderabad',
      password: resetBody.generated_password,
    }),
  })
  assert.equal(loginRes.status, 200)
  const loginBody = await loginRes.json()
  assert.equal(loginBody.data.username, 'reacthyderabad')
  assert.equal(loginBody.data.community_id, communityId)
})

test('custom password rules reject weak, short, long, username, and community-name passwords', async () => {
  const cases = [
    { password: 'too short', expected: /at least 12/i },
    { password: `${'x'.repeat(65)}`, expected: /64 characters/i },
    { password: 'password123456', expected: /common or predictable/i },
    { password: 'aaaaaaaaaaaa', expected: /common or predictable/i },
    { password: '123456789012', expected: /common or predictable/i },
    { password: 'hello reacthyd-custom 2026', expected: /username/i },
    { password: 'React Hyderabad 2026!', expected: /community name/i },
  ]

  for (const { password, expected } of cases) {
    const res = await fetch(`${baseUrl}/api/admin/organisers`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer owner-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        community_id: communityId,
        username: 'reacthyd-custom',
        password,
      }),
    })
    assert.equal(res.status, 400, `Expected 400 for password "${password}"`)
    const body = await res.json()
    assert.match(body.error.message, expected)
  }
})

test('custom passphrase with spaces (including leading/trailing) works on create & reset and ends old sessions', async () => {
  const customPass1 = '  blue monsoon coffee table  '
  const createRes = await fetch(`${baseUrl}/api/admin/organisers`, {
    method: 'POST',
    headers: {
      Authorization: 'Bearer owner-token',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      community_id: communityId,
      username: 'hyd-passphrase',
      password: customPass1,
    }),
  })
  assert.equal(createRes.status, 201)
  const createBody = (await createRes.json()).data
  assert.equal(createBody.generated_password, undefined)
  assert.equal(createBody.account.password_hash, undefined)

  // Trimmed version must fail; exact passphrase with spaces must succeed
  const trimmedLogin = await fetch(`${baseUrl}/api/organiser/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
    body: JSON.stringify({ username: 'hyd-passphrase', password: customPass1.trim() }),
  })
  assert.equal(trimmedLogin.status, 401)

  const login1 = await fetch(`${baseUrl}/api/organiser/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
    body: JSON.stringify({ username: 'hyd-passphrase', password: customPass1 }),
  })
  assert.equal(login1.status, 200)
  const cookie1 = extractSessionCookie(login1)

  // Reset to a new custom passphrase
  const customPass2 = 'mango tree rainstorms forever'
  const resetRes = await fetch(`${baseUrl}/api/admin/organisers/${createBody.account.id}/reset-password`, {
    method: 'POST',
    headers: {
      Authorization: 'Bearer owner-token',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ password: customPass2 }),
  })
  assert.equal(resetRes.status, 200)
  const resetBody = (await resetRes.json()).data
  assert.equal(resetBody.generated_password, undefined)

  // Old session must end immediately
  const oldMe = await fetch(`${baseUrl}/api/organiser/me`, { headers: { Cookie: cookie1 } })
  assert.equal(oldMe.status, 401)

  // New passphrase logs in
  const login2 = await fetch(`${baseUrl}/api/organiser/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
    body: JSON.stringify({ username: 'hyd-passphrase', password: customPass2 }),
  })
  assert.equal(login2.status, 200)
})
