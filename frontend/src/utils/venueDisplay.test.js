import assert from 'node:assert/strict'
import test from 'node:test'
import { formatVenue, formatVenueFull, isGenericVenue } from './venueDisplay.js'

test('isGenericVenue detects TBA and area-only strings', () => {
  assert.equal(isGenericVenue(''), true)
  assert.equal(isGenericVenue('TBA'), true)
  assert.equal(isGenericVenue('Hyderabad, Telangana'), true)
  assert.equal(isGenericVenue('Gachibowli'), true)
  assert.equal(isGenericVenue('T-Hub 2.0'), false)
})

test('formatVenue returns To be announced when missing or generic', () => {
  assert.equal(formatVenue({ venue_name: null, city: 'Hyderabad' }), 'To be announced')
  assert.equal(formatVenue({ venue_name: 'Hyderabad', city: 'Hyderabad' }), 'To be announced')
  assert.equal(formatVenue({ venue_name: 'TBA' }), 'To be announced')
  assert.equal(formatVenue({ attendance_mode: 'online', venue_name: null }), 'Online')
  assert.equal(formatVenue({ venue_name: 'T-Hub 2.0', city: 'Hyderabad' }), 'T-Hub 2.0')
  assert.equal(formatVenueFull({ venue_name: 'T-Hub 2.0', address: 'Raidurgam', city: 'Hyderabad' }), 'T-Hub 2.0, Raidurgam, Hyderabad')
})
