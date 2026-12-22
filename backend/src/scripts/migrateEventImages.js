import 'dotenv/config'
import { getSupabase } from '../services/supabase.js'
import { withGlobalJobLock } from '../services/jobLock.js'
import {
  applyEventImageResult,
  ingestEventBanner,
  isHostedBannerUrl,
  isHostedEventImagesUrl,
} from '../services/eventImageService.js'

const PAGE_SIZE = 500
const CONCURRENCY = 4

function isMissingColumnError(error) {
  return error?.code === '42703' || /column .* does not exist/i.test(error?.message || '')
}

async function checkImageColumnsExist(supabase) {
  const { error } = await supabase
    .from('events')
    .select('id,image_url_400,image_url_800,image_url_1200,image_blur,image_color,image_width,image_height')
    .limit(1)
  if (error && isMissingColumnError(error)) return false
  if (error) throw error
  return true
}

async function fetchAllActiveEvents(supabase, includeImageColumns) {
  const columns = includeImageColumns
    ? 'id,slug,name,banner_url,original_banner_url,image_url_400,image_url_800,image_url_1200,image_blur,image_color,image_width,image_height,status'
    : 'id,slug,name,banner_url,original_banner_url,status'

  const rows = []
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase
      .from('events')
      .select(columns)
      .is('deleted_at', null)
      .order('created_at', { ascending: true })
      .range(from, from + PAGE_SIZE - 1)
    if (error) throw error
    rows.push(...(data || []))
    if (!data || data.length < PAGE_SIZE) return rows
  }
}

async function runPool(items, limit, worker) {
  let cursor = 0
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const current = items[cursor]
      cursor += 1
      await worker(current)
    }
  })
  await Promise.all(workers)
}

function isAlreadyMigrated(event) {
  return Boolean(
    event.image_url_400
    && event.image_url_800
    && event.image_url_1200
    && event.image_blur
    && event.image_color
    && event.image_width
    && event.image_height
    && isHostedEventImagesUrl(event.image_url_1200),
  )
}

async function ingestWithFallback(supabase, event) {
  const candidates = []
  if (event.original_banner_url) candidates.push(event.original_banner_url)
  if (event.banner_url && event.banner_url !== event.original_banner_url) {
    // Prefer already-hosted Supabase banner before external fallback if original failed
    if (isHostedBannerUrl(event.banner_url)) candidates.push(event.banner_url)
    else candidates.unshift(event.banner_url)
  }

  const uniqueCandidates = [...new Set(candidates.filter(Boolean))]
  let lastError = null
  for (const url of uniqueCandidates) {
    try {
      const result = await ingestEventBanner(supabase, url, {
        slugHint: event.slug || event.name || event.id,
      })
      return { result, sourceUsed: url }
    } catch (err) {
      lastError = err
    }
  }
  throw lastError || new Error('No banner URL available.')
}

async function main() {
  const dryRun = process.argv.includes('--dry-run')
  const force = process.argv.includes('--force')
  const supabase = getSupabase()

  const columnsReady = await checkImageColumnsExist(supabase)
  if (!columnsReady && !dryRun) {
    console.error(
      'Database columns for event images do not exist yet. Apply database/migrations/005_event_images.sql in Supabase first, then re-run.',
    )
    process.exit(1)
  }

  const events = await fetchAllActiveEvents(supabase, columnsReady)
  const pending = []
  let noBanner = 0
  let alreadyMigrated = 0

  for (const event of events) {
    if (!event.banner_url && !event.original_banner_url) {
      noBanner += 1
      continue
    }
    if (!force && columnsReady && isAlreadyMigrated(event)) {
      alreadyMigrated += 1
      continue
    }
    pending.push(event)
  }

  let succeeded = 0
  let totalOriginalBytes = 0
  let totalWebp400Bytes = 0
  let totalWebp800Bytes = 0
  let totalWebp1200Bytes = 0
  const failed = []

  if (!dryRun) {
    await runPool(pending, CONCURRENCY, async (event) => {
      try {
        const { result, sourceUsed } = await ingestWithFallback(supabase, event)
        const updatePayload = applyEventImageResult(
          { updated_at: new Date().toISOString() },
          result,
          { originalUrl: event.original_banner_url || sourceUsed },
        )
        const { error: updateError } = await supabase
          .from('events')
          .update(updatePayload)
          .eq('id', event.id)
        if (updateError) throw updateError

        succeeded += 1
        totalOriginalBytes += result.original_bytes
        totalWebp400Bytes += result.webp_400_bytes
        totalWebp800Bytes += result.webp_800_bytes
        totalWebp1200Bytes += result.webp_1200_bytes
      } catch (error) {
        failed.push({
          id: event.id,
          title: event.name,
          reason: error.message,
          url: event.banner_url || event.original_banner_url || null,
        })
      }
    })
  }

  console.log(JSON.stringify({
    dry_run: dryRun,
    columns_ready: columnsReady,
    concurrency: CONCURRENCY,
    total_events: events.length,
    no_banner: noBanner,
    already_migrated: alreadyMigrated,
    total_processed: dryRun ? pending.length : succeeded + failed.length,
    succeeded,
    failed_count: failed.length,
    total_original_kb: Math.round(totalOriginalBytes / 1024),
    total_webp_400_kb: Math.round(totalWebp400Bytes / 1024),
    total_webp_800_kb: Math.round(totalWebp800Bytes / 1024),
    total_webp_1200_kb: Math.round(totalWebp1200Bytes / 1024),
    failed,
  }, null, 2))
}

withGlobalJobLock('migrate_event_images', main).catch((error) => {
  console.error('Event image migration failed:', error.message)
  process.exit(1)
})
