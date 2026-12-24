import { z } from 'zod'
import { todayIndiaString } from './venueService.js'

const optionalNonNegInt = z.preprocess(
  (v) => {
    if (v === undefined) return undefined
    if (v === null || (typeof v === 'string' && v.trim() === '')) return null
    const n = Number(v)
    return Number.isFinite(n) ? n : v
  },
  z.number({ invalid_type_error: 'Count must be a whole number.' })
    .int('Count must be a whole number.')
    .min(0, 'Count cannot be negative.')
    .max(1000000, 'Count is too large.')
    .nullable()
    .optional(),
)

export const eventAttendanceSchema = z.object({
  actual_attendance: optionalNonNegInt,
  registrations_count: optionalNonNegInt,
})

function isCancelledEvent(event) {
  return String(event?.registration_status || '').trim().toLowerCase() === 'cancelled'
}

function isPastPublishedActiveEvent(event, todayIst) {
  return Boolean(
    event
    && event.deleted_at == null
    && event.status === 'published'
    && !isCancelledEvent(event)
    && event.start_date
    && event.start_date < todayIst,
  )
}

/**
 * Fetches all deduplicated event IDs & rows belonging to a community
 * (either via events.community_id or via event_communities collaboration links).
 */
async function fetchCommunityEvents(supabase, communityId) {
  const [{ data: directEvents, error: directErr }, { data: linkRows, error: linkErr }] = await Promise.all([
    supabase
      .from('events')
      .select('id,name,start_date,start_time,status,registration_status,deleted_at,venue_id,venue_name,community_id')
      .eq('community_id', communityId)
      .is('deleted_at', null),
    supabase
      .from('event_communities')
      .select('event_id')
      .eq('community_id', communityId),
  ])
  if (directErr) throw directErr
  if (linkErr) throw linkErr

  const byId = new Map()
  for (const ev of directEvents || []) {
    byId.set(ev.id, ev)
  }

  const missingIds = [...new Set((linkRows || []).map((r) => r.event_id).filter((id) => id && !byId.has(id)))]
  if (missingIds.length > 0) {
    const { data: linkedEvents, error: linkedErr } = await supabase
      .from('events')
      .select('id,name,start_date,start_time,status,registration_status,deleted_at,venue_id,venue_name,community_id')
      .in('id', missingIds)
      .is('deleted_at', null)
    if (linkedErr) throw linkedErr
    for (const ev of linkedEvents || []) {
      byId.set(ev.id, ev)
    }
  }

  return [...byId.values()]
}

/**
 * Computes past sponsors scoped STRICTLY to `communityId` (including collaboration events
 * where `communityId` is a co-host in `event_communities`), without using global totals
 * from `sponsor_summary` and without exposing other communities' IDs.
 */
