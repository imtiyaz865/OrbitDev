import { Router } from 'express'
import { getSupabase } from '../services/supabase.js'
import { getOrSetCached } from '../services/publicCache.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { sendError } from '../utils/httpError.js'
import {
  parsePublicPagination,
  parseSlugParam,
  serializePublicCommunity,
  serializePublicEvent,
} from '../utils/publicSanitizer.js'

export const communitiesRouter = Router()

const CACHE_HEADER = 'public, max-age=60, stale-while-revalidate=300'
const MAX_COMMUNITIES_LIST = 500
const MAX_COMMUNITY_EVENTS = 100

communitiesRouter.get('/', asyncHandler(async (request, response) => {
  try {
    const paging = parsePublicPagination(request.query, { defaultLimit: MAX_COMMUNITIES_LIST, maxLimit: 100 })
    if (paging.error) {
      return response.status(400).json({ error: { message: paging.error } })
    }

    response.setHeader('Cache-Control', CACHE_HEADER)
    const cacheKey = paging.hasExplicitPaging || paging.search
      ? `communities:list:p${paging.page}:l${paging.limit}:s${paging.search}`
      : 'communities:list'
    const result = await getOrSetCached(cacheKey, async () => {
      const supabase = getSupabase()
      let query = supabase
        .from('communities')
        .select('id,name,slug,website,logo_url,audience_type')
        .order('name', { ascending: true })
      if (paging.hasExplicitPaging) {
        query = query.range(paging.offset, paging.offset + paging.limit - 1)
      } else {
        query = query.limit(MAX_COMMUNITIES_LIST)
      }

      const { data, error } = await query
      if (error) throw error

      let rows = data || []
      if (paging.search) {
        const term = paging.search.toLowerCase()
        rows = rows.filter((row) => row.name?.toLowerCase().includes(term) || row.slug?.toLowerCase().includes(term))
      }

      const counts = new Map()
      if (rows.length) {
        const { data: eventRows, error: eventsError } = await supabase
          .from('events')
          .select('community_id')
          .eq('status', 'published')
          .is('deleted_at', null)
        if (!eventsError && Array.isArray(eventRows)) {
          for (const row of eventRows) {
            if (row.community_id) {
              counts.set(row.community_id, (counts.get(row.community_id) || 0) + 1)
            }
          }
        }
      }

      return rows.map((community) => serializePublicCommunity({
        ...community,
        event_count: counts.get(community.id) || 0,
      }))
    })
    return response.json({ data: result })
  } catch (error) {
    return sendError(response, error)
  }
}))

communitiesRouter.get('/:slug', asyncHandler(async (request, response) => {
  try {
    const slug = parseSlugParam(request.params.slug)
    if (!slug) {
      return response.status(400).json({ error: { message: 'Invalid community slug.' } })
    }
    const paging = parsePublicPagination(request.query, { defaultLimit: MAX_COMMUNITY_EVENTS, maxLimit: 100 })
    if (paging.error) {
      return response.status(400).json({ error: { message: paging.error } })
    }

    response.setHeader('Cache-Control', CACHE_HEADER)
    const cacheKey = paging.hasExplicitPaging
      ? `communities:slug:${slug}:p${paging.page}:l${paging.limit}`
      : `communities:slug:${slug}`
    const result = await getOrSetCached(cacheKey, async () => {
      const supabase = getSupabase()
      const { data: community, error } = await supabase
        .from('communities')
        .select('id,name,slug,website,logo_url,audience_type')
        .eq('slug', slug)
        .maybeSingle()
      if (error) throw error
      if (!community) return null

      let eventsQuery = supabase
        .from('events')
        .select('id,slug,name,event_type,start_at,end_at,start_date,start_time,end_time,timezone,organizer_name,banner_url,registration_status')
        .eq('community_id', community.id)
        .eq('status', 'published')
        .is('deleted_at', null)
        .order('start_date', { ascending: false })
      if (paging.hasExplicitPaging) {
        eventsQuery = eventsQuery.range(paging.offset, paging.offset + paging.limit - 1)
      } else {
        eventsQuery = eventsQuery.limit(MAX_COMMUNITY_EVENTS)
      }

      const { data: events, error: eventsError } = await eventsQuery
      if (eventsError) throw eventsError

      return {
        ...serializePublicCommunity(community, { includeEventCount: false }),
        events: (events || []).map(serializePublicEvent),
      }
    })
    if (!result) return response.status(404).json({ error: { message: 'Community not found.' } })
    return response.json({ data: result })
  } catch (error) {
    return sendError(response, error)
  }
}))
