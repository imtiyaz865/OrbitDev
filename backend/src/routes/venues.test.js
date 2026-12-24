import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createServer as createHttpServer } from 'node:http'
import { once } from 'node:events'
import { after, before, test } from 'node:test'
import { createApp } from '../app.js'

let server
let supabaseServer
let baseUrl
let supabaseUrl
let simulateMissing013Columns = false

const NEW_VENUE_COLS = new Set(['area', 'capacity', 'venue_type', 'cost_type', 'amenities'])
const ownerUser = { id: 'owner-user', email: 'owner@example.com' }

const venues = new Map([
  ['11111111-1111-4111-8111-111111111111', {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'T-Hub 2.0',
    address: 'Raidurg, Hyderabad',
    city: 'Hyderabad',
    maps_url: 'https://maps.google.com/?q=T-Hub',
    aliases: ['THub', 'T-Hub Phase 2'],
    area: 'HITEC City',
    capacity: 350,
    venue_type: 'tech_park',
    cost_type: 'sponsored',
    amenities: ['projector', 'wifi', 'mic', 'parking'],
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
  }],
  ['22222222-2222-4222-8222-222222222222', {
    id: '22222222-2222-4222-8222-222222222222',
    name: 'Draper Startup House',
    address: 'Gachibowli, Hyderabad',
    city: 'Hyderabad',
    maps_url: null,
    aliases: [],
    area: 'Gachibowli',
    capacity: 80,
    venue_type: 'coworking',
    cost_type: 'free',
    amenities: ['wifi', 'projector'],
    created_at: '2026-01-02T00:00:00.000Z',
    updated_at: '2026-01-02T00:00:00.000Z',
  }],
  ['33333333-3333-4333-8333-333333333333', {
    id: '33333333-3333-4333-8333-333333333333',
    name: 'Legacy Auditorium',
    address: 'Madhapur',
    city: 'Hyderabad',
    maps_url: null,
    aliases: [],
    area: null,
    capacity: null,
    venue_type: null,
    cost_type: null,
    amenities: null,
    created_at: '2026-01-03T00:00:00.000Z',
    updated_at: '2026-01-03T00:00:00.000Z',
  }],
])

const events = [
  {
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    venue_id: '11111111-1111-4111-8111-111111111111',
    start_date: '2026-12-30',
    community_id: 'comm-1',
    organizer_name: 'React Hyderabad',
    deleted_at: null,
  },
]

function respond(response, status, value, extraHeaders = {}) {
  response.writeHead(status, { 'Content-Type': 'application/json', ...extraHeaders })
  response.end(JSON.stringify(value))
}

async function requestBody(request) {
  const chunks = []
  for await (const chunk of request) chunks.push(chunk)
  return chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {}
}

function applyPostgrestFilters(rows, url) {
  let result = [...rows]
  for (const [key, rawVal] of url.searchParams.entries()) {
    if (['select', 'order', 'offset', 'limit'].includes(key)) continue
    if (key === 'or') {
      // Handle incomplete filter: (area.is.null,capacity.is.null,...)
      result = result.filter((row) => (
        row.area == null || row.capacity == null || row.venue_type == null || row.cost_type == null || row.amenities == null
      ))
      continue
    }
    if (rawVal.startsWith('eq.')) {
      const target = rawVal.slice(3)
      result = result.filter((row) => String(row[key] ?? '') === target)
    } else if (rawVal.startsWith('ilike.')) {
      const pattern = rawVal.slice(6).replace(/\\([%_\\])/g, '$1').toLowerCase()
      result = result.filter((row) => String(row[key] ?? '').toLowerCase() === pattern)
    } else if (rawVal.startsWith('gte.')) {
      const num = Number(rawVal.slice(4))
      result = result.filter((row) => typeof row[key] === 'number' && row[key] >= num)
    } else if (rawVal.startsWith('lte.')) {
      const num = Number(rawVal.slice(4))
      result = result.filter((row) => typeof row[key] === 'number' && row[key] <= num)
    } else if (rawVal.startsWith('cs.{')) {
      const inner = rawVal.slice(4, -1)
      const needed = inner ? inner.split(',').map((s) => s.replace(/^"|"$/g, '')) : []
      result = result.filter((row) => Array.isArray(row[key]) && needed.every((item) => row[key].includes(item)))
    }
  }
  return result
}

