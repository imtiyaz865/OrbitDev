import assert from 'node:assert/strict'
import test from 'node:test'
import { analyzeVenues, detectDuplicateVenues, groupNearIdenticalNewGroups } from './venueAssistant.js'
import { extractBranchOrBuilding, normalizeAddress, similarityScore } from './venueMatching.js'

const VENUES = [
  {
    id: 'v-thub-2',
    name: 'T-Hub 2.0',
    address: 'Plot No 1/C, Sy No 83/1, Raidurgam, Madhapur, Hyderabad',
    city: 'Hyderabad',
    area: 'Madhapur',
    aliases: ['T-Hub Phase 2', 'THub 2.0'],
  },
  {
    id: 'v-91-kavuri',
    name: '91springboard Kavuri Hills',
    address: 'Kavuri Hills, Madhapur, Hyderabad',
    city: 'Hyderabad',
    area: 'Kavuri Hills',
    aliases: [],
  },
  {
    id: 'v-91-kondapur',
    name: '91springboard Hitech Kondapur',
    address: 'Kondapur, Hyderabad',
    city: 'Hyderabad',
    area: 'Kondapur',
    aliases: [],
  },
  {
    id: 'v-claycup',
    name: 'Claycup Cafe',
    address: 'Jubilee Hills, Hyderabad',
    city: 'Hyderabad',
    area: 'Jubilee Hills',
    aliases: [],
  },
]

test('normalizeAddress expands abbreviations and strips country/state noise', () => {
  assert.equal(normalizeAddress('MG Rd, Opp. Metro, Hyderabad, Telangana, India'), 'mg road opposite metro hyderabad')
})

test('similarityScore handles spacing and minor typos', () => {
  assert.equal(similarityScore('Clay Cup Cafe', 'Claycup Cafe'), 0.99)
  assert.ok(similarityScore('Claycup Cfe', 'Claycup Cafe') > 0.85)
  assert.ok(similarityScore('T-Hub 2.0', 'Banjara Auditorium') < 0.4)
})

test('extractBranchOrBuilding captures units, versions, and localities', () => {
  const b1 = extractBranchOrBuilding('Google Building 12, Gachibowli')
  assert.ok(b1.units.includes('building:12'))
  assert.ok(b1.localities.includes('gachibowli'))

  const b2 = extractBranchOrBuilding('T-Hub 2.0 Phase 2')
  assert.ok(b2.versions.includes('2.0'))
  assert.ok(b2.units.includes('phase:2'))
})

test('analyzeVenues classifies exact_match, possible_match, new_venue, generic_online_tba, and unclear', () => {
  const events = [
    { id: 'e1', name: 'E1', venue_name: 'T-Hub Phase 2', address: '', venue_id: null },
    { id: 'e2', name: 'E2', venue_name: 'Clay Cup Cafe', address: '', venue_id: null },
    { id: 'e3', name: 'E3', venue_name: '91springboard', address: '', venue_id: null },
    { id: 'e4', name: 'E4', venue_name: 'Brand New Startup Auditorium', address: 'Road 45, Jubilee Hills', venue_id: null },
    { id: 'e5', name: 'E5', venue_name: 'TBA', address: '', venue_id: null },
    { id: 'e6', name: 'E6', venue_name: 'Zoom Webinar', address: '', attendance_mode: 'online', venue_id: null },
    { id: 'e7', name: 'E7', venue_name: 'Office', address: '', venue_id: null },
    { id: 'e8', name: 'E8', venue_name: 'T-Hub 2.0', address: '', venue_id: 'v-thub-2' },
  ]

  const report = analyzeVenues({ events, venues: VENUES })
  assert.equal(report.summary.linked_events, 1)
  assert.equal(report.summary.unlinked_events, 7)

  const byName = new Map(report.unlinked.map((r) => [r.venue_name, r]))
  assert.equal(byName.get('T-Hub Phase 2').classification, 'exact_match')
  assert.equal(byName.get('T-Hub Phase 2').candidate?.id, 'v-thub-2')

  assert.equal(byName.get('Clay Cup Cafe').classification, 'exact_match')
  assert.equal(byName.get('Clay Cup Cafe').candidate?.id, 'v-claycup')

  assert.equal(byName.get('91springboard').classification, 'possible_match')
  assert.equal(byName.get('Brand New Startup Auditorium').classification, 'new_venue')
  assert.equal(byName.get('TBA').classification, 'generic_online_tba')
  assert.equal(byName.get('Zoom Webinar').classification, 'generic_online_tba')
  assert.equal(byName.get('Office').classification, 'unclear')

  for (const item of report.unlinked) {
    assert.ok(item.evidence.length > 0, `expected evidence for ${item.venue_name}`)
    assert.ok(typeof item.score === 'number')
  }
})

test('detectDuplicateVenues flags typos/aliases but skips distinct branches and buildings', () => {
  const testVenues = [
    ...VENUES,
    { id: 'v-claycup-typo', name: 'Clay Cup Cafe', address: 'Jubilee Hills, Hyderabad', area: 'Jubilee Hills', aliases: [] },
    { id: 'v-thub-1', name: 'T-Hub', address: 'IIIT Campus, Gachibowli', area: 'Gachibowli', aliases: [] },
    { id: 'v-google-1', name: 'Google Building 1', address: 'Kondapur, Hyderabad', area: 'Kondapur', aliases: [] },
    { id: 'v-google-2', name: 'Google Building 2', address: 'Kondapur, Hyderabad', area: 'Kondapur', aliases: [] },
  ]

  const { duplicates, skipped_distinct_branches } = detectDuplicateVenues(testVenues)
  const pairNames = duplicates.map((d) => [d.venue_a.name, d.venue_b.name].sort().join(' <-> '))

  assert.ok(pairNames.includes('Clay Cup Cafe <-> Claycup Cafe'))
  assert.equal(pairNames.includes('91springboard Hitech Kondapur <-> 91springboard Kavuri Hills'), false)
  assert.equal(pairNames.includes('T-Hub <-> T-Hub 2.0'), false)
  assert.equal(pairNames.includes('Google Building 1 <-> Google Building 2'), false)
  assert.ok(skipped_distinct_branches >= 2)
})

