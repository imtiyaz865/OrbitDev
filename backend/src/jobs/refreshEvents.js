import 'dotenv/config'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { getSupabase } from '../services/supabase.js'
import { scrapeEventWithFirecrawl } from '../services/firecrawlService.js'
import { runAutoRefreshJob } from '../services/eventRefreshService.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
export const DEFAULT_DRY_RUN_CACHE_PATH = path.resolve(__dirname, '../../.firecrawl-dry-run-cache.json')

export async function loadDryRunCache(cachePath = DEFAULT_DRY_RUN_CACHE_PATH) {
  try {
    const raw = await fs.readFile(cachePath, 'utf8')
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed.entries === 'object' && parsed.entries) {
      return parsed
    }
  } catch {
    // Missing or unreadable cache starts fresh.
  }
  return { updated_at: null, entries: {} }
}

export async function saveDryRunCache(cache, cachePath = DEFAULT_DRY_RUN_CACHE_PATH) {
  const payload = {
    updated_at: new Date().toISOString(),
    entries: cache.entries || {},
  }
  await fs.writeFile(cachePath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')
}

export function createCachedScraper({
  useCache = false,
  saveCache = true,
  cachePath = DEFAULT_DRY_RUN_CACHE_PATH,
  liveScrape = scrapeEventWithFirecrawl,
} = {}) {
  let cachePromise = null
  const getCache = () => {
    if (!cachePromise) cachePromise = loadDryRunCache(cachePath)
    return cachePromise
  }

  return {
    async scrape(url, options) {
      const cache = await getCache()
      if (useCache && cache.entries[url]?.scrapeResult) {
        return { ...cache.entries[url].scrapeResult, fromCache: true }
      }
      const result = await liveScrape(url, options)
      if (saveCache && result) {
        cache.entries[url] = {
          cached_at: new Date().toISOString(),
          scrapeResult: result,
        }
        await saveDryRunCache(cache, cachePath)
      }
      return { ...result, fromCache: false }
    },
    async flush() {
      if (!saveCache || !cachePromise) return
      const cache = await cachePromise
      await saveDryRunCache(cache, cachePath)
    },
  }
}

export function formatRefreshReport(summary) {
  const lines = [
    `=== Firecrawl Event Auto-Refresh ${summary.dryRun ? '(DRY RUN - NO WRITES)' : ''} ===`,
    `Checked at: ${summary.checkedAt}`,
    `Upcoming events: ${summary.totalUpcoming} | Due/Inspected: ${summary.dueCount} | Skipped: ${summary.skippedCount}`,
    `Updated: ${summary.updatedCount} | Unchanged: ${summary.unchangedCount} | Needs Review: ${summary.needsReviewCount} | Failed: ${summary.failedCount} | Rate-Limited (429): ${summary.rateLimitedCount || 0}`,
  ]

  if (summary.dryRun) {
    lines.push(`Source calls: ${summary.liveCount || 0} live Firecrawl, ${summary.cachedCount || 0} from cache`)
  }
  if (summary.stoppedEarly) {
    lines.push('Stopped batch early after repeated 429 rate-limit responses; remaining events will run next time.')
  }

  if (summary.items.length) {
    lines.push('', '--- Inspected Events ---')
    for (const item of summary.items) {
      const originTag = item.fromCache ? ' [CACHED]' : ''
      lines.push(`• [${item.outcome.toUpperCase()}]${originTag} ${item.name || item.id} (${item.source_url || 'no URL'})`)
      if (item.changes?.length) {
        for (const change of item.changes) {
          const extra = change.note ? ` (${change.note})` : ''
          lines.push(`    + APPLY ${change.field}: ${JSON.stringify(change.old_value)} -> ${JSON.stringify(change.new_value)}${extra}`)
        }
      }
      if (item.suggestions?.length) {
        for (const suggestion of item.suggestions) {
          lines.push(`    ~ SUGGESTION (ignored) ${suggestion.field}: ${JSON.stringify(suggestion.old_value)} -> ${JSON.stringify(suggestion.new_value)}`)
        }
      }
      if (item.skippedLocked?.length) {
        lines.push(`    - Skipped locked fields: ${item.skippedLocked.join(', ')}`)
      }
      if (item.skippedLessSpecific?.length) {
        lines.push(`    - Rejected less-specific/generic location: ${item.skippedLessSpecific.join(', ')}`)
      }
      if (item.skippedEmpty?.length) {
        lines.push(`    - Protected non-empty fields from blank/generic values: ${item.skippedEmpty.join(', ')}`)
      }
      if (item.outcome === 'needs_review') {
        lines.push(`    - Review reason: ${item.updates?.review_reason || item.reason} (suggested_status=${item.updates?.suggested_status || 'none'})`)
      }
      if (item.outcome === 'failed') {
        lines.push(`    - Failure #${item.failCount}: ${item.error}`)
      }
      if (item.outcome === 'rate_limited') {
        lines.push(`    - Rate-limited (429, fail_count unchanged=${item.failCount}): ${item.error}`)
      }
    }
  }

  if (summary.skipped.length) {
    lines.push('', '--- Skipped Events ---')
    for (const skip of summary.skipped) {
      lines.push(`• [SKIPPED:${skip.reason}] ${skip.name || skip.id}`)
    }
  }

  const updateEntries = Object.entries(summary.updatedByField || {})
  const suggestionEntries = Object.entries(summary.suggestionsByField || {})
  lines.push(
    '',
    '--- Summary ---',
    `Events checked: ${summary.dueCount} (upcoming=${summary.totalUpcoming}, skipped=${summary.skippedCount})`,
    `Updated: ${summary.updatedCount} | Unchanged: ${summary.unchangedCount} | Failed: ${summary.failedCount} | Needs review: ${summary.needsReviewCount} | Rate-limited (429): ${summary.rateLimitedCount || 0}`,
    `Firecrawl calls used: ${summary.firecrawlCallsUsed ?? (summary.liveCount || 0)}`,
    `Would update per field: ${updateEntries.length ? updateEntries.map(([k, v]) => `${k}=${v}`).join(', ') : 'none'}`,
    `Suggestions ignored: ${summary.suggestionsCount || 0}${suggestionEntries.length ? ` (${suggestionEntries.map(([k, v]) => `${k}=${v}`).join(', ')})` : ''}`,
  )

  return lines.join('\n')
}

async function main() {
  const args = new Set(process.argv.slice(2))
  const dryRun = args.has('--dry-run')
  const useCache = args.has('--cached')
  const force = args.has('--force')

  const supabase = getSupabase()
  const cachedScraper = dryRun || useCache
    ? createCachedScraper({ useCache, saveCache: dryRun || useCache })
    : null

  const summary = await runAutoRefreshJob({
    supabase,
    dryRun: dryRun || useCache,
    force,
    scrapeEvent: cachedScraper ? cachedScraper.scrape : scrapeEventWithFirecrawl,
  })
  if (cachedScraper) await cachedScraper.flush()
  console.log(formatRefreshReport(summary))
  if (summary.failedCount > 0 && !dryRun && !useCache) {
    process.exitCode = 1
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error('Auto-refresh job failed:', error.message)
    process.exitCode = 1
  })
}
