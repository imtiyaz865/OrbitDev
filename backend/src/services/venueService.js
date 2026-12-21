import { z } from 'zod'
import { TZ } from '../config/timezone.js'
import { isGenericVenue, matchVenue, normalizeVenue } from './venueMatching.js'

function isHttpUrl(value) {
  try {
    const parsed = new URL(value)
    return ['http:', 'https:'].includes(parsed.protocol) && !parsed.username && !parsed.password
  } catch {
    return false
  }
}

const optionalText = (max = 500) => z.preprocess(
  (v) => (typeof v === 'string' && v.trim() === '' ? null : v),
  z.string().trim().max(max).nullable().optional(),
)

const optionalUrl = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() === '' ? null : v),
  z.string().trim().max(2048).url().refine(isHttpUrl, 'Use an HTTP or HTTPS URL.').nullable().optional(),
)

export const venueSchema = z.object({
  name: z.string().trim().min(1, 'Venue name is required.').max(200),
  address: optionalText(600),
  city: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? 'Hyderabad' : v),
    z.string().trim().max(120).nullable().optional(),
  ),
  maps_url: optionalUrl,
  aliases: z.array(z.string().trim().min(1).max(200)).max(100).optional(),
})

export const venueUpdateSchema = venueSchema.partial().refine(
  (data) => Object.keys(data).length > 0,
  { message: 'Provide at least one venue field to update.' },
)

export const venueLinkSchema = z.object({
  venue_names: z.array(z.string().trim().min(1).max(240)).max(100).optional(),
  event_ids: z.array(z.string().uuid()).max(500).optional(),
}).refine(
  (data) => (data.venue_names?.length || 0) > 0 || (data.event_ids?.length || 0) > 0,
  { message: 'Provide venue_names or event_ids to link.' },
)

export const venueMergeSchema = z.object({
  source_ids: z.array(z.string().uuid()).min(1, 'Select at least one source venue to merge.').max(50),
  target_id: z.string().uuid(),
})

export function venueSortKey(name) {
  return String(name || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/^the\s+/i, '')
}

export function sortVenues(venues, { sort = 'name', order = 'asc' } = {}) {
  const dir = order === 'desc' ? -1 : 1
  return [...venues].sort((a, b) => {
    let cmp = 0
    if (sort === 'events') {
      cmp = (a.event_count || 0) - (b.event_count || 0)
    } else if (sort === 'upcoming') {
      cmp = (a.upcoming_count || 0) - (b.upcoming_count || 0)
    } else if (sort === 'last') {
      cmp = String(a.last_event_date || '').localeCompare(String(b.last_event_date || ''))
    }
    if (cmp !== 0) return cmp * dir
    return venueSortKey(a.name).localeCompare(venueSortKey(b.name)) * (sort === 'name' ? dir : 1)
  })
}

export function deduplicateAliases(aliases = [], canonicalName = '') {
  const canonicalNorm = normalizeVenue(canonicalName)
  const seen = new Set()
  const result = []
  for (const raw of aliases) {
    const trimmed = String(raw || '').trim()
    if (!trimmed) continue
    const norm = normalizeVenue(trimmed)
    const key = norm || trimmed.toLowerCase()
    if (canonicalNorm && norm === canonicalNorm) continue
    if (trimmed.toLowerCase() === String(canonicalName || '').trim().toLowerCase()) continue
    if (seen.has(key)) continue
    seen.add(key)
    result.push(trimmed)
  }
  return result
}

export function buildMergedVenueAliases(sources = [], target) {
  const combined = [
    ...(Array.isArray(target?.aliases) ? target.aliases : []),
  ]
  for (const src of sources) {
    if (!src || src.id === target?.id) continue
    if (src.name) combined.push(src.name)
    if (Array.isArray(src.aliases)) combined.push(...src.aliases)
  }
  return deduplicateAliases(combined, target?.name || '')
}

export function todayIndiaString() {
  const dateParts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date()).map((part) => [part.type, part.value]))
  return `${dateParts.year}-${dateParts.month}-${dateParts.day}`
}

