import { TZ } from '../config/timezone.js'
import { indiaToday } from './adminListing.js'
import { isEmptyOrPlaceholder, reconcileFirecrawlDatesWithJsonLd, scrapeEventWithFirecrawl } from './firecrawlService.js'
import { withGlobalJobLock } from './jobLock.js'
import { invalidatePublicCache } from './publicCache.js'
import { normalizeRegistrationStatus } from './registrationStatus.js'
import { isGenericVenue, matchVenue } from './venueMatching.js'

import { HttpError } from '../utils/httpError.js'

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS
const REFRESH_COOLDOWN_MS = 22 * HOUR_MS
const MAX_LOOKAHEAD_DAYS = 14
const THREE_DAYS_MS = 3 * DAY_MS
const MIN_ALLOWED_DELAY_MS = 2500
const DEFAULT_DELAY_MS = 3000

let activeRefreshRunPromise = null

export function isRefreshJobRunning() {
  return Boolean(activeRefreshRunPromise)
}

// Strict whitelist of fields that auto-refresh is permitted to update automatically.
export const REFRESHABLE_FIELDS = [
  'registration_status',
  'venue_name',
  'address',
]

// Non-whitelisted fields are never auto-updated; changes are logged only as suggestions.
export const SUGGESTION_FIELDS = [
  'registration_url',
  'city',
  'attendance_mode',
  'name',
  'start_date',
  'start_time',
  'end_date',
  'end_time',
  'organizer_name',
]

export const LOCKABLE_FIELDS = [
  ...REFRESHABLE_FIELDS,
  ...SUGGESTION_FIELDS,
  'online_details',
  'description',
  'banner_url',
  'registration_fee_type',
  'registration_amount',
  'registration_currency',
]

const ALLOWED_AUTO_REG_STATUSES = new Set(['open', 'closed', 'sold_out', 'waitlist'])

const GENERIC_LOCATION_TOKENS = new Set([
  'hyderabad',
  'hyd',
  'secunderabad',
  'telangana',
  'tg',
  'ts',
  'india',
  'in',
  'online',
  'virtual',
  'remote',
])

const STOP_WORDS = new Set([
  'the', 'at', 'in', 'on', 'of', 'and', 'for', 'to', 'near', 'opp', 'opposite',
  ...GENERIC_LOCATION_TOKENS,
])

const defaultSleep = (ms) => (ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve())

export function resolveMinDelayMs(explicitDelayMs) {
  if (typeof explicitDelayMs === 'number' && Number.isFinite(explicitDelayMs)) {
    return Math.max(0, explicitDelayMs)
  }
  const envVal = Number(process.env.FIRECRAWL_MIN_DELAY_MS)
  if (Number.isFinite(envVal) && envVal > 0) {
    return Math.max(MIN_ALLOWED_DELAY_MS, envVal)
  }
  return DEFAULT_DELAY_MS
}

export function parseManuallyEditedFields(value) {
  if (Array.isArray(value)) {
    return new Set(value.filter((item) => typeof item === 'string' && item.trim()).map((item) => item.trim()))
  }
  if (value && typeof value === 'object') {
    return new Set(Object.entries(value).filter(([, v]) => Boolean(v)).map(([k]) => k))
  }
  return new Set()
}

function startOfIndiaDayMs(dateString) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ,
    timeZoneName: 'shortOffset',
  }).formatToParts(new Date(`${dateString}T12:00:00Z`)).map(({ type, value }) => [type, value]))
  const offsetMatch = String(parts.timeZoneName || '').match(/^GMT([+-]\d{1,2})(?::(\d{2}))?$/i)
  if (offsetMatch) {
    const sign = offsetMatch[1].startsWith('-') ? '-' : '+'
    const hours = offsetMatch[1].replace(/[+-]/, '').padStart(2, '0')
    const mins = (offsetMatch[2] || '00').padStart(2, '0')
    return Date.parse(`${dateString}T00:00:00${sign}${hours}:${mins}`)
  }
  return Date.parse(`${dateString}T00:00:00+05:30`)
}

function eventSortTimestampMs(event) {
  if (event?.start_at && Number.isFinite(Date.parse(event.start_at))) {
    return Date.parse(event.start_at)
  }
  if (event?.start_date) {
    const time = typeof event.start_time === 'string' && /^\d{2}:\d{2}/.test(event.start_time)
      ? event.start_time.slice(0, 5)
      : '23:59'
    const [hour, minute] = time.split(':').map(Number)
    return startOfIndiaDayMs(event.start_date) + (hour * 60 + minute) * 60 * 1000
  }
  return Number.MAX_SAFE_INTEGER
}

