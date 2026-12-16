import 'dotenv/config'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { getSupabase } from '../services/supabase.js'
import { uniqueCommunitySlug } from '../services/communityService.js'

const DEFAULT_SEED_PATH = resolve(process.cwd(), '../database/seeds/hyderabad-communities.json')

async function main() {
  const seedPath = process.argv[2] ? resolve(process.cwd(), process.argv[2]) : DEFAULT_SEED_PATH
  const entries = JSON.parse(readFileSync(seedPath, 'utf8'))
  if (!Array.isArray(entries)) {
    throw new Error('Seed file must contain a JSON array of community objects.')
  }

  const supabase = getSupabase()
  const { data: existing, error: readError } = await supabase
    .from('communities')
    .select('id,name,slug')
  if (readError) throw readError

  const existingNames = new Set((existing || []).map((row) => String(row.name || '').trim().toLowerCase()).filter(Boolean))
  const existingSlugs = new Set((existing || []).map((row) => row.slug).filter(Boolean))

  const toInsert = []
  const skipped = []
  const now = new Date().toISOString()

  for (const entry of entries) {
    const name = typeof entry?.name === 'string' ? entry.name.trim() : ''
    if (!name) continue
    const key = name.toLowerCase()
    if (existingNames.has(key)) {
      skipped.push(name)
      continue
    }
    existingNames.add(key)
    toInsert.push({
      name,
      slug: uniqueCommunitySlug(name, existingSlugs),
      website: null,
      logo_url: null,
      updated_at: now,
    })
  }

  let importedCount = 0
  if (toInsert.length > 0) {
    const { data: inserted, error: insertError } = await supabase
      .from('communities')
      .insert(toInsert)
      .select('id,name,slug')
    if (insertError) throw insertError
    importedCount = inserted?.length ?? toInsert.length
  }

  const { count: totalAfter, error: countError } = await supabase
    .from('communities')
    .select('id', { count: 'exact', head: true })
  if (countError) throw countError

  console.log(JSON.stringify({
    seed_entries: entries.length,
    imported_count: importedCount,
    skipped_count: skipped.length,
    skipped_names: skipped,
    total_communities_in_db: totalAfter ?? (existing?.length || 0) + importedCount,
  }, null, 2))
}

main().catch((error) => {
  console.error('Community seed failed:', error.message)
  process.exit(1)
})
