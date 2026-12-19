import { Router } from 'express'
import { z } from 'zod'
import { getSupabase } from '../services/supabase.js'
import { getOrSetCached } from '../services/publicCache.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { sendError } from '../utils/httpError.js'
import {
  parsePublicPagination,
  parseSlugParam,
  serializePublicEvent,
} from '../utils/publicSanitizer.js'

export const eventsRouter = Router()

const CACHE_HEADER = 'public, max-age=60, stale-while-revalidate=300'
const MAX_WEEKEND_ROWS = 200
const datePattern = /^\d{4}-\d{2}-\d{2}$/
const rangeSchema = z.object({
  start: z.string().regex(datePattern),
  end: z.string().regex(datePattern),
})

const BASE_LIST_FIELDS = 'id,slug,name,description,event_type,start_at,end_at,start_date,start_time,end_time,timezone,attendance_mode,venue_name,city,organizer_name,organizer_logo_url,community_id,banner_url,registration_status'
const IMAGE_META_FIELDS = 'image_url_400,image_url_800,image_url_1200,image_blur,image_color,image_width,image_height'
const BASE_DETAIL_FIELDS = 'id,slug,name,description,event_type,tags,start_at,end_at,start_date,start_time,end_time,timezone,attendance_mode,venue_name,address,city,online_details,organizer_name,organizer_website,organizer_logo_url,community_id,speakers,agenda_items,sponsors,registration_url,registration_fee_type,registration_amount,registration_currency,registration_deadline,registration_status,banner_url,source_url'

function isMissingColumnError(error) {
  const message = error?.message || ''
  return error?.code === '42703'
    || error?.code === 'PGRST204'
    || /column .* does not exist/i.test(message)
    || /could not find the ['"]?[^'"]+['"]? column/i.test(message)
}

function isSaturdayToSunday(start, end) {
  const startDate = new Date(`${start}T12:00:00Z`)
  const endDate = new Date(`${end}T12:00:00Z`)
  return !Number.isNaN(startDate.getTime())
    && !Number.isNaN(endDate.getTime())
    && startDate.getUTCDay() === 6
    && endDate.getUTCDay() === 0
    && endDate.getTime() - startDate.getTime() === 86_400_000
}

eventsRouter.get('/weekends', asyncHandler(async (request, response) => {
  try {
    const range = rangeSchema.safeParse({
      start: request.query.start,
      end: request.query.end,
    })
    if (!range.success || !isSaturdayToSunday(range.data.start, range.data.end)) {
      return response.status(400).json({ error: { message: 'Provide a Saturday start date and the following Sunday.' } })
    }
    const paging = parsePublicPagination(request.query, { defaultLimit: MAX_WEEKEND_ROWS, maxLimit: 100 })
    if (paging.error) {
      return response.status(400).json({ error: { message: paging.error } })
    }

    response.setHeader('Cache-Control', CACHE_HEADER)
    const cacheKey = paging.hasExplicitPaging || paging.search
      ? `events:weekends:${range.data.start}:${range.data.end}:p${paging.page}:l${paging.limit}:s${paging.search}`
      : `events:weekends:${range.data.start}:${range.data.end}`
    const data = await getOrSetCached(cacheKey, async () => {
      const queryWeekend = (fields) => {
        let query = getSupabase()
          .from('events')
          .select(fields)
          .eq('status', 'published')
          .is('deleted_at', null)
          .gte('start_date', range.data.start)
          .lte('start_date', range.data.end)
        if (paging.search) query = query.ilike('name', `%${paging.search}%`)
        query = query.order('start_date').order('start_time', { nullsFirst: false })
        if (paging.hasExplicitPaging) {
          return query.range(paging.offset, paging.offset + paging.limit - 1)
        }
        return query.limit(MAX_WEEKEND_ROWS)
      }

      let { data: rowsData, error } = await queryWeekend(`${BASE_LIST_FIELDS},${IMAGE_META_FIELDS}`)
      if (error && isMissingColumnError(error)) {
        ;({ data: rowsData, error } = await queryWeekend(BASE_LIST_FIELDS))
      }
      if (error) throw error
      const rows = rowsData || []
      const communityIds = [...new Set(rows.map((row) => row.community_id).filter(Boolean))]
      if (communityIds.length) {
        const { data: communities, error: commError } = await getSupabase()
          .from('communities')
          .select('id,name,slug,website,logo_url')
          .in('id', communityIds)
        if (commError) throw commError
        const byId = new Map((communities || []).map((item) => [item.id, item]))
        for (const row of rows) {
          const community = row.community_id ? byId.get(row.community_id) || null : null
          if (community) {
            row.community = community
            if (!row.organizer_name) row.organizer_name = community.name
          }
        }
      }
      return rows.map(serializePublicEvent)
    })
    return response.json({ data })
  } catch (error) {
    return sendError(response, error)
  }
}))

eventsRouter.get('/:slug', asyncHandler(async (request, response) => {
  try {
    const slug = parseSlugParam(request.params.slug)
    if (!slug) {
      return response.status(400).json({ error: { message: 'Invalid event slug.' } })
    }

    response.setHeader('Cache-Control', CACHE_HEADER)
    const cacheKey = `events:slug:${slug}`
    const data = await getOrSetCached(cacheKey, async () => {
      const queryBySlug = (fields) => getSupabase()
        .from('events')
        .select(fields)
        .eq('slug', slug)
        .eq('status', 'published')
        .is('deleted_at', null)
        .maybeSingle()

      let { data: eventRow, error } = await queryBySlug(`${BASE_DETAIL_FIELDS},${IMAGE_META_FIELDS}`)
      if (error && isMissingColumnError(error)) {
        ;({ data: eventRow, error } = await queryBySlug(BASE_DETAIL_FIELDS))
      }
      if (error) throw error
      if (!eventRow) return null
      if (eventRow.community_id) {
        const { data: community, error: commError } = await getSupabase()
          .from('communities')
          .select('id,name,slug,website,logo_url')
          .eq('id', eventRow.community_id)
          .maybeSingle()
        if (commError) throw commError
        if (community) {
          eventRow.community = community
        }
      }
      return serializePublicEvent(eventRow)
    })
    if (!data) return response.status(404).json({ error: { message: 'Event not found.' } })
    return response.json({ data })
  } catch (error) {
    return sendError(response, error)
  }
}))