export function isUpcomingEvent(event, now = new Date()) {
  if (!event || event.deleted_at) return false
  const todayIST = indiaToday(now)
  const nowMs = now.getTime()

  if (event.end_at && Number.isFinite(Date.parse(event.end_at))) {
    if (Date.parse(event.end_at) < nowMs) return false
  }

  if (event.start_date) {
    if (event.start_date < todayIST) return false
    return true
  }

  if (event.start_at && Number.isFinite(Date.parse(event.start_at))) {
    return Date.parse(event.start_at) >= startOfIndiaDayMs(todayIST)
  }

  return false
}

export function getRefreshIntervalMs() {
  return DAY_MS
}

export function isWithinRefreshWindow(event, now = new Date(), maxDays = MAX_LOOKAHEAD_DAYS) {
  const todayIST = indiaToday(now)
  const todayStartMs = startOfIndiaDayMs(todayIST)
  const maxDayStartMs = todayStartMs + maxDays * DAY_MS

  if (event?.start_date) {
    const eventDayStartMs = startOfIndiaDayMs(event.start_date)
    return eventDayStartMs >= todayStartMs && eventDayStartMs <= maxDayStartMs
  }
  if (event?.start_at && Number.isFinite(Date.parse(event.start_at))) {
    const eventMs = Date.parse(event.start_at)
    return eventMs >= todayStartMs && eventMs < maxDayStartMs + DAY_MS
  }
  return false
}

export function isEventDueForRefresh(event, now = new Date(), { force = false, ignoreSchedule = false } = {}) {
  if (!event || event.deleted_at) return { due: false, reason: 'deleted' }
  if (!force && event.auto_update_enabled === false) return { due: false, reason: 'auto_update_disabled' }
  if (!event.source_url?.trim()) return { due: false, reason: 'missing_source_url' }
  if (!isUpcomingEvent(event, now)) return { due: false, reason: 'past_event' }
  if (!force && !isWithinRefreshWindow(event, now, MAX_LOOKAHEAD_DAYS)) {
    return { due: false, reason: 'beyond_14_days' }
  }

  if (force || ignoreSchedule) return { due: true, intervalMs: 0 }

  const lastCheckedMs = event.last_checked_at ? Date.parse(event.last_checked_at) : Number.NaN
  if ((event.refresh_fail_count || 0) >= 3 && Number.isFinite(lastCheckedMs)) {
    const elapsedSinceFail = now.getTime() - lastCheckedMs
    if (elapsedSinceFail < DAY_MS) {
      return { due: false, reason: 'failure_cooldown', nextInMs: DAY_MS - elapsedSinceFail }
    }
  }

  if (Number.isFinite(lastCheckedMs)) {
    const elapsed = now.getTime() - lastCheckedMs
    if (elapsed < REFRESH_COOLDOWN_MS) {
      return { due: false, reason: 'checked_within_22h', intervalMs: REFRESH_COOLDOWN_MS, nextInMs: REFRESH_COOLDOWN_MS - elapsed }
    }
  }

  return { due: true, intervalMs: REFRESH_COOLDOWN_MS }
}

export function isRateLimitError(error) {
  return Boolean(
    error?.isRateLimit
    || error?.status === 429
    || error?.statusCode === 429
    || /rate limit/i.test(error?.message || ''),
  )
}

export async function runWithRetry(
  operation,
  {
    maxRetries = 3,
    baseDelayMs = 1000,
    maxRetryWaitMs = 65_000,
    sleep = defaultSleep,
    shouldRetry = (error) => {
      const status = error?.status || error?.statusCode
      if (status === 400 || status === 404 || status === 410) return false
      if (error?.code === 'firecrawl_not_configured') return false
      return true
    },
  } = {},
) {
  let lastError
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      return await operation(attempt)
    } catch (error) {
      lastError = error
      if (attempt >= maxRetries || !shouldRetry(error)) {
        throw error
      }
      const backoffMs = isRateLimitError(error) && Number.isFinite(error?.retryAfterMs) && error.retryAfterMs > 0
        ? Math.min(error.retryAfterMs, maxRetryWaitMs)
        : baseDelayMs * (2 ** attempt)
      await sleep(backoffMs)
    }
  }
  throw lastError
}

