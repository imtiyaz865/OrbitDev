/**
 * Helpers for the admin event list endpoints.
 *
 * LIST_COLUMNS covers every field read by the admin list views: the event
 * library, Recently Deleted, the Overview "Recent events" list and the weekly
 * update (venue, attendance and registration status). Heavy detail fields such
 * as description, speakers, agenda and extraction metadata are only returned
 * by GET /api/admin/events/:id.
 */
import { TZ } from '../config/timezone.js'

export const BASE_LIST_COLUMNS = [
  'id', 'slug', 'name', 'event_type', 'status',
  'start_at', 'end_at', 'start_date', 'start_time', 'end_date', 'end_time', 'timezone',
  'attendance_mode', 'venue_name', 'address', 'city', 'online_details',
  'organizer_name', 'community_id', 'registration_status', 'banner_url',
  'source_platform', 'source_url', 'verification_status',
  'created_at', 'updated_at', 'deleted_at',
].join(',')

export const REFRESH_LIST_COLUMNS = [
  'needs_review', 'last_checked_at', 'last_changed_at',
  'auto_update_enabled', 'suggested_status', 'review_reason',
]

export const LIST_COLUMNS = [
  BASE_LIST_COLUMNS,
  ...REFRESH_LIST_COLUMNS,
].join(',')

export const BASE_ADMIN_EVENT_DETAIL_COLUMNS = [
  'id', 'slug', 'name', 'description', 'event_type', 'tags',
  'start_at', 'end_at', 'start_date', 'start_time', 'end_date', 'end_time', 'timezone',
  'attendance_mode', 'venue_name', 'address', 'city', 'online_details',
  'organizer_name', 'organizer_website', 'organizer_logo_url', 'community_id',
  'sponsors', 'speakers', 'agenda_items',
  'registration_url', 'registration_fee_type', 'registration_amount',
  'registration_currency', 'registration_deadline', 'registration_status',
  'banner_url', 'original_banner_url', 'source_url', 'source_platform', 'source_title',
  'extraction_status', 'extraction_metadata', 'field_provenance', 'missing_fields',
  'verification_status', 'extracted_at', 'last_verified_at',
  'status', 'created_by', 'created_at', 'updated_at', 'deleted_at',
].join(',')

export const ADMIN_EVENT_DETAIL_COLUMNS = [
  BASE_ADMIN_EVENT_DETAIL_COLUMNS,
  ...REFRESH_LIST_COLUMNS,
  'manually_edited_fields', 'refresh_fail_count', 'venue_id',
  'image_url_400', 'image_url_800', 'image_url_1200',
  'image_blur', 'image_color', 'image_width', 'image_height',
].join(',')

export const RECOVERY_PERIOD_MS = 30 * 24 * 60 * 60 * 1000

export const EVENT_STATUSES = ['draft', 'published', 'archived']
export const SORT_OPTIONS = [
  'upcoming',
  'date_desc',
  'date_asc',
  'created',
  'updated',
  'name_asc',
  'name_desc',
  'organiser_asc',
  // Legacy values kept for backwards compatibility
  'date',
  'name',
]
export const SORT_DIRECTIONS = ['asc', 'desc']
export const WHEN_OPTIONS = ['upcoming', 'weekend', 'next_30_days', 'past']

const MAX_SEARCH_LENGTH = 200
const MAX_PAGE = 1000

/**
 * Validates list query parameters. Unknown status, sort, direction or when values
 * are rejected with a message rather than silently ignored. Paging stays lenient
 * (clamped) to match the previous behaviour.
 */
export function listParams(query = {}) {
  const value = (key) => (typeof query[key] === 'string' ? query[key].trim() : '')
  const status = value('status')
  const sort = value('sort') || 'updated'
  const direction = value('direction') || 'desc'
  const when = value('when')
  if (status && !EVENT_STATUSES.includes(status)) return { error: `Status must be one of: ${EVENT_STATUSES.join(', ')}.` }
  if (!SORT_OPTIONS.includes(sort)) return { error: `Sort must be one of: ${SORT_OPTIONS.join(', ')}.` }
  if (!SORT_DIRECTIONS.includes(direction)) return { error: 'Direction must be asc or desc.' }
  if (when && !WHEN_OPTIONS.includes(when)) return { error: `When must be one of: ${WHEN_OPTIONS.join(', ')}.` }
  const search = value('search').replace(/[%_\\]/g, '').slice(0, MAX_SEARCH_LENGTH)
  const date = value('date')
  if (date && !isCalendarDate(date)) return { error: 'Date must be a valid YYYY-MM-DD calendar date.' }
  const needsReviewParam = value('needs_review').toLowerCase()
  if (needsReviewParam && !['true', 'false'].includes(needsReviewParam)) {
    return { error: 'needs_review must be true or false.' }
  }
  const missingVenueParam = value('missing_venue').toLowerCase()
  if (missingVenueParam && !['true', 'false'].includes(missingVenueParam)) {
    return { error: 'missing_venue must be true or false.' }
  }
  const refreshFailingParam = value('refresh_failing').toLowerCase()
  if (refreshFailingParam && !['true', 'false'].includes(refreshFailingParam)) {
    return { error: 'refresh_failing must be true or false.' }
  }
  const result = {
    date,
    when,
    page: Math.min(MAX_PAGE, Math.max(1, Math.floor(Number(query.page)) || 1)),
    pageSize: Math.min(100, Math.max(1, Math.floor(Number(query.page_size)) || 20)),
    status,
    search,
    sort,
    direction,
  }
  if (needsReviewParam) result.needsReview = needsReviewParam === 'true'
  if (missingVenueParam) result.missingVenue = missingVenueParam === 'true'
  if (refreshFailingParam) result.refreshFailing = refreshFailingParam === 'true'
  return result
}

