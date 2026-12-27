import express, { Router } from 'express'
import sharp from 'sharp'
import { z } from 'zod'
import { TZ } from '../config/timezone.js'
import { requireOwner } from '../middleware/requireOwner.js'
import { extractEventFromUrl } from '../services/extractEvent.js'
import { extractEventWithFallback } from '../services/firecrawlService.js'
import {
  LOCKABLE_FIELDS,
  parseManuallyEditedFields,
  refreshSingleEvent,
} from '../services/eventRefreshService.js'
import { createEventWorkbook } from '../services/eventWorkbook.js'
import { eventSchema, prepareEventUpdate } from '../services/eventValidation.js'
import { recordUntitledImport } from '../services/failedImport.js'
import { emailConfiguration, fetchAllEvents, sendImmediateEventReport } from '../services/monthlyReports.js'
import { geminiConfiguration } from '../services/geminiResearch.js'
import { getSupabase } from '../services/supabase.js'
import { seedDefaultCollaborations } from '../services/collaborationDefaults.js'
import { duplicateMessage, findDuplicateEvents } from '../services/duplicateDetection.js'
import { matchCommunity } from '../services/communityMatching.js'
import { applyVenue, isGenericVenue, matchVenue } from '../services/venueMatching.js'
import {
  buildMergedVenueAliases,
  deduplicateAliases,
  getUnmatchedVenueGroups,
  listVenuesWithStats,
  parseVenueListQuery,
  venueLinkSchema,
  venueMergeSchema,
  venueSchema,
  venueUpdateSchema,
} from '../services/venueService.js'
import {
  getSponsorDetail,
  importSponsorsFromEvents,
  listSponsorsSummary,
  previewSponsorsFromEvents,
  processAndUploadSponsorLogo,
  sponsorSchema,
  sponsorUpdateSchema,
  sponsorshipSchema,
} from '../services/sponsorService.js'
import {
  generateOrganiserPassword,
  hashPassword,
  validateCustomOrganiserPassword,
} from '../services/organiserAuthService.js'
import { eventAttendanceSchema } from '../services/organiserDataService.js'
import {
  EVENT_IMAGE_COLUMNS,
  MAX_MANUAL_UPLOAD_BYTES,
  applyEventImageResult,
  clearEventImageMetadata,
  ingestEventBanner,
  ingestEventBannerBuffer,
  isHostedEventImagesUrl,
} from '../services/eventImageService.js'
import { invalidatePublicCache } from '../services/publicCache.js'
import { rebuildPublicSnapshot, scheduleSnapshotRebuild } from '../services/publicSnapshot.js'
import {
  communitySchema,
  communityUpdateSchema,
  listExistingCommunitySlugsAndNames,
  slugifyCommunityName,
  syncEventCommunityLink,
  uniqueCommunitySlug,
  uploadCommunityLogo,
} from '../services/communityService.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { collaborationEndDateMigrationMessage } from '../utils/collaborationMigration.js'
import { sendError } from '../utils/httpError.js'
import {
  ADMIN_EVENT_DETAIL_COLUMNS,
  BASE_ADMIN_EVENT_DETAIL_COLUMNS,
  BASE_LIST_COLUMNS,
  LIST_COLUMNS,
  RECOVERY_PERIOD_MS,
  computeNeedsAttentionCounts,
  indiaDayFilter,
  indiaToday,
  listParams,
  resolveEventSort,
  splitRange,
  whenDateRange,
} from '../services/adminListing.js'

export const adminRouter = Router()
for (const method of ['get', 'post', 'patch', 'put', 'delete']) {
  const original = adminRouter[method].bind(adminRouter)
  adminRouter[method] = (path, ...handlers) => original(
    path,
    ...handlers.map((handler) => (typeof handler === 'function' && handler.length <= 3 ? asyncHandler(handler) : handler)),
  )
}
adminRouter.use(asyncHandler(requireOwner))
adminRouter.use((request, response, next) => {
  response.setHeader('Cache-Control', 'private, no-store')
  if (['POST', 'PATCH', 'PUT', 'DELETE'].includes(request.method)) {
    response.on('finish', () => {
      if (response.statusCode >= 200 && response.statusCode < 400) {
        invalidatePublicCache()
        if (request.path !== '/snapshot/rebuild') {
          scheduleSnapshotRebuild()
        }
      }
    })
  }
  next()
})
adminRouter.param('id', (request, response, next, id) => {
  if (!z.string().uuid().safeParse(id).success) {
    const entity = request.path.startsWith('/communities/')
      ? 'Community ID'
      : request.path.startsWith('/venues/')
        ? 'Venue ID'
        : request.path.startsWith('/sponsors/')
          ? 'Sponsor ID'
          : request.path.startsWith('/sponsorships/')
            ? 'Sponsorship ID'
            : request.path.startsWith('/organisers/')
              ? 'Organiser ID'
              : 'Event ID'
    return response.status(400).json({ error: { message: `${entity} must be a valid UUID.` } })
  }
  return next()
})

function duplicateConflict(response, duplicates) {
  return response.status(409).json({ error: { message: duplicateMessage(duplicates), code: 'duplicate_event', duplicates } })
}

const REFRESH_TRACKING_COLUMNS = [
  'last_checked_at',
  'last_changed_at',
  'refresh_fail_count',
  'needs_review',
  'manually_edited_fields',
  'auto_update_enabled',
  'suggested_status',
  'review_reason',
]

function isMissingImageColumnError(error) {
  const message = error?.message || ''
  return error?.code === '42703'
    || error?.code === 'PGRST204'
    || /column .* does not exist/i.test(message)
    || /could not find the ['"]?[^'"]+['"]? column/i.test(message)
}

function extractMissingColumnName(error) {
  const message = error?.message || ''
  const pgrstMatch = message.match(/Could not find the ['"]([^'"]+)['"] column/i)
  if (pgrstMatch) return pgrstMatch[1]
  const pgMatch = message.match(/column\s+(?:"?[a-z0-9_]+"?\.)?"?([a-z0-9_]+)"?\s+(?:of relation\s+"?[a-z0-9_]+"?\s+)?does not exist/i)
  return pgMatch ? pgMatch[1] : null
}

function stripMissingColumnsForError(row, error) {
  const missingColumn = extractMissingColumnName(error)
  const copy = { ...row }
  let stripped = false
  if (missingColumn && EVENT_IMAGE_COLUMNS.includes(missingColumn)) {
    for (const col of EVENT_IMAGE_COLUMNS) {
      if (Object.hasOwn(copy, col)) {
        delete copy[col]
        stripped = true
      }
    }
  } else if (missingColumn && REFRESH_TRACKING_COLUMNS.includes(missingColumn)) {
    for (const col of REFRESH_TRACKING_COLUMNS) {
      if (Object.hasOwn(copy, col)) {
        delete copy[col]
        stripped = true
      }
    }
  } else if (missingColumn && Object.hasOwn(copy, missingColumn)) {
    delete copy[missingColumn]
    stripped = true
  }
  if (!stripped) {
    for (const col of [...EVENT_IMAGE_COLUMNS, ...REFRESH_TRACKING_COLUMNS]) {
      if (Object.hasOwn(copy, col)) {
        delete copy[col]
        stripped = true
      }
    }
  }
  return { row: copy, stripped }
}

function normalizeTrackableValue(field, value) {
  if (value === undefined || value === null || value === '') return null
  if (field === 'start_time' || field === 'end_time') {
    const match = String(value).match(/^(\d{2}:\d{2})/)
    return match ? match[1] : String(value).trim()
  }
  if (typeof value === 'string') return value.trim()
  return value
}

async function insertEventWithColumnFallback(supabase, fields) {
  let payload = fields
  let result = await supabase.from('events').insert(payload).select().single()
  for (let attempt = 0; attempt < 2 && result.error && isMissingImageColumnError(result.error); attempt += 1) {
    const { row, stripped } = stripMissingColumnsForError(payload, result.error)
    if (!stripped) break
    payload = row
    result = await supabase.from('events').insert(payload).select().single()
  }
  return result
}

async function updateEventWithColumnFallback(supabase, id, updates) {
  let payload = updates
  let result = await supabase
    .from('events')
    .update(payload)
    .eq('id', id)
    .is('deleted_at', null)
    .select()
    .maybeSingle()
  for (let attempt = 0; attempt < 2 && result.error && isMissingImageColumnError(result.error); attempt += 1) {
    const { row, stripped } = stripMissingColumnsForError(payload, result.error)
    if (!stripped) break
    payload = row
    result = await supabase
      .from('events')
      .update(payload)
      .eq('id', id)
      .is('deleted_at', null)
      .select()
      .maybeSingle()
  }
  return result
}

async function hostExternalBannerIfNeeded(supabase, target, { clearOnFailure = false, slugHint } = {}) {
  const candidateUrl = target?.banner_url
  if (!candidateUrl) {
    clearEventImageMetadata(target)
    return
  }
  if (isHostedEventImagesUrl(candidateUrl) && target.image_url_400) return
  if (/^http:\/\/127\.0\.0\.1:/.test(process.env.SUPABASE_URL || '')) return
  try {
    const hosted = await ingestEventBanner(supabase, candidateUrl, {
      slugHint: slugHint || target.slug || target.name || 'event',
    })
    applyEventImageResult(target, hosted, { originalUrl: candidateUrl })
  } catch (error) {
    console.warn('Could not mirror external event banner to storage:', error.message)
    if (!target.original_banner_url) target.original_banner_url = candidateUrl
    if (clearOnFailure) {
      target.banner_url = null
    }
    clearEventImageMetadata(target)
  }
}

