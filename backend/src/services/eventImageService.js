import { createHash } from 'node:crypto'
import sharp from 'sharp'
import { safeFetchImage } from './safeFetch.js'
import { slugifyCommunityName } from './communityService.js'
import { HttpError } from '../utils/httpError.js'

sharp.concurrency(1)
sharp.cache(false)

export const EVENT_IMAGES_BUCKET = 'event-images'
export const EVENT_BANNERS_BUCKET = 'event-banners'
export const MAX_IMAGE_FETCH_BYTES = 10 * 1024 * 1024
export const MAX_MANUAL_UPLOAD_BYTES = 5 * 1024 * 1024
const WEBP_QUALITY = 78
const ALLOWED_SHARP_FORMATS = new Set(['jpeg', 'png', 'webp', 'avif', 'heif', 'gif'])

export const EVENT_IMAGE_COLUMNS = [
  'image_url_400',
  'image_url_800',
  'image_url_1200',
  'image_blur',
  'image_color',
  'image_width',
  'image_height',
]

function toHexByte(value) {
  return Math.max(0, Math.min(255, Math.round(Number(value) || 0)))
    .toString(16)
    .padStart(2, '0')
}

function rgbToHex({ r, g, b }) {
  return `#${toHexByte(r)}${toHexByte(g)}${toHexByte(b)}`
}

export function isHostedEventImagesUrl(value, supabaseUrl = process.env.SUPABASE_URL) {
  if (typeof value !== 'string' || !value.trim() || !supabaseUrl) return false
  try {
    const imageUrl = new URL(value.trim())
    const projectUrl = new URL(supabaseUrl.trim())
    return imageUrl.origin === projectUrl.origin
      && imageUrl.pathname.includes(`/storage/v1/object/public/${EVENT_IMAGES_BUCKET}/`)
  } catch {
    return false
  }
}

export function isHostedBannerUrl(value, supabaseUrl = process.env.SUPABASE_URL) {
  if (typeof value !== 'string' || !value.trim() || !supabaseUrl) return false
  try {
    const imageUrl = new URL(value.trim())
    const projectUrl = new URL(supabaseUrl.trim())
    return imageUrl.origin === projectUrl.origin && (
      imageUrl.pathname.includes(`/storage/v1/object/public/${EVENT_IMAGES_BUCKET}/`)
      || imageUrl.pathname.includes(`/storage/v1/object/public/${EVENT_BANNERS_BUCKET}/`)
    )
  } catch {
    return false
  }
}

export async function ensureEventImagesBucket(supabase) {
  const { data: bucket, error: getError } = await supabase.storage.getBucket(EVENT_IMAGES_BUCKET)
  if (bucket && !getError) return
  const { error: createError } = await supabase.storage.createBucket(EVENT_IMAGES_BUCKET, {
    public: true,
    fileSizeLimit: MAX_IMAGE_FETCH_BYTES,
    allowedMimeTypes: ['image/webp'],
  })
  if (createError && !/already exists/i.test(createError.message || '')) {
    throw createError
  }
}

/**
 * Validates raw image bytes by decoding metadata via sharp (never trusting file
 * extensions or Content-Type headers alone) and generates:
 * - 400w, 800w, 1200w WebP variants (quality 78, EXIF stripped)
 * - 24px-wide blurred WebP base64 data URI placeholder
 * - Dominant hex color (#rrggbb)
 * - Output width and height matching the 1200w rendition
 */
export function hasAllowedImageMagicBytes(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return false
  // JPEG
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return true
  // PNG
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) return true
  // GIF
  const header6 = buffer.subarray(0, 6).toString('ascii')
  if (header6 === 'GIF87a' || header6 === 'GIF89a') return true
  // WebP
  if (buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP') return true
  // AVIF / HEIF (ISO Base Media File Format)
  if (buffer.subarray(4, 8).toString('ascii') === 'ftyp') return true
  return false
}

export async function processEventImageBuffer(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new HttpError(400, 'Image payload is empty.')
  }
  if (!hasAllowedImageMagicBytes(buffer)) {
    throw new HttpError(422, 'The file is not a valid image.')
  }

  let metadata
  try {
    metadata = await sharp(buffer, { limitInputPixels: 40_000_000 }).metadata()
  } catch {
    throw new HttpError(422, 'The file is not a valid image.')
  }

  if (!metadata?.format || !ALLOWED_SHARP_FORMATS.has(metadata.format)) {
    throw new HttpError(422, `Unsupported image format: ${metadata?.format || 'unknown'}. Use JPEG, PNG, WebP, AVIF, or GIF.`)
  }
  if (!metadata.width || !metadata.height) {
    throw new HttpError(422, 'The image dimensions could not be read.')
  }

  // Auto-orient and strip EXIF/IPTC/XMP metadata.
  const baseImage = sharp(buffer, { limitInputPixels: 40_000_000 }).rotate()

  const [webp400, webp800, res1200, blurBuffer, stats] = await Promise.all([
    baseImage
      .clone()
      .resize({ width: 400, withoutEnlargement: true })
      .webp({ quality: WEBP_QUALITY })
      .toBuffer(),
    baseImage
      .clone()
      .resize({ width: 800, withoutEnlargement: true })
      .webp({ quality: WEBP_QUALITY })
      .toBuffer(),
    baseImage
      .clone()
      .resize({ width: 1200, withoutEnlargement: true })
      .webp({ quality: WEBP_QUALITY })
      .toBuffer({ resolveWithObject: true }),
    baseImage
      .clone()
      .resize({ width: 24, withoutEnlargement: true })
      .blur(2)
      .webp({ quality: 40 })
      .toBuffer(),
    baseImage
      .clone()
      .resize({ width: 64, height: 64, fit: 'inside', withoutEnlargement: true })
      .removeAlpha()
      .stats(),
  ])

  const imageColor = stats?.dominant ? rgbToHex(stats.dominant) : '#0D1530'
  const imageBlur = `data:image/webp;base64,${blurBuffer.toString('base64')}`

  return {
    webp400,
    webp800,
    webp1200: res1200.data,
    blurBuffer,
    image_blur: imageBlur,
    image_color: imageColor,
    image_width: res1200.info.width,
    image_height: res1200.info.height,
    original_bytes: buffer.length,
  }
}

