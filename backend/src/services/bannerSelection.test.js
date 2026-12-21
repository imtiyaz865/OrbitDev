import assert from 'node:assert/strict'
import test from 'node:test'
import { extractJsonLdImageUrls, isLikelyNonBannerImageUrl, selectBestBannerUrl } from './bannerSelection.js'

test('isLikelyNonBannerImageUrl rejects logos, favicons, avatars, svgs, and organizer logo', () => {
  assert.equal(isLikelyNonBannerImageUrl('https://example.com/favicon.ico'), true)
  assert.equal(isLikelyNonBannerImageUrl('https://example.com/assets/site-logo.png'), true)
  assert.equal(isLikelyNonBannerImageUrl('https://example.com/assets/logo-dark.webp'), true)
  assert.equal(isLikelyNonBannerImageUrl('https://example.com/images/default-og.jpg'), true)
  assert.equal(isLikelyNonBannerImageUrl('https://example.com/avatars/speaker-1.jpg'), true)
  assert.equal(isLikelyNonBannerImageUrl('https://example.com/banner.svg'), true)
  assert.equal(
    isLikelyNonBannerImageUrl('https://cdn.example.com/org.png', { organizerLogoUrl: 'https://cdn.example.com/org.png' }),
    true,
  )
  assert.equal(isLikelyNonBannerImageUrl('https://images.lumacdn.com/event-covers/abc/cover.png'), false)
  assert.equal(isLikelyNonBannerImageUrl('https://example.com/events/devfest-2026-poster.jpg'), false)
})

test('extractJsonLdImageUrls handles string, array, and ImageObject url/contentUrl', () => {
  assert.deepEqual(extractJsonLdImageUrls('https://example.com/a.jpg'), ['https://example.com/a.jpg'])
  assert.deepEqual(
    extractJsonLdImageUrls([
      { '@type': 'ImageObject', contentUrl: 'https://example.com/poster.webp' },
      'https://example.com/backup.jpg',
    ]),
    ['https://example.com/poster.webp', 'https://example.com/backup.jpg'],
  )
})

test('selectBestBannerUrl skips logos/generic OG and falls back to valid event poster or null', () => {
  const picked = selectBestBannerUrl(
    [
      'https://example.com/assets/site-logo.png',
      'https://example.com/images/default-og.jpg',
      '/posters/ai-summit.webp',
    ],
    {
      baseUrl: 'https://example.com/events/ai-summit',
      organizerLogoUrl: 'https://example.com/assets/site-logo.png',
    },
  )
  assert.equal(picked, 'https://example.com/posters/ai-summit.webp')

  const none = selectBestBannerUrl(
    ['https://example.com/favicon.ico', 'https://example.com/assets/hero-bg.jpg'],
    { baseUrl: 'https://example.com' },
  )
  assert.equal(none, null)
})
