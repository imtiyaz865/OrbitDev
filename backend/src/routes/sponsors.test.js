import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createServer as createHttpServer } from 'node:http'
import { once } from 'node:events'
import { after, before, test } from 'node:test'
import sharp from 'sharp'
import { createApp } from '../app.js'

let server
let supabaseServer
let baseUrl
let supabaseUrl

const ownerUser = { id: 'owner-user', email: 'owner@example.com' }
const nonOwnerUser = { id: 'other-user', email: 'other@example.com' }

const sponsors = new Map()
const sponsorships = new Map()
const uploadedObjects = new Map()

const communityId = '11111111-1111-4111-8111-111111111111'
const venueId = '22222222-2222-4222-8222-222222222222'
const eventId = '33333333-3333-4333-8333-333333333333'

const communities = new Map([
  [communityId, { id: communityId, name: 'React Hyderabad', slug: 'react-hyderabad' }],
])
const venues = new Map([
  [venueId, { id: venueId, name: 'T-Hub 2.0' }],
])
const events = new Map([
  [eventId, {
    id: eventId,
    name: 'React Conf Hyderabad',
    start_date: '2026-06-15',
    venue_id: venueId,
    community_id: communityId,
    status: 'published',
    registration_status: 'Closed',
    deleted_at: null,
  }],
])

function respond(response, status, value) {
  response.writeHead(status, { 'Content-Type': 'application/json' })
  response.end(JSON.stringify(value))
}

async function requestBuffer(request) {
  const chunks = []
  for await (const chunk of request) chunks.push(chunk)
  return Buffer.concat(chunks)
}

async function requestBody(request) {
  const buf = await requestBuffer(request)
  return buf.length ? JSON.parse(buf.toString()) : {}
}

function buildSummaryRow(sp) {
  const list = [...sponsorships.values()].filter((s) => s.sponsor_id === sp.id)
  const past = list.filter((s) => {
    if (!s.event_id) return !s.event_date || s.event_date < '2026-12-25'
    const ev = events.get(s.event_id)
    return ev && ev.deleted_at == null && ev.status === 'published' && ev.start_date < '2026-12-25'
  })
  const sorted = [...past].sort((a, b) => String(b.event_date || '').localeCompare(String(a.event_date || '')))
  const recent = sorted[0] || null
  const commIds = [...new Set(past.map((s) => s.community_id).filter(Boolean))]
  return {
    ...sp,
    total_events_sponsored: new Set(past.map((s) => s.event_id || `legacy:${s.id}`)).size,
    recent_event_name: recent?.event_name || null,
    recent_event_date: recent?.event_date || null,
    recent_venue_id: recent?.venue_id || null,
    recent_venue_name: recent?.venue_id ? venues.get(recent.venue_id)?.name || null : null,
    community_ids: commIds,
  }
}

