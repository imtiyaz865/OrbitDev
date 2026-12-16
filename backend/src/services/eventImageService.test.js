import assert from 'node:assert/strict'
import { test } from 'node:test'
import sharp from 'sharp'
import {
  ingestEventBannerBuffer,
  isHostedBannerUrl,
  isHostedEventImagesUrl,
  processEventImageBuffer,
} from './eventImageService.js'

test('processEventImageBuffer generates 400w, 800w, 1200w WebP, 24px blur URI, hex color, and dimensions', async () => {
  const samplePng = await sharp({
    create: {
      width: 1600,
      height: 900,
      channels: 3,
      background: { r: 22, g: 140, b: 185 },
    },
  })
    .png()
    .toBuffer()

  const processed = await processEventImageBuffer(samplePng)

  assert.equal(processed.image_width, 1200)
  assert.equal(processed.image_height, 675)
  assert.match(processed.image_color, /^#[0-9a-f]{6}$/)
  assert.ok(processed.image_blur.startsWith('data:image/webp;base64,'))
  assert.ok(processed.blurBuffer.length > 0 && processed.blurBuffer.length < 1024)

  const [m400, m800, m1200, mBlur] = await Promise.all([
    sharp(processed.webp400).metadata(),
    sharp(processed.webp800).metadata(),
    sharp(processed.webp1200).metadata(),
    sharp(processed.blurBuffer).metadata(),
  ])
  assert.equal(m400.format, 'webp')
  assert.equal(m400.width, 400)
  assert.equal(m800.format, 'webp')
  assert.equal(m800.width, 800)
  assert.equal(m1200.format, 'webp')
  assert.equal(m1200.width, 1200)
  assert.equal(mBlur.width, 24)
})

test('processEventImageBuffer rejects non-image content regardless of filename/headers', async () => {
  const fakePayload = Buffer.from('<svg><script>alert(1)</script></svg>', 'utf8')
  await assert.rejects(() => processEventImageBuffer(fakePayload), /Unsupported image format|not a valid image/i)
})

test('ingestEventBannerBuffer enforces the 5 MB manual upload limit', async () => {
  const oversized = Buffer.alloc(5 * 1024 * 1024 + 1)
  await assert.rejects(
    () => ingestEventBannerBuffer({}, oversized),
    /exceeds the 5 MB limit/i,
  )
})

test('isHostedEventImagesUrl and isHostedBannerUrl identify Supabase Storage buckets safely', () => {
  const supabaseUrl = 'https://example.supabase.co'
  const newUrl = 'https://example.supabase.co/storage/v1/object/public/event-images/test-400.webp'
  const legacyUrl = 'https://example.supabase.co/storage/v1/object/public/event-banners/test-1200.webp'
  const externalUrl = 'https://media.licdn.com/dms/image/test.jpg'

  assert.equal(isHostedEventImagesUrl(newUrl, supabaseUrl), true)
  assert.equal(isHostedEventImagesUrl(legacyUrl, supabaseUrl), false)
  assert.equal(isHostedBannerUrl(newUrl, supabaseUrl), true)
  assert.equal(isHostedBannerUrl(legacyUrl, supabaseUrl), true)
  assert.equal(isHostedBannerUrl(externalUrl, supabaseUrl), false)
})
