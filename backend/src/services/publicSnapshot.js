import { TZ } from '../config/timezone.js'
import { logStructured } from './logger.js'
import { getSupabase } from './supabase.js'
import { serializePublicCommunity, serializePublicEvent } from '../utils/publicSanitizer.js'

export const PUBLIC_DATA_BUCKET = 'public-data'
const SNAPSHOT_CACHE_CONTROL = '60'
const DEBOUNCE_MS = 5000

const BASE_SNAPSHOT_EVENT_FIELDS = [
  'id', 'slug', 'name', 'description', 'event_type',
  'start_at', 'end_at', 'start_date', 'start_time', 'end_date', 'end_time', 'timezone',
  'attendance_mode', 'venue_name', 'address', 'city', 'online_details',
  'organizer_name', 'organizer_website', 'organizer_logo_url', 'community_id',
  'registration_url', 'registration_fee_type', 'registration_amount',
  'registration_currency', 'registration_deadline', 'registration_status',
  'banner_url', 'source_url',
].join(',')

const IMAGE_META_FIELDS = 'image_url_400,image_url_800,image_url_1200,image_color,image_width,image_height'

function isMissingColumnError(error) {
  const message = error?.message || ''
  return error?.code === '42703'
    || error?.code === 'PGRST204'
    || /column .* does not exist/i.test(message)
    || /could not find the ['"]?[^'"]+['"]? column/i.test(message)
}

let activeBuildPromise = null
let debounceTimer = null

function shiftIndiaDate(days, now = new Date()) {
  const target = new Date(now.getTime() + days * 86_400_000)
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(target)
}

async function ensurePublicDataBucket(supabase) {
  const { data: bucket, error: getError } = await supabase.storage.getBucket(PUBLIC_DATA_BUCKET)
  if (bucket && !getError) return
  const { error: createError } = await supabase.storage.createBucket(PUBLIC_DATA_BUCKET, {
    public: true,
    fileSizeLimit: 5 * 1024 * 1024,
    allowedMimeTypes: ['application/json'],
  })
  if (createError && !/already exists/i.test(createError.message || '')) {
    throw createError
  }
}

async function uploadJson(supabase, filename, data) {
  const body = Buffer.from(JSON.stringify(data), 'utf8')
  const { error } = await supabase.storage
    .from(PUBLIC_DATA_BUCKET)
    .upload(filename, body, {
      contentType: 'application/json',
      cacheControl: SNAPSHOT_CACHE_CONTROL,
      upsert: true,
    })
  if (error) throw error
  return body.length
}

export async function buildSnapshotPayloads(supabase, { now = new Date() } = {}) {
  const minDate = shiftIndiaDate(-7, now)
  const maxDate = shiftIndiaDate(120, now)

  const queryEvents = (fields) => supabase
    .from('events')
    .select(fields)
    .eq('status', 'published')
    .is('deleted_at', null)
    .gte('start_date', minDate)
    .lte('start_date', maxDate)
    .order('start_date', { ascending: true })
    .order('start_time', { ascending: true, nullsFirst: false })

  const [initialEventsRes, communitiesRes, collaborationsRes] = await Promise.all([
    queryEvents(`${BASE_SNAPSHOT_EVENT_FIELDS},${IMAGE_META_FIELDS}`),
    supabase
      .from('communities')
      .select('id,name,slug,website,logo_url,audience_type')
      .order('name', { ascending: true }),
    supabase
      .from('collaborations')
      .select('id,community_name,event_name,event_date,event_end_date,date_label,post_url,image_url,sort_order')
      .eq('is_published', true)
      .order('sort_order', { ascending: true })
      .order('event_date', { ascending: false, nullsFirst: false }),
  ])

  let eventsRes = initialEventsRes
  if (eventsRes.error && isMissingColumnError(eventsRes.error)) {
    eventsRes = await queryEvents(BASE_SNAPSHOT_EVENT_FIELDS)
  }

  if (eventsRes.error) throw eventsRes.error
  if (communitiesRes.error) throw communitiesRes.error
  if (collaborationsRes.error) throw collaborationsRes.error

  const rawEvents = eventsRes.data || []
  const rawCommunities = communitiesRes.data || []
  const rawCollaborations = collaborationsRes.data || []

  const communityById = new Map(rawCommunities.map((c) => [c.id, c]))
  const eventCounts = new Map()
  for (const ev of rawEvents) {
    if (ev.community_id) {
      eventCounts.set(ev.community_id, (eventCounts.get(ev.community_id) || 0) + 1)
    }
  }

  const events = rawEvents.map((row) => {
    const community = row.community_id ? communityById.get(row.community_id) || null : null
    const hydrated = community
      ? {
          ...row,
          community,
          organizer_name: row.organizer_name || community.name,
        }
      : row
    const sanitized = serializePublicEvent(hydrated)
    // Omit heavy base64 blur blobs; cards use image_color + 400w WebP.
    delete sanitized.image_blur
    return sanitized
  })

  const communities = rawCommunities.map((c) => serializePublicCommunity({
    ...c,
    event_count: eventCounts.get(c.id) || 0,
  }))

  const updatedAt = now.toISOString()
  const meta = {
    version: updatedAt,
    updated_at: updatedAt,
    range: { from: minDate, to: maxDate },
    counts: {
      events: events.length,
      communities: communities.length,
      collaborations: rawCollaborations.length,
    },
  }

  return { events, communities, collaborations: rawCollaborations, meta }
}

export async function rebuildPublicSnapshot({ supabase = getSupabase(), now = new Date() } = {}) {
  if (activeBuildPromise) return activeBuildPromise

  activeBuildPromise = (async () => {
    const startedMs = Date.now()
    await ensurePublicDataBucket(supabase)
    const { events, communities, collaborations, meta } = await buildSnapshotPayloads(supabase, { now })
    await Promise.all([
      uploadJson(supabase, 'events.json', events),
      uploadJson(supabase, 'communities.json', communities),
      uploadJson(supabase, 'collaborations.json', collaborations),
      uploadJson(supabase, 'meta.json', meta),
    ])
    logStructured('info', {
      event: 'public_snapshot_rebuilt',
      route: 'snapshot',
      status: 200,
      ms: Date.now() - startedMs,
      counts: meta.counts,
    })
    return meta
  })()

  try {
    return await activeBuildPromise
  } finally {
    activeBuildPromise = null
  }
}

export function scheduleSnapshotRebuild() {
  if (process.env.NODE_ENV === 'test' || process.execArgv.includes('--test')) return
  if (debounceTimer) clearTimeout(debounceTimer)
  debounceTimer = setTimeout(() => {
    debounceTimer = null
    rebuildPublicSnapshot().catch((error) => {
      logStructured('error', {
        event: 'public_snapshot_rebuild_failed',
        route: 'snapshot',
        status: 500,
        message: error?.message || String(error),
      })
    })
  }, DEBOUNCE_MS)
  debounceTimer.unref?.()
}
