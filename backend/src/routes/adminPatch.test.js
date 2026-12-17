import assert from 'node:assert/strict'
import { createServer as createHttpServer } from 'node:http'
import { once } from 'node:events'
import { after, before, test } from 'node:test'
import { createApp } from '../app.js'

let server
let supabaseServer
let baseUrl
let supabaseUrl
let missingImageColumns = false
let missingRefreshColumns = false
let failNextCommunitySync = false

const IMAGE_COLS = new Set([
  'image_url_400',
  'image_url_800',
  'image_url_1200',
  'image_blur',
  'image_color',
  'image_width',
  'image_height',
])
const REFRESH_COLS = new Set([
  'last_checked_at',
  'last_changed_at',
  'refresh_fail_count',
  'needs_review',
  'manually_edited_fields',
  'auto_update_enabled',
  'suggested_status',
  'review_reason',
])

const ownerUser = { id: 'owner-user', email: 'owner@example.com' }
const events = new Map()
const communities = new Map([
  ['22222222-2222-4222-8222-222222222222', { id: '22222222-2222-4222-8222-222222222222', name: 'The Orbit', slug: 'the-orbit' }],
])
const eventCommunities = new Set()

function respond(response, status, value) {
  response.writeHead(status, { 'Content-Type': 'application/json' })
  response.end(JSON.stringify(value))
}

async function requestBody(request) {
  const chunks = []
  for await (const chunk of request) chunks.push(chunk)
  return chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {}
}

function checkMissingColumns(payload) {
  if (missingImageColumns) {
    for (const col of IMAGE_COLS) {
      if (Object.hasOwn(payload, col)) {
        return {
          code: 'PGRST204',
          details: null,
          hint: null,
          message: `Could not find the '${col}' column of 'events' in the schema cache`,
        }
      }
    }
  }
  if (missingRefreshColumns) {
    for (const col of REFRESH_COLS) {
      if (Object.hasOwn(payload, col)) {
        return {
          code: 'PGRST204',
          details: null,
          hint: null,
          message: `Could not find the '${col}' column of 'events' in the schema cache`,
        }
      }
    }
  }
  return null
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
      return respond(response, 200, [...communities.values()])
    }
    if (url.pathname === '/rest/v1/event_communities') {
      if (failNextCommunitySync) {
        failNextCommunitySync = false
        return respond(response, 500, {
          code: 'XX000',
          details: 'internal secret db detail',
          hint: 'check triggers',
          message: 'Unexpected database failure in event_communities',
        })
      }
      const eventId = url.searchParams.get('event_id')?.replace(/^eq\./, '')
      if (request.method === 'DELETE') {
        for (const key of [...eventCommunities]) {
          if (key.startsWith(`${eventId}:`)) eventCommunities.delete(key)
        }
        return respond(response, 200, [])
      }
      if (request.method === 'POST') {
        const payload = await requestBody(request)
        eventCommunities.add(`${payload.event_id}:${payload.community_id}`)
        return respond(response, 201, payload)
      }
      return respond(response, 200, [])
    }
    if (url.pathname.startsWith('/rest/v1/rpc/')) {
      const payload = await requestBody(request)
      const rpc = url.pathname.split('/').pop()
      const ev = events.get(payload.p_event_id)
      if (rpc === 'soft_delete_event') {
        if (!ev || ev.deleted_at) return respond(response, 200, [])
        ev.deleted_at = payload.p_now
        return respond(response, 200, [ev])
      }
      if (rpc === 'restore_event') {
        if (!ev?.deleted_at) return respond(response, 200, [])
        ev.deleted_at = null
        return respond(response, 200, [ev])
      }
      return respond(response, 404, { message: 'Unknown RPC' })
    }
    if (url.pathname !== '/rest/v1/events') return respond(response, 404, { message: 'Not found' })

    if (request.method === 'POST') {
      const payload = await requestBody(request)
      const missingErr = checkMissingColumns(payload)
      if (missingErr) return respond(response, 400, missingErr)
      const created = { ...payload, id: '33333333-3333-4333-8333-333333333333', deleted_at: null }
      events.set(created.id, created)
      return respond(response, 201, created)
    }

    const id = url.searchParams.get('id')?.replace(/^eq\./, '')
    if (request.method === 'PATCH') {
      const payload = await requestBody(request)
      const missingErr = checkMissingColumns(payload)
      if (missingErr) return respond(response, 400, missingErr)
      const ev = events.get(id)
      if (!ev) return respond(response, 404, { code: 'PGRST116', message: 'Not found' })
      Object.assign(ev, payload)
      return respond(response, 200, ev)
    }

    let rows = [...events.values()].filter((ev) => ev.deleted_at == null)
    if (id?.startsWith('neq.')) rows = rows.filter((ev) => ev.id !== id.slice(4))
    else if (id) rows = rows.filter((ev) => ev.id === id)
    if (request.headers.accept?.includes('vnd.pgrst.object+json')) {
      return rows[0]
        ? respond(response, 200, rows[0])
        : respond(response, 406, { code: 'PGRST116', message: 'Not found' })
    }
    return respond(response, 200, rows)
  })
  supabaseServer.listen(0, '127.0.0.1')
  await once(supabaseServer, 'listening')
  supabaseUrl = `http://127.0.0.1:${supabaseServer.address().port}`

  process.env.SUPABASE_URL = supabaseUrl
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key'
  process.env.OWNER_EMAIL = ownerUser.email

  server = createApp().listen(0, '127.0.0.1')
  await once(server, 'listening')
  baseUrl = `http://127.0.0.1:${server.address().port}`
})