before(async () => {
  supabaseServer = createHttpServer(async (request, response) => {
    const url = new URL(request.url, supabaseUrl)
    if (url.pathname === '/auth/v1/user') {
      const token = request.headers.authorization?.slice('Bearer '.length)
      if (token === 'owner-token') return respond(response, 200, { ...ownerUser, aud: 'authenticated', role: 'authenticated' })
      if (token === 'other-token') return respond(response, 200, { ...nonOwnerUser, aud: 'authenticated', role: 'authenticated' })
      return respond(response, 401, { message: 'Invalid token' })
    }
    if (url.pathname === '/rest/v1/profiles') {
      const uid = url.searchParams.get('id')?.replace(/^eq\./, '')
      return respond(response, 200, { id: uid, role: uid === ownerUser.id ? 'owner' : 'member' })
    }
    if (url.pathname === '/rest/v1/communities') {
      return respond(response, 200, [...communities.values()])
    }
    if (url.pathname === '/rest/v1/venues') {
      return respond(response, 200, [...venues.values()])
    }
    if (url.pathname === '/rest/v1/events') {
      const id = url.searchParams.get('id')?.replace(/^eq\./, '')
      const ev = events.get(id)
      return ev ? respond(response, 200, ev) : respond(response, 406, { code: 'PGRST116', message: 'Not found' })
    }
    if (url.pathname === '/rest/v1/sponsor_summary') {
      const id = url.searchParams.get('id')?.replace(/^eq\./, '')
      if (id) {
        const sp = sponsors.get(id)
        return sp ? respond(response, 200, buildSummaryRow(sp)) : respond(response, 200, null)
      }
      let rows = [...sponsors.values()].map(buildSummaryRow)
      const ind = url.searchParams.get('industry')?.replace(/^ilike\./, '').toLowerCase()
      if (ind) rows = rows.filter((r) => String(r.industry || '').toLowerCase() === ind)
      const comm = url.searchParams.get('community_id')?.replace(/^cs\.\{/, '').replace(/\}$/, '')
      if (comm) rows = rows.filter((r) => r.community_ids.includes(comm))
      return respond(response, 200, rows)
    }
    if (url.pathname === '/rest/v1/sponsors') {
      const id = url.searchParams.get('id')?.replace(/^eq\./, '')
      if (request.method === 'POST') {
        const payload = await requestBody(request)
        const dup = [...sponsors.values()].find((s) => s.name.trim().toLowerCase() === payload.name.trim().toLowerCase())
        if (dup) return respond(response, 409, { code: '23505', message: 'duplicate key value violates unique constraint "sponsors_name_lower_unique_idx"' })
        const row = { id: randomUUID(), ...payload }
        sponsors.set(row.id, row)
        return respond(response, 201, row)
      }
      if (request.method === 'PATCH') {
        const row = sponsors.get(id)
        if (!row) return respond(response, 200, null)
        Object.assign(row, await requestBody(request))
        return respond(response, 200, row)
      }
      if (request.method === 'DELETE') {
        const row = sponsors.get(id)
        if (!row) return respond(response, 200, null)
        sponsors.delete(id)
        for (const [spId, sp] of sponsorships.entries()) {
          if (sp.sponsor_id === id) sponsorships.delete(spId)
        }
        return respond(response, 200, { id })
      }
      return id ? respond(response, 200, sponsors.get(id) || null) : respond(response, 200, [...sponsors.values()])
    }
    if (url.pathname === '/rest/v1/sponsorships') {
      const id = url.searchParams.get('id')?.replace(/^eq\./, '')
      if (request.method === 'POST') {
        const payload = await requestBody(request)
        if (payload.event_id) {
          const dup = [...sponsorships.values()].find((s) => s.sponsor_id === payload.sponsor_id && s.event_id === payload.event_id)
          if (dup) return respond(response, 409, { code: '23505', message: 'duplicate key value violates unique constraint "sponsorships_sponsor_event_unique_idx"' })
        }
        const row = { id: randomUUID(), created_at: new Date().toISOString(), ...payload }
        sponsorships.set(row.id, row)
        return respond(response, 201, row)
      }
      if (request.method === 'DELETE') {
        const row = sponsorships.get(id)
        if (!row) return respond(response, 200, null)
        sponsorships.delete(id)
        return respond(response, 200, { id })
      }
      const sponsorId = url.searchParams.get('sponsor_id')?.replace(/^eq\./, '')
      const rows = [...sponsorships.values()].filter((s) => !sponsorId || s.sponsor_id === sponsorId)
      return respond(response, 200, rows)
    }
    if (url.pathname.startsWith('/storage/v1/object/sponsor-logos/')) {
      const objectPath = url.pathname.replace('/storage/v1/object/sponsor-logos/', '')
      const buf = await requestBuffer(request)
      uploadedObjects.set(objectPath, buf)
      return respond(response, 200, { Key: `sponsor-logos/${objectPath}` })
    }
    return respond(response, 404, { message: `Unhandled mock route: ${url.pathname}` })
  })

  await new Promise((resolve) => supabaseServer.listen(0, '127.0.0.1', resolve))
  supabaseUrl = `http://127.0.0.1:${supabaseServer.address().port}`
  process.env.SUPABASE_URL = supabaseUrl
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-test-key'
  process.env.OWNER_EMAIL = ownerUser.email

  server = createApp().listen(0, '127.0.0.1')
  await once(server, 'listening')
  baseUrl = `http://127.0.0.1:${server.address().port}`
})

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve))
  if (supabaseServer) await new Promise((resolve) => supabaseServer.close(resolve))
})

async function apiFetch(path, { token = 'owner-token', ...options } = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) }
  if (token) headers.Authorization = `Bearer ${token}`
  const response = await fetch(`${baseUrl}${path}`, { ...options, headers })
  const body = await response.json().catch(() => ({}))
  return { status: response.status, body }
}

test('all sponsor routes require owner authorization', async () => {
  const noAuth = await apiFetch('/api/admin/sponsors', { token: '' })
  assert.equal(noAuth.status, 401)

  const nonOwner = await apiFetch('/api/admin/sponsors', { token: 'other-token' })
  assert.equal(nonOwner.status, 403)

  const nonOwnerPost = await apiFetch('/api/admin/sponsors', {
    token: 'other-token',
    method: 'POST',
    body: JSON.stringify({ name: 'Test' }),
  })
  assert.equal(nonOwnerPost.status, 403)
})

