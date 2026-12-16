import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import {
  applyRefreshFailure,
  applyRefreshGuardrails,
  canonicalLocationText,
  evaluateVenueOrAddressChange,
  getRefreshIntervalMs,
  isEventDueForRefresh,
  isGenericLocationOnly,
  isRefreshJobRunning,
  isWithinRefreshWindow,
  resolveMinDelayMs,
  runAutoRefreshJob,
  runWithRetry,
} from './eventRefreshService.js'
import { createCachedScraper, formatRefreshReport } from '../jobs/refreshEvents.js'

const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR

test('daily schedule uses 24h interval with 22h dedupe, 14-day window, and skips past/disabled events', () => {
  const now = new Date('2026-12-17T06:00:00+05:30')

  const eligibleWithin14Days = {
    id: '1',
    source_url: 'https://example.com/near',
    start_date: '2026-12-31',
    auto_update_enabled: true,
    last_checked_at: new Date(now.getTime() - 23 * HOUR).toISOString(),
  }
  assert.equal(getRefreshIntervalMs(eligibleWithin14Days, now), DAY)
  assert.equal(isWithinRefreshWindow(eligibleWithin14Days, now, 14), true)
  assert.equal(isEventDueForRefresh(eligibleWithin14Days, now).due, true)

  // Checked within last 22 hours -> skipped so a same-day retry does not double-scrape
  const recentlyChecked = {
    ...eligibleWithin14Days,
    last_checked_at: new Date(now.getTime() - 21 * HOUR).toISOString(),
  }
  const deduped = isEventDueForRefresh(recentlyChecked, now)
  assert.equal(deduped.due, false)
  assert.equal(deduped.reason, 'checked_within_22h')

  // Beyond 14 days -> skipped to save credits (unless forced)
  const farEvent = {
    id: '2',
    source_url: 'https://example.com/far',
    start_date: '2027-01-05',
    auto_update_enabled: true,
    last_checked_at: null,
  }
  assert.equal(isWithinRefreshWindow(farEvent, now, 14), false)
  const beyond = isEventDueForRefresh(farEvent, now)
  assert.equal(beyond.due, false)
  assert.equal(beyond.reason, 'beyond_14_days')
  assert.equal(isEventDueForRefresh(farEvent, now, { force: true }).due, true)

  assert.equal(isEventDueForRefresh({ id: '4', source_url: 'https://example.com/past', start_date: '2026-12-16' }, now).reason, 'past_event')
  assert.equal(isEventDueForRefresh({ id: '5', source_url: 'https://example.com/off', start_date: '2026-12-20', auto_update_enabled: false }, now).reason, 'auto_update_disabled')
})

test('runAutoRefreshJob locks against overlapping runs and reports firecrawlCallsUsed', async () => {
  let releaseFirstRun
  const firstRunGate = new Promise((resolve) => { releaseFirstRun = resolve })
  const mockSupabase = {
    from() {
      return {
        select() { return this },
        is() { return this },
        not() { return this },
        gte() { return this },
        order() {
          return Promise.resolve({
            data: [
              {
                id: 'evt-lock-1',
                name: 'Within 14 Days',
                source_url: 'https://example.com/lock-1',
                start_date: '2026-12-20',
                venue_name: 'T-Hub',
                registration_status: 'open',
              },
              {
                id: 'evt-lock-2',
                name: 'Too Far Out',
                source_url: 'https://example.com/lock-2',
                start_date: '2027-01-15',
                venue_name: 'T-Hub',
                registration_status: 'open',
              },
            ],
            error: null,
          })
        },
      }
    },
  }

  const firstPromise = runAutoRefreshJob({
    supabase: mockSupabase,
    dryRun: true,
    now: new Date('2026-12-17T06:00:00+05:30'),
    delayMs: 0,
    scrapeEvent: async () => {
      assert.equal(isRefreshJobRunning(), true)
      await firstRunGate
      return { notFound: false, isCancelled: false, fields: { venue_name: 'T-Hub', registration_status: 'open' } }
    },
  })

  await new Promise((resolve) => setTimeout(resolve, 20))
  await assert.rejects(
    runAutoRefreshJob({ supabase: mockSupabase, dryRun: true }),
    (err) => err?.code === 'refresh_in_progress' && err?.status === 409,
  )

  releaseFirstRun()
  const summary = await firstPromise
  assert.equal(isRefreshJobRunning(), false)
  assert.equal(summary.dueCount, 1)
  assert.equal(summary.skippedCount, 1)
  assert.equal(summary.skipped[0].reason, 'beyond_14_days')
  assert.equal(summary.firecrawlCallsUsed, 1)
  assert.match(formatRefreshReport(summary), /Firecrawl calls used: 1/)
})