adminRouter.post('/import', async (request, response) => {
  try {
    const schema = z.object({
      url: z.string().url().max(2048),
      update_existing: z.boolean().optional(),
      // Set after the administrator confirms that a flagged match is a different event.
      allow_duplicate: z.boolean().optional(),
    })
    const parsed = schema.safeParse(request.body)
    if (!parsed.success) return response.status(400).json({ error: { message: 'Enter a valid source URL.' } })

    const supabase = getSupabase()
    // Same source page (normalised URL), across drafts and published events.
    const sourceDuplicates = await findDuplicateEvents(supabase, { source_url: parsed.data.url })
    const duplicate = sourceDuplicates[0] || null
    if (duplicate && !parsed.data.update_existing && !parsed.data.allow_duplicate) {
      return response.json({ data: { duplicate, duplicates: sourceDuplicates, research: { status: 'skipped_duplicate' } } })
    }
    if (parsed.data.update_existing && !duplicate) {
      return response.status(404).json({ error: { message: 'No existing event uses this source URL.' } })
    }

    const result = await extractEventWithFallback(parsed.data.url, {
      fallbackExtract: extractEventFromUrl,
      supabase,
    })
    if (result.fields?.banner_url && !/^http:\/\/127\.0\.0\.1:/.test(process.env.SUPABASE_URL || '')) {
      const extractedBanner = result.fields.banner_url
      try {
        const hosted = await ingestEventBanner(supabase, extractedBanner, {
          slugHint: result.fields.slug || result.fields.name || 'event',
        })
        applyEventImageResult(result.fields, hosted, { originalUrl: extractedBanner })
      } catch (error) {
        console.warn('Could not ingest imported banner image:', error.message)
        result.fields.original_banner_url = result.fields.original_banner_url || extractedBanner
        result.fields.banner_url = extractedBanner
        clearEventImageMetadata(result.fields)
        result.warnings = [
          ...(result.warnings || []),
          { field: 'banner_url', message: 'The event banner could not be hosted; using the original image URL as fallback.' },
        ]
      }
    }
    if (!result.fields.name?.trim()) {
      result.failed_import_saved = true
      result.missing_fields = await recordUntitledImport(supabase, {
        sourceUrl: parsed.data.url,
        ownerId: request.owner.id,
        extraction: result,
      })
    }
    // Same event under another URL: title, date, start time and organizer.
    let duplicates = sourceDuplicates
    try {
      duplicates = await findDuplicateEvents(supabase, { ...result.fields, source_url: parsed.data.url })
    } catch (error) {
      console.warn('Duplicate check after extraction failed:', error.message)
      result.warnings = [...(result.warnings || []), { field: 'duplicates', message: 'The duplicate check could not be completed. Search the event list before publishing.' }]
    }
    // `duplicate` keeps its original meaning (same source page, the record "update existing"
    // refreshes); `duplicates` lists every match, including the same event under another URL.
    let communityMatch = null
    try {
      const { data: communities, error: commError } = await supabase
        .from('communities')
        .select('id,name,slug,website')
      if (!commError && Array.isArray(communities) && communities.length > 0) {
        communityMatch = matchCommunity({ ...result.fields, source_url: parsed.data.url }, communities)
      }
    } catch (error) {
      console.warn('Community auto-matching failed:', error.message)
    }
    let venueMatch = null
    try {
      const { data: venues, error: venueError } = await supabase
        .from('venues')
        .select('id,name,address,city,aliases')
      if (!venueError && Array.isArray(venues) && venues.length > 0) {
        venueMatch = matchVenue(result.fields.venue_name, result.fields.address, venues)
      }
    } catch (error) {
      console.warn('Venue auto-matching failed:', error.message)
    }
    return response.json({
      data: {
        ...result,
        duplicate: duplicates.find(({ match }) => match === 'source_url') || null,
        duplicates,
        community_match: communityMatch,
        venue_match: venueMatch,
      },
    })
  } catch (error) {
    return sendError(response, error)
  }
})

const duplicateCheckSchema = z.object({
  name: z.string().max(240).nullable().optional(),
  start_date: z.string().date().nullable().optional().or(z.literal('')),
  start_time: z.string().max(16).nullable().optional(),
  organizer_name: z.string().max(500).nullable().optional(),
  source_url: z.string().max(2048).nullable().optional(),
  exclude_id: z.string().uuid().nullable().optional(),
})

adminRouter.post('/events/check-duplicates', async (request, response) => {
  try {
    const parsed = duplicateCheckSchema.safeParse(request.body)
    if (!parsed.success) return response.status(400).json({ error: { message: 'Provide an event name, date or source URL to check.' } })
    const { exclude_id: excludeId, ...candidate } = parsed.data
    const duplicates = await findDuplicateEvents(getSupabase(), candidate, { excludeId })
    return response.json({ data: { duplicates } })
  } catch (error) {
    return sendError(response, error)
  }
})

adminRouter.get('/dashboard', async (_request, response) => {
  try {
    const supabase = getSupabase()
    const today = indiaToday()
    const [total, published, drafts, needsVerification, upcoming, attentionEvents, unmatchedVenues] = await Promise.all([
      supabase.from('events').select('id', { count: 'exact', head: true }).is('deleted_at', null),
      supabase.from('events').select('id', { count: 'exact', head: true }).eq('status', 'published').is('deleted_at', null),
      supabase.from('events').select('id', { count: 'exact', head: true }).eq('status', 'draft').is('deleted_at', null),
      supabase.from('events').select('id', { count: 'exact', head: true }).neq('verification_status', 'verified').is('deleted_at', null),
      supabase.from('events').select('start_date').eq('status', 'published').is('deleted_at', null).gte('start_date', today),
      supabase.from('events').select('status,start_date,attendance_mode,venue_id,venue_name,needs_review,refresh_fail_count,deleted_at').is('deleted_at', null),
      getUnmatchedVenueGroups(supabase).catch(() => []),
    ])
    for (const result of [total, published, drafts, needsVerification, upcoming, attentionEvents]) {
      if (result.error) throw result.error
    }
    const upcomingWeekend = (upcoming.data || []).filter((event) => {
      const day = new Date(`${event.start_date}T12:00:00Z`).getUTCDay()
      return day === 0 || day === 6
    }).length
    const needsAttention = computeNeedsAttentionCounts(
      attentionEvents.data || [],
      Array.isArray(unmatchedVenues) ? unmatchedVenues.length : 0,
      today,
    )
    return response.json({ data: {
      total: total.count || 0,
      published: published.count || 0,
      drafts: drafts.count || 0,
      needs_verification: needsVerification.count || 0,
      upcoming_weekend: upcomingWeekend,
      needs_attention: needsAttention,
    } })
  } catch (error) {
    return sendError(response, error)
  }
})

adminRouter.get('/events', async (request, response) => {
  try {
    const params = listParams(request.query)
    if (params.error) return response.status(400).json({ error: { message: params.error } })
    const { page, pageSize, status, search, sort, direction, date, when, needsReview, missingVenue, refreshFailing } = params
    const from = (page - 1) * pageSize
    const to = from + pageSize - 1
    const supabase = getSupabase()
    const whenRange = date ? null : whenDateRange(when)
    const cutoff = new Date(Date.now() - RECOVERY_PERIOD_MS).toISOString()

    const base = (columns, options) => {
      let query = supabase.from('events').select(columns, options).is('deleted_at', null)
      if (status) query = query.eq('status', status)
      if (typeof needsReview === 'boolean') query = query.eq('needs_review', needsReview)
      if (missingVenue === true) {
        query = query
          .or('attendance_mode.is.null,attendance_mode.neq.online')
          .is('venue_id', null)
          .or('venue_name.is.null,venue_name.eq.')
      }
      if (refreshFailing === true) {
        query = query.gte('refresh_fail_count', 3)
      }
      if (search) query = query.ilike('name', `%${search}%`)
      if (date) query = query.or(indiaDayFilter(date))
      if (whenRange?.fromDate) query = query.gte('start_date', whenRange.fromDate)
      if (whenRange?.toDate) query = query.lte('start_date', whenRange.toDate)
      return query
    }

    const fetchCounts = async () => {
      const [allRes, publishedRes, draftRes, reviewRes, deletedRes] = await Promise.all([
        supabase.from('events').select('id', { count: 'exact', head: true }).is('deleted_at', null),
        supabase.from('events').select('id', { count: 'exact', head: true }).is('deleted_at', null).eq('status', 'published'),
        supabase.from('events').select('id', { count: 'exact', head: true }).is('deleted_at', null).eq('status', 'draft'),
        supabase.from('events').select('id', { count: 'exact', head: true }).is('deleted_at', null).eq('needs_review', true),
        supabase.from('events').select('id', { count: 'exact', head: true }).not('deleted_at', 'is', null).gte('deleted_at', cutoff),
      ])
      return {
        all: allRes.error ? 0 : (allRes.count || 0),
        published: publishedRes.error ? 0 : (publishedRes.count || 0),
        draft: draftRes.error ? 0 : (draftRes.count || 0),
        needs_review: reviewRes.error ? 0 : (reviewRes.count || 0),
        deleted: deletedRes.error ? 0 : (deletedRes.count || 0),
      }
    }

    const resolvedSort = resolveEventSort(sort, direction, Boolean(date))
    const countsPromise = fetchCounts()

    // With a single-day filter there is nothing to split into upcoming/past, so the
    // plain ordering below applies (by time of day for the date sort).
    if (resolvedSort.mode === 'upcoming') {
      // "Upcoming first": events from today onwards in Hyderabad, soonest first; then past
      // events, most recent first; then events without a date. Paged across both groups.
      const today = indiaToday()
      const runSplitQuery = async (cols) => {
        const upcoming = () => base(cols).gte('start_date', today)
        const past = () => base(cols).or(`start_date.lt.${today},start_date.is.null`)
        const [upcomingCount, pastCount] = await Promise.all([
          base('id', { count: 'exact', head: true }).gte('start_date', today),
          base('id', { count: 'exact', head: true }).or(`start_date.lt.${today},start_date.is.null`),
        ])
        for (const result of [upcomingCount, pastCount]) if (result.error) return { error: result.error }
        const ranges = splitRange(from, to, upcomingCount.count || 0)
        const [upcomingRows, pastRows] = await Promise.all([
          ranges.upcoming
            ? upcoming().order('start_date', { ascending: true }).order('start_time', { ascending: true, nullsFirst: false }).order('id', { ascending: true }).range(...ranges.upcoming)
            : { data: [] },
          ranges.past
            ? past().order('start_date', { ascending: false, nullsFirst: false }).order('start_time', { ascending: false, nullsFirst: false }).order('id', { ascending: true }).range(...ranges.past)
            : { data: [] },
        ])
        for (const result of [upcomingRows, pastRows]) if (result.error) return { error: result.error }
        const total = (upcomingCount.count || 0) + (pastCount.count || 0)
        return { data: { events: [...(upcomingRows.data || []), ...(pastRows.data || [])], total, page, page_size: pageSize } }
      }
      let splitResult = await runSplitQuery(LIST_COLUMNS)
      if (splitResult.error && isMissingImageColumnError(splitResult.error)) {
        splitResult = await runSplitQuery(BASE_LIST_COLUMNS)
      }
      if (splitResult.error) throw splitResult.error
      const counts = await countsPromise
      return response.json({ data: { ...splitResult.data, counts } })
    }

    const runListQuery = (cols) => {
      let listQuery = base(cols, { count: 'exact' })
        .order(resolvedSort.column, { ascending: resolvedSort.ascending, nullsFirst: false })
      if (resolvedSort.includeTime) {
        listQuery = listQuery.order('start_time', { ascending: resolvedSort.ascending, nullsFirst: false })
      }
      return listQuery.order('id', { ascending: true }).range(from, to)
    }
    let { data, error, count } = await runListQuery(LIST_COLUMNS)
    if (error && isMissingImageColumnError(error)) {
      ;({ data, error, count } = await runListQuery(BASE_LIST_COLUMNS))
    }
    if (error) throw error
    const counts = await countsPromise
    return response.json({ data: { events: data || [], total: count || 0, page, page_size: pageSize, counts } })
  } catch (error) {
    return sendError(response, error)
  }
})

