import assert from 'node:assert/strict'
import test from 'node:test'
import { communitySchema, parseWebpDataUrl, slugifyCommunityName, uniqueCommunitySlug } from './communityService.js'

test('generates unique slugs cleanly across collisions', () => {
  const seen = new Set()
  assert.equal(uniqueCommunitySlug("Kramer's Community", seen), 'kramer-s-community')
  assert.equal(uniqueCommunitySlug("Kramer's Community", seen), 'kramer-s-community-2')
  assert.equal(uniqueCommunitySlug("Kramer's Community", seen), 'kramer-s-community-3')
  assert.equal(slugifyCommunityName('Grafana & Friends Hyderabad'), 'grafana-and-friends-hyderabad')
})

test('validates community fields and rejects non-http(s) URLs', () => {
  const valid = communitySchema.safeParse({ name: 'React Hyderabad', website: 'https://reacthyderabad.com', logo_url: '' })
  assert.equal(valid.success, true)
  assert.equal(valid.data.logo_url, null)

  const invalidWebsite = communitySchema.safeParse({ name: 'Test', website: 'ftp://example.com' })
  assert.equal(invalidWebsite.success, false)

  const missingName = communitySchema.safeParse({ name: '   ' })
  assert.equal(missingName.success, false)
})

test('validates WebP RIFF header on uploaded logo data URLs', () => {
  const validHeader = Buffer.concat([
    Buffer.from('RIFF', 'ascii'),
    Buffer.from([0, 0, 0, 0]),
    Buffer.from('WEBP', 'ascii'),
    Buffer.from('VP8 ', 'ascii'),
  ])
  const decoded = parseWebpDataUrl(`data:image/webp;base64,${validHeader.toString('base64')}`)
  assert.equal(decoded.length, validHeader.length)

  assert.throws(() => parseWebpDataUrl('data:image/png;base64,iVBORw0KGgo='), /compressed WebP/i)
  assert.throws(() => parseWebpDataUrl(`data:image/webp;base64,${Buffer.from('not-a-webp').toString('base64')}`), /valid WebP/i)
})
