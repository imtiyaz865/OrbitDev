import 'dotenv/config'
import { rebuildPublicSnapshot } from '../services/publicSnapshot.js'

rebuildPublicSnapshot()
  .then((meta) => {
    console.log(JSON.stringify(meta, null, 2))
  })
  .catch((error) => {
    console.error('Snapshot build failed:', error.message)
    process.exit(1)
  })