export async function uploadProcessedEventImages(supabase, processed, { slugHint = 'event' } = {}) {
  await ensureEventImagesBucket(supabase)

  const safeSlug = slugifyCommunityName(slugHint).slice(0, 48) || 'event'
  const contentHash = createHash('sha256').update(processed.webp1200).digest('hex').slice(0, 12)
  const basePath = `${safeSlug}-${contentHash}`
  const path400 = `${basePath}-400.webp`
  const path800 = `${basePath}-800.webp`
  const path1200 = `${basePath}-1200.webp`

  // Supabase Storage expects numeric seconds for cacheControl so it emits
  // `public, max-age=31536000` cleanly.
  const uploadOptions = {
    contentType: 'image/webp',
    cacheControl: '31536000',
    upsert: true,
  }

  const [up400, up800, up1200] = await Promise.all([
    supabase.storage.from(EVENT_IMAGES_BUCKET).upload(path400, processed.webp400, uploadOptions),
    supabase.storage.from(EVENT_IMAGES_BUCKET).upload(path800, processed.webp800, uploadOptions),
    supabase.storage.from(EVENT_IMAGES_BUCKET).upload(path1200, processed.webp1200, uploadOptions),
  ])

  if (up400.error) throw up400.error
  if (up800.error) throw up800.error
  if (up1200.error) throw up1200.error

  const { data: pub400 } = supabase.storage.from(EVENT_IMAGES_BUCKET).getPublicUrl(path400)
  const { data: pub800 } = supabase.storage.from(EVENT_IMAGES_BUCKET).getPublicUrl(path800)
  const { data: pub1200 } = supabase.storage.from(EVENT_IMAGES_BUCKET).getPublicUrl(path1200)

  return {
    banner_url: pub1200.publicUrl,
    image_url_400: pub400.publicUrl,
    image_url_800: pub800.publicUrl,
    image_url_1200: pub1200.publicUrl,
    image_blur: processed.image_blur,
    image_color: processed.image_color,
    image_width: processed.image_width,
    image_height: processed.image_height,
    original_bytes: processed.original_bytes,
    webp_400_bytes: processed.webp400.length,
    webp_800_bytes: processed.webp800.length,
    webp_1200_bytes: processed.webp1200.length,
    blur_bytes: processed.blurBuffer.length,
  }
}

/**
 * Fetches an external event banner server-side (8s timeout, max 10MB, SSRF protection,
 * max 3 redirects), generates 400w/800w/1200w WebP + 24px blur + dominant color,
 * and uploads to Supabase Storage bucket "event-images".
 */
export async function ingestEventBanner(
  supabase,
  sourceImageUrl,
  { slugHint = 'event', fetchImage = safeFetchImage } = {},
) {
  const { buffer } = await fetchImage(sourceImageUrl)
  const processed = await processEventImageBuffer(buffer)
  return uploadProcessedEventImages(supabase, processed, { slugHint })
}

/**
 * Processes and uploads a manually uploaded banner buffer (max 5MB, validated
 * by actual image content via sharp).
 */
export async function ingestEventBannerBuffer(
  supabase,
  buffer,
  { slugHint = 'event', maxBytes = MAX_MANUAL_UPLOAD_BYTES } = {},
) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new HttpError(400, 'Upload an image file.')
  }
  if (buffer.length > maxBytes) {
    throw new HttpError(413, 'Uploaded banner exceeds the 5 MB limit.')
  }
  const processed = await processEventImageBuffer(buffer)
  return uploadProcessedEventImages(supabase, processed, { slugHint })
}

export function clearEventImageMetadata(target) {
  for (const col of EVENT_IMAGE_COLUMNS) {
    target[col] = null
  }
  return target
}

export function applyEventImageResult(target, hosted, { originalUrl } = {}) {
  if (originalUrl && !target.original_banner_url) {
    target.original_banner_url = originalUrl
  }
  target.banner_url = hosted.banner_url
  target.image_url_400 = hosted.image_url_400
  target.image_url_800 = hosted.image_url_800
  target.image_url_1200 = hosted.image_url_1200
  target.image_blur = hosted.image_blur
  target.image_color = hosted.image_color
  target.image_width = hosted.image_width
  target.image_height = hosted.image_height
  return target
}