function tokenizeLocationWords(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[,.;:!?/()\-–—]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
}

export function isGenericLocationOnly(value) {
  if (isEmptyOrPlaceholder(value) || isGenericVenue(value)) return true
  const tokens = tokenizeLocationWords(value)
  if (!tokens.length) return true
  return tokens.every((token) => GENERIC_LOCATION_TOKENS.has(token))
}

export function canonicalLocationText(value) {
  if (typeof value !== 'string') return ''
  return tokenizeLocationWords(value)
    .join(' ')
    .replace(/(?:\s+(?:india|in))+$/i, '')
    .trim()
}

export function evaluateVenueOrAddressChange(oldRaw, newRaw) {
  if (isEmptyOrPlaceholder(newRaw) || isGenericLocationOnly(newRaw)) {
    return isEmptyOrPlaceholder(oldRaw)
      ? { action: 'unchanged', reason: 'empty_or_generic' }
      : { action: 'skip_empty', reason: 'empty_or_generic' }
  }

  const nextClean = String(newRaw).replace(/\s+/g, ' ').trim()
  if (/^\/[a-z0-9_-]*$/i.test(nextClean)) {
    return isEmptyOrPlaceholder(oldRaw)
      ? { action: 'unchanged', reason: 'empty_or_generic' }
      : { action: 'skip_empty', reason: 'empty_or_generic' }
  }
  if (isEmptyOrPlaceholder(oldRaw) || isGenericLocationOnly(oldRaw)) {
    return { action: 'apply', value: nextClean, reason: 'filled_missing' }
  }

  const prevClean = String(oldRaw).replace(/\s+/g, ' ').trim()
  if (canonicalLocationText(prevClean) === canonicalLocationText(nextClean)) {
    return { action: 'unchanged', reason: 'cosmetic_only' }
  }

  const oldWords = tokenizeLocationWords(prevClean)
  const newWords = tokenizeLocationWords(nextClean)

  const oldWordSet = new Set(oldWords)
  const newWordSet = new Set(newWords)
  const rawOldMain = oldWords.filter((word) => !STOP_WORDS.has(word))
  const oldMainWords = rawOldMain.length ? rawOldMain : oldWords
  const rawNewMain = newWords.filter((word) => !STOP_WORDS.has(word))
  const newMainWords = rawNewMain.length ? rawNewMain : newWords

  const allOldMainInNew = oldMainWords.every((word) => newWordSet.has(word))
  if (allOldMainInNew && newWords.length > oldWords.length) {
    return { action: 'apply', value: nextClean, reason: 'more_detailed_same_place' }
  }

  const sharesSomeWords = newMainWords.some((word) => oldWordSet.has(word))
  if (newWords.length < oldWords.length && sharesSomeWords) {
    return { action: 'skip_less_specific', reason: 'less_specific_fewer_words' }
  }

  return {
    action: 'suggest_review',
    reason: 'different_venue_needs_review',
    suggestedValue: nextClean,
  }
}

function normalizeComparable(field, value) {
  if (isEmptyOrPlaceholder(value)) return null
  if (field === 'registration_status') {
    const normalized = normalizeRegistrationStatus(String(value))
    return normalized || String(value).trim()
  }
  if (typeof value === 'string') return value.replace(/\s+/g, ' ').trim()
  return String(value)
}

