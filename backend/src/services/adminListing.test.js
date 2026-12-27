import assert from 'node:assert/strict'
import test from 'node:test'
import {
  computeNeedsAttentionCounts,
  indiaDayFilter,
  indiaToday,
  listParams,
  resolveEventSort,
  splitRange,
  whenDateRange,
} from './adminListing.js'

test('splitRange pages across the upcoming and past groups without gaps or overlap', () => {
  assert.deepEqual(splitRange(0, 19, 50), { upcoming: [0, 19], past: null })
  assert.deepEqual(splitRange(40, 59, 50), { upcoming: [40, 49], past: [0, 9] })
  assert.deepEqual(splitRange(60, 79, 50), { upcoming: null, past: [10, 29] })
  assert.deepEqual(splitRange(0, 19, 0), { upcoming: null, past: [0, 19] })
  assert.deepEqual(splitRange(20, 39, 20), { upcoming: null, past: [0, 19] })
})

test('listParams validates enums, keeps defaults and sanitises search', () => {
  assert.deepEqual(listParams({}), { date: '', when: '', page: 1, pageSize: 20, status: '', search: '', sort: 'updated', direction: 'desc' })
  assert.equal(listParams({ page_size: '500' }).pageSize, 100)
  assert.equal(listParams({ page: '-3' }).page, 1)
  assert.equal(listParams({ search: ' 50%_off\\ ' }).search, '50off')
  assert.ok(listParams({ status: 'deleted' }).error)
  assert.ok(listParams({ sort: 'popularity' }).error)
  assert.ok(listParams({ direction: 'up' }).error)
  assert.ok(listParams({ when: 'next_year' }).error)
  assert.equal(listParams({ status: 'published', sort: 'date', direction: 'asc' }).direction, 'asc')
  assert.equal(listParams({ sort: 'upcoming' }).sort, 'upcoming')
  assert.equal(listParams({ sort: 'created' }).sort, 'created')
  assert.equal(listParams({ sort: 'organiser_asc' }).sort, 'organiser_asc')
  assert.equal(listParams({ when: 'weekend' }).when, 'weekend')
})

test('indiaToday uses the Asia/Kolkata calendar date', () => {
  assert.equal(indiaToday(new Date('2026-11-12T19:00:00Z')), '2026-11-13')
  assert.equal(indiaToday(new Date('2026-11-12T18:00:00Z')), '2026-11-12')
})

test('whenDateRange computes Asia/Kolkata ranges for every time filter', () => {
  // 2026-12-28 00:30 IST (Monday) = 2026-12-27T19:00:00Z
  const monday = new Date('2026-12-27T19:00:00Z')
  assert.equal(whenDateRange('', monday), null)
  assert.deepEqual(whenDateRange('upcoming', monday), { fromDate: '2026-12-28', toDate: null })
  assert.deepEqual(whenDateRange('past', monday), { fromDate: null, toDate: '2026-12-27' })
  assert.deepEqual(whenDateRange('next_30_days', monday), { fromDate: '2026-12-28', toDate: '2027-01-27' })
  assert.deepEqual(whenDateRange('weekend', monday), { fromDate: '2027-01-02', toDate: '2027-01-03' })

  // Saturday in IST: 2027-01-02 10:00 IST
  const saturday = new Date('2027-01-02T04:30:00Z')
  assert.deepEqual(whenDateRange('weekend', saturday), { fromDate: '2027-01-02', toDate: '2027-01-03' })

  // Sunday in IST: 2027-01-03 10:00 IST
  const sunday = new Date('2027-01-03T04:30:00Z')
  assert.deepEqual(whenDateRange('weekend', sunday), { fromDate: '2027-01-03', toDate: '2027-01-03' })
})

