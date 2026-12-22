import 'dotenv/config'
import { getSupabase } from '../services/supabase.js'
import { withGlobalJobLock } from '../services/jobLock.js'
import { ingestEventBanner, isHostedBannerUrl } from '../services/eventImageService.js'

const PAGE_SIZE = 500
const CONCURRENCY = 5

async function fetchAllEvents(supabase) {
  const rows = []
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase
      .from('events')
      .select('id,slug,name,banner_url,original_banner_url,status,deleted_at')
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

async function main() {
  const dryRun = process.argv.includes('--dry-run')
  const supabase = getSupabase()
  const events = await fetchAllEvents(supabase)

  const pending = []
  let noBanner = 0
  let alreadyHosted = 0

  for (const event of events) {
    if (!event.banner_url) {
      noBanner += 1
      continue
    }
    if (isHostedBannerUrl(event.banner_url)) {
      alreadyHosted += 1
      continue
    }
    pending.push(event)
  }

  let migratedCount = 0
  let totalOriginalBytes = 0
  let totalWebp1200Bytes = 0
  const failed = []

  if (!dryRun) {
    await runPool(pending, CONCURRENCY, async (event) => {
      try {
        const result = await ingestEventBanner(supabase, event.banner_url, {
          slugHint: event.slug || event.name || event.id,
        })
        const { error: updateError } = await supabase
          .from('events')
          .update({
            banner_url: result.banner_url,
            original_banner_url: event.original_banner_url || event.banner_url,
          })
          .eq('id', event.id)
        if (updateError) throw updateError
        migratedCount += 1
        totalOriginalBytes += result.original_bytes
        totalWebp1200Bytes += result.webp_1200_bytes
      } catch (error) {
        failed.push({
          id: event.id,
          name: event.name,
          banner_url: event.banner_url,
          error: error.message,
        })
      }
    })
  }

  console.log(JSON.stringify({
    dry_run: dryRun,
    total_events: events.length,
    no_banner: noBanner,
    already_hosted: alreadyHosted,
    pending_count: pending.length,
    migrated_count: migratedCount,
    failed_count: failed.length,
    total_original_kb: Math.round(totalOriginalBytes / 1024),
    total_webp_1200_kb: Math.round(totalWebp1200Bytes / 1024),
    failed,
  }, null, 2))
}

withGlobalJobLock('migrate_event_banners', main).catch((error) => {
  console.error('Banner migration failed:', error.message)
  process.exit(1)
})
