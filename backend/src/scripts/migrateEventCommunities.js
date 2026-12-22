import 'dotenv/config'
import { getSupabase } from '../services/supabase.js'
import { withGlobalJobLock } from '../services/jobLock.js'
import { matchCommunity } from '../services/communityMatching.js'
import { syncEventCommunityLink } from '../services/communityService.js'

const PAGE_SIZE = 500

async function fetchAllEvents(supabase) {
  const rows = []
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase
      .from('events')
      .select('id,name,organizer_name,organizer_website,source_url,registration_url,description,community_id,status,deleted_at')
      .order('created_at', { ascending: true })
      .range(from, from + PAGE_SIZE - 1)
    if (error) throw error
    rows.push(...(data || []))
    if (!data || data.length < PAGE_SIZE) return rows
  }
}

async function main() {
  const dryRun = process.argv.includes('--dry-run')
  const supabase = getSupabase()

  const { data: communities, error: commError } = await supabase
    .from('communities')
    .select('id,name,slug,website')
    .order('name', { ascending: true })
  if (commError) throw commError

  if (!communities?.length) {
    throw new Error('No communities found in database. Run seedCommunities first.')
  }

  const events = await fetchAllEvents(supabase)
  const alreadyLinked = []
  const matched = []
  const unmatched = []

  for (const event of events) {
    if (event.community_id) {
      alreadyLinked.push({ id: event.id, name: event.name, community_id: event.community_id })
      continue
    }
    const match = matchCommunity(event, communities)
    if (!match) {
      unmatched.push({
        id: event.id,
        name: event.name,
        organizer_name: event.organizer_name || null,
        status: event.status,
      })
      continue
    }
    if (!dryRun) {
      const { error: updateError } = await supabase
        .from('events')
        .update({ community_id: match.community_id })
        .eq('id', event.id)
      if (updateError) throw updateError
      await syncEventCommunityLink(supabase, event.id, match.community_id)
    }
    matched.push({
      id: event.id,
      name: event.name,
      organizer_name: event.organizer_name || null,
      community_id: match.community_id,
      community_name: match.community_name,
      confidence: match.confidence,
      reason: match.match_reason,
    })
  }

  console.log(JSON.stringify({
    dry_run: dryRun,
    total_events: events.length,
    already_linked_count: alreadyLinked.length,
    newly_matched_count: matched.length,
    unmatched_count: unmatched.length,
    matched,
    unmatched,
  }, null, 2))
}

withGlobalJobLock('migrate_event_communities', main).catch((error) => {
  console.error('Event community migration failed:', error.message)
  process.exit(1)
})