adminRouter.get('/events/deleted', async (request, response) => {
  try {
    const params = listParams(request.query)
    if (params.error) return response.status(400).json({ error: { message: params.error } })
    const { page, pageSize, search } = params
    const from = (page - 1) * pageSize
    const cutoff = new Date(Date.now() - RECOVERY_PERIOD_MS).toISOString()
    let query = getSupabase().from('events').select(LIST_COLUMNS, { count: 'exact' })
      .not('deleted_at', 'is', null)
      .gte('deleted_at', cutoff)
    if (search) query = query.ilike('name', `%${search}%`)
    const { data, error, count } = await query.order('deleted_at', { ascending: false }).order('id').range(from, from + pageSize - 1)
    if (error) throw error
    return response.json({ data: { events: data || [], total: count || 0, page, page_size: pageSize } })
  } catch (error) {
    return sendError(response, error)
  }
})

async function fetchAdminEventById(supabase, id) {
  let result = await supabase
    .from('events')
    .select(ADMIN_EVENT_DETAIL_COLUMNS)
    .eq('id', id)
    .is('deleted_at', null)
    .maybeSingle()
  if (result.error && isMissingImageColumnError(result.error)) {
    result = await supabase
      .from('events')
      .select(BASE_ADMIN_EVENT_DETAIL_COLUMNS)
      .eq('id', id)
      .is('deleted_at', null)
      .maybeSingle()
  }
  return result
}

adminRouter.get('/events/:id', async (request, response) => {
  try {
    const supabase = getSupabase()
    const { data, error } = await fetchAdminEventById(supabase, request.params.id)
    if (error) throw error
    if (!data) return response.status(404).json({ error: { message: 'Event not found.' } })

    let actualAttendance = null
    let registrationsCount = null
    const { data: attRow, error: attError } = await supabase
      .from('event_attendance')
      .select('actual_attendance,registrations_count')
      .eq('event_id', data.id)
      .maybeSingle()
    if (!attError && attRow) {
      actualAttendance = attRow.actual_attendance ?? null
      registrationsCount = attRow.registrations_count ?? null
    }

    return response.json({
      data: {
        ...data,
        actual_attendance: actualAttendance,
        registrations_count: registrationsCount,
      },
    })
  } catch (error) {
    return sendError(response, error)
  }
})

adminRouter.put('/events/:id/attendance', async (request, response) => {
  try {
    const parsed = eventAttendanceSchema.safeParse(request.body || {})
    if (!parsed.success) {
      return response.status(400).json({ error: { message: parsed.error.issues.map((i) => i.message).join(' ') } })
    }
    const supabase = getSupabase()
    const { data: ev, error: evErr } = await supabase
      .from('events')
      .select('id')
      .eq('id', request.params.id)
      .is('deleted_at', null)
      .maybeSingle()
    if (evErr) throw evErr
    if (!ev) return response.status(404).json({ error: { message: 'Event not found.' } })

    const { data, error } = await supabase
      .from('event_attendance')
      .upsert({
        event_id: ev.id,
        actual_attendance: parsed.data.actual_attendance ?? null,
        registrations_count: parsed.data.registrations_count ?? null,
        updated_at: new Date().toISOString(),
        updated_by: request.owner?.id || null,
      }, { onConflict: 'event_id' })
      .select('event_id,actual_attendance,registrations_count,updated_at')
      .single()
    if (error) throw error
    return response.json({ data })
  } catch (error) {
    return sendError(response, error)
  }
})

async function resolveEventVenuePayload(supabase, payload, currentEvent = null) {
  if (payload.venue_id) {
    const { data: venue, error } = await supabase
      .from('venues')
      .select('id,name,address,city')
      .eq('id', payload.venue_id)
      .maybeSingle()
    if (error) throw error
    if (venue) {
      return applyVenue(payload, venue)
    }
  }
  if (Object.hasOwn(payload, 'venue_name') && isGenericVenue(payload.venue_name)) {
    const rawTrimmed = typeof payload.venue_name === 'string' ? payload.venue_name.trim() : ''
    if (rawTrimmed && currentEvent?.venue_name && !isGenericVenue(currentEvent.venue_name)) {
      const copy = { ...payload }
      delete copy.venue_name
      return copy
    }
    return { ...payload, venue_id: null, venue_name: null }
  }
  return payload
}

adminRouter.post('/events', async (request, response) => {
  try {
    const parsed = eventSchema.safeParse(request.body)
    if (!parsed.success) return response.status(400).json({ error: { message: `Review the event fields: ${parsed.error.issues.map(({ path, message }) => `${path.join('.')}: ${message}`).join('; ')}` } })
    const supabase = getSupabase()
    let fields = { ...parsed.data, status: 'draft', created_by: request.owner.id }
    fields = await resolveEventVenuePayload(supabase, fields, null)
    if (!fields.timezone) fields.timezone = TZ
    if (fields.start_date && fields.start_time && fields.timezone) delete fields.start_at
    if (fields.end_date && fields.end_time && fields.timezone) delete fields.end_at
    const prepared = prepareEventUpdate({}, fields)
    if (prepared.error) return response.status(422).json({ error: { message: prepared.error } })
    Object.assign(fields, prepared.updates)
    // Never create a second copy silently; the administrator can confirm and retry.
    if (request.body?.allow_duplicate !== true) {
      const duplicates = await findDuplicateEvents(supabase, fields)
      if (duplicates.length) return duplicateConflict(response, duplicates)
    }
    await hostExternalBannerIfNeeded(supabase, fields)
    const { data, error } = await insertEventWithColumnFallback(supabase, fields)
    if (error) throw error
    if (Object.hasOwn(fields, 'community_id') && data?.id) {
      await syncEventCommunityLink(supabase, data.id, data.community_id || null)
    }
    invalidateAdminVenuesCache()
    return response.status(201).json({ data })
  } catch (error) {
    return sendError(response, error)
  }
})

adminRouter.patch('/events/:id', async (request, response) => {
  try {
    const parsed = eventSchema.partial().safeParse(request.body)
    if (!parsed.success) return response.status(400).json({ error: { message: `Review the event fields: ${parsed.error.issues.map(({ path, message }) => `${path.join('.')}: ${message}`).join('; ')}` } })
    const updates = { ...parsed.data }
    const unlockFields = Array.isArray(updates.unlock_fields) ? updates.unlock_fields : []
    delete updates.unlock_fields
    delete updates.status
    if (!Object.keys(updates).length && !unlockFields.length) {
      return response.status(400).json({ error: { message: 'Provide at least one event field to update.' } })
    }
    const supabase = getSupabase()
    const { data: current, error: readError } = await fetchAdminEventById(supabase, request.params.id)
    if (readError) throw readError
    if (!current) return response.status(404).json({ error: { message: 'Event not found.' } })
    const resolvedUpdates = await resolveEventVenuePayload(supabase, updates, current)
    const prepared = prepareEventUpdate(current, resolvedUpdates)
    if (prepared.error) return response.status(422).json({ error: { message: prepared.error } })

    const manualSet = Object.hasOwn(updates, 'manually_edited_fields')
      ? parseManuallyEditedFields(updates.manually_edited_fields)
      : parseManuallyEditedFields(current.manually_edited_fields)
    for (const unlocked of unlockFields) {
      manualSet.delete(unlocked)
    }
    for (const field of LOCKABLE_FIELDS) {
      if (!Object.hasOwn(updates, field)) continue
      const prevVal = normalizeTrackableValue(field, current[field])
      const nextVal = normalizeTrackableValue(field, updates[field])
      if (prevVal !== nextVal) {
        manualSet.add(field)
      }
    }
    if (unlockFields.length > 0 || Object.hasOwn(updates, 'manually_edited_fields') || manualSet.size > 0) {
      prepared.updates.manually_edited_fields = [...manualSet]
    }
    const hasImageColumns = Object.hasOwn(current, 'image_url_400')
    if (Object.hasOwn(prepared.updates, 'banner_url')) {
      if (!prepared.updates.banner_url) {
        if (hasImageColumns) clearEventImageMetadata(prepared.updates)
      } else if (
        prepared.updates.banner_url !== current.banner_url
        || (hasImageColumns && !current.image_url_400)
      ) {
        await hostExternalBannerIfNeeded(supabase, prepared.updates, {
          slugHint: prepared.updates.slug || current.slug || current.name || current.id,
        })
      }
    }
    const { data, error } = await updateEventWithColumnFallback(supabase, request.params.id, {
      ...prepared.updates,
      updated_at: new Date().toISOString(),
    })
    if (error) throw error
    if (!data) return response.status(404).json({ error: { message: 'Event not found.' } })
    if (Object.hasOwn(updates, 'community_id')) {
      await syncEventCommunityLink(supabase, data.id, data.community_id || null)
    }
    invalidateAdminVenuesCache()
    return response.json({ data })
  } catch (error) {
    return sendError(response, error)
  }
})

adminRouter.get('/events/:id/changes', async (request, response) => {
  try {
    const supabase = getSupabase()
    const { data, error } = await supabase
      .from('event_changes')
      .select('id,event_id,field,old_value,new_value,source,created_at')
      .eq('event_id', request.params.id)
      .order('created_at', { ascending: false })
      .limit(30)
    if (error) {
      if (error.code === '42P01' || /relation .* does not exist/i.test(error.message || '')) {
        return response.json({ data: { changes: [] } })
      }
      throw error
    }
    return response.json({ data: { changes: data || [] } })
  } catch (error) {
    return sendError(response, error)
  }
})

