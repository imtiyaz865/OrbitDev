import express from 'express'
import { getSupabase } from '../services/supabase.js'
import { getOrSetCached } from '../services/publicCache.js'
import { collaborationEndDateMigrationMessage } from '../utils/collaborationMigration.js'
import { sendError } from '../utils/httpError.js'

export const collaborationsRouter = express.Router()

const COLLABORATIONS_CACHE_KEY = 'public:collaborations'
const COLLABORATIONS_TTL_MS = 60_000
const COLLABORATIONS_CACHE_HEADER = 'public, max-age=0, s-maxage=30, must-revalidate'

collaborationsRouter.get('/', async (_request, response) => {
  try {
    // Shared in-memory cache module: admin writes call invalidatePublicCache()
    // on this same key, so edits become visible immediately after a save.
    const data = await getOrSetCached(COLLABORATIONS_CACHE_KEY, async () => {
      const supabase = getSupabase()
      const { data: rows, error } = await supabase
        .from('collaborations')
        .select('id,community_name,event_name,event_date,event_end_date,date_label,post_url,image_url,sort_order')
        .eq('is_published', true)
        .order('sort_order', { ascending: true })
        .order('event_date', { ascending: false, nullsFirst: false })

      if (error) throw error
      return rows || []
    }, COLLABORATIONS_TTL_MS)

    response.set('Cache-Control', COLLABORATIONS_CACHE_HEADER)
    response.vary('Origin')
    // Express generates the weak ETag (app.set('etag', 'weak')), so conditional
    // GETs still revalidate within seconds without serving stale edits.
    return response.json({ collaborations: data })
  } catch (error) {
    const migrationMessage = collaborationEndDateMigrationMessage(error)
    if (migrationMessage) {
      console.error('[public][collaborations] event_end_date column is unavailable:', {
        code: error?.code || null,
        message: error?.message || String(error),
        details: error?.details || null,
        hint: error?.hint || null,
      })
      return response.status(500).json({ error: { message: migrationMessage } })
    }
    return sendError(response, error)
  }
})
