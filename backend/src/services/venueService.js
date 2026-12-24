import { z } from 'zod'
import { TZ } from '../config/timezone.js'
import {
  AMENITY_VALUES,
  COST_TYPE_VALUES,
  VENUE_TYPE_VALUES,
} from '../config/venueOptions.js'
import { isGenericVenue, matchVenue, normalizeVenue } from './venueMatching.js'

export const BASE_VENUE_COLUMNS = 'id,name,address,city,maps_url,aliases,created_at,updated_at'
export const EXTENDED_VENUE_COLUMNS = 'id,name,address,city,maps_url,aliases,area,capacity,venue_type,cost_type,amenities,created_at,updated_at'

export const VENUE_SORT_OPTIONS = ['name', 'capacity', 'events', 'upcoming', 'last', 'created']
const MAX_SEARCH_LENGTH = 200
const MAX_PAGE = 1000
const DEFAULT_PAGE_SIZE = 20

function isHttpUrl(value) {
  try {
    const parsed = new URL(value)
    return ['http:', 'https:'].includes(parsed.protocol) && !parsed.username && !parsed.password
  } catch {
    return false
  }
}

export function isMissingVenueFilterColumnError(error) {
  const message = error?.message || ''
  return error?.code === '42703'
    || error?.code === 'PGRST204'
    || /column .* does not exist/i.test(message)
    || /could not find the ['"]?[^'"]+['"]? column/i.test(message)
}

const optionalText = (max = 500) => z.preprocess(
  (v) => (typeof v === 'string' && v.trim() === '' ? null : v),
  z.string().trim().max(max).nullable().optional(),
)

const optionalUrl = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() === '' ? null : v),
  z.string().trim().max(2048).url().refine(isHttpUrl, 'Use an HTTP or HTTPS URL.').nullable().optional(),
)

const optionalCapacity = z.preprocess(
  (v) => {
    if (v === undefined) return undefined
    if (v === null || (typeof v === 'string' && v.trim() === '')) return null
    const num = Number(v)
    return Number.isFinite(num) ? num : v
  },
  z.number({ invalid_type_error: 'Capacity must be a whole number.' })
    .int('Capacity must be a whole number.')
    .min(0, 'Capacity cannot be negative.')
    .max(1000000, 'Capacity is too large.')
    .nullable()
    .optional(),
)

const optionalFixedEnum = (values, label) => z.preprocess(
  (v) => (typeof v === 'string' && v.trim() === '' ? null : v),
  z.enum(values, {
    errorMap: () => ({ message: `${label} must be one of: ${values.join(', ')}.` }),
  }).nullable().optional(),
)

const optionalAmenities = z.preprocess(
  (v) => {
    if (v === undefined) return undefined
    if (v === null) return null
    if (Array.isArray(v)) {
      const cleaned = [...new Set(v.map((item) => String(item || '').trim()).filter(Boolean))]
      return cleaned.length > 0 ? cleaned : null
    }
    return v
  },
  z.array(z.enum(AMENITY_VALUES, {
    errorMap: () => ({ message: `Amenities must be from: ${AMENITY_VALUES.join(', ')}.` }),
  })).max(AMENITY_VALUES.length).nullable().optional(),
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
  area: optionalText(120),
  capacity: optionalCapacity,
  venue_type: optionalFixedEnum(VENUE_TYPE_VALUES, 'Venue type'),
  cost_type: optionalFixedEnum(COST_TYPE_VALUES, 'Cost type'),
  amenities: optionalAmenities,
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

function escapeIlikeLiteral(value) {
  return String(value || '').replace(/[\\%_]/g, (ch) => `\\${ch}`)
}

function parseNonNegativeInt(raw, label) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return { value: null }
  const text = String(raw).trim()
  if (!/^\d+$/.test(text)) return { error: `${label} must be a whole non-negative number.` }
  const parsed = Number(text)
  if (!Number.isSafeInteger(parsed) || parsed < 0 || parsed > 1000000) {
    return { error: `${label} must be between 0 and 1000000.` }
  }
  return { value: parsed }
}

