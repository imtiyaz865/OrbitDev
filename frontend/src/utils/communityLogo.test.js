import assert from 'node:assert/strict'
import test from 'node:test'
import { communityInitials, slugifyCommunityName, validateHttpUrl } from './communityLogo.js'

test('computes initials from single and multi-word community names', () => {
  assert.equal(communityInitials('Indian Data Club'), 'ID')
  assert.equal(communityInitials('CSXIA'), 'CS')
  assert.equal(communityInitials("Kramer's Community"), 'KC')
  assert.equal(communityInitials('n8n Hyderabad Community'), 'NH')
  assert.equal(communityInitials(''), 'CO')
})

test('generates clean URL slugs from community names', () => {
  assert.equal(slugifyCommunityName("Kramer's Community"), 'kramer-s-community')
  assert.equal(slugifyCommunityName('Grafana & Friends Hyderabad'), 'grafana-and-friends-hyderabad')
  assert.equal(slugifyCommunityName('  Hyderabad Data & AI Community  '), 'hyderabad-data-and-ai-community')
})

test('validates optional http(s) URLs strictly', () => {
  assert.deepEqual(validateHttpUrl(''), { valid: true, url: null })
  assert.deepEqual(validateHttpUrl('   '), { valid: true, url: null })
  assert.equal(validateHttpUrl('https://linkedin.com/company/react-hyd').valid, true)
  assert.equal(validateHttpUrl('http://gdghyd.in').valid, true)
  assert.equal(validateHttpUrl('ftp://example.com').valid, false)
  assert.equal(validateHttpUrl('javascript:alert(1)').valid, false)
  assert.equal(validateHttpUrl('not-a-url').valid, false)
})