adminRouter.post('/events/:id/refresh', async (request, response) => {
  try {
    const supabase = getSupabase()
    const { data: current, error: readError } = await fetchAdminEventById(supabase, request.params.id)
    if (readError) throw readError
    if (!current) return response.status(404).json({ error: { message: 'Event not found.' } })
    if (!current.source_url?.trim()) {
      return response.status(400).json({ error: { message: 'Add a source URL to this event before refreshing.' } })
    }
    const result = await refreshSingleEvent(supabase, current, { now: new Date() })
    return response.json({ data: result })
  } catch (error) {
    return sendError(response, error)
  }
})

adminRouter.post('/events/:id/banner/refetch', async (request, response) => {
  try {
    const schema = z.object({
      url: z.string().url().max(2048).optional(),
    })
    const parsed = schema.safeParse(request.body || {})
    if (!parsed.success) {
      return response.status(400).json({ error: { message: 'Provide a valid public HTTP or HTTPS image URL.' } })
    }

    const supabase = getSupabase()
    const { data: current, error: readError } = await fetchAdminEventById(supabase, request.params.id)
    if (readError) throw readError
    if (!current) return response.status(404).json({ error: { message: 'Event not found.' } })

    const sourceUrl = parsed.data.url || current.original_banner_url || current.banner_url
    if (!sourceUrl) {
      return response.status(400).json({ error: { message: 'No source or banner URL is saved for this event yet.' } })
    }

    const hosted = await ingestEventBanner(supabase, sourceUrl, {
      slugHint: current.slug || current.name || current.id,
    })
    const updates = applyEventImageResult(
      { updated_at: new Date().toISOString() },
      hosted,
      { originalUrl: parsed.data.url || current.original_banner_url || sourceUrl },
    )
    if (parsed.data.url) updates.original_banner_url = parsed.data.url

    const { data, error } = await updateEventWithColumnFallback(supabase, request.params.id, updates)
    if (error) throw error
    if (!data) return response.status(404).json({ error: { message: 'Event not found.' } })
    return response.json({ data })
  } catch (error) {
    return sendError(response, error)
  }
})

adminRouter.post(
  '/events/:id/banner/upload',
  express.raw({ type: () => true, limit: MAX_MANUAL_UPLOAD_BYTES }),
  async (request, response) => {
    try {
      const supabase = getSupabase()
      const { data: current, error: readError } = await fetchAdminEventById(supabase, request.params.id)
      if (readError) throw readError
      if (!current) return response.status(404).json({ error: { message: 'Event not found.' } })

      const hosted = await ingestEventBannerBuffer(supabase, request.body, {
        slugHint: current.slug || current.name || current.id,
      })
      const updates = applyEventImageResult(
        { updated_at: new Date().toISOString() },
        hosted,
      )
      const { data, error } = await updateEventWithColumnFallback(supabase, request.params.id, updates)
      if (error) throw error
      if (!data) return response.status(404).json({ error: { message: 'Event not found.' } })
      return response.json({ data })
    } catch (error) {
      return sendError(response, error)
    }
  },
)

async function setEventStatus(request, response, status) {
  try {
    const { data: event, error: readError } = await fetchAdminEventById(getSupabase(), request.params.id)
    if (readError) throw readError
    if (!event) return response.status(404).json({ error: { message: 'Event not found.' } })
    const validation = prepareEventUpdate(event, { status })
    if (validation.error) return response.status(422).json({ error: { message: validation.error } })
    // Publishing a second live copy of an event needs explicit confirmation.
    if (status === 'published' && event.status !== 'published' && request.body?.allow_duplicate !== true) {
      const duplicates = await findDuplicateEvents(getSupabase(), event, { excludeId: event.id, statuses: ['published'] })
      if (duplicates.length) return duplicateConflict(response, duplicates)
    }
    const { data, error } = await getSupabase().from('events')
      .update({ status, updated_at: new Date().toISOString() })
      .eq('id', request.params.id).is('deleted_at', null).select().single()
    if (error) throw error
    return response.json({ data })
  } catch (error) {
    return sendError(response, error)
  }
}

adminRouter.post('/events/:id/publish', (request, response) => setEventStatus(request, response, 'published'))
adminRouter.post('/events/:id/unpublish', (request, response) => setEventStatus(request, response, 'draft'))

adminRouter.delete('/events/:id', async (request, response) => {
  try {
    // The RPC only deletes an active event (atomically), so call it first and
    // read the row only to explain why nothing was deleted.
    const supabase = getSupabase()
    const { data, error } = await supabase.rpc('soft_delete_event', {
      p_event_id: request.params.id,
      p_actor_id: request.owner.id,
      p_now: new Date().toISOString(),
    })
    if (error) throw error
    const event = Array.isArray(data) ? data[0] : data
    if (event) return response.json({ data: event })
    const { data: current, error: readError } = await supabase.from('events')
      .select('id,deleted_at').eq('id', request.params.id).maybeSingle()
    if (readError) throw readError
    if (!current) return response.status(404).json({ error: { message: 'Event not found.' } })
    if (current.deleted_at) return response.status(409).json({ error: { message: 'This event is already in Recently Deleted.' } })
    return response.status(409).json({ error: { message: 'The event changed before it could be deleted. Refresh the list and try again.' } })
  } catch (error) {
    return sendError(response, error)
  }
})

adminRouter.post('/events/:id/restore', async (request, response) => {
  try {
    // The RPC only restores a deleted event inside the recovery window (atomically),
    // so call it first and read the row only to explain a refusal.
    const supabase = getSupabase()
    const { data, error } = await supabase.rpc('restore_event', {
      p_event_id: request.params.id,
      p_actor_id: request.owner.id,
      p_now: new Date().toISOString(),
    })
    if (error) throw error
    const event = Array.isArray(data) ? data[0] : data
    if (event) return response.json({ data: event })
    const { data: current, error: readError } = await supabase.from('events')
      .select('id,deleted_at').eq('id', request.params.id).maybeSingle()
    if (readError) throw readError
    if (!current) return response.status(404).json({ error: { message: 'Event not found.' } })
    if (!current.deleted_at) return response.status(409).json({ error: { message: 'This event is already active.' } })
    return response.status(410).json({ error: { message: 'The 30-day recovery period has expired.' } })
  } catch (error) {
    return sendError(response, error)
  }
})

adminRouter.delete('/events/:id/permanent', async (request, response) => {
  try {
    const { data, error } = await getSupabase().rpc('permanently_delete_event', {
      p_event_id: request.params.id,
      p_actor_id: request.owner.id,
      p_now: new Date().toISOString(),
    })
    if (error) throw error
    if (!data) return response.status(409).json({ error: { message: 'Only an event in Recently Deleted can be permanently deleted.' } })
    return response.json({ data: { deleted: true } })
  } catch (error) {
    return sendError(response, error)
  }
})

adminRouter.get('/export/events.xlsx', async (_request, response) => {
  try {
    const events = await fetchAllEvents(getSupabase())
    const workbook = await createEventWorkbook(events)
    const filename = `the-orbit-events-${new Date().toISOString().slice(0, 10)}.xlsx`
    response.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    response.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
    response.setHeader('Cache-Control', 'private, no-store')
    return response.send(workbook)
  } catch (error) {
    return sendError(response, error)
  }
})

adminRouter.get('/usage', async (_request, response) => {
  try {
    const supabase = getSupabase()
    const dailyBudget = Math.max(1, Number(process.env.FIRECRAWL_DAILY_BUDGET) || 300)
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date())
    const [eventsRes, commsRes, venuesRes, collabsRes, fcRes] = await Promise.all([
      supabase.from('events').select('id', { count: 'exact', head: true }).is('deleted_at', null),
      supabase.from('communities').select('id', { count: 'exact', head: true }),
      supabase.from('venues').select('id', { count: 'exact', head: true }),
      supabase.from('collaborations').select('id', { count: 'exact', head: true }),
      supabase.from('firecrawl_usage_daily').select('calls_count,success_count,failure_count').eq('usage_date', today).maybeSingle(),
    ])
    const mem = process.memoryUsage()
    return response.json({
      data: {
        rows: {
          events: eventsRes.count ?? 0,
          communities: commsRes.count ?? 0,
          venues: venuesRes.count ?? 0,
          collaborations: collabsRes.count ?? 0,
        },
        firecrawl: {
          date: today,
          calls_today: fcRes.data?.calls_count ?? 0,
          success_today: fcRes.data?.success_count ?? 0,
          failure_today: fcRes.data?.failure_count ?? 0,
          daily_budget: dailyBudget,
        },
        runtime: {
          memory_mb: Math.round(mem.rss / (1024 * 1024)),
          uptime_s: Math.round(process.uptime()),
        },
      },
    })
  } catch (error) {
    return sendError(response, error)
  }
})

adminRouter.post('/snapshot/rebuild', async (_request, response) => {
  try {
    const meta = await rebuildPublicSnapshot()
    return response.json({ data: meta })
  } catch (error) {
    return sendError(response, error)
  }
})

adminRouter.get('/settings/integrations', async (_request, response) => {
  try {
    const supabase = getSupabase()
    const [schedule, recent] = await Promise.all([
      supabase.from('monthly_report_schedule').select('next_period').eq('singleton', true).maybeSingle(),
      supabase.from('report_deliveries').select('report_period,status,attempt_count,delivered_at,last_error,updated_at')
        .order('created_at', { ascending: false }).limit(1),
    ])
    if (schedule.error) throw schedule.error
    if (recent.error) throw recent.error
    const email = (() => {
      try { return emailConfiguration() } catch { return null }
    })()
    const gemini = geminiConfiguration()
    let firecrawlUsageToday = null
    try {
      const { data: usageRow } = await supabase
        .from('firecrawl_usage_daily')
        .select('usage_date,calls_count,success_count,failure_count')
        .eq('usage_date', indiaToday())
        .maybeSingle()
      firecrawlUsageToday = usageRow || null
    } catch {
      firecrawlUsageToday = null
    }
    return response.json({ data: {
      email_configured: Boolean(email),
      report_recipient: email?.recipient || null,
      next_report_period: schedule.data?.next_period || null,
      latest_report: recent.data?.[0] || null,
      gemini_configured: gemini.configured,
      gemini_model: gemini.configured ? gemini.model : null,
      search_grounding_enabled: gemini.searchGrounding,
      firecrawl_configured: Boolean(process.env.FIRECRAWL_API_KEY?.trim()),
      firecrawl_usage_today: firecrawlUsageToday,
    } })
  } catch (error) {
    return sendError(response, error)
  }
})

