import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'
import { getSupabase } from '../services/supabase.js'
import { seedDefaultCollaborations } from '../services/collaborationDefaults.js'
import { collaborationEndDateMigrationMessage } from '../utils/collaborationMigration.js'

// Works from the repository root and from the backend directory.
const scriptDir = dirname(fileURLToPath(import.meta.url))
dotenv.config({ path: resolve(scriptDir, '../../.env') })

async function main() {
  const { sourceCount, alreadyExisted, inserted } = await seedDefaultCollaborations(getSupabase())
  console.log(`Source items read: ${sourceCount}`)
  console.log(`Already existed: ${alreadyExisted}`)
  console.log(`Inserted: ${inserted}`)
}

main().catch((err) => {
  console.error(collaborationEndDateMigrationMessage(err) || err)
  process.exit(1)
})