test('real false-positive pairs must NOT match or be flagged as duplicates', () => {
  const realVenues = [
    { id: 'r-park', name: 'THE PARK HYDERABAD', address: '22 Raj Bhavan Road, Somajiguda, Hyderabad', city: 'Hyderabad', aliases: [] },
    { id: 'r-absyz', name: 'ABSYZ Software Consulting Pvt. Ltd.', address: 'Plot 12, Raheja Mindspace, Madhapur, Hyderabad', city: 'Hyderabad', aliases: [] },
    { id: 'r-gus', name: 'GUS Education India Private Limited', address: 'Raheja Mindspace, Madhapur, Hyderabad', city: 'Hyderabad', aliases: [] },
    { id: 'r-lemon', name: 'Lemon Tree Premier, HITEC City, Hyderabad', address: 'HITEC City, Madhapur, Hyderabad', city: 'Hyderabad', aliases: [] },
    { id: 'r-trident', name: 'Trident, Hyderabad', address: 'HITEC City, Madhapur, Hyderabad', city: 'Hyderabad', aliases: [] },
    { id: 'r-cmr', name: 'CMR Institute of Technology', address: 'Medchal, Hyderabad', city: 'Hyderabad', aliases: [] },
    { id: 'r-iiit', name: 'IIIT Hyderabad', address: 'Gachibowli, Hyderabad', city: 'Hyderabad', aliases: [] },
  ]

  const events = [
    { id: 'rp1', name: 'E', venue_name: 'EdVenture Park', address: 'Masab Tank, Hyderabad', venue_id: null },
    { id: 'rp2', name: 'E', venue_name: 'Red Rush Adventure Park', address: 'Hyderabad', venue_id: null },
    { id: 'rp3', name: 'E', venue_name: 'Innominds Software SEZ India Pvt Ltd.', address: 'Plot 12, Raheja Mindspace, Madhapur, Hyderabad', venue_id: null },
    { id: 'rp4', name: 'E', venue_name: 'WeWork Raheja Mindspace', address: 'Raheja Mindspace, Madhapur, Hyderabad', venue_id: null },
    { id: 'rp5', name: 'E', venue_name: 'IIT Hyderabad', address: 'Sangareddy, Hyderabad', venue_id: null },
    { id: 'rp6', name: 'E', venue_name: 'Indian Institute of Technology, Hyderabad', address: 'Kandi, Hyderabad', venue_id: null },
  ]

  const report = analyzeVenues({ events, venues: realVenues })
  const byName = new Map(report.unlinked.map((r) => [r.venue_name, r]))

  assert.equal(byName.get('EdVenture Park').classification, 'new_venue')
  assert.equal(byName.get('Red Rush Adventure Park').classification, 'new_venue')
  assert.equal(byName.get('Innominds Software SEZ India Pvt Ltd.').classification, 'new_venue')
  assert.equal(byName.get('WeWork Raheja Mindspace').classification, 'new_venue')
  assert.equal(byName.get('IIT Hyderabad').classification, 'new_venue')
  assert.equal(byName.get('Indian Institute of Technology, Hyderabad').classification, 'new_venue')

  const dupPairs = report.duplicates.map((d) => [d.venue_a.name, d.venue_b.name].sort().join(' <-> '))
  assert.equal(dupPairs.includes('Lemon Tree Premier, HITEC City, Hyderabad <-> Trident, Hyderabad'), false)
})

test('empty venue_name separates online events from missing_venue_name in-person events', () => {
  const events = [
    { id: 'm1', name: 'Online Event', venue_name: '', attendance_mode: 'online', venue_id: null },
    { id: 'm2', name: 'In-Person Event', venue_name: '', attendance_mode: 'offline', venue_id: null },
  ]
  const report = analyzeVenues({ events, venues: [] })
  assert.equal(report.unlinked.length, 2)
  assert.equal(report.summary.classifications.generic_online_tba, 1)
  assert.equal(report.summary.classifications.missing_venue_name, 1)
})

test('groupNearIdenticalNewGroups merges EThames variants into one group with grouped_variants', () => {
  const events = [
    { id: 'et1', name: 'Event A', venue_name: 'EThames Business School', address: '', venue_id: null },
    { id: 'et2', name: 'Event B', venue_name: 'EThames Business School Raidurg', address: 'Raidurg, Hyderabad', venue_id: null },
    { id: 'lam', name: 'Event C', venue_name: 'Lamakaan', address: 'Banjara Hills', venue_id: null },
  ]
  const report = analyzeVenues({ events, venues: [] })
  const grouped = groupNearIdenticalNewGroups(report.unlinked)
  assert.equal(grouped.length, 2)
  const ethames = grouped.find((g) => g.venue_name.includes('EThames'))
  assert.ok(ethames)
  assert.equal(ethames.event_count, 2)
  assert.equal(ethames.grouped_variants.length, 2)
  assert.ok(ethames.raw_variants.includes('EThames Business School'))
  assert.ok(ethames.raw_variants.includes('EThames Business School Raidurg'))
})