adminRouter.post('/reports/send', async (_request, response) => {
  try {
    const data = await sendImmediateEventReport({ supabase: getSupabase() })
    return response.json({ data })
  } catch (error) {
    return sendError(response, error)
  }
})

function isCommunityIncomplete(community) {
  return !community?.website?.trim() || !community?.logo_url?.trim()
}

adminRouter.get('/communities', async (request, response) => {
  try {
    const search = typeof request.query.search === 'string'
      ? request.query.search.trim().replace(/[%_\\]/g, '').slice(0, 200).toLowerCase()
      : ''
    const filter = typeof request.query.filter === 'string' ? request.query.filter.trim().toLowerCase() : 'all'
    if (!['all', 'incomplete', 'complete', 'no_type'].includes(filter)) {
      return response.status(400).json({ error: { message: 'Filter must be all, incomplete, complete, or no_type.' } })
    }
    const audienceType = typeof request.query.audience_type === 'string' ? request.query.audience_type.trim().toLowerCase() : ''
    if (audienceType && !['student', 'professional', 'not_set'].includes(audienceType)) {
      return response.status(400).json({ error: { message: 'audience_type must be student, professional, or not_set.' } })
    }
    const sort = typeof request.query.sort === 'string' ? request.query.sort.trim().toLowerCase() : 'name_asc'
    if (!['name_asc', 'name_desc', 'created', 'updated'].includes(sort)) {
      return response.status(400).json({ error: { message: 'Sort must be name_asc, name_desc, created, or updated.' } })
    }
    const page = Math.min(1000, Math.max(1, Math.floor(Number(request.query.page)) || 1))
    const pageSize = Math.min(500, Math.max(1, Math.floor(Number(request.query.page_size)) || 100))

    const { data, error } = await getSupabase()
      .from('communities')
      .select('id,name,slug,website,logo_url,audience_type,created_at,updated_at')
      .order('name', { ascending: true })
    if (error) throw error

    const allRows = data || []
    const counts = {
      total: allRows.length,
      incomplete: allRows.filter(isCommunityIncomplete).length,
      complete: allRows.filter((row) => !isCommunityIncomplete(row)).length,
      no_type: allRows.filter((row) => !row.audience_type).length,
    }

    let filtered = allRows
    if (search) {
      filtered = filtered.filter((row) => (
        row.name?.toLowerCase().includes(search)
        || row.slug?.toLowerCase().includes(search)
        || row.website?.toLowerCase().includes(search)
      ))
    }
    if (filter === 'incomplete') filtered = filtered.filter(isCommunityIncomplete)
    else if (filter === 'complete') filtered = filtered.filter((row) => !isCommunityIncomplete(row))
    else if (filter === 'no_type') filtered = filtered.filter((row) => !row.audience_type)

    if (audienceType === 'not_set') filtered = filtered.filter((row) => !row.audience_type)
    else if (audienceType === 'student' || audienceType === 'professional') {
      filtered = filtered.filter((row) => row.audience_type === audienceType)
    }

    const byName = (a, b) => (a.name || '').localeCompare(b.name || '', 'en', { sensitivity: 'base' })
    const byId = (a, b) => String(a.id || '').localeCompare(String(b.id || ''))
    const byDateDesc = (key) => (a, b) => {
      const aTime = a[key] ? Date.parse(a[key]) : null
      const bTime = b[key] ? Date.parse(b[key]) : null
      if (aTime === null && bTime === null) return byId(a, b)
      if (aTime === null) return 1
      if (bTime === null) return -1
      return bTime - aTime || byId(a, b)
    }
    filtered = [...filtered].sort((a, b) => {
      if (sort === 'name_desc') return -byName(a, b) || byId(a, b)
      if (sort === 'created') return byDateDesc('created_at')(a, b)
      if (sort === 'updated') return byDateDesc('updated_at')(a, b)
      return byName(a, b) || byId(a, b)
    })

    const total = filtered.length
    const from = (page - 1) * pageSize
    const communities = filtered.slice(from, from + pageSize)
    return response.json({ data: { communities, total, page, page_size: pageSize, counts } })
  } catch (error) {
    return sendError(response, error)
  }
})

adminRouter.post('/communities/logo', express.json({ limit: '1mb' }), async (request, response) => {
  try {
    const schema = z.object({
      data_url: z.string().min(1),
      name_hint: z.string().max(160).optional(),
    })
    const parsed = schema.safeParse(request.body)
    if (!parsed.success) {
      return response.status(400).json({ error: { message: 'Provide a compressed WebP image to upload.' } })
    }
    const logoUrl = await uploadCommunityLogo(getSupabase(), {
      dataUrl: parsed.data.data_url,
      nameHint: parsed.data.name_hint || 'community',
    })
    return response.status(201).json({ data: { logo_url: logoUrl } })
  } catch (error) {
    return sendError(response, error)
  }
})

adminRouter.post('/communities', async (request, response) => {
  try {
    const parsed = communitySchema.safeParse(request.body)
    if (!parsed.success) {
      return response.status(400).json({ error: { message: parsed.error.issues.map((issue) => issue.message).join(' ') } })
    }
    const supabase = getSupabase()
    const { slugs, names } = await listExistingCommunitySlugsAndNames(supabase)
    if (names.has(parsed.data.name.trim().toLowerCase())) {
      return response.status(409).json({ error: { message: 'A community with that name already exists.' } })
    }
    const now = new Date().toISOString()
    const payload = {
      name: parsed.data.name.trim(),
      slug: uniqueCommunitySlug(parsed.data.name, slugs),
      website: parsed.data.website ?? null,
      logo_url: parsed.data.logo_url ?? null,
      audience_type: parsed.data.audience_type ?? null,
      updated_at: now,
    }
    const { data, error } = await supabase.from('communities').insert(payload).select().single()
    if (error) throw error
    return response.status(201).json({ data })
  } catch (error) {
    return sendError(response, error)
  }
})

adminRouter.patch('/communities/:id', async (request, response) => {
  try {
    const parsed = communityUpdateSchema.safeParse(request.body)
    if (!parsed.success) {
      return response.status(400).json({ error: { message: parsed.error.issues.map((issue) => issue.message).join(' ') } })
    }
    const supabase = getSupabase()
    const { data: current, error: readError } = await supabase
      .from('communities')
      .select('id,name,slug,website,logo_url')
      .eq('id', request.params.id)
      .maybeSingle()
    if (readError) throw readError
    if (!current) return response.status(404).json({ error: { message: 'Community not found.' } })

    const updates = { updated_at: new Date().toISOString() }
    if (Object.hasOwn(parsed.data, 'name')) {
      const nextName = parsed.data.name.trim()
      const { slugs, names } = await listExistingCommunitySlugsAndNames(supabase, { excludeId: current.id })
      if (names.has(nextName.toLowerCase())) {
        return response.status(409).json({ error: { message: 'A community with that name already exists.' } })
      }
      updates.name = nextName
      if (!current.slug || current.slug === slugifyCommunityName(current.name)) {
        updates.slug = uniqueCommunitySlug(nextName, slugs)
      }
    }
    if (Object.hasOwn(parsed.data, 'website')) updates.website = parsed.data.website ?? null
    if (Object.hasOwn(parsed.data, 'logo_url')) updates.logo_url = parsed.data.logo_url ?? null
    if (Object.hasOwn(parsed.data, 'audience_type')) {
      updates.audience_type = parsed.data.audience_type ?? null
    }

    const { data, error } = await supabase
      .from('communities')
      .update(updates)
      .eq('id', request.params.id)
      .select()
      .maybeSingle()
    if (error) {
      if (/audience_type/i.test(`${error.message || ''} ${error.details || ''}`)) {
        console.error('[admin][communities] audience_type column is unavailable:', {
          code: error.code || null,
          message: error.message,
          details: error.details || null,
          hint: error.hint || null,
        })
        return response.status(500).json({
          error: { message: 'Run database/migrations/007_community_audience_type.sql in Supabase' },
        })
      }
      throw error
    }
    if (!data) return response.status(404).json({ error: { message: 'Community not found.' } })
    return response.json({ data })
  } catch (error) {
    return sendError(response, error)
  }
})

adminRouter.delete('/communities/:id', async (request, response) => {
  try {
    const supabase = getSupabase()
    const { data, error } = await supabase
      .from('communities')
      .delete()
      .eq('id', request.params.id)
      .select('id')
      .maybeSingle()
    if (error) throw error
    if (!data) return response.status(404).json({ error: { message: 'Community not found.' } })
    return response.json({ data: { deleted: true, id: data.id } })
  } catch (error) {
    return sendError(response, error)
  }
})

let venuesCache = { expiresAt: 0, data: null }

export function invalidateAdminVenuesCache() {
  venuesCache = { expiresAt: 0, data: null }
}

function sendVenueError(response, error, fallback = 'Could not complete venue action.') {
  console.error('[admin][venues] Error:', {
    code: error?.code || null,
    message: error?.message || String(error),
    details: error?.details || null,
    hint: error?.hint || null,
  })
  if (error?.code === '23505') {
    return response.status(409).json({ error: { message: 'A venue with that name already exists.' } })
  }
  if (error?.code === '23514') {
    return response.status(400).json({ error: { message: 'One or more venue fields use an unsupported option or invalid value.' } })
  }
  const detail = ['42P01', '42703', 'PGRST204'].includes(error?.code)
    ? 'Run pending database migrations in Supabase (010_venues.sql, 013_venue_filters.sql).'
    : error?.message || fallback
  return response.status(500).json({ error: { message: detail } })
}

adminRouter.get('/venues', async (request, response) => {
  try {
    const parsed = parseVenueListQuery(request.query)
    if (parsed.error) {
      return response.status(400).json({ error: { message: parsed.error } })
    }
    const result = await listVenuesWithStats(getSupabase(), parsed)
    return response.json(result)
  } catch (error) {
    return sendVenueError(response, error)
  }
})

adminRouter.get('/venues/unmatched', async (_request, response) => {
  try {
    const data = await getUnmatchedVenueGroups(getSupabase())
    return response.json({ data })
  } catch (error) {
    return sendVenueError(response, error)
  }
})

adminRouter.post('/venues/mark-tba', async (request, response) => {
  try {
    const schema = z.object({
      event_ids: z.array(z.string().uuid()).min(1).max(500),
    })
    const parsed = schema.safeParse(request.body)
    if (!parsed.success) {
      return response.status(400).json({ error: { message: 'Provide event_ids to mark as TBA.' } })
    }
    const { error } = await getSupabase()
      .from('events')
      .update({ venue_id: null, venue_name: null, updated_at: new Date().toISOString() })
      .in('id', parsed.data.event_ids)
    if (error) throw error
    invalidateAdminVenuesCache()
    return response.json({ data: { updated: parsed.data.event_ids.length } })
  } catch (error) {
    return sendVenueError(response, error)
  }
})

