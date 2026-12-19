const MAX_PUBLIC_LIMIT = 100
const MAX_PUBLIC_PAGE = 1000
const MAX_SEARCH_LENGTH = 200
const SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,238}[a-z0-9])?$/i

const PRIVATE_KEY_PATTERN = /(email|admin_?notes?|notes|needs_review|review_reason|suggested_status|refresh_fail_count|manually_edited_fields|auto_update_enabled|last_checked_at|last_changed_at|created_by|deleted_at|verification_status|audit|changes)/i

const PUBLIC_COMMUNITY_KEYS = ['id', 'name', 'slug', 'website', 'logo_url', 'audience_type', 'event_count']

const PUBLIC_EVENT_KEYS = [
  'id',
  'slug',
  'name',
  'description',
  'event_type',
  'tags',
  'start_at',
  'end_at',
  'start_date',
  'start_time',
  'end_date',
  'end_time',
  'timezone',
  'attendance_mode',
  'venue_name',
  'address',
  'city',
  'online_details',
  'organizer_name',
  'organizer_website',
  'organizer_logo_url',
  'community_id',
  'community',
  'speakers',
  'agenda_items',
  'sponsors',
  'registration_url',
  'registration_fee_type',
  'registration_amount',
  'registration_currency',
  'registration_deadline',
  'registration_status',
  'banner_url',
  'source_url',
  'image_url_400',
  'image_url_800',
  'image_url_1200',
  'image_blur',
  'image_color',
  'image_width',
  'image_height',
]

export function parseSlugParam(value) {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!trimmed || !SLUG_PATTERN.test(trimmed)) return null
  return trimmed
}

function parseBoundedInt(raw, { min = 1, max, label }) {
  if (raw === undefined || raw === null || raw === '') return { value: null }
  if (Array.isArray(raw)) return { error: `${label} must be a single integer.` }
  const text = String(raw).trim()
  if (!/^-?\d+$/.test(text)) return { error: `${label} must be a positive integer.` }
  const parsed = Number.parseInt(text, 10)
  if (!Number.isFinite(parsed) || parsed < min) return { error: `${label} must be at least ${min}.` }
  return { value: Math.min(max, parsed) }
}

export function sanitizeSearchTerm(raw) {
  if (raw === undefined || raw === null) return ''
  const text = Array.isArray(raw) ? String(raw[0] || '') : String(raw)
  return text
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[%_\\]/g, '')
    .trim()
    .slice(0, MAX_SEARCH_LENGTH)
}

export function parsePublicPagination(query = {}, { defaultLimit = MAX_PUBLIC_LIMIT, maxLimit = MAX_PUBLIC_LIMIT, maxPage = MAX_PUBLIC_PAGE } = {}) {
  const rawLimit = query.limit ?? query.page_size
  const limitResult = parseBoundedInt(rawLimit, { min: 1, max: maxLimit, label: 'limit' })
  if (limitResult.error) return { error: limitResult.error }

  const pageResult = parseBoundedInt(query.page, { min: 1, max: maxPage, label: 'page' })
  if (pageResult.error) return { error: pageResult.error }

  const limit = limitResult.value ?? defaultLimit
  const page = pageResult.value ?? 1
  const search = sanitizeSearchTerm(query.search ?? query.q)
  const hasExplicitPaging = limitResult.value !== null || pageResult.value !== null

  return {
    page,
    limit,
    offset: (page - 1) * limit,
    search,
    hasExplicitPaging,
  }
}

function stripPrivateProperties(value) {
  if (Array.isArray(value)) return value.map(stripPrivateProperties)
  if (!value || typeof value !== 'object') return value
  const sanitized = {}
  for (const [key, item] of Object.entries(value)) {
    if (PRIVATE_KEY_PATTERN.test(key)) continue
    sanitized[key] = stripPrivateProperties(item)
  }
  return sanitized
}

export function serializePublicCommunity(row, { includeEventCount = true } = {}) {
  if (!row || typeof row !== 'object') return null
  const out = {}
  for (const key of PUBLIC_COMMUNITY_KEYS) {
    if (key === 'event_count' && !includeEventCount) continue
    if (Object.hasOwn(row, key)) out[key] = row[key]
  }
  return out
}

export function serializePublicEvent(row) {
  if (!row || typeof row !== 'object') return null
  const out = {}
  for (const key of PUBLIC_EVENT_KEYS) {
    if (!Object.hasOwn(row, key)) continue
    if (key === 'community') {
      out.community = row.community ? serializePublicCommunity(row.community, { includeEventCount: false }) : null
    } else if (key === 'online_details' || key === 'speakers' || key === 'agenda_items' || key === 'sponsors') {
      out[key] = stripPrivateProperties(row[key])
    } else {
      out[key] = row[key]
    }
  }
  return out
}