export function parseVenueListQuery(query = {}) {
  const str = (key) => (typeof query[key] === 'string' ? query[key].trim() : '')
  const sort = str('sort') || 'name'
  if (!VENUE_SORT_OPTIONS.includes(sort)) {
    return { error: `Sort must be one of: ${VENUE_SORT_OPTIONS.join(', ')}.` }
  }
  const order = str('order') === 'desc' ? 'desc' : 'asc'
  const search = str('search').slice(0, MAX_SEARCH_LENGTH)
  const area = str('area').slice(0, 120)

  const venueType = str('venue_type')
  if (venueType && !VENUE_TYPE_VALUES.includes(venueType)) {
    return { error: `venue_type must be one of: ${VENUE_TYPE_VALUES.join(', ')}.` }
  }

  const costType = str('cost_type')
  if (costType && !COST_TYPE_VALUES.includes(costType)) {
    return { error: `cost_type must be one of: ${COST_TYPE_VALUES.join(', ')}.` }
  }

  const rawAmenities = Array.isArray(query.amenities)
    ? query.amenities.flatMap((v) => String(v).split(','))
    : typeof query.amenities === 'string'
      ? query.amenities.split(',')
      : []
  const amenities = [...new Set(rawAmenities.map((item) => item.trim()).filter(Boolean))]
  for (const amenity of amenities) {
    if (!AMENITY_VALUES.includes(amenity)) {
      return { error: `amenities must be from: ${AMENITY_VALUES.join(', ')}.` }
    }
  }

  const minRes = parseNonNegativeInt(query.capacity_min, 'capacity_min')
  if (minRes.error) return { error: minRes.error }
  const maxRes = parseNonNegativeInt(query.capacity_max, 'capacity_max')
  if (maxRes.error) return { error: maxRes.error }
  if (minRes.value !== null && maxRes.value !== null && maxRes.value < minRes.value) {
    return { error: 'capacity_max must be greater than or equal to capacity_min.' }
  }

  const incompleteRaw = str('incomplete').toLowerCase()
  if (incompleteRaw && !['true', 'false'].includes(incompleteRaw)) {
    return { error: 'incomplete must be true or false.' }
  }
  const incomplete = incompleteRaw === 'true'

  const hasPagination = query.page !== undefined || query.page_size !== undefined
  const page = Math.min(MAX_PAGE, Math.max(1, Math.floor(Number(query.page)) || 1))
  const pageSize = Math.min(100, Math.max(1, Math.floor(Number(query.page_size)) || DEFAULT_PAGE_SIZE))

  return {
    sort,
    order,
    search,
    area,
    venueType,
    costType,
    amenities,
    capacityMin: minRes.value,
    capacityMax: maxRes.value,
    incomplete,
    hasPagination,
    page,
    pageSize,
  }
}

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
    if (sort === 'capacity') {
      const aCap = typeof a.capacity === 'number' ? a.capacity : null
      const bCap = typeof b.capacity === 'number' ? b.capacity : null
      if (aCap === null && bCap !== null) return 1
      if (aCap !== null && bCap === null) return -1
      if (aCap !== null && bCap !== null && aCap !== bCap) return (aCap - bCap) * dir
      return venueSortKey(a.name).localeCompare(venueSortKey(b.name))
    }

    let cmp = 0
    if (sort === 'events') {
      cmp = (a.event_count || 0) - (b.event_count || 0)
    } else if (sort === 'upcoming') {
      cmp = (a.upcoming_count || 0) - (b.upcoming_count || 0)
    } else if (sort === 'last') {
      cmp = String(a.last_event_date || '').localeCompare(String(b.last_event_date || ''))
    } else if (sort === 'created') {
      cmp = String(a.created_at || '').localeCompare(String(b.created_at || ''))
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

export function isVenueIncomplete(venue) {
  return !venue.area
    || venue.capacity === null
    || venue.capacity === undefined
    || !venue.venue_type
    || !venue.cost_type
    || !Array.isArray(venue.amenities)
    || venue.amenities.length === 0
}

function applyVenueSqlFilters(query, filters) {
  let next = query
  if (filters.area) next = next.ilike('area', escapeIlikeLiteral(filters.area))
  if (filters.venueType) next = next.eq('venue_type', filters.venueType)
  if (filters.costType) next = next.eq('cost_type', filters.costType)
  if (filters.capacityMin !== null && filters.capacityMin !== undefined) {
    next = next.gte('capacity', filters.capacityMin)
  }
  if (filters.capacityMax !== null && filters.capacityMax !== undefined) {
    next = next.lte('capacity', filters.capacityMax)
  }
  if (filters.amenities?.length) next = next.contains('amenities', filters.amenities)
  if (filters.incomplete) {
    next = next.or('area.is.null,capacity.is.null,venue_type.is.null,cost_type.is.null,amenities.is.null')
  }
  return next
}

function hasNewColumnFiltersOrSort(filters) {
  return Boolean(
    filters.area
    || filters.venueType
    || filters.costType
    || filters.capacityMin !== null && filters.capacityMin !== undefined
    || filters.capacityMax !== null && filters.capacityMax !== undefined
    || (filters.amenities && filters.amenities.length > 0)
    || filters.incomplete
    || filters.sort === 'capacity',
  )
}

async function fetchEventStatsByVenue(supabase, venueIds = null) {
  if (Array.isArray(venueIds) && venueIds.length === 0) return new Map()
  let query = supabase
    .from('events')
    .select('id,venue_id,start_date,community_id,organizer_name')
    .is('deleted_at', null)

  if (Array.isArray(venueIds)) {
    query = query.in('venue_id', venueIds)
  } else {
    query = query.not('venue_id', 'is', null).limit(5000)
  }

  const { data: events, error: eventsError } = await query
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
  return statsById
}

function enrichVenueRow(venue, statsById) {
  const st = statsById.get(venue.id)
  const amenities = Array.isArray(venue.amenities) && venue.amenities.length > 0 ? venue.amenities : null
  return {
    ...venue,
    area: venue.area ?? null,
    capacity: venue.capacity ?? null,
    venue_type: venue.venue_type ?? null,
    cost_type: venue.cost_type ?? null,
    amenities,
    aliases: Array.isArray(venue.aliases) ? venue.aliases : [],
    event_count: st?.event_count || 0,
    upcoming_count: st?.upcoming_count || 0,
    last_event_date: st?.last_event_date || null,
    community_count: st?.communities.size || 0,
  }
}

async function fetchVenueFacets(supabase) {
  const { data, error } = await supabase
    .from('venues')
    .select('area,capacity,venue_type,cost_type,amenities')
  if (error) {
    if (isMissingVenueFilterColumnError(error)) {
      return { areas: [], incomplete_count: 0 }
    }
    throw error
  }
  const areaMap = new Map()
  let incompleteCount = 0
  for (const row of data || []) {
    const trimmedArea = typeof row.area === 'string' ? row.area.trim() : ''
    if (trimmedArea) {
      const key = trimmedArea.toLowerCase()
      if (!areaMap.has(key)) areaMap.set(key, trimmedArea)
    }
    if (isVenueIncomplete(row)) incompleteCount += 1
  }
  const areas = [...areaMap.values()].sort((a, b) => a.localeCompare(b))
  return { areas, incomplete_count: incompleteCount }
}

export async function listVenuesWithStats(supabase, options = {}) {
  const {
    sort = 'name',
    order = 'asc',
    search = '',
    area = '',
    venueType = '',
    costType = '',
    amenities = [],
    capacityMin = null,
    capacityMax = null,
    incomplete = false,
    hasPagination = false,
    page = 1,
    pageSize = DEFAULT_PAGE_SIZE,
  } = options

  const filters = {
    sort,
    order,
    search,
    area,
    venueType,
    costType,
    amenities,
    capacityMin,
    capacityMax,
    incomplete,
  }

  // Fast SQL-paginated path when sorting by DB-indexed columns and no multi-field alias search is active.
  const canSqlPaginate = hasPagination && !search && ['name', 'capacity', 'created'].includes(sort)
  if (canSqlPaginate) {
    const from = (page - 1) * pageSize
    const to = from + pageSize - 1
    const sortColumn = sort === 'created' ? 'created_at' : sort
    const runSqlPage = (columns) => {
      let query = applyVenueSqlFilters(
        supabase.from('venues').select(columns, { count: 'exact' }),
        filters,
      )
      query = query
        .order(sortColumn, { ascending: order === 'asc', nullsFirst: false })
        .order('id', { ascending: true })
        .range(from, to)
      return query
    }

    let { data: pageRows, error: venuesError, count } = await runSqlPage(EXTENDED_VENUE_COLUMNS)
    if (venuesError && isMissingVenueFilterColumnError(venuesError) && !hasNewColumnFiltersOrSort(filters)) {
      ;({ data: pageRows, error: venuesError, count } = await runSqlPage(BASE_VENUE_COLUMNS))
    }
    if (venuesError) throw venuesError

    const rows = pageRows || []
    const venueIds = rows.map((row) => row.id)
    const [statsById, facets] = await Promise.all([
      fetchEventStatsByVenue(supabase, venueIds),
      fetchVenueFacets(supabase),
    ])

    const enriched = rows.map((row) => enrichVenueRow(row, statsById))
    const total = count ?? enriched.length
    return {
      data: enriched,
      pagination: {
        page,
        page_size: pageSize,
        total,
        total_pages: Math.max(1, Math.ceil(total / pageSize)),
      },
      facets,
    }
  }

  // General path: apply SQL attribute filters, then handle alias/address search and/or event-count sorts.
  const runFilteredQuery = (columns) => applyVenueSqlFilters(
    supabase.from('venues').select(columns),
    filters,
  )

  let { data: venues, error: venuesError } = await runFilteredQuery(EXTENDED_VENUE_COLUMNS)
  if (venuesError && isMissingVenueFilterColumnError(venuesError) && !hasNewColumnFiltersOrSort(filters)) {
    ;({ data: venues, error: venuesError } = await runFilteredQuery(BASE_VENUE_COLUMNS))
  }
  if (venuesError) throw venuesError

  const q = String(search || '').trim().toLowerCase()
  const matchedVenues = (venues || []).filter((v) => {
    if (!q) return true
    if (v.name.toLowerCase().includes(q)) return true
    if (v.address && v.address.toLowerCase().includes(q)) return true
    if (v.area && v.area.toLowerCase().includes(q)) return true
    const aliases = Array.isArray(v.aliases) ? v.aliases : []
    return aliases.some((a) => a.toLowerCase().includes(q))
  })

  const needsAllStats = ['events', 'upcoming', 'last'].includes(sort)
  let statsById
  if (!hasPagination || needsAllStats) {
    statsById = await fetchEventStatsByVenue(
      supabase,
      matchedVenues.length ? matchedVenues.map((v) => v.id) : [],
    )
  }

  const preEnriched = matchedVenues.map((v) => enrichVenueRow(v, statsById || new Map()))
  const sorted = sortVenues(preEnriched, { sort, order })

  if (!hasPagination) {
    return { data: sorted }
  }

  const total = sorted.length
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const safePage = Math.min(page, totalPages)
  const from = (safePage - 1) * pageSize
  let pageItems = sorted.slice(from, from + pageSize)

  if (!needsAllStats && pageItems.length > 0) {
    const pageStats = await fetchEventStatsByVenue(supabase, pageItems.map((v) => v.id))
    pageItems = pageItems.map((v) => enrichVenueRow(v, pageStats))
  }

  const facets = await fetchVenueFacets(supabase)
  return {
    data: pageItems,
    pagination: {
      page: safePage,
      page_size: pageSize,
      total,
      total_pages: totalPages,
    },
    facets,
  }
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