export async function getCommunityPastSponsors(supabase, communityId, { search = '', industry = '' } = {}) {
  const todayIst = todayIndiaString()
  const communityEvents = await fetchCommunityEvents(supabase, communityId)
  const communityPastEventMap = new Map()
  for (const ev of communityEvents) {
    if (isPastPublishedActiveEvent(ev, todayIst)) {
      communityPastEventMap.set(ev.id, ev)
    }
  }
  const communityEventIds = [...communityPastEventMap.keys()]

  const [{ data: directSponsorships, error: dsErr }, eventSponsorshipsRes] = await Promise.all([
    supabase
      .from('sponsorships')
      .select('id,sponsor_id,event_id,event_name,event_date,venue_id,community_id')
      .eq('community_id', communityId),
    communityEventIds.length > 0
      ? supabase
          .from('sponsorships')
          .select('id,sponsor_id,event_id,event_name,event_date,venue_id,community_id')
          .in('event_id', communityEventIds)
      : Promise.resolve({ data: [], error: null }),
  ])
  if (dsErr) throw dsErr
  if (eventSponsorshipsRes.error) throw eventSponsorshipsRes.error

  // Deduplicate sponsorship rows by id
  const rawById = new Map()
  for (const row of [...(directSponsorships || []), ...(eventSponsorshipsRes.data || [])]) {
    rawById.set(row.id, row)
  }

  // Keep only past, published, non-cancelled, non-deleted sponsorships belonging to this community
  const validRows = []
  const missingEventIds = new Set()
  for (const row of rawById.values()) {
    if (!row.event_id) {
      // Legacy / off-system sponsorship directly tagged to this community
      if (row.community_id === communityId && (!row.event_date || row.event_date < todayIst)) {
        validRows.push(row)
      }
      continue
    }
    if (communityPastEventMap.has(row.event_id)) {
      validRows.push(row)
    } else if (!row.event_id) {
      // handled above
    } else {
      // Sponsorship has community_id === communityId AND event_id not in communityPastEventMap:
      // could be upcoming, draft, cancelled, deleted, or belonging to another community; check if needed
      missingEventIds.add(row.event_id)
    }
  }

  if (missingEventIds.size > 0) {
    // Only include if the event itself is past, published, non-cancelled, non-deleted
    // (e.g. legacy sponsorship row linked to a community's event not already matched)
    const { data: extraEvents, error: extraErr } = await supabase
      .from('events')
      .select('id,name,start_date,status,registration_status,deleted_at,venue_id,venue_name')
      .in('id', [...missingEventIds])
      .is('deleted_at', null)
    if (extraErr) throw extraErr
    const extraMap = new Map((extraEvents || []).map((e) => [e.id, e]))
    for (const row of rawById.values()) {
      if (!row.event_id || communityPastEventMap.has(row.event_id)) continue
      const ev = extraMap.get(row.event_id)
      if (isPastPublishedActiveEvent(ev, todayIst) && row.community_id === communityId) {
        communityPastEventMap.set(ev.id, ev)
        validRows.push(row)
      }
    }
  }

  if (validRows.length === 0) {
    return { data: [], facets: { industries: [] } }
  }

  const sponsorIds = [...new Set(validRows.map((r) => r.sponsor_id))]
  const venueIds = [...new Set(
    validRows
      .map((r) => (r.event_id ? communityPastEventMap.get(r.event_id)?.venue_id ?? r.venue_id : r.venue_id))
      .filter(Boolean),
  )]

  const [{ data: sponsorRows, error: spErr }, venuesRes] = await Promise.all([
    supabase
      .from('sponsors')
      .select('id,name,website,industry,logo_path')
      .in('id', sponsorIds)
      .order('name', { ascending: true }),
    venueIds.length > 0
      ? supabase.from('venues').select('id,name').in('id', venueIds)
      : Promise.resolve({ data: [], error: null }),
  ])
  if (spErr) throw spErr
  if (venuesRes.error) throw venuesRes.error

  const venueMap = new Map((venuesRes.data || []).map((v) => [v.id, v.name]))

  // Group valid sponsorships per sponsor, counting DISTINCT events
  const grouped = new Map()
  for (const row of validRows) {
    let entry = grouped.get(row.sponsor_id)
    if (!entry) {
      entry = { eventKeys: new Set(), items: [] }
      grouped.set(row.sponsor_id, entry)
    }
    const eventKey = row.event_id ? `event:${row.event_id}` : `legacy:${row.id}`
    entry.eventKeys.add(eventKey)

    const ev = row.event_id ? communityPastEventMap.get(row.event_id) : null
    const resolvedName = ev?.name || row.event_name
    const resolvedDate = ev?.start_date || row.event_date || null
    const resolvedVenueId = ev?.venue_id ?? row.venue_id ?? null
    const resolvedVenueName = (resolvedVenueId ? venueMap.get(resolvedVenueId) : null) || ev?.venue_name || null

    entry.items.push({
      id: row.id,
      event_name: resolvedName,
      event_date: resolvedDate,
      venue_name: resolvedVenueName,
    })
  }

  const q = String(search || '').trim().toLowerCase()
  const indFilter = String(industry || '').trim().toLowerCase()
  const industryMap = new Map()
  const results = []

  for (const sp of sponsorRows || []) {
    const grp = grouped.get(sp.id)
    if (!grp || grp.eventKeys.size === 0) continue

    if (sp.industry) {
      const key = sp.industry.trim().toLowerCase()
      if (key && !industryMap.has(key)) industryMap.set(key, sp.industry.trim())
    }

    if (q && !sp.name.toLowerCase().includes(q)) continue
    if (indFilter && String(sp.industry || '').trim().toLowerCase() !== indFilter) continue

    const sortedItems = [...grp.items].sort((a, b) => (
      String(b.event_date || '').localeCompare(String(a.event_date || ''))
      || String(b.id).localeCompare(String(a.id))
    ))
    const recent = sortedItems[0] || null

    results.push({
      id: sp.id,
      name: sp.name,
      website: sp.website ?? null,
      industry: sp.industry ?? null,
      logo_path: sp.logo_path ?? null,
      events_sponsored: grp.eventKeys.size,
      recent_event_name: recent?.event_name || null,
      recent_event_date: recent?.event_date || null,
      recent_venue_name: recent?.venue_name || null,
    })
  }

  return {
    data: results,
    facets: {
      industries: [...industryMap.values()].sort((a, b) => a.localeCompare(b)),
    },
  }
}

