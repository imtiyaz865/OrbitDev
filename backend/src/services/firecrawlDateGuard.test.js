import assert from 'node:assert/strict'
import test from 'node:test'
import { buildImportResultFromFirecrawl, reconcileFirecrawlDatesWithJsonLd } from './firecrawlService.js'
import { applyRefreshGuardrails } from './eventRefreshService.js'

function htmlWithJsonLd(startDate, endDate = null) {
  const payload = {
    '@context': 'https://schema.org',
    '@type': 'Event',
    name: 'Test Event',
    startDate,
    ...(endDate ? { endDate } : {}),
  }
  return `<html><head><script type="application/ld+json">${JSON.stringify(payload)}</script></head><body>Event</body></html>`
}

test('reconcileFirecrawlDatesWithJsonLd overrides wrong past year (2023) with JSON-LD', () => {
  const result = reconcileFirecrawlDatesWithJsonLd(
    { start_date: '2023-08-22', start_time: '10:00', timezone: 'Asia/Kolkata' },
    { pageHtml: htmlWithJsonLd('2026-08-22T10:00:00+05:30', '2026-08-22T16:00:00+05:30') },
  )
  assert.equal(result.fields.start_date, '2026-08-22')
  assert.equal(result.fields.end_date, '2026-08-22')
  assert.equal(result.dateSource, 'json_ld')
  assert.equal(result.needsReview, false)
  assert.equal(result.overrodeFirecrawl, true)
})

test('reconcileFirecrawlDatesWithJsonLd overrides wrong 2025 year with JSON-LD', () => {
  const result = reconcileFirecrawlDatesWithJsonLd(
    { start_date: '2025-10-10', start_time: '09:30', timezone: 'Asia/Kolkata' },
    { pageHtml: htmlWithJsonLd('2026-10-10T09:30:00+05:30') },
  )
  assert.equal(result.fields.start_date, '2026-10-10')
  assert.equal(result.dateSource, 'json_ld')
  assert.equal(result.needsReview, false)
  assert.equal(result.overrodeFirecrawl, true)
})

test('reconcileFirecrawlDatesWithJsonLd preserves next-year January event imported in December', () => {
  const result = reconcileFirecrawlDatesWithJsonLd(
    { start_date: '2026-01-10', start_time: '14:00', timezone: 'Asia/Kolkata' },
    { pageHtml: htmlWithJsonLd('2027-01-10T14:00:00+05:30') },
  )
  assert.equal(result.fields.start_date, '2027-01-10')
  assert.equal(result.dateSource, 'json_ld')
  assert.equal(result.needsReview, false)
})

test('buildImportResultFromFirecrawl sets needs_review when no JSON-LD is present', () => {
  const imported = buildImportResultFromFirecrawl(
    {
      finalUrl: 'https://luma.com/test',
      fields: {
        name: 'No JSON-LD Event',
        start_date: '2023-08-22',
        start_time: '10:00',
        timezone: 'Asia/Kolkata',
      },
    },
    'https://luma.com/test',
    { pageHtml: '<html><body><p>Saturday, August 22</p></body></html>' },
  )
  assert.equal(imported.fields.needs_review, true)
  assert.equal(imported.fields.verification_status, 'needs_review')
  assert.ok(imported.warnings.some((w) => w.field === 'start_date'))
})

test('applyRefreshGuardrails never overwrites a correct date when Firecrawl returns a guessed date without JSON-LD', () => {
  const event = {
    id: 'ev-1',
    name: 'Monad Blitz',
    start_date: '2026-08-22',
    start_time: '10:00',
    timezone: 'Asia/Kolkata',
    manually_edited_fields: [],
  }
  const outcome = applyRefreshGuardrails(event, {
    fields: { start_date: '2023-08-22', start_time: '10:00' },
    pageHtml: '<html><body>Saturday, August 22</body></html>',
  })
  assert.equal(outcome.updates.start_date, undefined)
  assert.equal(outcome.updates.needs_review, true)
})

function htmlWithNextData(startAt, endAt = null) {
  const payload = {
    props: {
      pageProps: {
        initialData: {
          data: {
            event: {
              start_at: startAt,
              ...(endAt ? { end_at: endAt } : {}),
            },
          },
        },
      },
    },
  }
  return `<html><head><script id="__NEXT_DATA__" type="application/json">${JSON.stringify(payload)}</script></head><body>Event</body></html>`
}

test('reconcileFirecrawlDatesWithJsonLd falls back to __NEXT_DATA__ when JSON-LD is absent', () => {
  const result = reconcileFirecrawlDatesWithJsonLd(
    { start_date: '2023-08-22', start_time: '10:00', timezone: 'Asia/Kolkata' },
    { pageHtml: htmlWithNextData('2026-08-22T04:30:00.000Z', '2026-08-22T07:30:00.000Z') },
  )
  assert.equal(result.fields.start_date, '2026-08-22')
  assert.equal(result.fields.start_time, '10:00')
  assert.equal(result.fields.end_date, '2026-08-22')
  assert.equal(result.fields.end_time, '13:00')
  assert.equal(result.dateSource, 'next_data')
  assert.equal(result.needsReview, false)
  assert.equal(result.overrodeFirecrawl, true)
})

test('reconcileFirecrawlDatesWithJsonLd prefers JSON-LD over __NEXT_DATA__ when both are present', () => {
  const jsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'Event',
    name: 'Dual Source Event',
    startDate: '2026-09-10T10:00:00+05:30',
  })
  const nextData = JSON.stringify({
    props: { pageProps: { initialData: { data: { event: { start_at: '2026-09-11T10:00:00+05:30' } } } } },
  })
  const html = `<html><head><script type="application/ld+json">${jsonLd}</script><script id="__NEXT_DATA__" type="application/json">${nextData}</script></head><body></body></html>`
  const result = reconcileFirecrawlDatesWithJsonLd({ start_date: '2023-09-10' }, { pageHtml: html })
  assert.equal(result.fields.start_date, '2026-09-10')
  assert.equal(result.dateSource, 'json_ld')
})
