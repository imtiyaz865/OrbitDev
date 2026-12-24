import assert from 'node:assert/strict'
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
const commA = '11111111-1111-4111-8111-111111111111' // React Hyderabad
const commB = '22222222-2222-4222-8222-222222222222' // Other Community
const accA = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', community_id: commA, username: 'reacthyderabad', is_active: true, token_version: 1 }

const evPastRecorded = 'e1111111-1111-4111-8111-111111111111'
const evPastMissingAtt = 'e2222222-2222-4222-8222-222222222222'
const evCollabPast = 'e3333333-3333-4333-8333-333333333333'
const evUpcoming = 'e4444444-4444-4444-8444-444444444444'
const evDraft = 'e5555555-5555-4555-8555-555555555555'
const evCancelled = 'e6666666-6666-4666-8666-666666666666'
const evCommBOnly = 'e7777777-7777-4777-8777-777777777777'

const communities = [
  { id: commA, name: 'React Hyderabad', slug: 'react-hyderabad', logo_url: 'https://cdn.example.com/react-hyd.webp' },
  { id: commB, name: 'Cloud Native Hyd', slug: 'cloud-native-hyd', logo_url: null },
]

const events = [
  { id: evPastRecorded, name: 'React Meetup #1', start_date: '2025-10-01', status: 'published', registration_status: 'Closed', deleted_at: null, venue_id: null, venue_name: 'T-Hub 2.0', community_id: commA },
  { id: evPastMissingAtt, name: 'React Meetup #2', start_date: '2025-11-01', status: 'published', registration_status: 'Closed', deleted_at: null, venue_id: null, venue_name: 'Draper', community_id: commA },
  { id: evCollabPast, name: 'Hyd Mega Collab', start_date: '2025-12-01', status: 'published', registration_status: 'Closed', deleted_at: null, venue_id: null, venue_name: 'IIIT', community_id: commB },
  { id: evUpcoming, name: 'Future Cloud Conf', start_date: '2027-03-10', start_time: '10:00:00', status: 'published', registration_status: 'Open', deleted_at: null, venue_id: null, venue_name: 'T-Hub 2.0', community_id: commB },
  { id: evDraft, name: 'Draft Event', start_date: '2025-09-01', status: 'draft', registration_status: 'Open', deleted_at: null, venue_id: null, venue_name: null, community_id: commA },
  { id: evCancelled, name: 'Cancelled Event', start_date: '2025-08-01', status: 'published', registration_status: 'Cancelled', deleted_at: null, venue_id: null, venue_name: null, community_id: commA },
  { id: evCommBOnly, name: 'Comm B Private Past', start_date: '2025-07-01', status: 'published', registration_status: 'Closed', deleted_at: null, venue_id: null, venue_name: null, community_id: commB },
]

// Collaboration link: evCollabPast (primary commB) also co-hosted by commA
const eventCommunities = [
  { event_id: evCollabPast, community_id: commA },
  { event_id: evCollabPast, community_id: commB },
]

const eventAttendance = new Map([
  [evPastRecorded, { event_id: evPastRecorded, actual_attendance: 120, registrations_count: 200 }],
  [evPastMissingAtt, { event_id: evPastMissingAtt, actual_attendance: null, registrations_count: 150 }],
  [evCollabPast, { event_id: evCollabPast, actual_attendance: 80, registrations_count: 100 }],
])

const sponsorA = 's1111111-1111-4111-8111-111111111111'
const sponsorB = 's2222222-2222-4222-8222-222222222222'
const sponsors = [
  { id: sponsorA, name: 'Postman', website: 'https://postman.com', industry: 'DevTools', logo_path: null },
  { id: sponsorB, name: 'Secret Cloud Sponsor', website: 'https://secret.example.com', industry: 'Cloud', logo_path: null },
]
const sponsorships = [
  { id: 'sp1', sponsor_id: sponsorA, event_id: evCollabPast, event_name: 'Hyd Mega Collab', event_date: '2025-12-01', venue_id: null, community_id: commB },
  { id: 'sp2', sponsor_id: sponsorB, event_id: evCommBOnly, event_name: 'Comm B Private Past', event_date: '2025-07-01', venue_id: null, community_id: commB },
]