after(async () => {
  await Promise.all([
    new Promise((resolve) => server.close(resolve)),
    new Promise((resolve) => supabaseServer.close(resolve)),
  ])
})

test('PATCH /api/admin/events/:id handles PGRST204 missing image columns across all editor scenarios and preserves refresh tracking', async () => {
  const id = '11111111-1111-4111-8111-111111111111'
  const headers = { 'Content-Type': 'application/json', Authorization: 'Bearer owner-token' }
  events.set(id, {
    id,
    slug: 'hyd-meetup-1',
    name: 'Initial Meetup',
    description: null,
    event_type: 'Meetup',
    tags: [],
    start_date: '2026-12-19',
    start_time: '16:00:00',
    start_at: '2026-12-19T10:30:00.000Z',
    end_date: null,
    end_time: '18:00:00',
    end_at: null,
    timezone: 'Asia/Kolkata',
    attendance_mode: 'offline',
    venue_name: 'Old Venue',
    address: 'Old Address',
    city: 'Hyderabad',
    registration_url: null,
    banner_url: null,
    community_id: null,
    manually_edited_fields: [],
    needs_review: false,
    auto_update_enabled: true,
    status: 'published',
    deleted_at: null,
  })
  missingImageColumns = true
  missingRefreshColumns = false
  try {
    // 1. Open existing event
    const getRes = await fetch(`${baseUrl}/api/admin/events/${id}`, {
      headers: { Authorization: 'Bearer owner-token' },
    })
    assert.equal(getRes.status, 200)
    const loaded = (await getRes.json()).data

    // 2. Full editor save: title, description, date/time, venue, registration URL, banner, community_id
    const saveRes = await fetch(`${baseUrl}/api/admin/events/${id}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({
        ...loaded,
        name: 'Updated Meetup Title',
        description: 'Updated event description.',
        start_date: '2026-12-20',
        start_time: '17:00',
        end_date: '2026-12-20',
        end_time: '19:00',
        start_at: '2026-12-20T11:30:00.000Z',
        end_at: '2026-12-20T13:30:00.000Z',
        venue_name: 'T-Hub',
        address: 'Raidurg, Hyderabad',
        city: 'Hyderabad',
        registration_url: 'https://lu.ma/orbit-test',
        banner_url: 'https://example.com/poster.png',
        community_id: '22222222-2222-4222-8222-222222222222',
        timezone: 'Asia/Kolkata',
      }),
    })
    assert.equal(saveRes.status, 200)
    const saved = (await saveRes.json()).data
    assert.equal(saved.name, 'Updated Meetup Title')
    assert.equal(saved.description, 'Updated event description.')
    assert.equal(saved.venue_name, 'T-Hub')
    assert.equal(saved.registration_url, 'https://lu.ma/orbit-test')
    assert.equal(saved.banner_url, 'https://example.com/poster.png')
    assert.ok(saved.manually_edited_fields.includes('name'))
    assert.ok(saved.manually_edited_fields.includes('venue_name'))
    assert.equal(eventCommunities.has(`${id}:22222222-2222-4222-8222-222222222222`), true)

    // 3. Save with optional/null fields (clearing banner_url, description, registration_url, community_id)
    const clearRes = await fetch(`${baseUrl}/api/admin/events/${id}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({
        banner_url: null,
        description: null,
        registration_url: null,
        community_id: null,
      }),
    })
    assert.equal(clearRes.status, 200)
    const cleared = (await clearRes.json()).data
    assert.equal(cleared.banner_url, null)
    assert.equal(cleared.description, null)
    assert.equal(cleared.registration_url, null)
    assert.equal(eventCommunities.size, 0)

    // 4. Save title-only without modifying unrelated fields
    const titleRes = await fetch(`${baseUrl}/api/admin/events/${id}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ name: 'Only Title Changed' }),
    })
    assert.equal(titleRes.status, 200)
    const titleSaved = (await titleRes.json()).data
    assert.equal(titleSaved.name, 'Only Title Changed')
    assert.equal(titleSaved.venue_name, 'T-Hub')

    // 5. Also succeeds if BOTH 005 image columns and 006 refresh columns are missing
    missingRefreshColumns = true
    const doubleFallbackRes = await fetch(`${baseUrl}/api/admin/events/${id}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ name: 'Both Migrations Missing', banner_url: null }),
    })
    assert.equal(doubleFallbackRes.status, 200)
    assert.equal((await doubleFallbackRes.json()).data.name, 'Both Migrations Missing')
  } finally {
    missingImageColumns = false
    missingRefreshColumns = false
    events.delete(id)
    eventCommunities.clear()
  }
})