adminRouter.post('/venues/merge', async (request, response) => {
  try {
    const parsed = venueMergeSchema.safeParse(request.body)
    if (!parsed.success) {
      return response.status(400).json({ error: { message: parsed.error.issues.map((i) => i.message).join(' ') } })
    }
    const { source_ids: rawSources, target_id: targetId } = parsed.data
    const sourceIds = rawSources.filter((id) => id !== targetId)
    if (sourceIds.length === 0) {
      return response.status(400).json({ error: { message: 'Choose at least one source venue different from the target.' } })
    }

    const supabase = getSupabase()
    const { data: rows, error: fetchError } = await supabase
      .from('venues')
      .select('id,name,address,city,maps_url,aliases')
      .in('id', [targetId, ...sourceIds])
    if (fetchError) throw fetchError

    const target = (rows || []).find((r) => r.id === targetId)
    if (!target) return response.status(404).json({ error: { message: 'Target venue not found.' } })
    const sources = (rows || []).filter((r) => sourceIds.includes(r.id))
    if (sources.length === 0) return response.status(404).json({ error: { message: 'Source venues not found.' } })

    const mergedAliases = buildMergedVenueAliases(sources, target)
    const { data: updatedTarget, error: updateTargetError } = await supabase
      .from('venues')
      .update({ aliases: mergedAliases, updated_at: new Date().toISOString() })
      .eq('id', targetId)
      .select()
      .single()
    if (updateTargetError) throw updateTargetError

    const eventUpdate = {
      venue_id: targetId,
      venue_name: target.name,
      updated_at: new Date().toISOString(),
    }
    if (target.address) eventUpdate.address = target.address

    const { error: moveError } = await supabase
      .from('events')
      .update(eventUpdate)
      .in('venue_id', sourceIds)
    if (moveError) throw moveError

    const { error: deleteError } = await supabase
      .from('venues')
      .delete()
      .in('id', sourceIds)
    if (deleteError) throw deleteError

    invalidateAdminVenuesCache()
    return response.json({ data: updatedTarget })
  } catch (error) {
    return sendVenueError(response, error)
  }
})

adminRouter.post('/venues', async (request, response) => {
  try {
    const parsed = venueSchema.safeParse(request.body)
    if (!parsed.success) {
      return response.status(400).json({ error: { message: parsed.error.issues.map((i) => i.message).join(' ') } })
    }
    const payload = {
      ...parsed.data,
      aliases: deduplicateAliases(parsed.data.aliases || [], parsed.data.name),
    }
    const { data, error } = await getSupabase()
      .from('venues')
      .insert(payload)
      .select()
      .single()
    if (error) throw error
    invalidateAdminVenuesCache()
    return response.status(201).json({ data })
  } catch (error) {
    return sendVenueError(response, error)
  }
})

adminRouter.get('/venues/:id/events', async (request, response) => {
  try {
    const supabase = getSupabase()
    const { data: rows, error } = await supabase
      .from('events')
      .select('id,name,start_date,start_time,organizer_name,registration_status,community_id')
      .eq('venue_id', request.params.id)
      .is('deleted_at', null)
      .order('start_date', { ascending: false, nullsFirst: false })
      .limit(200)
    if (error) throw error

    const communityIds = [...new Set((rows || []).map((r) => r.community_id).filter(Boolean))]
    const communityNames = new Map()
    if (communityIds.length) {
      const { data: commRows, error: commError } = await supabase
        .from('communities')
        .select('id,name')
        .in('id', communityIds)
      if (commError) throw commError
      for (const c of commRows || []) communityNames.set(c.id, c.name)
    }

    const events = (rows || []).map((r) => ({
      id: r.id,
      name: r.name,
      start_date: r.start_date,
      start_time: r.start_time,
      community_name: communityNames.get(r.community_id) || r.organizer_name || '',
      registration_status: r.registration_status || 'Open',
    }))
    return response.json({ data: events })
  } catch (error) {
    return sendVenueError(response, error)
  }
})

adminRouter.post('/venues/:id/link', async (request, response) => {
  try {
    const parsed = venueLinkSchema.safeParse(request.body)
    if (!parsed.success) {
      return response.status(400).json({ error: { message: parsed.error.issues.map((i) => i.message).join(' ') } })
    }

    const supabase = getSupabase()
    const { data: venue, error: venueError } = await supabase
      .from('venues')
      .select('id,name,address,city,aliases')
      .eq('id', request.params.id)
      .maybeSingle()
    if (venueError) throw venueError
    if (!venue) return response.status(404).json({ error: { message: 'Venue not found.' } })

    const incomingNames = (parsed.data.venue_names || []).filter((n) => !isGenericVenue(n))
    const nextAliases = deduplicateAliases([...(venue.aliases || []), ...incomingNames], venue.name)
    const { error: aliasError } = await supabase
      .from('venues')
      .update({ aliases: nextAliases, updated_at: new Date().toISOString() })
      .eq('id', venue.id)
    if (aliasError) throw aliasError

    const eventPatch = {
      venue_id: venue.id,
      venue_name: venue.name,
      updated_at: new Date().toISOString(),
    }
    if (venue.address) eventPatch.address = venue.address

    let linkedCount = 0
    if (parsed.data.event_ids?.length) {
      const { data: updatedRows, error: linkByIdError } = await supabase
        .from('events')
        .update(eventPatch)
        .in('id', parsed.data.event_ids)
        .is('deleted_at', null)
        .select('id')
      if (linkByIdError) throw linkByIdError
      linkedCount += (updatedRows || []).length
    }
    if (incomingNames.length) {
      const { data: updatedByName, error: linkByNameError } = await supabase
        .from('events')
        .update(eventPatch)
        .in('venue_name', incomingNames)
        .is('venue_id', null)
        .is('deleted_at', null)
        .select('id')
      if (linkByNameError) throw linkByNameError
      linkedCount += (updatedByName || []).length
    }

    invalidateAdminVenuesCache()
    return response.json({ data: { venue: { ...venue, aliases: nextAliases }, linked_count: linkedCount } })
  } catch (error) {
    return sendVenueError(response, error)
  }
})

adminRouter.patch('/venues/:id', async (request, response) => {
  try {
    const parsed = venueUpdateSchema.safeParse(request.body)
    if (!parsed.success) {
      return response.status(400).json({ error: { message: parsed.error.issues.map((i) => i.message).join(' ') } })
    }

    const supabase = getSupabase()
    const { data: current, error: readError } = await supabase
      .from('venues')
      .select('id,name,address,aliases')
      .eq('id', request.params.id)
      .maybeSingle()
    if (readError) throw readError
    if (!current) return response.status(404).json({ error: { message: 'Venue not found.' } })

    const updates = { ...parsed.data, updated_at: new Date().toISOString() }
    const nextName = updates.name || current.name
    if (Object.hasOwn(updates, 'aliases') || Object.hasOwn(updates, 'name')) {
      updates.aliases = deduplicateAliases(updates.aliases ?? current.aliases ?? [], nextName)
    }

    const { data, error } = await supabase
      .from('venues')
      .update(updates)
      .eq('id', request.params.id)
      .select()
      .single()
    if (error) throw error

    if (Object.hasOwn(updates, 'name') || Object.hasOwn(updates, 'address')) {
      const eventPatch = { venue_name: data.name, updated_at: new Date().toISOString() }
      if (data.address) eventPatch.address = data.address
      const { error: syncError } = await supabase
        .from('events')
        .update(eventPatch)
        .eq('venue_id', data.id)
        .is('deleted_at', null)
      if (syncError) throw syncError
    }

    invalidateAdminVenuesCache()
    return response.json({ data })
  } catch (error) {
    return sendVenueError(response, error)
  }
})

adminRouter.delete('/venues/:id', async (request, response) => {
  try {
    const supabase = getSupabase()
    const { data, error } = await supabase
      .from('venues')
      .delete()
      .eq('id', request.params.id)
      .select('id')
      .maybeSingle()
    if (error) throw error
    if (!data) return response.status(404).json({ error: { message: 'Venue not found.' } })
    invalidateAdminVenuesCache()
    return response.json({ data: { deleted: true, id: data.id } })
  } catch (error) {
    return sendVenueError(response, error)
  }
})

const optionalCollabHttpUrl = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() === '' ? null : v),
  z.string().trim().max(2048).refine(
    (val) => /^https?:\/\//i.test(val),
    'Post link must start with http:// or https://.',
  ).nullable().optional(),
)

const optionalCollabImageUrl = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() === '' ? null : v),
  z.string().trim().max(2048).refine(
    (val) => /^https?:\/\//i.test(val) || val.startsWith('/'),
    'Image URL must start with http://, https://, or /.',
  ).nullable().optional(),
)

const optionalCollabDate = z.preprocess(
  (v) => (v === '' ? null : v),
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
)

function invalidCollaborationRange({ event_date: startDate, event_end_date: endDate }) {
  return Boolean(startDate && endDate && endDate < startDate)
}

const collaborationBaseSchema = z.object({
  community_name: z.string().trim().min(1, 'Community name is required.').max(160),
  event_name: z.string().trim().min(1, 'Event name is required.').max(200),
  event_date: optionalCollabDate,
  event_end_date: optionalCollabDate,
  date_label: z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? null : v), z.string().trim().max(80).nullable().optional()),
  post_url: optionalCollabHttpUrl,
  image_url: optionalCollabImageUrl,
  sort_order: z.coerce.number().int().min(0).max(10000).optional(),
  is_published: z.boolean().optional(),
})

const collaborationSchema = collaborationBaseSchema.refine(
  (value) => !invalidCollaborationRange(value),
  { message: 'End date must be on or after the start date.', path: ['event_end_date'] },
)
const collaborationUpdateSchema = collaborationBaseSchema.partial()

function sendCollaborationError(response, error) {
  const migrationMessage = collaborationEndDateMigrationMessage(error)
  if (migrationMessage) {
    console.error('[admin][collaborations] event_end_date column is unavailable:', {
      code: error?.code || null,
      message: error?.message || String(error),
      details: error?.details || null,
      hint: error?.hint || null,
    })
    return response.status(500).json({ error: { message: migrationMessage } })
  }
  return sendError(response, error)
}