export async function getOrganiserDashboard(supabase, communityId) {
  const todayIst = todayIndiaString()
  const allCommunityEvents = await fetchCommunityEvents(supabase, communityId)
  const pastEvents = allCommunityEvents
    .filter((ev) => isPastPublishedActiveEvent(ev, todayIst))
    .sort((a, b) => String(a.start_date).localeCompare(String(b.start_date)))

  const eventIds = pastEvents.map((ev) => ev.id)
  let attendanceMap = new Map()
  if (eventIds.length > 0) {
    const { data: attRows, error: attErr } = await supabase
      .from('event_attendance')
      .select('event_id,actual_attendance,registrations_count')
      .in('event_id', eventIds)
    if (attErr) throw attErr
    attendanceMap = new Map((attRows || []).map((r) => [r.event_id, r]))
  }

  let totalAttendance = 0
  let recordedAttendanceCount = 0
  let totalRegistrations = 0
  let recordedRegistrationsCount = 0

  const eventsSeries = pastEvents.map((ev) => {
    const att = attendanceMap.get(ev.id)
    const actualAttendance = att?.actual_attendance ?? null
    const registrationsCount = att?.registrations_count ?? null

    if (actualAttendance !== null) {
      totalAttendance += actualAttendance
      recordedAttendanceCount += 1
    }
    if (registrationsCount !== null) {
      totalRegistrations += registrationsCount
      recordedRegistrationsCount += 1
    }

    return {
      id: ev.id,
      name: ev.name,
      start_date: ev.start_date,
      venue_name: ev.venue_name || null,
      actual_attendance: actualAttendance,
      registrations_count: registrationsCount,
    }
  })

  const averageAttendance = recordedAttendanceCount > 0
    ? Math.round(totalAttendance / recordedAttendanceCount)
    : null

  const { data: pastSponsors } = await getCommunityPastSponsors(supabase, communityId)

  return {
    summary: {
      total_events_held: pastEvents.length,
      total_attendance: recordedAttendanceCount > 0 ? totalAttendance : null,
      average_attendance: averageAttendance,
      recorded_attendance_count: recordedAttendanceCount,
      total_registrations: recordedRegistrationsCount > 0 ? totalRegistrations : null,
      recorded_registrations_count: recordedRegistrationsCount,
    },
    events_series: eventsSeries,
    past_sponsors: pastSponsors,
  }
}

export async function listOrganiserUpcomingEvents(supabase) {
  const todayIst = todayIndiaString()
  const { data: rows, error } = await supabase
    .from('events')
    .select('id,name,start_date,start_time,end_date,end_time,timezone,attendance_mode,venue_id,venue_name,city,community_id,organizer_name,registration_status')
    .eq('status', 'published')
    .is('deleted_at', null)
    .gte('start_date', todayIst)
    .order('start_date', { ascending: true })
    .order('start_time', { ascending: true, nullsFirst: false })
    .limit(500)
  if (error) throw error

  const activeRows = (rows || []).filter((r) => !isCancelledEvent(r))
  const commIds = [...new Set(activeRows.map((r) => r.community_id).filter(Boolean))]
  let commMap = new Map()
  if (commIds.length > 0) {
    const { data: comms, error: commErr } = await supabase
      .from('communities')
      .select('id,name')
      .in('id', commIds)
    if (commErr) throw commErr
    commMap = new Map((comms || []).map((c) => [c.id, c.name]))
  }

  return activeRows.map((r) => ({
    id: r.id,
    name: r.name,
    start_date: r.start_date,
    start_time: r.start_time || null,
    end_date: r.end_date || null,
    end_time: r.end_time || null,
    timezone: r.timezone || 'Asia/Kolkata',
    attendance_mode: r.attendance_mode || null,
    venue_id: r.venue_id || null,
    venue_name: r.venue_name || null,
    city: r.city || null,
    community_id: r.community_id || null,
    community_name: (r.community_id ? commMap.get(r.community_id) : null) || r.organizer_name || null,
  }))
}

export function serializeOrganiserVenue(v) {
  return {
    id: v.id,
    name: v.name,
    address: v.address ?? null,
    city: v.city ?? null,
    maps_url: v.maps_url ?? null,
    capacity: v.capacity ?? null,
    venue_type: v.venue_type ?? null,
    cost_type: v.cost_type ?? null,
  }
}
