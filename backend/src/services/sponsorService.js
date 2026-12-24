import { randomUUID } from 'node:crypto'
import sharp from 'sharp'
import { z } from 'zod'
import { HttpError } from '../utils/httpError.js'

export const SPONSOR_LOGO_BUCKET = 'sponsor-logos'
export const MAX_SPONSOR_LOGO_BYTES = 204800 // 200 KB
const MAX_RAW_SPONSOR_LOGO_BYTES = 2 * 1024 * 1024 // 2 MB before resize
const ALLOWED_SHARP_FORMATS = new Set(['png', 'jpeg', 'webp'])

function isHttpUrl(value) {
  try {
    const parsed = new URL(value)
    return ['http:', 'https:'].includes(parsed.protocol) && !parsed.username && !parsed.password
  } catch {
    return false
  }
}

const optionalText = (max = 200) => z.preprocess(
  (v) => (typeof v === 'string' && v.trim() === '' ? null : v),
  z.string().trim().max(max).nullable().optional(),
)

const optionalHttpUrl = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() === '' ? null : v),
  z.string().trim().max(2048).url('Enter a valid URL.').refine(isHttpUrl, 'Website must start with http:// or https://.').nullable().optional(),
)

export const sponsorSchema = z.object({
  name: z.string().trim().min(1, 'Sponsor name is required.').max(200),
  website: optionalHttpUrl,
  industry: optionalText(120),
  logo_path: optionalHttpUrl,
})

export const sponsorUpdateSchema = sponsorSchema.partial().refine(
  (data) => Object.keys(data).length > 0,
  { message: 'Provide at least one sponsor field to update.' },
)

const datePattern = /^\d{4}-\d{2}-\d{2}$/

export const sponsorshipSchema = z.object({
  event_id: z.string().uuid().nullable().optional(),
  event_name: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z.string().trim().min(1, 'Event name is required.').max(240).optional(),
  ),
  event_date: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? null : v),
    z.string().regex(datePattern, 'Event date must be YYYY-MM-DD.').nullable().optional(),
  ),
  venue_id: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? null : v),
    z.string().uuid().nullable().optional(),
  ),
  community_id: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? null : v),
    z.string().uuid().nullable().optional(),
  ),
}).refine(
  (data) => Boolean(data.event_id) || Boolean(data.event_name),
  { message: 'Select an existing event or enter an event name.' },
)

function slugifySponsorName(value) {
  const base = String(value || 'sponsor')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return base || 'sponsor'
}

function parseLogoDataUrl(dataUrl) {
  if (typeof dataUrl !== 'string') {
    throw new HttpError(400, 'Provide a PNG, JPEG, or WebP logo image.')
  }
  const match = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/i)
  if (!match) {
    throw new HttpError(400, 'Logo must be a PNG, JPEG, or WebP image (SVG is not allowed).')
  }
  const rawBuffer = Buffer.from(match[2], 'base64')
  if (!rawBuffer.length || rawBuffer.length > MAX_RAW_SPONSOR_LOGO_BYTES) {
    throw new HttpError(400, 'Logo image is empty or exceeds the 2 MB upload limit.')
  }
  return rawBuffer
}

export async function processAndUploadSponsorLogo(supabase, { dataUrl, nameHint = 'sponsor' }) {
  const rawBuffer = parseLogoDataUrl(dataUrl)

  let metadata
  try {
    metadata = await sharp(rawBuffer, { limitInputPixels: 20_000_000 }).metadata()
  } catch {
    throw new HttpError(400, 'Could not read image file. Upload a valid PNG, JPEG, or WebP image.')
  }

  if (!metadata?.format || !ALLOWED_SHARP_FORMATS.has(metadata.format)) {
    throw new HttpError(400, 'Unsupported image format. Upload a PNG, JPEG, or WebP image.')
  }

  const pipeline = sharp(rawBuffer, { limitInputPixels: 20_000_000 })
    .rotate()
    .resize({ width: 256, height: 256, fit: 'inside', withoutEnlargement: true })

  let buffer
  let contentType
  let ext
  if (metadata.format === 'png') {
    buffer = await pipeline.png({ compressionLevel: 9 }).toBuffer()
    contentType = 'image/png'
    ext = 'png'
  } else if (metadata.format === 'jpeg') {
    buffer = await pipeline.jpeg({ quality: 84, mozjpeg: true }).toBuffer()
    contentType = 'image/jpeg'
    ext = 'jpg'
  } else {
    buffer = await pipeline.webp({ quality: 84 }).toBuffer()
    contentType = 'image/webp'
    ext = 'webp'
  }

  if (buffer.length > MAX_SPONSOR_LOGO_BYTES) {
    // Fall back to WebP at lower quality if PNG/JPEG exceeded 200 KB after resize
    buffer = await sharp(rawBuffer, { limitInputPixels: 20_000_000 })
      .rotate()
      .resize({ width: 256, height: 256, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 78 })
      .toBuffer()
    contentType = 'image/webp'
    ext = 'webp'
  }

  if (buffer.length > MAX_SPONSOR_LOGO_BYTES) {
    throw new HttpError(400, 'Logo image exceeds 200 KB even after resizing to 256×256.')
  }

  const safeBase = slugifySponsorName(nameHint).slice(0, 48)
  const objectPath = `${safeBase}-${Date.now()}-${randomUUID().slice(0, 8)}.${ext}`

  const { error: uploadError } = await supabase.storage
    .from(SPONSOR_LOGO_BUCKET)
    .upload(objectPath, buffer, {
      contentType,
      cacheControl: 'public, max-age=31536000, immutable',
      upsert: false,
    })
  if (uploadError) throw uploadError

  const { data: publicData } = supabase.storage
    .from(SPONSOR_LOGO_BUCKET)
    .getPublicUrl(objectPath)
  if (!publicData?.publicUrl) {
    throw new HttpError(500, 'Could not resolve uploaded logo URL.')
  }
  return publicData.publicUrl
}