adminRouter.get('/collaborations', async (_request, response) => {
  try {
    const supabase = getSupabase()
    const { data, error } = await supabase
      .from('collaborations')
      .select('id,community_name,event_name,event_date,event_end_date,date_label,post_url,image_url,sort_order,is_published,created_at,updated_at')
      .order('sort_order', { ascending: true })
      .order('event_date', { ascending: false, nullsFirst: false })
    if (error) throw error
    return response.json({ data: data || [] })
  } catch (error) {
    return sendCollaborationError(response, error)
  }
})

adminRouter.post('/collaborations/import-defaults', async (_request, response) => {
  try {
    const { inserted, updated } = await seedDefaultCollaborations(getSupabase())
    invalidatePublicCache('public:collaborations')
    return response.json({ data: { inserted, updated } })
  } catch (error) {
    if (error?.code === '42P01') {
      console.error('[admin][collaborations] collaborations table is missing:', {
        code: error.code, message: error.message, details: error.details || null, hint: error.hint || null,
      })
      return response.status(500).json({
        error: { message: 'Run database/migrations/008_collaborations.sql in Supabase' },
      })
    }
    return sendCollaborationError(response, error)
  }
})

adminRouter.post('/collaborations/image', express.json({ limit: '1.5mb' }), async (request, response) => {
  try {
    const schema = z.object({
      data_url: z.string().min(1),
      name_hint: z.string().max(160).optional(),
    })
    const parsed = schema.safeParse(request.body)
    if (!parsed.success) {
      return response.status(400).json({ error: { message: 'Valid WebP image data URL is required.' } })
    }

    const match = /^data:image\/webp;base64,([A-Za-z0-9+/=]+)$/.exec(parsed.data.data_url.trim())
    if (!match) {
      return response.status(400).json({ error: { message: 'Only WebP images are supported.' } })
    }

    const rawBuffer = Buffer.from(match[1], 'base64')
    if (rawBuffer.length === 0 || rawBuffer.length > 1048576) {
      return response.status(400).json({ error: { message: 'Image must be under 1 MB.' } })
    }
    const isWebp = rawBuffer.subarray(0, 4).toString('ascii') === 'RIFF' && rawBuffer.subarray(8, 12).toString('ascii') === 'WEBP'
    if (!isWebp) {
      return response.status(400).json({ error: { message: 'Invalid WebP image content.' } })
    }

    const buffer = await sharp(rawBuffer, { limitInputPixels: 20_000_000 })
      .rotate()
      .webp({ quality: 85 })
      .toBuffer()

    const safeHint = slugifyCommunityName(parsed.data.name_hint || 'collab').slice(0, 40) || 'collab'
    const filePath = `${safeHint}-${Date.now()}.webp`
    const supabase = getSupabase()
    const { error: uploadError } = await supabase.storage
      .from('collaboration-images')
      .upload(filePath, buffer, { contentType: 'image/webp', upsert: true })
    if (uploadError) throw uploadError

    const { data: pub } = supabase.storage.from('collaboration-images').getPublicUrl(filePath)
    return response.json({ data: { image_url: pub.publicUrl } })
  } catch (error) {
    return sendError(response, error)
  }
})

adminRouter.post('/collaborations', async (request, response) => {
  try {
    const parsed = collaborationSchema.safeParse(request.body)
    if (!parsed.success) {
      return response.status(400).json({ error: { message: parsed.error.issues.map((i) => i.message).join(' ') } })
    }
    const supabase = getSupabase()
    const { data, error } = await supabase
      .from('collaborations')
      .insert(parsed.data)
      .select()
      .single()
    if (error) throw error
    invalidatePublicCache('public:collaborations')
    return response.status(201).json({ data })
  } catch (error) {
    return sendCollaborationError(response, error)
  }
})

adminRouter.patch('/collaborations/:id', async (request, response) => {
  try {
    const parsed = collaborationUpdateSchema.safeParse(request.body)
    if (!parsed.success) {
      return response.status(400).json({ error: { message: parsed.error.issues.map((i) => i.message).join(' ') } })
    }
    const supabase = getSupabase()

    if (Object.hasOwn(parsed.data, 'event_date') || Object.hasOwn(parsed.data, 'event_end_date')) {
      const { data: current, error: currentError } = await supabase
        .from('collaborations')
        .select('event_date,event_end_date')
        .eq('id', request.params.id)
        .maybeSingle()
      if (currentError) throw currentError
      if (!current) return response.status(404).json({ error: { message: 'Collaboration not found.' } })
      if (invalidCollaborationRange({ ...current, ...parsed.data })) {
        return response.status(400).json({ error: { message: 'End date must be on or after the start date.' } })
      }
    }

    const { data, error } = await supabase
      .from('collaborations')
      .update({ ...parsed.data, updated_at: new Date().toISOString() })
      .eq('id', request.params.id)
      .select()
      .maybeSingle()
    if (error) throw error
    if (!data) return response.status(404).json({ error: { message: 'Collaboration not found.' } })
    invalidatePublicCache('public:collaborations')
    return response.json({ data })
  } catch (error) {
    return sendCollaborationError(response, error)
  }
})

adminRouter.delete('/collaborations/:id', async (request, response) => {
  try {
    const supabase = getSupabase()
    const { data, error } = await supabase
      .from('collaborations')
      .delete()
      .eq('id', request.params.id)
      .select('id')
      .maybeSingle()
    if (error) throw error
    if (!data) return response.status(404).json({ error: { message: 'Collaboration not found.' } })
    invalidatePublicCache('public:collaborations')
    return response.json({ data: { deleted: true, id: data.id } })
  } catch (error) {
    return sendCollaborationError(response, error)
  }
})

function sendSponsorError(response, error, fallback = 'Could not complete sponsor action.') {
  console.error('[admin][sponsors] Error:', {
    code: error?.code || null,
    message: error?.message || String(error),
    details: error?.details || null,
    hint: error?.hint || null,
  })
  if (error?.status >= 400 && error?.status < 500) {
    return response.status(error.status).json({ error: { message: error.message } })
  }
  if (error?.code === '23505') {
    const msg = String(error?.message || '').includes('sponsorships')
      ? 'This sponsor is already linked to that event.'
      : 'A sponsor with that name already exists.'
    return response.status(409).json({ error: { message: msg } })
  }
  if (error?.code === '23503') {
    return response.status(400).json({ error: { message: 'Referenced event, venue, or community does not exist.' } })
  }
  const detail = ['42P01', '42703', 'PGRST204'].includes(error?.code)
    ? 'Run pending database migrations in Supabase (014_sponsors.sql).'
    : error?.message || fallback
  return response.status(500).json({ error: { message: detail } })
}

adminRouter.get('/sponsors', async (request, response) => {
  try {
    const search = typeof request.query.search === 'string' ? request.query.search.trim().slice(0, 200) : ''
    const industry = typeof request.query.industry === 'string' ? request.query.industry.trim().slice(0, 120) : ''
    const communityId = typeof request.query.community_id === 'string' ? request.query.community_id.trim() : ''
    if (communityId && !z.string().uuid().safeParse(communityId).success) {
      return response.status(400).json({ error: { message: 'community_id must be a valid UUID.' } })
    }
    const result = await listSponsorsSummary(getSupabase(), { search, industry, communityId })
    return response.json(result)
  } catch (error) {
    return sendSponsorError(response, error)
  }
})

adminRouter.post('/sponsors/logo', express.json({ limit: '3mb' }), async (request, response) => {
  try {
    const schema = z.object({
      data_url: z.string().min(1),
      name_hint: z.string().max(160).optional(),
    })
    const parsed = schema.safeParse(request.body)
    if (!parsed.success) {
      return response.status(400).json({ error: { message: 'Provide a PNG, JPEG, or WebP logo image to upload.' } })
    }
    const logoPath = await processAndUploadSponsorLogo(getSupabase(), {
      dataUrl: parsed.data.data_url,
      nameHint: parsed.data.name_hint || 'sponsor',
    })
    return response.status(201).json({ data: { logo_path: logoPath } })
  } catch (error) {
    return sendSponsorError(response, error)
  }
})

adminRouter.get('/sponsors/import-preview', async (_request, response) => {
  try {
    const data = await previewSponsorsFromEvents(getSupabase())
    return response.json({ data })
  } catch (error) {
    return sendSponsorError(response, error)
  }
})

adminRouter.post('/sponsors/import', async (request, response) => {
  try {
    const schema = z.object({
      keys: z.array(z.string().min(1).max(200)).max(500).optional(),
      groups: z.array(z.object({
        keys: z.array(z.string().min(1).max(200)).min(1),
        name: z.string().trim().min(1).max(200),
      })).max(500).optional(),
    }).refine((d) => (d.groups?.length || 0) > 0 || (d.keys?.length || 0) > 0, {
      message: 'Select at least one sponsor to import.',
    })
    const parsed = schema.safeParse(request.body || {})
    if (!parsed.success) {
      return response.status(400).json({ error: { message: parsed.error.issues[0]?.message || 'Select sponsors to import.' } })
    }
    const items = parsed.data.groups?.length ? parsed.data.groups : parsed.data.keys
    const data = await importSponsorsFromEvents(getSupabase(), items)
    return response.status(201).json({ data })
  } catch (error) {
    return sendSponsorError(response, error)
  }
})

adminRouter.get('/sponsors/:id', async (request, response) => {
  try {
    const detail = await getSponsorDetail(getSupabase(), request.params.id)
    if (!detail) return response.status(404).json({ error: { message: 'Sponsor not found.' } })
    return response.json({ data: detail })
  } catch (error) {
    return sendSponsorError(response, error)
  }
})

adminRouter.post('/sponsors', async (request, response) => {
  try {
    const parsed = sponsorSchema.safeParse(request.body)
    if (!parsed.success) {
      return response.status(400).json({ error: { message: parsed.error.issues.map((i) => i.message).join(' ') } })
    }
    const now = new Date().toISOString()
    const trimmedName = parsed.data.name.trim()
    const nameKey = trimmedName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'sponsor'
    const payload = {
      name: trimmedName,
      name_key: nameKey,
      website: parsed.data.website ?? null,
      industry: parsed.data.industry ?? null,
      logo_path: parsed.data.logo_path ?? null,
      created_at: now,
      updated_at: now,
    }
    const { data, error } = await getSupabase()
      .from('sponsors')
      .insert(payload)
      .select()
      .single()
    if (error) throw error
    return response.status(201).json({ data })
  } catch (error) {
    return sendSponsorError(response, error)
  }
})

