import 'dotenv/config'
import fs from 'node:fs/promises'
import path from 'node:path'
import { createClient } from '@supabase/supabase-js'
import { enrichSingleVenue, renderVenueEnrichmentHtml } from '../services/venueEnrichmentAgent.js'
import { EXTENDED_VENUE_COLUMNS, isVenueIncomplete, venueUpdateSchema } from '../services/venueService.js'

const args = process.argv.slice(2)
const getFlag = (name, fallback = null) => {
  const idx = args.indexOf(name)
  return idx !== -1 && args[idx + 1] ? args[idx + 1] : fallback
}
const hasFlag = (name) => args.includes(name)

const isApply = hasFlag('--apply')
const limit = Math.max(1, Number(getFlag('--limit', '10')) || 10)
const progressPath = path.resolve(getFlag('--progress', '../.venue-enrichment-progress.json'))
const reportPath = path.resolve(getFlag('--report', '../.venue-enrichment-report.html'))
const backupPath = path.resolve(getFlag('--backup', '../.venue-enrichment-backup.json'))
const approveAllHigh = hasFlag('--approve-all-high')
const approveNames = new Set(
  String(getFlag('--approve', ''))
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean),
)

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
})

async function loadProgress() {
  try {
    return JSON.parse(await fs.readFile(progressPath, 'utf8'))
  } catch {
    return { results: {}, totals: { gemini_calls: 0, safefetch_calls: 0 } }
  }
}

async function main() {
  const progress = await loadProgress()

  if (isApply) {
    const entries = Object.values(progress.results || {})
    const targets = entries.filter((entry) => {
      if (approveNames.size > 0) return approveNames.has(entry.venue_name.toLowerCase())
      if (approveAllHigh) {
        return ['venue_type', 'capacity', 'cost_type'].some((f) => entry.proposals?.[f]?.confidence === 'high' && entry.proposals[f].value !== null)
      }
      return false
    })
    if (targets.length === 0) {
      console.log('No venues matched approval criteria. Use --approve-all-high or --approve "Name1,Name2".')
      return
    }
    const ids = targets.map((t) => t.venue_id)
    const { data: currentRows, error: fetchErr } = await supabase
      .from('venues')
      .select(EXTENDED_VENUE_COLUMNS)
      .in('id', ids)
    if (fetchErr) throw fetchErr

    await fs.writeFile(backupPath, JSON.stringify(currentRows, null, 2), 'utf8')
    console.log(`Backed up ${currentRows.length} venue rows to ${backupPath}`)

    const byId = new Map(currentRows.map((r) => [r.id, r]))
    let updated = 0
    for (const entry of targets) {
      const row = byId.get(entry.venue_id)
      if (!row) continue
      const patch = {}
      for (const f of ['venue_type', 'capacity', 'cost_type']) {
        const alreadyFilled = row[f] !== null && row[f] !== undefined && row[f] !== ''
        if (alreadyFilled) continue
        const prop = entry.proposals?.[f]
        if (!prop || prop.value === null || prop.value === undefined) continue
        if (approveNames.size === 0 && approveAllHigh && prop.confidence !== 'high') continue
        patch[f] = prop.value
      }
      if (Object.keys(patch).length === 0) continue
      const validated = venueUpdateSchema.safeParse(patch)
      if (!validated.success) {
        console.warn(`Skipping ${row.name}: validation failed (${validated.error.message})`)
        continue
      }
      const { error: updErr } = await supabase
        .from('venues')
        .update({ ...validated.data, updated_at: new Date().toISOString() })
        .eq('id', row.id)
      if (updErr) throw updErr
      updated += 1
      console.log(`Updated ${row.name}: ${JSON.stringify(validated.data)}`)
    }
    console.log(`Applied updates to ${updated} venues. Run "npm run build:snapshot" to rebuild the public snapshot.`)
    return
  }

  // Dry run
  const [{ data: venues, error: vErr }, { data: events, error: eErr }] = await Promise.all([
    supabase.from('venues').select(EXTENDED_VENUE_COLUMNS).order('name', { ascending: true }),
    supabase.from('events').select('id,name,description,venue_id,source_url').is('deleted_at', null),
  ])
  if (vErr) throw vErr
  if (eErr) throw eErr

  const eventsByVenue = new Map()
  for (const ev of events || []) {
    if (!ev.venue_id) continue
    if (!eventsByVenue.has(ev.venue_id)) eventsByVenue.set(ev.venue_id, [])
    eventsByVenue.get(ev.venue_id).push(ev)
  }

  const pending = (venues || []).filter((v) => isVenueIncomplete(v) && !progress.results[v.id])
  const batch = pending.slice(0, limit)
  console.log(`Incomplete venues: ${(venues || []).filter(isVenueIncomplete).length} | Already done: ${Object.keys(progress.results).length} | Running batch: ${batch.length}`)

  for (let i = 0; i < batch.length; i++) {
    const venue = batch[i]
    console.log(`[${i + 1}/${batch.length}] ${venue.name}`)
    try {
      const result = await enrichSingleVenue(venue, eventsByVenue.get(venue.id) || [])
      progress.results[venue.id] = result
      progress.totals.gemini_calls += result.stats.gemini_calls
      progress.totals.safefetch_calls += result.stats.safefetch_calls
      const summary = ['venue_type', 'capacity', 'cost_type']
        .map((f) => result.proposals[f]?.value != null ? `${f}=${result.proposals[f].value}(${result.proposals[f].confidence})` : null)
        .filter(Boolean)
        .join(', ')
      console.log(`  -> ${summary || 'no verified values'}`)
    } catch (err) {
      console.log(`  -> ERROR: ${err.message}`)
      progress.results[venue.id] = {
        venue_id: venue.id,
        venue_name: venue.name,
        address: venue.address || null,
        maps_url: venue.maps_url || null,
        status: 'error',
        notes: err.message,
        current: { venue_type: venue.venue_type ?? null, capacity: venue.capacity ?? null, cost_type: venue.cost_type ?? null },
        proposals: {},
        stats: { gemini_calls: 0, safefetch_calls: 0 },
      }
    }
    await fs.writeFile(progressPath, JSON.stringify(progress, null, 2), 'utf8')
  }

  const allResults = Object.values(progress.results)
  const html = renderVenueEnrichmentHtml(allResults, progress.totals)
  await fs.writeFile(reportPath, html, 'utf8')
  console.log(`Report written to ${reportPath}`)
  console.log(`API totals so far: gemini_calls=${progress.totals.gemini_calls}, safefetch_calls=${progress.totals.safefetch_calls}`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