export function applyRefreshGuardrails(event, scrapeResult, { now = new Date(), venues = null } = {}) {
  const nowIso = now.toISOString()

  // Guardrail (c): 404 or cancelled -> do not change event fields, flag needs_review & suggest status.
  if (scrapeResult?.notFound) {
    return {
      outcome: 'needs_review',
      reason: 'not_found_404',
      updates: {
        last_checked_at: nowIso,
        needs_review: true,
        suggested_status: 'closed',
        review_reason: `Source URL returned HTTP ${scrapeResult.statusCode || 404}. Verify whether the event moved or was cancelled.`,
      },
      changes: [],
      suggestions: [],
      skippedLocked: [],
      skippedEmpty: [],
      skippedLessSpecific: [],
    }
  }

  if (scrapeResult?.isCancelled) {
    return {
      outcome: 'needs_review',
      reason: 'cancelled_detected',
      updates: {
        last_checked_at: nowIso,
        refresh_fail_count: 0,
        needs_review: true,
        suggested_status: 'cancelled',
        review_reason: 'Source page indicates this event may be cancelled. Confirm before changing registration status.',
      },
      changes: [],
      suggestions: [],
      skippedLocked: [],
      skippedEmpty: [],
      skippedLessSpecific: [],
    }
  }

  const manualFields = parseManuallyEditedFields(event.manually_edited_fields)
  const updates = {
    last_checked_at: nowIso,
    refresh_fail_count: 0,
  }
  const changes = []
  const suggestions = []
  const skippedLocked = []
  const skippedEmpty = []
  const skippedLessSpecific = []
  let flaggedVenueReview = false
  const reviewNotes = []
  const rawScrapedFields = scrapeResult?.fields || {}
  const dateReconciled = reconcileFirecrawlDatesWithJsonLd(rawScrapedFields, {
    jsonLdDates: scrapeResult?.jsonLdDates ?? null,
    pageHtml: scrapeResult?.pageHtml ?? null,
  })
  const scrapedFields = dateReconciled.fields
  if (dateReconciled.needsReview && rawScrapedFields.start_date && rawScrapedFields.start_date !== event.start_date) {
    flaggedVenueReview = true
    reviewNotes.push(dateReconciled.reviewReason)
  }

  // 1. Whitelisted fields ONLY: registration_status, venue_name, address.
  for (const field of REFRESHABLE_FIELDS) {
    if (manualFields.has(field)) {
      skippedLocked.push(field)
      continue
    }

    if (event.venue_id && (field === 'venue_name' || field === 'address')) {
      skippedLocked.push(field)
      continue
    }

    if (field === 'registration_status') {
      const incomingRaw = scrapedFields.registration_status
      const nextVal = normalizeComparable('registration_status', incomingRaw)
      if (!nextVal || !ALLOWED_AUTO_REG_STATUSES.has(nextVal)) {
        if (!isEmptyOrPlaceholder(event.registration_status)) skippedEmpty.push(field)
        continue
      }
      const prevVal = normalizeComparable('registration_status', event.registration_status)
      if (prevVal !== nextVal) {
        const msUntilEvent = eventSortTimestampMs(event) - now.getTime()
        const earlyClosure = (nextVal === 'closed' || nextVal === 'sold_out') && msUntilEvent > THREE_DAYS_MS
        updates.registration_status = nextVal
        changes.push({
          event_id: event.id,
          field,
          old_value: prevVal,
          new_value: nextVal,
          source: 'firecrawl',
          created_at: nowIso,
          ...(earlyClosure ? { note: 'closed_or_sold_out_more_than_3_days_out' } : {}),
        })
      }
      continue
    }

    // venue_name and address quality guards
    const decision = evaluateVenueOrAddressChange(event[field], scrapedFields[field])
    if (decision.action === 'apply') {
      if (field === 'venue_name' && !event.venue_id && Array.isArray(venues) && venues.length > 0) {
        const venueMatch = matchVenue(decision.value, scrapedFields.address, venues)
        if (venueMatch.venue && venueMatch.confidence >= 0.85) {
          updates.venue_id = venueMatch.venue.id
          updates.venue_name = venueMatch.venue.name
          if (venueMatch.venue.address && !manualFields.has('address')) {
            updates.address = venueMatch.venue.address
          }
          changes.push({
            event_id: event.id,
            field,
            old_value: normalizeComparable(field, event[field]),
            new_value: venueMatch.venue.name,
            source: 'firecrawl',
            created_at: nowIso,
          })
          continue
        }
      }
      updates[field] = decision.value
      changes.push({
        event_id: event.id,
        field,
        old_value: normalizeComparable(field, event[field]),
        new_value: decision.value,
        source: 'firecrawl',
        created_at: nowIso,
      })
    } else if (decision.action === 'skip_empty') {
      skippedEmpty.push(field)
    } else if (decision.action === 'skip_less_specific') {
      skippedLessSpecific.push(field)
    } else if (decision.action === 'suggest_review') {
      flaggedVenueReview = true
      reviewNotes.push(`${field} ("${decision.suggestedValue}")`)
      suggestions.push({
        event_id: event.id,
        field,
        old_value: normalizeComparable(field, event[field]),
        new_value: decision.suggestedValue,
        source: 'firecrawl_suggestion',
        created_at: nowIso,
      })
    }
  }

  // 2. Non-whitelisted fields: never applied, optionally logged as firecrawl_suggestion.
  for (const field of SUGGESTION_FIELDS) {
    const incomingRaw = scrapedFields[field]
    if (isEmptyOrPlaceholder(incomingRaw)) continue
    const nextVal = normalizeComparable(field, incomingRaw)
    if (isEmptyOrPlaceholder(nextVal)) continue
    const prevVal = normalizeComparable(field, event[field])
    if (field === 'start_time' || field === 'end_time') {
      const prevMin = prevVal ? prevVal.slice(0, 5) : null
      if (prevMin === nextVal) continue
    }
    if (prevVal !== nextVal) {
      suggestions.push({
        event_id: event.id,
        field,
        old_value: prevVal,
        new_value: nextVal,
        source: 'firecrawl_suggestion',
        created_at: nowIso,
      })
    }
  }

  if (flaggedVenueReview) {
    updates.needs_review = true
    updates.review_reason = `Firecrawl detected a different ${reviewNotes.join(' and ')}. Existing value preserved.`
  }

  if (changes.length > 0) {
    updates.last_changed_at = nowIso
    updates.updated_at = nowIso
  }

  const outcome = changes.length > 0
    ? 'updated'
    : flaggedVenueReview
      ? 'needs_review'
      : 'unchanged'

  return {
    outcome,
    updates,
    changes,
    suggestions,
    skippedLocked,
    skippedEmpty,
    skippedLessSpecific,
  }
}