export async function listSponsorsSummary(supabase, { search = '', industry = '', communityId = '' } = {}) {
  let query = supabase
    .from('sponsor_summary')
    .select('id,name,website,industry,logo_path,created_at,updated_at,total_events_sponsored,recent_event_name,recent_event_date,recent_venue_id,recent_venue_name,community_ids')
    .order('name', { ascending: true })

  if (industry) {
    query = query.ilike('industry', industry.replace(/[\\%_]/g, (ch) => `\\${ch}`))
  }
  if (communityId) {
    query = query.contains('community_ids', [communityId])
  }

  const [{ data: rows, error }, { data: communities, error: commError }] = await Promise.all([
    query,
    supabase.from('communities').select('id,name,slug').order('name', { ascending: true }),
  ])
  if (error) throw error
  if (commError) throw commError

  const communityMap = new Map((communities || []).map((c) => [c.id, c]))
  const q = String(search || '').trim().toLowerCase()

  const industryMap = new Map()
  const filtered = []
  for (const row of rows || []) {
    if (row.industry) {
      const key = row.industry.trim().toLowerCase()
      if (key && !industryMap.has(key)) industryMap.set(key, row.industry.trim())
    }
    if (q && !row.name.toLowerCase().includes(q)) continue

    const commIds = Array.isArray(row.community_ids) ? row.community_ids : []
    filtered.push({
      ...row,
      community_ids: commIds,
      communities: commIds
        .map((id) => communityMap.get(id))
        .filter(Boolean),
    })
  }

  const industries = [...industryMap.values()].sort((a, b) => a.localeCompare(b))
  return {
    data: filtered,
    facets: {
      industries,
      communities: communities || [],
    },
  }
}

export async function getSponsorDetail(supabase, sponsorId) {
  const { data: sponsor, error: sponsorError } = await supabase
    .from('sponsor_summary')
    .select('id,name,website,industry,logo_path,created_at,updated_at,total_events_sponsored,recent_event_name,recent_event_date,recent_venue_id,recent_venue_name,community_ids')
    .eq('id', sponsorId)
    .maybeSingle()
  if (sponsorError) throw sponsorError
  if (!sponsor) return null

  const { data: sponsorships, error: spError } = await supabase
    .from('sponsorships')
    .select('id,sponsor_id,event_id,event_name,event_date,venue_id,community_id,created_at')
    .eq('sponsor_id', sponsorId)
    .order('event_date', { ascending: false, nullsFirst: false })
    .order('created_at', { ascending: false })
  if (spError) throw spError

  const venueIds = [...new Set((sponsorships || []).map((s) => s.venue_id).filter(Boolean))]
  const communityIds = [...new Set([
    ...(Array.isArray(sponsor.community_ids) ? sponsor.community_ids : []),
    ...(sponsorships || []).map((s) => s.community_id).filter(Boolean),
  ])]

  const [venuesRes, communitiesRes] = await Promise.all([
    venueIds.length
      ? supabase.from('venues').select('id,name').in('id', venueIds)
      : Promise.resolve({ data: [], error: null }),
    communityIds.length
      ? supabase.from('communities').select('id,name,slug').in('id', communityIds)
      : Promise.resolve({ data: [], error: null }),
  ])
  if (venuesRes.error) throw venuesRes.error
  if (communitiesRes.error) throw communitiesRes.error

  const venueMap = new Map((venuesRes.data || []).map((v) => [v.id, v]))
  const communityMap = new Map((communitiesRes.data || []).map((c) => [c.id, c]))

  return {
    ...sponsor,
    communities: (sponsor.community_ids || []).map((id) => communityMap.get(id)).filter(Boolean),
    sponsorships: (sponsorships || []).map((s) => ({
      ...s,
      venue_name: s.venue_id ? venueMap.get(s.venue_id)?.name || null : null,
      community_name: s.community_id ? communityMap.get(s.community_id)?.name || null : null,
    })),
  }
}