function addCalendarDays(dateStr, days) {
  const [year, month, day] = dateStr.split('-').map(Number)
  const dt = new Date(Date.UTC(year, month - 1, day + days))
  return dt.toISOString().slice(0, 10)
}

/**
 * Returns the inclusive YYYY-MM-DD date range for a `when` filter in Asia/Kolkata.
 * Returns null if `when` is empty.
 */
export function whenDateRange(when, now = new Date()) {
  if (!when) return null
  const today = indiaToday(now)
  if (when === 'upcoming') {
    return { fromDate: today, toDate: null }
  }
  if (when === 'past') {
    return { fromDate: null, toDate: addCalendarDays(today, -1) }
  }
  if (when === 'next_30_days') {
    return { fromDate: today, toDate: addCalendarDays(today, 30) }
  }
  if (when === 'weekend') {
    const [year, month, day] = today.split('-').map(Number)
    const dow = new Date(Date.UTC(year, month - 1, day)).getUTCDay() // 0=Sun .. 6=Sat
    if (dow === 0) return { fromDate: today, toDate: today }
    if (dow === 6) return { fromDate: today, toDate: addCalendarDays(today, 1) }
    const saturday = addCalendarDays(today, 6 - dow)
    return { fromDate: saturday, toDate: addCalendarDays(saturday, 1) }
  }
  return null
}

/**
 * Resolves a sort + legacy direction pair to a PostgREST ordering descriptor.
 * `upcoming` uses the two-phase split query (future asc, then past desc, then null last).
 */
export function resolveEventSort(sort, direction = 'desc', hasSingleDate = false) {
  if (sort === 'upcoming' || (sort === 'date' && direction === 'asc')) {
    if (hasSingleDate) {
      return { mode: 'single', column: 'start_date', ascending: true, includeTime: true }
    }
    return { mode: 'upcoming' }
  }
  if (sort === 'date_desc' || (sort === 'date' && direction === 'desc')) {
    return { mode: 'single', column: 'start_date', ascending: false, includeTime: true }
  }
  if (sort === 'date_asc') {
    return { mode: 'single', column: 'start_date', ascending: true, includeTime: true }
  }
  if (sort === 'created') {
    return { mode: 'single', column: 'created_at', ascending: false, includeTime: false }
  }
  if (sort === 'name_asc' || (sort === 'name' && direction === 'asc')) {
    return { mode: 'single', column: 'name', ascending: true, includeTime: false }
  }
  if (sort === 'name_desc' || (sort === 'name' && direction === 'desc')) {
    return { mode: 'single', column: 'name', ascending: false, includeTime: false }
  }
  if (sort === 'organiser_asc') {
    return { mode: 'single', column: 'organizer_name', ascending: true, includeTime: false }
  }
  return { mode: 'single', column: 'updated_at', ascending: direction === 'asc', includeTime: false }
}

function isCalendarDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

/**
 * PostgREST `or` filter for events on one Hyderabad calendar day: events with a
 * start instant are matched by that instant within the local day (correct even for
 * records stored with another offset); events without one by their stored date.
 */
export function indiaDayFilter(date) {
  const start = new Date(`${date}T00:00:00+05:30`)
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000)
  return `and(start_at.gte.${start.toISOString()},start_at.lt.${end.toISOString()}),and(start_at.is.null,start_date.eq.${date})`
}

/** Today's date (YYYY-MM-DD) in Hyderabad (Asia/Kolkata), matching how event dates are stored. */
export function indiaToday(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}

/**
 * Computes the "Needs attention" counts for Admin Overview.
 * `today` must be a YYYY-MM-DD calendar date in Asia/Kolkata (indiaToday()).
 */
export function computeNeedsAttentionCounts(events = [], unmatchedVenuesCount = 0, today = indiaToday()) {
  let upcomingNoVenue = 0
  let needsReview = 0
  let upcomingDrafts = 0
  let refreshFailing = 0

  for (const event of events) {
    if (!event || event.deleted_at) continue
    const isUpcoming = Boolean(event.start_date && event.start_date >= today)

    if (event.needs_review) needsReview += 1
    if (isUpcoming && event.status === 'draft') upcomingDrafts += 1
    if (isUpcoming && (event.refresh_fail_count ?? 0) >= 3) refreshFailing += 1
    if (
      isUpcoming
      && event.status === 'published'
      && event.attendance_mode !== 'online'
      && !event.venue_id
      && !(typeof event.venue_name === 'string' && event.venue_name.trim())
    ) {
      upcomingNoVenue += 1
    }
  }

  return {
    upcoming_no_venue: upcomingNoVenue,
    needs_review: needsReview,
    upcoming_drafts: upcomingDrafts,
    refresh_failing: refreshFailing,
    unmatched_venues: Math.max(0, Number(unmatchedVenuesCount) || 0),
  }
}

/**
 * Splits an inclusive row range [from, to] over two ordered groups, where the
 * first group holds `firstCount` rows. Returns the inclusive range to request
 * from each group, or null when a group contributes nothing to this page.
 */
export function splitRange(from, to, firstCount) {
  const upcoming = from < firstCount ? [from, Math.min(to, firstCount - 1)] : null
  const pastFrom = Math.max(from, firstCount) - firstCount
  const pastTo = to - firstCount
  const past = pastTo >= 0 && pastTo >= pastFrom ? [pastFrom, pastTo] : null
  return { upcoming, past }
}