export function applyRefreshFailure(event, error, { now = new Date() } = {}) {
  const safeReason = String(error?.message || 'Unknown scrape error').slice(0, 300)
  // Rate-limit failures must NEVER count toward refresh_fail_count or needs_review.
  if (isRateLimitError(error)) {
    return {
      outcome: 'rate_limited',
      rateLimited: true,
      failCount: Number(event?.refresh_fail_count) || 0,
      needsReview: false,
      error: safeReason,
      updates: null,
    }
  }

  const nowIso = now.toISOString()
  const nextFailCount = (Number(event?.refresh_fail_count) || 0) + 1
  const updates = {
    last_checked_at: nowIso,
    refresh_fail_count: nextFailCount,
  }
  // Guardrail (d): after 3 consecutive failures set needs_review = true and stop retrying until next day.
  if (nextFailCount >= 3) {
    updates.needs_review = true
    updates.review_reason = `Auto-refresh failed ${nextFailCount} consecutive times (${safeReason}). Retries paused until tomorrow.`
  }
  return {
    outcome: 'failed',
    rateLimited: false,
    failCount: nextFailCount,
    needsReview: nextFailCount >= 3,
    error: safeReason,
    updates,
  }
}

function dbChangeRow({ event_id, field, old_value, new_value, source, created_at }) {
  return { event_id, field, old_value, new_value, source, created_at }
}