test('whitelist: auto-updates ONLY registration_status, venue_name, address and logs other changes as suggestions', () => {
  const now = new Date('2026-12-17T10:00:00Z')
  const event = {
    id: 'evt-wl',
    name: 'Original Title',
    venue_name: 'T-Hub',
    address: 'Old Address',
    city: 'Hyderabad',
    attendance_mode: 'offline',
    registration_status: 'open',
    registration_url: 'https://old.example.com/register',
    start_date: '2026-12-25',
    start_time: '10:00:00',
    organizer_name: 'Original Org',
    manually_edited_fields: [],
  }

  const result = applyRefreshGuardrails(
    event,
    {
      notFound: false,
      isCancelled: false,
      fields: {
        name: 'Different Title From Scrape',
        venue_name: 'T-Hub Phase 2, Raidurg',
        address: 'Old Address, Knowledge City, Hyderabad',
        city: 'Secunderabad',
        attendance_mode: 'mixed',
        registration_status: 'waitlist',
        registration_url: 'https://new.example.com/register',
        start_date: '2026-12-26',
        start_time: '11:00',
        organizer_name: 'New Org',
      },
    },
    { now },
  )

  assert.equal(result.outcome, 'updated')
  assert.equal(result.updates.venue_name, 'T-Hub Phase 2, Raidurg')
  assert.equal(result.updates.address, 'Old Address, Knowledge City, Hyderabad')
  assert.equal(result.updates.registration_status, 'waitlist')
  // Non-whitelisted fields must NEVER be in updates
  for (const forbidden of ['name', 'city', 'attendance_mode', 'registration_url', 'start_date', 'start_time', 'organizer_name']) {
    assert.equal(result.updates[forbidden], undefined, `${forbidden} must not be auto-updated`)
  }
  assert.deepEqual(result.changes.map((c) => c.field), ['registration_status', 'venue_name', 'address'])
  assert.ok(result.suggestions.every((s) => s.source === 'firecrawl_suggestion'))
  assert.ok(result.suggestions.some((s) => s.field === 'registration_url'))
  assert.ok(result.suggestions.some((s) => s.field === 'city'))
  assert.ok(result.suggestions.some((s) => s.field === 'attendance_mode'))
})

test('guardrail (a) manual lock: never overwrites locked whitelisted fields', () => {
  const now = new Date('2026-12-17T10:00:00Z')
  const event = {
    id: 'evt-1',
    venue_name: 'T-Hub',
    address: 'Old Street',
    registration_status: 'open',
    manually_edited_fields: ['venue_name'],
  }
  const result = applyRefreshGuardrails(
    event,
    {
      notFound: false,
      isCancelled: false,
      fields: {
        venue_name: 'T-Hub Phase 2, Raidurg',
        address: 'Old Street, HITEC City, Hyderabad',
        registration_status: 'waitlist',
      },
    },
    { now },
  )

  assert.equal(result.outcome, 'updated')
  assert.equal(result.updates.venue_name, undefined)
  assert.equal(result.updates.address, 'Old Street, HITEC City, Hyderabad')
  assert.equal(result.updates.registration_status, 'waitlist')
  assert.deepEqual(result.skippedLocked, ['venue_name'])
})