test('logo upload rejects SVG and forged content, and resizes valid PNG to 256x256 without cropping', async () => {
  const svgAttempt = await apiFetch('/api/admin/sponsors/logo', {
    method: 'POST',
    body: JSON.stringify({
      data_url: `data:image/svg+xml;base64,${Buffer.from('<svg></svg>').toString('base64')}`,
    }),
  })
  assert.equal(svgAttempt.status, 400)

  const forgedPngAttempt = await apiFetch('/api/admin/sponsors/logo', {
    method: 'POST',
    body: JSON.stringify({
      data_url: `data:image/png;base64,${Buffer.from('<svg>not-a-png</svg>').toString('base64')}`,
    }),
  })
  assert.equal(forgedPngAttempt.status, 400)

  const widePng = await sharp({
    create: { width: 512, height: 256, channels: 4, background: { r: 30, g: 144, b: 255, alpha: 1 } },
  }).png().toBuffer()

  const validUpload = await apiFetch('/api/admin/sponsors/logo', {
    method: 'POST',
    body: JSON.stringify({
      data_url: `data:image/png;base64,${widePng.toString('base64')}`,
      name_hint: 'Acme Corp',
    }),
  })
  assert.equal(validUpload.status, 201)
  assert.match(validUpload.body.data.logo_path, /sponsor-logos\/acme-corp-/)

  const storedBuffer = [...uploadedObjects.values()][0]
  assert.ok(storedBuffer.length <= 204800)
  const meta = await sharp(storedBuffer).metadata()
  assert.equal(meta.width, 256)
  assert.equal(meta.height, 128)
})

test('sponsors CRUD validates http/https website URLs and prevents duplicate names', async () => {
  const badUrl = await apiFetch('/api/admin/sponsors', {
    method: 'POST',
    body: JSON.stringify({ name: 'Bad URL Sponsor', website: 'javascript:alert(1)' }),
  })
  assert.equal(badUrl.status, 400)

  const created = await apiFetch('/api/admin/sponsors', {
    method: 'POST',
    body: JSON.stringify({
      name: 'Postman',
      website: 'https://www.postman.com',
      industry: 'Developer Tools',
    }),
  })
  assert.equal(created.status, 201)

  const duplicate = await apiFetch('/api/admin/sponsors', {
    method: 'POST',
    body: JSON.stringify({ name: 'postman' }),
  })
  assert.equal(duplicate.status, 409)
})

test('sponsorships snapshot event_name and event_date, prevent duplicates, and support legacy events', async () => {
  const created = await apiFetch('/api/admin/sponsors', {
    method: 'POST',
    body: JSON.stringify({ name: 'Vercel', industry: 'Cloud' }),
  })
  const sponsorId = created.body.data.id

  const linked = await apiFetch(`/api/admin/sponsors/${sponsorId}/sponsorships`, {
    method: 'POST',
    body: JSON.stringify({ event_id: eventId }),
  })
  assert.equal(linked.status, 201)
  assert.equal(linked.body.data.event_name, 'React Conf Hyderabad')
  assert.equal(linked.body.data.event_date, '2026-06-15')

  const duplicateLink = await apiFetch(`/api/admin/sponsors/${sponsorId}/sponsorships`, {
    method: 'POST',
    body: JSON.stringify({ event_id: eventId }),
  })
  assert.equal(duplicateLink.status, 409)

  const legacy = await apiFetch(`/api/admin/sponsors/${sponsorId}/sponsorships`, {
    method: 'POST',
    body: JSON.stringify({
      event_id: null,
      event_name: 'React Meetup #4',
      event_date: '2025-11-10',
      venue_id: venueId,
      community_id: communityId,
    }),
  })
  assert.equal(legacy.status, 201)

  const list = await apiFetch(`/api/admin/sponsors?industry=Cloud&community_id=${communityId}`)
  assert.equal(list.status, 200)
  assert.equal(list.body.data.length, 1)
  assert.equal(list.body.data[0].total_events_sponsored, 2)

  const detail = await apiFetch(`/api/admin/sponsors/${sponsorId}`)
  assert.equal(detail.status, 200)
  assert.equal(detail.body.data.sponsorships.length, 2)

  const delSponsorship = await apiFetch(`/api/admin/sponsorships/${legacy.body.data.id}`, { method: 'DELETE' })
  assert.equal(delSponsorship.status, 200)

  const delSponsor = await apiFetch(`/api/admin/sponsors/${sponsorId}`, { method: 'DELETE' })
  assert.equal(delSponsor.status, 200)
})
