import 'dotenv/config'
import { getSupabase } from '../services/supabase.js'
import { runVenueAssistantAnalysis } from '../services/venueAssistant.js'

const asJson = process.argv.includes('--json')

async function main() {
  const supabase = getSupabase()
  const report = await runVenueAssistantAnalysis(supabase)

  if (asJson) {
    console.log(JSON.stringify(report, null, 2))
    return
  }

  const { summary, unlinked, duplicates } = report
  console.log('=== Venue Assistant Phase 1 Dry-Run Report (read-only) ===')
  console.log(`Total active events:      ${summary.total_events}`)
  console.log(`  Linked events:          ${summary.linked_events}`)
  console.log(`  Unlinked events:        ${summary.unlinked_events}`)
  console.log(`Canonical venues:         ${summary.total_venues}`)
  console.log(`Unlinked venue groups:    ${summary.unlinked_groups}`)
  console.log('  By classification:')
  console.log(`    exact_match:          ${summary.classifications.exact_match}`)
  console.log(`    possible_match:       ${summary.classifications.possible_match}`)
  console.log(`    new_venue:            ${summary.classifications.new_venue}`)
  console.log(`    generic_online_tba:   ${summary.classifications.generic_online_tba}`)
  console.log(`    missing_venue_name:   ${summary.classifications.missing_venue_name}`)
  console.log(`    unclear:              ${summary.classifications.unclear}`)
  console.log(`Possible duplicate pairs: ${summary.duplicate_venue_pairs}`)
  console.log(`Distinct branches skipped:${summary.skipped_distinct_branches}`)
  console.log('')

  console.log(`--- ALL Unlinked Venue Groups (${unlinked.length}) ---`)
  unlinked.forEach((item, idx) => {
    const label = item.venue_name || '(empty)'
    const cand = item.candidate ? ` -> ${item.candidate.name}` : ''
    const modes = item.attendance_modes.length ? ` modes=[${item.attendance_modes.join(',')}]` : ''
    console.log(
      `${String(idx + 1).padStart(2, ' ')}. [${item.classification}] score=${item.score} events=${item.event_count}${modes} | "${label}"${cand}`,
    )
    console.log(`    evidence: ${item.evidence.join('; ')}`)
  })

  console.log('')
  console.log(`--- ALL Possible Duplicate Canonical Venues (${duplicates.length}) ---`)
  if (duplicates.length === 0) {
    console.log('  (none)')
  } else {
    duplicates.forEach((pair, idx) => {
      console.log(
        `${String(idx + 1).padStart(2, ' ')}. score=${pair.score} | "${pair.venue_a.name}" <-> "${pair.venue_b.name}"`,
      )
      console.log(`    evidence: ${pair.evidence.join('; ')}`)
    })
  }
}

main().catch((err) => {
  console.error('Venue Assistant dry-run failed:', err?.message || err)
  process.exit(1)
})