function applyPostgrestOrder(rows, orderParam) {
  if (!orderParam) return rows
  const clauses = orderParam.split(',').map((part) => {
    const [col, dir, nulls] = part.split('.')
    return { col, asc: dir !== 'desc', nullsFirst: nulls === 'nullsfirst' }
  })
  return [...rows].sort((a, b) => {
    for (const { col, asc, nullsFirst } of clauses) {
      const av = a[col]
      const bv = b[col]
      if (av == null && bv == null) continue
      if (av == null) return nullsFirst ? -1 : 1
      if (bv == null) return nullsFirst ? 1 : -1
      let cmp = 0
      if (typeof av === 'number' && typeof bv === 'number') cmp = av - bv
      else cmp = String(av).localeCompare(String(bv))
      if (cmp !== 0) return asc ? cmp : -cmp
    }
    return 0
  })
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
    if (url.pathname === '/rest/v1/events') {
      const venueFilter = url.searchParams.get('venue_id')
      let rows = events.filter((e) => e.deleted_at == null)
      if (venueFilter?.startsWith('in.(')) {
        const ids = new Set(venueFilter.slice(4, -1).split(',').filter(Boolean))
        rows = rows.filter((e) => ids.has(e.venue_id))
      }
      return respond(response, 200, rows)
    }
    if (url.pathname === '/rest/v1/venues') {
      const selectCols = (url.searchParams.get('select') || '').split(',').filter(Boolean)
      if (simulateMissing013Columns && selectCols.some((c) => NEW_VENUE_COLS.has(c))) {
        return respond(response, 400, {
          code: '42703',
          message: 'column venues.area does not exist',
        })
      }

      const idParam = url.searchParams.get('id')?.replace(/^eq\./, '')
      if (request.method === 'POST') {
        const payload = await requestBody(request)
        const row = {
          id: randomUUID(),
          address: null,
          city: 'Hyderabad',
          maps_url: null,
          aliases: [],
          area: null,
          capacity: null,
          venue_type: null,
          cost_type: null,
          amenities: null,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          ...payload,
        }
        venues.set(row.id, row)
        return respond(response, 201, row)
      }
      if (request.method === 'PATCH') {
        const existing = venues.get(idParam)
        if (!existing) return respond(response, 404, { message: 'Not found' })
        const payload = await requestBody(request)
        Object.assign(existing, payload)
        return respond(response, 200, existing)
      }

      if (idParam && !idParam.startsWith('in.(')) {
        const row = venues.get(idParam)
        return row ? respond(response, 200, row) : respond(response, 406, { code: 'PGRST116', message: 'Not found' })
      }

      let rows = applyPostgrestFilters([...venues.values()], url)
      rows = applyPostgrestOrder(rows, url.searchParams.get('order'))
      const total = rows.length
      const offset = Number(url.searchParams.get('offset')) || 0
      const limitParam = url.searchParams.get('limit')
      if (limitParam != null) {
        rows = rows.slice(offset, offset + Number(limitParam))
      }
      const rangeHeader = rows.length
        ? `${offset}-${offset + rows.length - 1}/${total}`
        : `*/${total}`
      return respond(response, 200, rows, { 'Content-Range': rangeHeader })
    }
    return respond(response, 404, { message: `Unhandled mock route: ${url.pathname}` })
  })

  await new Promise((resolve) => supabaseServer.listen(0, '127.0.0.1', resolve))
  const sbAddr = supabaseServer.address()
  supabaseUrl = `http://127.0.0.1:${sbAddr.port}`
  process.env.SUPABASE_URL = supabaseUrl
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-test-key'
  process.env.OWNER_EMAIL = ownerUser.email

  server = createApp().listen(0, '127.0.0.1')
  await once(server, 'listening')
  const appAddr = server.address()
  baseUrl = `http://127.0.0.1:${appAddr.port}`
})

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve))
  if (supabaseServer) await new Promise((resolve) => supabaseServer.close(resolve))
})

async function adminFetch(path, options = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      Authorization: 'Bearer owner-token',
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  })
  const body = await response.json().catch(() => ({}))
  return { status: response.status, body }
}

test('unpaginated GET /api/admin/venues keeps existing shape and includes NULL-column venues', async () => {
  const res = await adminFetch('/api/admin/venues')
  assert.equal(res.status, 200)
  assert.equal(Array.isArray(res.body.data), true)
  assert.equal(res.body.data.length, 3)
  const legacy = res.body.data.find((v) => v.name === 'Legacy Auditorium')
  assert.equal(legacy.area, null)
  assert.equal(legacy.capacity, null)
  assert.equal(legacy.venue_type, null)
  assert.equal(legacy.cost_type, null)
  assert.equal(legacy.amenities, null)
})