test('create, publish/unpublish, import, and delete/restore remain functional with missing image columns, and unexpected 500s hide internal details', async () => {
  const headers = { 'Content-Type': 'application/json', Authorization: 'Bearer owner-token' }
  missingImageColumns = true
  try {
    // Create
    const createRes = await fetch(`${baseUrl}/api/admin/events`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: 'Created Event',
        slug: 'created-event',
        start_date: '2026-12-26',
        start_time: '10:00',
        timezone: 'Asia/Kolkata',
        banner_url: null,
      }),
    })
    assert.equal(createRes.status, 201)
    const created = (await createRes.json()).data

    // Publish & Unpublish
    const pubRes = await fetch(`${baseUrl}/api/admin/events/${created.id}/publish`, { method: 'POST', headers })
    assert.equal(pubRes.status, 200)
    assert.equal((await pubRes.json()).data.status, 'published')

    const unpubRes = await fetch(`${baseUrl}/api/admin/events/${created.id}/unpublish`, { method: 'POST', headers })
    assert.equal(unpubRes.status, 200)
    assert.equal((await unpubRes.json()).data.status, 'draft')

    // Soft delete & restore
    const delRes = await fetch(`${baseUrl}/api/admin/events/${created.id}`, { method: 'DELETE', headers })
    assert.equal(delRes.status, 200)
    const restRes = await fetch(`${baseUrl}/api/admin/events/${created.id}/restore`, { method: 'POST', headers })
    assert.equal(restRes.status, 200)

    // Import rejects invalid URLs cleanly with 400 (auth + validation path intact)
    const badImportRes = await fetch(`${baseUrl}/api/admin/import`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ url: 'not-a-valid-url' }),
    })
    assert.equal(badImportRes.status, 400)

    // Unexpected 500 in post-update community sync logs safely and hides raw DB error from client
    failNextCommunitySync = true
    const errRes = await fetch(`${baseUrl}/api/admin/events/${created.id}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ community_id: null }),
    })
    assert.equal(errRes.status, 500)
    const errBody = await errRes.json()
    assert.doesNotMatch(errBody.error.message, /internal secret db detail|event_communities/i)
  } finally {
    missingImageColumns = false
    failNextCommunitySync = false
    events.clear()
  }
})