export async function listVenuesWithStats(supabase, { sort = 'name', order = 'asc', search = '' } = {}) {
  const { data: venues, error: venuesError } = await supabase
    .from('venues')
    .select('id,name,address,city,maps_url,aliases,created_at,updated_at')
  if (venuesError) throw venuesError

  const { data: events, error: eventsError } = await supabase
    .from('events')
    .select('id,venue_id,start_date,community_id,organizer_name')
    .is('deleted_at', null)
    .not('venue_id', 'is', null)
    .limit(5000)
  if (eventsError) throw eventsError

  const todayStr = todayIndiaString()
  const statsById = new Map()
  for (const row of events || []) {
    if (!row.venue_id) continue
    let stat = statsById.get(row.venue_id)
    if (!stat) {
      stat = {
        event_count: 0,
        upcoming_count: 0,
        last_event_date: null,
        communities: new Set(),
      }
      statsById.set(row.venue_id, stat)
    }
    stat.event_count += 1
    if (row.start_date && row.start_date >= todayStr) stat.upcoming_count += 1
    if (row.start_date && (!stat.last_event_date || row.start_date > stat.last_event_date)) {
      stat.last_event_date = row.start_date
    }
    const commKey = row.community_id || row.organizer_name?.trim()
    if (commKey) stat.communities.add(commKey)
  }

  const q = String(search || '').trim().toLowerCase()
  const enriched = (venues || [])
    .map((v) => {
      const st = statsById.get(v.id)
      return {
        ...v,
        aliases: Array.isArray(v.aliases) ? v.aliases : [],
        event_count: st?.event_count || 0,
        upcoming_count: st?.upcoming_count || 0,
        last_event_date: st?.last_event_date || null,
        community_count: st?.communities.size || 0,
      }
    })
    .filter((v) => {
      if (!q) return true
      if (v.name.toLowerCase().includes(q)) return true
      if (v.address && v.address.toLowerCase().includes(q)) return true
      return v.aliases.some((a) => a.toLowerCase().includes(q))
    })

  return sortVenues(enriched, { sort, order })
}

export async function getUnmatchedVenueGroups(supabase) {
  const [{ data: venues, error: vErr }, { data: events, error: eErr }] = await Promise.all([
    supabase.from('venues').select('id,name,address,city,aliases'),
    supabase
      .from('events')
      .select('id,name,venue_name,address,start_date')
      .is('deleted_at', null)
      .is('venue_id', null)
      .order('start_date', { ascending: false, nullsFirst: false })
      .limit(2000),
  ])
  if (vErr) throw vErr
  if (eErr) throw eErr

  const groups = new Map()
  for (const ev of events || []) {
    const rawName = String(ev.venue_name || '').trim()
    if (isGenericVenue(rawName)) continue
    const key = rawName.toLowerCase().replace(/\s+/g, ' ')
    let group = groups.get(key)
    if (!group) {
      group = {
        venue_name: rawName,
        address: String(ev.address || '').trim(),
        count: 0,
        event_ids: [],
        event_names: [],
        raw_variants: new Set(),
      }
      groups.set(key, group)
    }
    group.count += 1
    group.event_ids.push(ev.id)
    group.raw_variants.add(rawName)
    if (group.event_names.length < 10) group.event_names.push(ev.name)
    const addr = String(ev.address || '').trim()
    if (addr.length > group.address.length) group.address = addr
  }

  return [...groups.values()]
    .map((g) => {
      const match = matchVenue(g.venue_name, g.address, venues || [])
      const top = match.venue
        ? { venue: match.venue, confidence: match.confidence, reason: match.reason }
        : (match.suggestions[0] || null)
      return {
        venue_name: g.venue_name,
        raw_variants: [...g.raw_variants],
        address: g.address || null,
        count: g.count,
        event_ids: g.event_ids,
        event_names: g.event_names,
        suggestion: top ? {
          id: top.venue.id,
          name: top.venue.name,
          address: top.venue.address,
          confidence: top.confidence,
          reason: top.reason,
        } : null,
      }
    })
    .sort((a, b) => b.count - a.count || a.venue_name.localeCompare(b.venue_name))
}
