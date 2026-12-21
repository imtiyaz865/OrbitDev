import assert from 'node:assert/strict'
import test from 'node:test'
import { applyVenue, isGenericVenue, matchVenue, normalizeVenue } from './venueMatching.js'
import { buildMergedVenueAliases, sortVenues } from './venueService.js'

const VENUES = [
  {
    id: 'v-thub',
    name: 'T-Hub 2.0',
    address: 'Plot No 1/C, Sy No 83/1, Raidurgam, Madhapur, Hyderabad',
    city: 'Hyderabad',
    aliases: ['T-Hub Phase 2', 'THub 2.0'],
  },
  {
    id: 'v-ms',
    name: 'Microsoft IDC',
    address: 'Gachibowli, Hyderabad, Telangana',
    city: 'Hyderabad',
    aliases: ['Microsoft Campus'],
  },
  {
    id: 'v-workafella',
    name: 'Workafella Hitech City',
    address: 'Western Aqua, Whitefields, Kondapur, Hyderabad',
    city: 'Hyderabad',
    aliases: [],
  },
]

test('normalizeVenue strips punctuation, noise words, floor numbers, and expands abbreviations', () => {
  assert.equal(normalizeVenue('The T-Hub 2.0, 6th Floor, Bldg A'), 't hub 2 0')
  assert.equal(normalizeVenue('Workafella Pvt. Ltd. Hitech City'), 'workafella hitech city')
  assert.equal(normalizeVenue('MG Rd, Opp. Metro'), 'mg road opposite metro')
})

test('isGenericVenue detects TBA, online, and city/area-only strings', () => {
  assert.equal(isGenericVenue(''), true)
  assert.equal(isGenericVenue('TBA'), true)
  assert.equal(isGenericVenue('To be announced soon'), true)
  assert.equal(isGenericVenue('Online'), true)
  assert.equal(isGenericVenue('Hyderabad'), true)
  assert.equal(isGenericVenue('Hyderabad, Telangana'), true)
  assert.equal(isGenericVenue('Hitech City'), true)
  assert.equal(isGenericVenue('Gachibowli'), true)
  assert.equal(isGenericVenue('T-Hub 2.0'), false)
})

test('matchVenue matches exact name, alias, spelling variants, and address + name overlap', () => {
  const exact = matchVenue('T-Hub 2.0', '', VENUES)
  assert.equal(exact.venue?.id, 'v-thub')
  assert.equal(exact.confidence, 1.0)

  const aliasExact = matchVenue('T-Hub Phase 2', '', VENUES)
  assert.equal(aliasExact.venue?.id, 'v-thub')
  assert.equal(aliasExact.reason, 'exact_alias')

  const variant = matchVenue('THub 2 0', '', VENUES)
  assert.equal(variant.venue?.id, 'v-thub')

  const addrMatch = matchVenue('T-Hub', 'Plot No 1/C, Sy No 83/1, Raidurgam, Madhapur', VENUES)
  assert.equal(addrMatch.venue?.id, 'v-thub')
  assert.equal(addrMatch.reason, 'address_and_name')
})

test('matchVenue returns suggestions only when ambiguous and never auto-selects generic input', () => {
  const twoHubs = [
    { id: '1', name: '91springboard Kavuri Hills', address: 'Madhapur', aliases: [] },
    { id: '2', name: '91springboard Hitech', address: 'Kondapur', aliases: [] },
  ]
  const ambiguous = matchVenue('91springboard', '', twoHubs)
  assert.equal(ambiguous.venue, null)
  assert.ok(ambiguous.suggestions.length >= 2)

  const generic = matchVenue('Hyderabad', 'Telangana', VENUES)
  assert.equal(generic.venue, null)
  assert.equal(generic.reason, 'generic')
  assert.deepEqual(generic.suggestions, [])
})

test('applyVenue copies canonical venue_id, venue_name, and address', () => {
  const updated = applyVenue({ name: 'Demo', address: 'Old' }, VENUES[0])
  assert.equal(updated.venue_id, 'v-thub')
  assert.equal(updated.venue_name, 'T-Hub 2.0')
  assert.equal(updated.address, VENUES[0].address)
})

test('buildMergedVenueAliases combines source names and aliases without duplicating target', () => {
  const aliases = buildMergedVenueAliases(
    [{ id: 's1', name: 'T Hub Phase II', aliases: ['THub 2', 'T-Hub 2.0'] }],
    VENUES[0],
  )
  assert.ok(aliases.includes('T-Hub Phase 2'))
  assert.ok(aliases.includes('T Hub Phase II'))
  assert.ok(aliases.includes('THub 2'))
  assert.equal(aliases.includes('T-Hub 2.0'), false)
})

test('sortVenues sorts A-Z ignoring leading "the" and accents by default', () => {
  const sorted = sortVenues([
    { id: '1', name: 'The Orbit Studio', event_count: 2 },
    { id: '2', name: 'Àlpha Hub', event_count: 5 },
    { id: '3', name: 'T-Hub', event_count: 10 },
  ])
  assert.deepEqual(sorted.map((v) => v.name), ['Àlpha Hub', 'The Orbit Studio', 'T-Hub'])
})