test('quality guards: rejects less-specific, generic, and empty venue/address values; flags different venues', () => {
  assert.equal(isGenericLocationOnly('Hyderabad'), true)
  assert.equal(isGenericLocationOnly('Telangana'), true)
  assert.equal(isGenericLocationOnly('India'), true)
  assert.equal(isGenericLocationOnly('Hyderabad, Telangana'), true)
  assert.equal(isGenericLocationOnly('T-Hub, Hyderabad'), false)

  // Shorter / fewer words rejected
  assert.equal(
    evaluateVenueOrAddressChange('T-Hub Phase 2, Knowledge City, Raidurg', 'T-Hub').action,
    'skip_less_specific',
  )
  // Generic city/state/country rejected
  assert.equal(
    evaluateVenueOrAddressChange('T-Hub Phase 2', 'Hyderabad, Telangana').action,
    'skip_empty',
  )
  assert.equal(
    evaluateVenueOrAddressChange('T-Hub Phase 2', 'To be announced').action,
    'skip_empty',
  )
  assert.equal(
    evaluateVenueOrAddressChange('T-Hub Phase 2', 'TBA').action,
    'skip_empty',
  )
  assert.equal(
    evaluateVenueOrAddressChange(null, '/email').action,
    'unchanged',
  )
  assert.equal(
    evaluateVenueOrAddressChange('alt.f coworking space', 'Venue to be announced').action,
    'skip_empty',
  )
  assert.equal(
    evaluateVenueOrAddressChange(null, 'City-wise schedule will be shared closer to the event date.').action,
    'unchanged',
  )
  assert.equal(
    evaluateVenueOrAddressChange('Hyderabad, India', 'Cybervie').action,
    'apply',
  )
  // Strictly more detailed same place is applied
  assert.equal(
    evaluateVenueOrAddressChange('IIIT Hyderabad', 'CIE, IIIT Hyderabad, Gachibowli').action,
    'apply',
  )
  // Totally different venue triggers review suggestion, never auto-applied
  const diff = evaluateVenueOrAddressChange('T-Hub Phase 2', '91springboard, Kondapur, Hyderabad')
  assert.equal(diff.action, 'suggest_review')

  const now = new Date('2026-12-17T10:00:00Z')
  const guarded = applyRefreshGuardrails(
    {
      id: 'evt-diff',
      venue_name: 'T-Hub Phase 2',
      address: 'Knowledge City, Raidurg, Hyderabad',
      registration_status: 'open',
      manually_edited_fields: [],
    },
    {
      notFound: false,
      isCancelled: false,
      fields: {
        venue_name: 'Microsoft IDC',
        address: 'Hyderabad, Telangana',
        registration_status: 'not_announced',
      },
    },
    { now },
  )
  assert.equal(guarded.outcome, 'needs_review')
  assert.equal(guarded.updates.needs_review, true)
  assert.equal(guarded.updates.venue_name, undefined)
  assert.equal(guarded.updates.address, undefined)
  assert.equal(guarded.updates.registration_status, undefined)
  assert.ok(guarded.suggestions.some((s) => s.field === 'venue_name' && s.new_value === 'Microsoft IDC'))
  assert.ok(guarded.skippedEmpty.includes('address'))
})