export async function refreshSingleEvent(
  supabase,
  event,
  {
    dryRun = false,
    now = new Date(),
    scrapeEvent = scrapeEventWithFirecrawl,
    maxRetries = 3,
    retryBaseMs = 1000,
    maxRetryWaitMs = 65_000,
    sleep = defaultSleep,
    logSuggestions = true,
  } = {},
) {
  if (!event?.source_url?.trim()) {
    return { id: event?.id, name: event?.name, outcome: 'skipped', reason: 'missing_source_url', changes: [], suggestions: [] }
  }

  let outcome
  let fromCache = false
  let firecrawlCalls = 0
  try {
    const scrapeResult = await runWithRetry(
      async () => {
        const res = await scrapeEvent(event.source_url, { supabase, dryRun })
        if (!res?.fromCache) firecrawlCalls += 1
        return res
      },
      { maxRetries, baseDelayMs: retryBaseMs, maxRetryWaitMs, sleep },
    )
    fromCache = Boolean(scrapeResult?.fromCache)
    let venues = null
    if (!event.venue_id && supabase) {
      try {
        const { data: venueRows, error: venueErr } = await supabase.from('venues').select('id,name,address,city,aliases')
        if (!venueErr && Array.isArray(venueRows)) venues = venueRows
      } catch {
        venues = null
      }
    }
    outcome = applyRefreshGuardrails(event, scrapeResult, { now, venues })
  } catch (error) {
    // Count failed live scrape attempts (each thrown attempt without cache hit consumed a call attempt unless unconfigured/SSRF blocked).
    if (!error?.fromCache && error?.code !== 'firecrawl_not_configured' && error?.status !== 400) {
      firecrawlCalls = Math.max(firecrawlCalls, 1)
    }
    const failure = applyRefreshFailure(event, error, { now })
    if (!dryRun && supabase && failure.updates) {
      const { error: updateErr } = await supabase
        .from('events')
        .update(failure.updates)
        .eq('id', event.id)
      if (updateErr) console.warn(`Could not record refresh failure for event ${event.id}:`, updateErr.message)
    }
    return {
      id: event.id,
      name: event.name,
      source_url: event.source_url,
      fromCache,
      firecrawlCalls,
      changes: [],
      suggestions: [],
      ...failure,
    }
  }

  if (!dryRun && supabase) {
    const { data: updatedEvent, error: updateErr } = await supabase
      .from('events')
      .update(outcome.updates)
      .eq('id', event.id)
      .select()
      .maybeSingle()
    if (updateErr) throw updateErr

    const changeRows = [
      ...outcome.changes.map(dbChangeRow),
      ...(logSuggestions ? outcome.suggestions.map(dbChangeRow) : []),
    ]
    if (changeRows.length > 0) {
      const { error: changeErr } = await supabase.from('event_changes').insert(changeRows)
      if (changeErr) {
        console.warn(`Could not insert event_changes for event ${event.id}:`, changeErr.message)
      }
      if (outcome.changes.length > 0) {
        invalidatePublicCache()
      }
    }

    return {
      id: event.id,
      name: event.name,
      source_url: event.source_url,
      fromCache,
      firecrawlCalls,
      event: updatedEvent || { ...event, ...outcome.updates },
      ...outcome,
    }
  }

  return {
    id: event.id,
    name: event.name,
    source_url: event.source_url,
    fromCache,
    firecrawlCalls,
    ...outcome,
  }
}