test('paginated GET /api/admin/venues returns pagination, facets, and filters server-side', async () => {
  const allRes = await adminFetch('/api/admin/venues?page=1&page_size=20')
  assert.equal(allRes.status, 200)
  assert.equal(allRes.body.data.length, 3)
  assert.deepEqual(allRes.body.pagination, { page: 1, page_size: 20, total: 3, total_pages: 1 })
  assert.deepEqual(allRes.body.facets.areas, ['Gachibowli', 'HITEC City'])
  assert.equal(allRes.body.facets.incomplete_count, 1)

  const page2Res = await adminFetch('/api/admin/venues?page=2&page_size=2&sort=name&order=asc')
  assert.equal(page2Res.status, 200)
  assert.equal(page2Res.body.data.length, 1)
  assert.equal(page2Res.body.pagination.total, 3)
  assert.equal(page2Res.body.pagination.total_pages, 2)
  assert.equal(page2Res.body.data[0].name, 'T-Hub 2.0')

  const areaRes = await adminFetch('/api/admin/venues?page=1&area=hitec%20city')
  assert.equal(areaRes.status, 200)
  assert.equal(areaRes.body.data.length, 1)
  assert.equal(areaRes.body.data[0].name, 'T-Hub 2.0')

  const capRes = await adminFetch('/api/admin/venues?page=1&capacity_min=50&capacity_max=150')
  assert.equal(capRes.status, 200)
  assert.equal(capRes.body.data.length, 1)
  assert.equal(capRes.body.data[0].name, 'Draper Startup House')

  const amenityRes = await adminFetch('/api/admin/venues?page=1&amenities=wifi,parking')
  assert.equal(amenityRes.status, 200)
  assert.equal(amenityRes.body.data.length, 1)
  assert.equal(amenityRes.body.data[0].name, 'T-Hub 2.0')

  const incompleteRes = await adminFetch('/api/admin/venues?page=1&incomplete=true')
  assert.equal(incompleteRes.status, 200)
  assert.equal(incompleteRes.body.data.length, 1)
  assert.equal(incompleteRes.body.data[0].name, 'Legacy Auditorium')
})

test('sort by capacity puts NULL capacities last in both asc and desc', async () => {
  const ascRes = await adminFetch('/api/admin/venues?page=1&sort=capacity&order=asc')
  assert.equal(ascRes.status, 200)
  assert.deepEqual(ascRes.body.data.map((v) => v.name), ['Draper Startup House', 'T-Hub 2.0', 'Legacy Auditorium'])

  const descRes = await adminFetch('/api/admin/venues?page=1&sort=capacity&order=desc')
  assert.equal(descRes.status, 200)
  assert.deepEqual(descRes.body.data.map((v) => v.name), ['T-Hub 2.0', 'Draper Startup House', 'Legacy Auditorium'])
})

test('invalid fixed filter options and bad capacity ranges return 400', async () => {
  const badType = await adminFetch('/api/admin/venues?venue_type=spaceship')
  assert.equal(badType.status, 400)

  const badCost = await adminFetch('/api/admin/venues?cost_type=barter')
  assert.equal(badCost.status, 400)

  const badAmenity = await adminFetch('/api/admin/venues?amenities=wifi,pool')
  assert.equal(badAmenity.status, 400)

  const badCapRange = await adminFetch('/api/admin/venues?capacity_min=300&capacity_max=100')
  assert.equal(badCapRange.status, 400)
})

test('POST and PATCH /api/admin/venues validate fixed options and persist details', async () => {
  const badCreate = await adminFetch('/api/admin/venues', {
    method: 'POST',
    body: JSON.stringify({ name: 'Bad Venue', cost_type: 'donation' }),
  })
  assert.equal(badCreate.status, 400)

  const createRes = await adminFetch('/api/admin/venues', {
    method: 'POST',
    body: JSON.stringify({
      name: '91springboard Kavuri Hills',
      area: 'Madhapur',
      capacity: 120,
      venue_type: 'coworking',
      cost_type: 'sponsored',
      amenities: ['wifi', 'projector', 'wifi'],
    }),
  })
  assert.equal(createRes.status, 201)
  assert.equal(createRes.body.data.area, 'Madhapur')
  assert.equal(createRes.body.data.capacity, 120)
  assert.deepEqual(createRes.body.data.amenities, ['wifi', 'projector'])

  const patchRes = await adminFetch('/api/admin/venues/33333333-3333-4333-8333-333333333333', {
    method: 'PATCH',
    body: JSON.stringify({
      area: 'Madhapur',
      capacity: 200,
      venue_type: 'auditorium',
      cost_type: 'paid',
      amenities: ['projector', 'mic'],
    }),
  })
  assert.equal(patchRes.status, 200)
  assert.equal(patchRes.body.data.venue_type, 'auditorium')
  assert.equal(patchRes.body.data.cost_type, 'paid')
})

test('falls back gracefully when 013 columns do not exist yet and no new filter is active', async () => {
  simulateMissing013Columns = true
  try {
    const res = await adminFetch('/api/admin/venues?page=1&page_size=20')
    assert.equal(res.status, 200)
    assert.equal(res.body.data.length, 4)

    const filteredRes = await adminFetch('/api/admin/venues?page=1&cost_type=free')
    assert.equal(filteredRes.status, 500)
    assert.match(filteredRes.body.error.message, /013_venue_filters\.sql/)
  } finally {
    simulateMissing013Columns = false
  }
})