adminRouter.patch('/sponsors/:id', async (request, response) => {
  try {
    const parsed = sponsorUpdateSchema.safeParse(request.body)
    if (!parsed.success) {
      return response.status(400).json({ error: { message: parsed.error.issues.map((i) => i.message).join(' ') } })
    }
    const updates = { ...parsed.data, updated_at: new Date().toISOString() }
    const { data, error } = await getSupabase()
      .from('sponsors')
      .update(updates)
      .eq('id', request.params.id)
      .select()
      .maybeSingle()
    if (error) throw error
    if (!data) return response.status(404).json({ error: { message: 'Sponsor not found.' } })
    return response.json({ data })
  } catch (error) {
    return sendSponsorError(response, error)
  }
})

adminRouter.delete('/sponsors/:id', async (request, response) => {
  try {
    const { data, error } = await getSupabase()
      .from('sponsors')
      .delete()
      .eq('id', request.params.id)
      .select('id')
      .maybeSingle()
    if (error) throw error
    if (!data) return response.status(404).json({ error: { message: 'Sponsor not found.' } })
    return response.json({ data: { deleted: true, id: data.id } })
  } catch (error) {
    return sendSponsorError(response, error)
  }
})

adminRouter.post('/sponsors/:id/sponsorships', async (request, response) => {
  try {
    const parsed = sponsorshipSchema.safeParse(request.body)
    if (!parsed.success) {
      return response.status(400).json({ error: { message: parsed.error.issues.map((i) => i.message).join(' ') } })
    }

    const supabase = getSupabase()
    const { data: sponsor, error: sponsorError } = await supabase
      .from('sponsors')
      .select('id')
      .eq('id', request.params.id)
      .maybeSingle()
    if (sponsorError) throw sponsorError
    if (!sponsor) return response.status(404).json({ error: { message: 'Sponsor not found.' } })

    let payload
    if (parsed.data.event_id) {
      const { data: event, error: eventError } = await supabase
        .from('events')
        .select('id,name,start_date,venue_id,community_id')
        .eq('id', parsed.data.event_id)
        .is('deleted_at', null)
        .maybeSingle()
      if (eventError) throw eventError
      if (!event) return response.status(404).json({ error: { message: 'Event not found.' } })

      // Always snapshot event_name and event_date so hard-deleting the event never breaks constraints.
      payload = {
        sponsor_id: sponsor.id,
        event_id: event.id,
        event_name: event.name,
        event_date: event.start_date || null,
        venue_id: event.venue_id ?? parsed.data.venue_id ?? null,
        community_id: event.community_id ?? parsed.data.community_id ?? null,
      }
    } else {
      payload = {
        sponsor_id: sponsor.id,
        event_id: null,
        event_name: parsed.data.event_name.trim(),
        event_date: parsed.data.event_date ?? null,
        venue_id: parsed.data.venue_id ?? null,
        community_id: parsed.data.community_id ?? null,
      }
    }

    const { data, error } = await supabase
      .from('sponsorships')
      .insert(payload)
      .select()
      .single()
    if (error) throw error
    return response.status(201).json({ data })
  } catch (error) {
    return sendSponsorError(response, error)
  }
})

adminRouter.delete('/sponsorships/:id', async (request, response) => {
  try {
    const { data, error } = await getSupabase()
      .from('sponsorships')
      .delete()
      .eq('id', request.params.id)
      .select('id')
      .maybeSingle()
    if (error) throw error
    if (!data) return response.status(404).json({ error: { message: 'Sponsorship not found.' } })
    return response.json({ data: { deleted: true, id: data.id } })
  } catch (error) {
    return sendSponsorError(response, error)
  }
})

// --- Super Admin: Organiser Access Management ---

const createOrganiserSchema = z.object({
  community_id: z.string().uuid('Select a valid community.'),
  username: z.string().trim().min(3, 'Username must be at least 3 characters.').max(64)
    .regex(/^[a-zA-Z0-9._-]+$/, 'Username may contain only letters, numbers, dots, underscores, and hyphens.'),
  password: z.string().optional(),
})

const resetOrganiserPasswordSchema = z.object({
  password: z.string().optional(),
})

const organiserStatusSchema = z.object({
  is_active: z.boolean(),
})

function sendOrganiserAdminError(response, error, fallback = 'Could not complete organiser account action.') {
  console.error('[admin][organisers] Error:', {
    code: error?.code || null,
    message: error?.message || String(error),
  })
  if (error?.code === '23505') {
    return response.status(409).json({ error: { message: 'An organiser account with that username already exists.' } })
  }
  if (error?.code === '23503') {
    return response.status(400).json({ error: { message: 'Selected community does not exist.' } })
  }
  const detail = ['42P01', '42703', 'PGRST204'].includes(error?.code)
    ? 'Run pending database migrations in Supabase (015_organiser_accounts.sql).'
    : error?.message || fallback
  return response.status(500).json({ error: { message: detail } })
}

adminRouter.get('/organisers', async (_request, response) => {
  try {
    const supabase = getSupabase()
    const [{ data: accounts, error }, { data: communities, error: commError }] = await Promise.all([
      supabase
        .from('organiser_accounts')
        .select('id,community_id,username,is_active,last_login_at,created_at,updated_at')
        .order('created_at', { ascending: false }),
      supabase.from('communities').select('id,name,slug').order('name', { ascending: true }),
    ])
    if (error) throw error
    if (commError) throw commError

    const commMap = new Map((communities || []).map((c) => [c.id, c]))
    const data = (accounts || []).map((acc) => ({
      ...acc,
      community_name: commMap.get(acc.community_id)?.name || 'Unknown community',
    }))
    return response.json({ data })
  } catch (error) {
    return sendOrganiserAdminError(response, error)
  }
})

adminRouter.post('/organisers', async (request, response) => {
  try {
    const parsed = createOrganiserSchema.safeParse(request.body)
    if (!parsed.success) {
      return response.status(400).json({ error: { message: parsed.error.issues.map((i) => i.message).join(' ') } })
    }

    const supabase = getSupabase()
    const normalizedUsername = parsed.data.username.trim().toLowerCase()
    const hasCustomPassword = parsed.data.password !== undefined

    let plainPassword
    if (hasCustomPassword) {
      const { data: community, error: commErr } = await supabase
        .from('communities')
        .select('id,name')
        .eq('id', parsed.data.community_id)
        .maybeSingle()
      if (commErr) throw commErr
      if (!community) return response.status(400).json({ error: { message: 'Selected community does not exist.' } })

      const ruleError = validateCustomOrganiserPassword(parsed.data.password, {
        username: normalizedUsername,
        communityName: community.name || '',
      })
      if (ruleError) {
        return response.status(400).json({ error: { message: ruleError } })
      }
      plainPassword = parsed.data.password
    } else {
      plainPassword = generateOrganiserPassword(20)
    }

    const passwordHash = await hashPassword(plainPassword)
    const now = new Date().toISOString()

    const { data, error } = await supabase
      .from('organiser_accounts')
      .insert({
        community_id: parsed.data.community_id,
        username: normalizedUsername,
        password_hash: passwordHash,
        is_active: true,
        token_version: 1,
        created_at: now,
        updated_at: now,
      })
      .select('id,community_id,username,is_active,last_login_at,created_at,updated_at')
      .single()
    if (error) throw error

    return response.status(201).json({
      data: hasCustomPassword
        ? { account: data }
        : { account: data, generated_password: plainPassword },
    })
  } catch (error) {
    return sendOrganiserAdminError(response, error)
  }
})

adminRouter.post('/organisers/:id/reset-password', async (request, response) => {
  try {
    const parsed = resetOrganiserPasswordSchema.safeParse(request.body || {})
    if (!parsed.success) {
      return response.status(400).json({ error: { message: 'Invalid password payload.' } })
    }

    const supabase = getSupabase()
    const { data: current, error: readError } = await supabase
      .from('organiser_accounts')
      .select('id,community_id,username,token_version')
      .eq('id', request.params.id)
      .maybeSingle()
    if (readError) throw readError
    if (!current) return response.status(404).json({ error: { message: 'Organiser account not found.' } })

    const hasCustomPassword = parsed.data.password !== undefined
    let plainPassword
    if (hasCustomPassword) {
      const { data: community, error: commErr } = await supabase
        .from('communities')
        .select('name')
        .eq('id', current.community_id)
        .maybeSingle()
      if (commErr) throw commErr

      const ruleError = validateCustomOrganiserPassword(parsed.data.password, {
        username: current.username || '',
        communityName: community?.name || '',
      })
      if (ruleError) {
        return response.status(400).json({ error: { message: ruleError } })
      }
      plainPassword = parsed.data.password
    } else {
      plainPassword = generateOrganiserPassword(20)
    }

    const passwordHash = await hashPassword(plainPassword)
    const now = new Date().toISOString()

    const { data, error } = await supabase
      .from('organiser_accounts')
      .update({
        password_hash: passwordHash,
        token_version: (current.token_version || 1) + 1,
        updated_at: now,
      })
      .eq('id', current.id)
      .select('id,community_id,username,is_active,last_login_at,created_at,updated_at')
      .single()
    if (error) throw error

    return response.json({
      data: hasCustomPassword
        ? { account: data }
        : { account: data, generated_password: plainPassword },
    })
  } catch (error) {
    return sendOrganiserAdminError(response, error)
  }
})

adminRouter.patch('/organisers/:id/status', async (request, response) => {
  try {
    const parsed = organiserStatusSchema.safeParse(request.body)
    if (!parsed.success) {
      return response.status(400).json({ error: { message: 'Provide is_active as true or false.' } })
    }

    const supabase = getSupabase()
    const { data: current, error: readError } = await supabase
      .from('organiser_accounts')
      .select('id,token_version')
      .eq('id', request.params.id)
      .maybeSingle()
    if (readError) throw readError
    if (!current) return response.status(404).json({ error: { message: 'Organiser account not found.' } })

    const nextVersion = parsed.data.is_active ? current.token_version : (current.token_version || 1) + 1
    const { data, error } = await supabase
      .from('organiser_accounts')
      .update({
        is_active: parsed.data.is_active,
        token_version: nextVersion,
        updated_at: new Date().toISOString(),
      })
      .eq('id', current.id)
      .select('id,community_id,username,is_active,last_login_at,created_at,updated_at')
      .single()
    if (error) throw error

    return response.json({ data })
  } catch (error) {
    return sendOrganiserAdminError(response, error)
  }
})