test('resolveEventSort maps every sort option cleanly', () => {
  assert.deepEqual(resolveEventSort('upcoming'), { mode: 'upcoming' })
  assert.deepEqual(resolveEventSort('upcoming', 'desc', true), { mode: 'single', column: 'start_date', ascending: true, includeTime: true })
  assert.deepEqual(resolveEventSort('date_desc'), { mode: 'single', column: 'start_date', ascending: false, includeTime: true })
  assert.deepEqual(resolveEventSort('date_asc'), { mode: 'single', column: 'start_date', ascending: true, includeTime: true })
  assert.deepEqual(resolveEventSort('created'), { mode: 'single', column: 'created_at', ascending: false, includeTime: false })
  assert.deepEqual(resolveEventSort('updated', 'desc'), { mode: 'single', column: 'updated_at', ascending: false, includeTime: false })
  assert.deepEqual(resolveEventSort('name_asc'), { mode: 'single', column: 'name', ascending: true, includeTime: false })
  assert.deepEqual(resolveEventSort('name_desc'), { mode: 'single', column: 'name', ascending: false, includeTime: false })
  assert.deepEqual(resolveEventSort('organiser_asc'), { mode: 'single', column: 'organizer_name', ascending: true, includeTime: false })
  // Legacy compatibility
  assert.deepEqual(resolveEventSort('date', 'asc'), { mode: 'upcoming' })
  assert.deepEqual(resolveEventSort('date', 'desc'), { mode: 'single', column: 'start_date', ascending: false, includeTime: true })
  assert.deepEqual(resolveEventSort('name', 'asc'), { mode: 'single', column: 'name', ascending: true, includeTime: false })
})

test('date filter accepts real calendar dates and builds an Asia/Kolkata day range', () => {
  assert.equal(listParams({ date: '2026-11-14' }).date, '2026-11-14')
  assert.ok(listParams({ date: '2026-02-30' }).error)
  assert.ok(listParams({ date: '14-11-2026' }).error)
  assert.equal(
    indiaDayFilter('2026-11-14'),
    'and(start_at.gte.2026-11-13T18:30:00.000Z,start_at.lt.2026-11-14T18:30:00.000Z),and(start_at.is.null,start_date.eq.2026-11-14)',
  )
})

test('listParams validates missing_venue and refresh_failing flags', () => {
  assert.equal(listParams({ missing_venue: 'true' }).missingVenue, true)
  assert.equal(listParams({ refresh_failing: 'true' }).refreshFailing, true)
  assert.ok(listParams({ missing_venue: 'yes' }).error)
  assert.ok(listParams({ refresh_failing: '1' }).error)
})

test('computeNeedsAttentionCounts computes every attention metric accurately in Asia/Kolkata', () => {
  const today = '2026-12-28'
  const events = [
    // Upcoming published offline without venue -> counted
    { status: 'published', start_date: '2026-12-29', attendance_mode: 'offline', venue_id: null, venue_name: '', needs_review: false, refresh_fail_count: 0, deleted_at: null },
    // Upcoming published online without venue -> excluded
    { status: 'published', start_date: '2026-12-30', attendance_mode: 'online', venue_id: null, venue_name: '', needs_review: false, refresh_fail_count: 0, deleted_at: null },
    // Upcoming published with venue_name -> excluded from missing venue
    { status: 'published', start_date: '2026-12-31', attendance_mode: 'offline', venue_id: null, venue_name: 'T-Hub', needs_review: true, refresh_fail_count: 3, deleted_at: null },
    // Upcoming draft -> counted in upcoming_drafts
    { status: 'draft', start_date: '2026-12-28', attendance_mode: 'offline', venue_id: null, venue_name: '', needs_review: true, refresh_fail_count: 2, deleted_at: null },
    // Past draft & past refresh failing -> excluded from upcoming counts, still counted in needs_review
    { status: 'draft', start_date: '2026-12-27', attendance_mode: 'offline', venue_id: null, venue_name: '', needs_review: true, refresh_fail_count: 5, deleted_at: null },
    // Deleted event -> ignored completely
    { status: 'published', start_date: '2026-12-29', attendance_mode: 'offline', venue_id: null, venue_name: '', needs_review: true, refresh_fail_count: 9, deleted_at: '2026-12-27T10:00:00Z' },
  ]
  const counts = computeNeedsAttentionCounts(events, 7, today)
  assert.deepEqual(counts, {
    upcoming_no_venue: 1,
    needs_review: 3,
    upcoming_drafts: 1,
    refresh_failing: 1,
    unmatched_venues: 7,
  })
})