test('cosmetic-only venue/address changes are treated as unchanged with no writes', () => {
  assert.equal(
    canonicalLocationText('T-Hub, Raidurg, Hyderabad'),
    canonicalLocationText('t-hub, raidurg, hyderabad, india.'),
  )
  assert.equal(
    canonicalLocationText('Microsoft IDC, Gachibowli, Hyderabad, IN'),
    canonicalLocationText('Microsoft IDC, Gachibowli, Hyderabad, India'),
  )

  const now = new Date('2026-12-17T10:00:00Z')
  const result = applyRefreshGuardrails(
    {
      id: 'evt-cosmetic',
      venue_name: 'T-Hub, Hyderabad',
      address: 'Knowledge City, Raidurg, Hyderabad, IN',
      registration_status: 'open',
      manually_edited_fields: [],
    },
    {
      notFound: false,
      isCancelled: false,
      fields: {
        venue_name: 't-hub, hyderabad, India.',
        address: 'Knowledge City, Raidurg, Hyderabad, India',
        registration_status: 'open',
      },
    },
    { now },
  )

  assert.equal(result.outcome, 'unchanged')
  assert.equal(result.changes.length, 0)
  assert.equal(result.suggestions.length, 0)
  assert.equal(result.updates.last_changed_at, undefined)
})

test('registration status: applies closed/sold_out even >3 days out and flags 404/cancelled for review', () => {
  const now = new Date('2026-12-17T10:00:00Z')
  const farEvent = {
    id: 'evt-far-closed',
    start_date: '2026-12-30',
    venue_name: 'T-Hub',
    registration_status: 'open',
  }
  const closedRes = applyRefreshGuardrails(
    farEvent,
    { notFound: false, isCancelled: false, fields: { registration_status: 'sold_out' } },
    { now },
  )
  assert.equal(closedRes.outcome, 'updated')
  assert.equal(closedRes.updates.registration_status, 'sold_out')
  assert.equal(closedRes.changes[0].note, 'closed_or_sold_out_more_than_3_days_out')

  const notFound = applyRefreshGuardrails(farEvent, { notFound: true, statusCode: 404, fields: null }, { now })
  assert.equal(notFound.outcome, 'needs_review')
  assert.equal(notFound.updates.needs_review, true)
  assert.equal(notFound.updates.suggested_status, 'closed')
  assert.equal(notFound.updates.registration_status, undefined)

  const cancelled = applyRefreshGuardrails(
    farEvent,
    { notFound: false, isCancelled: true, fields: { registration_status: 'closed' } },
    { now },
  )
  assert.equal(cancelled.outcome, 'needs_review')
  assert.equal(cancelled.updates.needs_review, true)
  assert.equal(cancelled.updates.suggested_status, 'cancelled')
  assert.equal(cancelled.updates.registration_status, undefined)
})