const venues = [
  { id: 'v1', name: 'T-Hub 2.0', address: 'Raidurg', city: 'Hyderabad', maps_url: null, aliases: ['THub'], capacity: 350, venue_type: 'tech_park', cost_type: 'sponsored' },
]

function respond(response, status, value, extra = {}) {
  response.writeHead(status, { 'Content-Type': 'application/json', ...extra })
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
    if (url.pathname === '/rest/v1/organiser_accounts') {
      return respond(response, 200, accA)
    }
    if (url.pathname === '/rest/v1/communities') {
      const id = url.searchParams.get('id')?.replace(/^eq\./, '')
      if (id && !id.startsWith('in.(')) return respond(response, 200, communities.find((c) => c.id === id) || null)
      return respond(response, 200, communities)
    }
    if (url.pathname === '/rest/v1/event_communities') {
      const cid = url.searchParams.get('community_id')?.replace(/^eq\./, '')
      return respond(response, 200, eventCommunities.filter((r) => !cid || r.community_id === cid))
    }
    if (url.pathname === '/rest/v1/events') {
      const idParam = url.searchParams.get('id')
      if (idParam?.startsWith('eq.')) {
        const ev = events.find((e) => e.id === idParam.slice(3))
        return ev ? respond(response, 200, ev) : respond(response, 406, { code: 'PGRST116', message: 'Not found' })
      }
      let rows = events.filter((e) => e.deleted_at == null)
      const cid = url.searchParams.get('community_id')?.replace(/^eq\./, '')
      if (cid) rows = rows.filter((e) => e.community_id === cid)
      if (idParam?.startsWith('in.(')) {
        const ids = new Set(idParam.slice(4, -1).split(',').filter(Boolean))
        rows = rows.filter((e) => ids.has(e.id))
      }
      const status = url.searchParams.get('status')?.replace(/^eq\./, '')
      if (status) rows = rows.filter((e) => e.status === status)
      const gteDate = url.searchParams.get('start_date')?.replace(/^gte\./, '')
      if (gteDate) rows = rows.filter((e) => e.start_date >= gteDate)
      return respond(response, 200, rows)
    }
    if (url.pathname === '/rest/v1/event_attendance') {
      if (request.method === 'POST') {
        const payload = await requestBody(request)
        eventAttendance.set(payload.event_id, payload)
        return respond(response, 201, payload)
      }
      const eid = url.searchParams.get('event_id')
      if (eid?.startsWith('eq.')) return respond(response, 200, eventAttendance.get(eid.slice(3)) || null)
      if (eid?.startsWith('in.(')) {
        const ids = new Set(eid.slice(4, -1).split(',').filter(Boolean))
        return respond(response, 200, [...eventAttendance.values()].filter((r) => ids.has(r.event_id)))
      }
      return respond(response, 200, [...eventAttendance.values()])
    }
    if (url.pathname === '/rest/v1/sponsorships') {
      const cid = url.searchParams.get('community_id')?.replace(/^eq\./, '')
      const eid = url.searchParams.get('event_id')
      let rows = [...sponsorships]
      if (cid) rows = rows.filter((s) => s.community_id === cid)
      if (eid?.startsWith('in.(')) {
        const ids = new Set(eid.slice(4, -1).split(',').filter(Boolean))
        rows = rows.filter((s) => ids.has(s.event_id))
      }
      return respond(response, 200, rows)
    }
    if (url.pathname === '/rest/v1/sponsors') {
      const idParam = url.searchParams.get('id')
      if (idParam?.startsWith('in.(')) {
        const ids = new Set(idParam.slice(4, -1).split(',').filter(Boolean))
        return respond(response, 200, sponsors.filter((s) => ids.has(s.id)))
      }
      return respond(response, 200, sponsors)
    }
    if (url.pathname === '/rest/v1/venues') {
      return respond(response, 200, venues, { 'Content-Range': '0-0/1' })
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

function orgCookie() {
  return `orbit_organiser_session=${signOrganiserToken(accA)}`
}

test('organiser /me returns session community logo_url and name', async () => {
  const res = await fetch(`${baseUrl}/api/organiser/me`, { headers: { Cookie: orgCookie() } })
  assert.equal(res.status, 200)
  const me = (await res.json()).data
  assert.equal(me.community_name, 'React Hyderabad')
  assert.equal(me.community_logo_url, 'https://cdn.example.com/react-hyd.webp')
})

test('organiser dashboard counts collaboration events once, omits all audience/attendance fields, and includes next upcoming event', async () => {
  const res = await fetch(`${baseUrl}/api/organiser/dashboard?community_id=${commB}`, {
    headers: { Cookie: orgCookie() },
  })
  assert.equal(res.status, 200)
  const body = (await res.json()).data
  const { summary, events_per_month: perMonth, recent_events: recent, past_sponsors: pastSponsors } = body

  // Held events: evPastRecorded, evPastMissingAtt, evCollabPast (draft, cancelled, upcoming, commB-only excluded)
  assert.equal(summary.events_held, 3)
  assert.equal(summary.sponsors_count, 1)
  assert.equal(summary.next_upcoming_event, null)
  assert.equal(summary.total_attendance, undefined)
  assert.equal(summary.average_attendance, undefined)
  assert.equal(summary.total_registrations, undefined)

  assert.equal(perMonth.length, 3)
  assert.equal(recent.length, 3)
  for (const ev of recent) {
    assert.equal(ev.actual_attendance, undefined)
    assert.equal(ev.registrations_count, undefined)
  }

  // Past sponsors include collaboration event sponsor (Postman), never commB-only Secret Cloud Sponsor
  assert.equal(pastSponsors.length, 1)
  assert.equal(pastSponsors[0].name, 'Postman')
  assert.equal(pastSponsors[0].events_sponsored, 1)
  assert.equal(pastSponsors[0].community_ids, undefined)
})

test('organiser sponsors & venues & upcoming events enforce cross-community isolation and explicit safe fields', async () => {
  const spRes = await fetch(`${baseUrl}/api/organiser/sponsors`, { headers: { Cookie: orgCookie() } })
  assert.equal(spRes.status, 200)
  const spData = (await spRes.json()).data
  assert.equal(spData.length, 1)
  assert.equal(spData[0].name, 'Postman')

  const vRes = await fetch(`${baseUrl}/api/organiser/venues`, { headers: { Cookie: orgCookie() } })
  assert.equal(vRes.status, 200)
  const vRow = (await vRes.json()).data[0]
  assert.equal(vRow.aliases, undefined)
  assert.equal(vRow.capacity, 350)

  const evRes = await fetch(`${baseUrl}/api/organiser/events`, { headers: { Cookie: orgCookie() } })
  assert.equal(evRes.status, 200)
  const evData = (await evRes.json()).data
  assert.equal(evData.length, 1)
  assert.equal(evData[0].name, 'Future Cloud Conf')
  assert.equal(evData[0].community_name, 'Cloud Native Hyd')
})

test('organiser routes reject write methods with 405 or 403', async () => {
  for (const path of ['/api/organiser/dashboard', '/api/organiser/venues', '/api/organiser/events', '/api/organiser/sponsors', '/api/organiser/me']) {
    const postRes = await fetch(`${baseUrl}${path}`, {
      method: 'POST',
      headers: { Cookie: orgCookie(), Origin: 'http://localhost:5173', 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    })
    assert.equal(postRes.status, 405)
  }
})

test('super admin can save and read event attendance', async () => {
  const putRes = await fetch(`${baseUrl}/api/admin/events/${evPastMissingAtt}/attendance`, {
    method: 'PUT',
    headers: { Authorization: 'Bearer owner-token', 'Content-Type': 'application/json' },
    body: JSON.stringify({ actual_attendance: 95, registrations_count: 150 }),
  })
  assert.equal(putRes.status, 200)
  const saved = (await putRes.json()).data
  assert.equal(saved.actual_attendance, 95)

  const getRes = await fetch(`${baseUrl}/api/admin/events/${evPastMissingAtt}`, {
    headers: { Authorization: 'Bearer owner-token' },
  })
  assert.equal(getRes.status, 200)
  const ev = (await getRes.json()).data
  assert.equal(ev.actual_attendance, 95)
  assert.equal(ev.registrations_count, 150)
})
