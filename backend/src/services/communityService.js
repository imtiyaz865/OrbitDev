import { randomUUID } from 'node:crypto'
import sharp from 'sharp'
import { z } from 'zod'
import { HttpError } from '../utils/httpError.js'

export const COMMUNITY_LOGO_BUCKET = 'community-logos'
export const MAX_LOGO_BYTES = 512 * 1024

export function isValidHttpUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return false
  try {
    const url = new URL(value.trim())
    return ['http:', 'https:'].includes(url.protocol)
      && Boolean(url.hostname)
      && !url.username
      && !url.password
  } catch {
    return false
  }
}

const optionalHttpUrl = (label) => z.preprocess(
  (value) => (typeof value === 'string' && !value.trim() ? null : typeof value === 'string' ? value.trim() : value),
  z.string()
    .max(2048, `${label} must be 2048 characters or less.`)
    .refine(isValidHttpUrl, `${label} must be a valid http(s) URL.`)
    .nullable(),
).optional()

export const communitySchema = z.object({
  name: z.string()
    .trim()
    .min(1, 'Community name is required.')
    .max(160, 'Community name must be 160 characters or less.'),
  website: optionalHttpUrl('Website / social link'),
  logo_url: optionalHttpUrl('Logo URL'),
  audience_type: z.preprocess(
    (value) => (value === '' ? null : value),
    z.enum(['student', 'professional']).nullable().optional(),
  ),
})

export const communityUpdateSchema = communitySchema.partial().refine(
  (data) => Object.keys(data).length > 0,
  { message: 'Provide at least one community field to update.' },
)

export function slugifyCommunityName(name) {
  const base = String(name || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return base || 'community'
}

export function uniqueCommunitySlug(name, existingSlugs) {
  const base = slugifyCommunityName(name)
  if (!existingSlugs.has(base)) {
    existingSlugs.add(base)
    return base
  }
  for (let suffix = 2; ; suffix += 1) {
    const candidate = `${base}-${suffix}`
    if (!existingSlugs.has(candidate)) {
      existingSlugs.add(candidate)
      return candidate
    }
  }
}

export async function listExistingCommunitySlugsAndNames(supabase, { excludeId = null } = {}) {
  let query = supabase.from('communities').select('id,name,slug')
  if (excludeId) query = query.neq('id', excludeId)
  const { data, error } = await query
  if (error) throw error
  const slugs = new Set()
  const names = new Set()
  for (const row of data || []) {
    if (row.slug) slugs.add(row.slug)
    if (row.name) names.add(row.name.trim().toLowerCase())
  }
  return { slugs, names }
}

export function parseWebpDataUrl(dataUrl) {
  if (typeof dataUrl !== 'string') {
    throw new HttpError(400, 'Provide a WebP image data URL.')
  }
  const match = dataUrl.match(/^data:image\/webp;base64,([A-Za-z0-9+/=]+)$/)
  if (!match) {
    throw new HttpError(400, 'Logo upload must be a compressed WebP image.')
  }
  const buffer = Buffer.from(match[1], 'base64')
  if (!buffer.length || buffer.length > MAX_LOGO_BYTES) {
    throw new HttpError(400, 'Compressed WebP logo must be 512 KB or smaller.')
  }
  const isWebp = buffer.length >= 12
    && buffer.subarray(0, 4).toString('ascii') === 'RIFF'
    && buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  if (!isWebp) {
    throw new HttpError(400, 'Uploaded file is not a valid WebP image.')
  }
  return buffer
}

export async function ensureCommunityLogoBucket(supabase) {
  const { data: bucket, error: getError } = await supabase.storage.getBucket(COMMUNITY_LOGO_BUCKET)
  if (bucket && !getError) return
  const { error: createError } = await supabase.storage.createBucket(COMMUNITY_LOGO_BUCKET, {
    public: true,
    fileSizeLimit: MAX_LOGO_BYTES,
    allowedMimeTypes: ['image/webp'],
  })
  if (createError && !/already exists/i.test(createError.message || '')) {
    throw createError
  }
}

export async function uploadCommunityLogo(supabase, { dataUrl, nameHint = 'community' }) {
  const rawBuffer = parseWebpDataUrl(dataUrl)
  // Re-encode with sharp to strip any EXIF/XMP/ICC metadata and enforce <= 400px WebP.
  const buffer = await sharp(rawBuffer, { limitInputPixels: 20_000_000 })
    .rotate()
    .resize({ width: 400, height: 400, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 85 })
    .toBuffer()
  await ensureCommunityLogoBucket(supabase)
  const safeBase = slugifyCommunityName(nameHint).slice(0, 48)
  const objectPath = `${safeBase}-${Date.now()}-${randomUUID().slice(0, 8)}.webp`
  const { error: uploadError } = await supabase.storage
    .from(COMMUNITY_LOGO_BUCKET)
    .upload(objectPath, buffer, {
      contentType: 'image/webp',
      cacheControl: 'public, max-age=31536000, immutable',
      upsert: false,
    })
  if (uploadError) throw uploadError
  const { data: publicData } = supabase.storage
    .from(COMMUNITY_LOGO_BUCKET)
    .getPublicUrl(objectPath)
  if (!publicData?.publicUrl) {
    throw new HttpError(500, 'Could not resolve uploaded logo URL.')
  }
  return publicData.publicUrl
}

export async function syncEventCommunityLink(supabase, eventId, communityId) {
  const { error: deleteError } = await supabase
    .from('event_communities')
    .delete()
    .eq('event_id', eventId)
  if (deleteError) throw deleteError
  if (!communityId) return
  const { error: insertError } = await supabase
    .from('event_communities')
    .upsert({ event_id: eventId, community_id: communityId }, { onConflict: 'event_id,community_id' })
  if (insertError) throw insertError
}