test('429 rate-limit handling waits retry-after Ns, retries max 3 times, does not count as failure, and stops batch early', async () => {
  const waits = []
  let attempts = 0
  const okAfter429 = await runWithRetry(
    async () => {
      attempts += 1
      if (attempts < 3) {
        const err = new Error('Rate limit exceeded. Retry after 4s.')
        err.status = 429
        err.isRateLimit = true
        err.retryAfterMs = 4500
        throw err
      }
      return 'ok'
    },
    {
      maxRetries: 3,
      baseDelayMs: 100,
      sleep: async (ms) => { waits.push(ms) },
    },
  )
  assert.equal(okAfter429, 'ok')
  assert.equal(attempts, 3)
  assert.deepEqual(waits, [4500, 4500])

  // Rate-limit failure must NOT increment refresh_fail_count or set needs_review
  const rlFailure = applyRefreshFailure(
    { id: 'evt-rl', refresh_fail_count: 2 },
    Object.assign(new Error('Rate limit exceeded'), { status: 429, isRateLimit: true }),
  )
  assert.equal(rlFailure.outcome, 'rate_limited')
  assert.equal(rlFailure.failCount, 2)
  assert.equal(rlFailure.needsReview, false)
  assert.equal(rlFailure.updates, null)

  // Consecutive non-429 failures still trigger needs_review at 3
  const realFailure = applyRefreshFailure({ id: 'evt-fail', refresh_fail_count: 2 }, new Error('Timeout'))
  assert.equal(realFailure.outcome, 'failed')
  assert.equal(realFailure.failCount, 3)
  assert.equal(realFailure.needsReview, true)

  // Priority order (nearest first) + early batch stop on repeated 429s
  const order = []
  const mockSupabase = {
    from() {
      return {
        select() { return this },
        is() { return this },
        not() { return this },
        gte() { return this },
        order() {
          return Promise.resolve({
            data: [
              { id: 'far', name: 'Far Event', source_url: 'https://example.com/far', start_date: '2026-12-30' },
              { id: 'near', name: 'Near Event', source_url: 'https://example.com/near', start_date: '2026-12-18' },
              { id: 'mid', name: 'Mid Event', source_url: 'https://example.com/mid', start_date: '2026-12-22' },
              { id: 'last', name: 'Last Event', source_url: 'https://example.com/last', start_date: '2026-12-28' },
            ],
            error: null,
          })
        },
      }
    },
  }

  const summary = await runAutoRefreshJob({
    supabase: mockSupabase,
    dryRun: true,
    now: new Date('2026-12-17T10:00:00Z'),
    delayMs: 0,
    retryBaseMs: 0,
    maxRetries: 0,
    maxConsecutiveRateLimits: 2,
    scrapeEvent: async (url) => {
      order.push(url)
      const err = new Error('Rate limit exceeded')
      err.status = 429
      err.isRateLimit = true
      throw err
    },
  })

  assert.deepEqual(order, ['https://example.com/near', 'https://example.com/mid'])
  assert.equal(summary.stoppedEarly, true)
  assert.equal(summary.rateLimitedCount, 2)
  assert.equal(summary.failedCount, 0)
  assert.equal(summary.skipped.filter((s) => s.reason === 'rate_limit_batch_stopped').length, 2)

  // Minimum delay honors >= 2500ms floor from env
  const prevMin = process.env.FIRECRAWL_MIN_DELAY_MS
  try {
    process.env.FIRECRAWL_MIN_DELAY_MS = '1000'
    assert.equal(resolveMinDelayMs(undefined), 2500)
    process.env.FIRECRAWL_MIN_DELAY_MS = '4000'
    assert.equal(resolveMinDelayMs(undefined), 4000)
  } finally {
    if (prevMin === undefined) delete process.env.FIRECRAWL_MIN_DELAY_MS
    else process.env.FIRECRAWL_MIN_DELAY_MS = prevMin
  }
})

test('dry-run --cached reuses saved responses and calls live Firecrawl only for uncached URLs', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'orbit-cache-'))
  const cachePath = path.join(tempDir, 'dry-run-cache.json')
  try {
    await fs.writeFile(cachePath, JSON.stringify({
      updated_at: '2026-12-17T00:00:00.000Z',
      entries: {
        'https://example.com/cached': {
          cached_at: '2026-12-17T00:00:00.000Z',
          scrapeResult: { notFound: false, isCancelled: false, fields: { venue_name: 'Cached Venue', registration_status: 'open' } },
        },
      },
    }))

    const liveUrls = []
    const scraper = createCachedScraper({
      useCache: true,
      saveCache: true,
      cachePath,
      liveScrape: async (url) => {
        liveUrls.push(url)
        return { notFound: false, isCancelled: false, fields: { venue_name: 'Live Venue', registration_status: 'waitlist' } }
      },
    })

    const cachedRes = await scraper.scrape('https://example.com/cached')
    assert.equal(cachedRes.fromCache, true)
    assert.equal(cachedRes.fields.venue_name, 'Cached Venue')

    const liveRes = await scraper.scrape('https://example.com/uncached')
    assert.equal(liveRes.fromCache, false)
    assert.equal(liveRes.fields.venue_name, 'Live Venue')
    assert.deepEqual(liveUrls, ['https://example.com/uncached'])

    const persisted = JSON.parse(await fs.readFile(cachePath, 'utf8'))
    assert.ok(persisted.entries['https://example.com/uncached'])
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true })
  }
})
