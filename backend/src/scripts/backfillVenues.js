import 'dotenv/config'
import { getSupabase } from '../services/supabase.js'
import { withGlobalJobLock } from '../services/jobLock.js'
import { isGenericVenue, matchVenue, normalizeVenue } from '../services/venueMatching.js'
import { deduplicateAliases } from '../services/venueService.js'

const dryRun = process.argv.includes('--dry-run')
const cleanGeneric = process.argv.includes('--clean-generic')

function pickCanonical(variants = []) {
  const sorted = [...variants].sort((a, b) => {
    const aHasAddr = a.address ? 1 : 0
    const bHasAddr = b.address ? 1 : 0
    if (aHasAddr !== bHasAddr) return bHasAddr - aHasAddr
    if (b.name.length !== a.name.length) return b.name.length - a.name.length
    return b.address.length - a.address.length
  })
  return sorted[0]
}

async function main() {
  const supabase = getSupabase()
  const [{ data: existingVenues, error: vErr }, { data: events, error: eErr }] = await Promise.all([
    supabase.from('venues').select('id,name,address,city,aliases'),
    supabase.from('events').select('id,name,venue_id,venue_name,address,city').is('deleted_at', null),
  ])
  if (vErr) throw vErr
  if (eErr) throw eErr

  const venuesList = [...(existingVenues || [])]
  const groups = new Map()
  const genericEvents = []

  for (const ev of events || []) {
    if (ev.venue_id) continue
    const rawName = String(ev.venue_name || '').trim()
    if (isGenericVenue(rawName)) {
      if (rawName) genericEvents.push(ev)
      continue
    }
    const key = normalizeVenue(rawName) || rawName.toLowerCase()
    let group = groups.get(key)
    if (!group) {
      group = { key, variants: [], eventIds: [], rawNames: new Set() }
      groups.set(key, group)
    }
    group.eventIds.push(ev.id)
    group.rawNames.add(rawName)
    group.variants.push({
      name: rawName,
      address: String(ev.address || '').trim(),
      city: String(ev.city || '').trim() || 'Hyderabad',
    })
  }

  let venuesToCreate = 0
  let eventsToLink = 0
  const ambiguous = []

  for (const group of groups.values()) {
    const canonical = pickCanonical(group.variants)
    const match = matchVenue(canonical.name, canonical.address, venuesList)

    if (match.reason === 'ambiguous') {
      ambiguous.push({
        group: canonical.name,
        eventCount: group.eventIds.length,
        candidates: match.suggestions.map((s) => `${s.venue.name} (${s.confidence})`),
      })
      continue
    }

    let venueId = match.venue?.id || null
    const extraAliases = deduplicateAliases([...group.rawNames], match.venue?.name || canonical.name)

    if (!venueId) {
      venuesToCreate += 1
      if (!dryRun) {
        const { data: created, error: createErr } = await supabase
          .from('venues')
          .insert({
            name: canonical.name,
            address: canonical.address || null,
            city: canonical.city || 'Hyderabad',
            aliases: extraAliases,
          })
          .select()
          .single()
        if (createErr) throw createErr
        venueId = created.id
        venuesList.push(created)
      }
    } else if (!dryRun && extraAliases.length > 0) {
      const merged = deduplicateAliases([...(match.venue.aliases || []), ...extraAliases], match.venue.name)
      const { error: aliasErr } = await supabase
        .from('venues')
        .update({ aliases: merged, updated_at: new Date().toISOString() })
        .eq('id', venueId)
      if (aliasErr) throw aliasErr
    }

    eventsToLink += group.eventIds.length
    if (!dryRun && venueId) {
      const { error: linkErr } = await supabase
        .from('events')
        .update({ venue_id: venueId })
        .in('id', group.eventIds)
      if (linkErr) throw linkErr
    }
  }

  if (cleanGeneric && !dryRun && genericEvents.length > 0) {
    const { error: cleanErr } = await supabase
      .from('events')
      .update({ venue_name: null })
      .in('id', genericEvents.map((e) => e.id))
    if (cleanErr) throw cleanErr
  }

  console.log(JSON.stringify({
    dryRun,
    cleanGeneric,
    groupsFound: groups.size,
    venuesToCreate,
    eventsToLink,
    genericSkipped: genericEvents.length,
    ambiguousGroups: ambiguous,
  }, null, 2))
}

withGlobalJobLock('backfill_venues', main).catch((err) => {
  console.error(err)
  process.exit(1)
})