async function executeAutoRefreshJob({
  supabase,
  dryRun = false,
  force = false,
  now = new Date(),
  scrapeEvent = scrapeEventWithFirecrawl,
  concurrency = 1,
  delayMs,
  maxRetries = 3,
  retryBaseMs = 1000,
  maxRetryWaitMs = 65_000,
  maxConsecutiveRateLimits = 2,
  sleep = defaultSleep,
  logSuggestions = true,
} = {}) {
  const effectiveDelayMs = resolveMinDelayMs(delayMs)
  const effectiveConcurrency = Math.max(1, Number(concurrency) || 1)
  const todayIST = indiaToday(now)

  const REFRESH_EVENT_COLUMNS = [
    'id', 'name', 'source_url', 'status', 'start_date', 'start_time', 'end_date', 'end_time',
    'timezone', 'attendance_mode', 'venue_name', 'address', 'city', 'venue_id',
    'organizer_name', 'registration_url', 'registration_status', 'online_details',
    'description', 'banner_url', 'registration_fee_type', 'registration_amount', 'registration_currency',
    'auto_update_enabled', 'last_checked_at', 'last_changed_at', 'refresh_fail_count',
    'needs_review', 'manually_edited_fields', 'suggested_status', 'review_reason', 'field_provenance',
  ].join(',')

  const { data: rows, error } = await supabase
    .from('events')
    .select(REFRESH_EVENT_COLUMNS)
    .is('deleted_at', null)
    .not('source_url', 'is', null)
    .gte('start_date', todayIST)
    .order('start_date', { ascending: true })

  if (error) throw error

  // Priority: nearest upcoming events first.
  const upcomingEvents = (rows || [])
    .filter((event) => isUpcomingEvent(event, now))
    .sort((a, b) => eventSortTimestampMs(a) - eventSortTimestampMs(b))

  const dueEvents = []
  const skipped = []

  for (const event of upcomingEvents) {
    const schedule = isEventDueForRefresh(event, now, { force, ignoreSchedule: dryRun })
    if (schedule.due) {
      dueEvents.push(event)
    } else {
      skipped.push({ id: event.id, name: event.name, reason: schedule.reason })
    }
  }

  const dailyBudget = Math.max(1, Number(process.env.FIRECRAWL_DAILY_BUDGET) || 300)
  let callsToday = 0
  if (!dryRun) {
    try {
      const { data: usageRow } = await supabase
        .from('firecrawl_usage_daily')
        .select('calls_count')
        .eq('usage_date', todayIST)
        .maybeSingle()
      callsToday = usageRow?.calls_count ?? 0
    } catch {
      callsToday = 0
    }
  }
  const remainingBudget = Math.max(0, dailyBudget - callsToday)

  const processed = []
  let consecutiveRateLimits = 0
  let stoppedEarly = false
  let liveCallsMade = 0

  for (let i = 0; i < dueEvents.length; i += effectiveConcurrency) {
    if (!dryRun && liveCallsMade >= remainingBudget) {
      stoppedEarly = true
      for (let j = i; j < dueEvents.length; j += 1) {
        skipped.push({ id: dueEvents[j].id, name: dueEvents[j].name, reason: 'daily_budget_reached' })
      }
      break
    }
    if (stoppedEarly) {
      for (let j = i; j < dueEvents.length; j += 1) {
        skipped.push({ id: dueEvents[j].id, name: dueEvents[j].name, reason: 'rate_limit_batch_stopped' })
      }
      break
    }

    const batch = dueEvents.slice(i, i + effectiveConcurrency)
    const batchResults = []
    for (const event of batch) {
      if (liveCallsMade > 0 && effectiveDelayMs > 0) {
        await sleep(effectiveDelayMs)
      }
      let item
      try {
        item = await refreshSingleEvent(supabase, event, {
          dryRun,
          now,
          scrapeEvent,
          maxRetries,
          retryBaseMs,
          maxRetryWaitMs,
          sleep,
          logSuggestions,
        })
      } catch (itemError) {
        console.error('[refresh][event] unexpected failure:', {
          eventId: event?.id,
          name: event?.name,
          message: itemError?.message || String(itemError),
          stack: itemError?.stack || null,
        })
        item = {
          id: event?.id,
          name: event?.name,
          source_url: event?.source_url,
          fromCache: false,
          firecrawlCalls: 0,
          outcome: 'failed',
          reason: itemError?.message || 'unexpected_error',
          changes: [],
          suggestions: [],
        }
      }
      if (!item.fromCache) {
        liveCallsMade += 1
      }
      batchResults.push(item)
      if (item.outcome === 'rate_limited') {
        consecutiveRateLimits += 1
        if (consecutiveRateLimits >= maxConsecutiveRateLimits) {
          stoppedEarly = true
        }
      } else {
        consecutiveRateLimits = 0
      }
    }
    processed.push(...batchResults)
  }

  const updatedByField = {}
  const suggestionsByField = {}
  let suggestionsCount = 0
  let firecrawlCallsUsed = 0
  for (const item of processed) {
    firecrawlCallsUsed += item.firecrawlCalls || 0
    for (const change of item.changes || []) {
      updatedByField[change.field] = (updatedByField[change.field] || 0) + 1
    }
    for (const suggestion of item.suggestions || []) {
      suggestionsCount += 1
      suggestionsByField[suggestion.field] = (suggestionsByField[suggestion.field] || 0) + 1
    }
  }

  return {
    dryRun,
    checkedAt: now.toISOString(),
    totalUpcoming: upcomingEvents.length,
    dueCount: dueEvents.length,
    updatedCount: processed.filter((item) => item.outcome === 'updated').length,
    unchangedCount: processed.filter((item) => item.outcome === 'unchanged').length,
    needsReviewCount: processed.filter((item) => item.outcome === 'needs_review').length,
    failedCount: processed.filter((item) => item.outcome === 'failed').length,
    rateLimitedCount: processed.filter((item) => item.outcome === 'rate_limited').length,
    stoppedEarly,
    skippedCount: skipped.length,
    updatedByField,
    suggestionsCount,
    suggestionsByField,
    firecrawlCallsUsed,
    cachedCount: processed.filter((item) => item.fromCache).length,
    liveCount: processed.filter((item) => !item.fromCache).length,
    items: processed,
    skipped,
  }
}

export async function runAutoRefreshJob(options = {}) {
  if (activeRefreshRunPromise) {
    const error = new HttpError(409, 'Auto-refresh job is already running.')
    error.code = 'refresh_in_progress'
    throw error
  }
  const runPromise = withGlobalJobLock('firecrawl_refresh', () => executeAutoRefreshJob(options))
  activeRefreshRunPromise = runPromise
  try {
    return await runPromise
  } finally {
    if (activeRefreshRunPromise === runPromise) {
      activeRefreshRunPromise = null
    }
  }
}
