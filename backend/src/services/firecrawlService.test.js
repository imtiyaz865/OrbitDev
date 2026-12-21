import assert from 'node:assert/strict'
import test from 'node:test'
import {
  extractEventWithFallback,
  getFirecrawlTelemetry,
  normalizeFirecrawlExtraction,
  normalizeScrapeCacheKey,
  resetFirecrawlState,
  scrapeEventWithFirecrawl,
} from './firecrawlService.js'
import { parseEventHtml } from './extractEvent.js'

test('scrapeEventWithFirecrawl rejects localhost, private IPs, and non-http protocols before calling Firecrawl', async () => {
  let called = false
  const mockFetch = async () => {
    called = true
    return new Response('{}', { status: 200 })
  }

  for (const badUrl of [
    'http://localhost:3000/event',
    'http://127.0.0.1/event',
    'http://10.0.0.5/event',
    'http://192.168.1.10/event',
    'http://172.16.0.1/event',
    'http://169.254.169.254/latest/meta-data',
    'ftp://example.com/event',
    'javascript:alert(1)',
  ]) {
    await assert.rejects(
      scrapeEventWithFirecrawl(badUrl, { apiKey: 'fc-test-key', fetchImpl: mockFetch, skipDns: true }),
      (error) => error.status === 400,
      `Expected 400 for ${badUrl}`,
    )
  }
  assert.equal(called, false)
})

test('normalizeFirecrawlExtraction sanitizes HTML, placeholders, dates, prices, and URLs', () => {
  const result = normalizeFirecrawlExtraction(
    {
      title: '<b>Hyderabad AI Summit</b>',
      description: '<p>Hands-on workshop</p>\n\n<script>alert(1)</script>Bring your laptop.',
      start_datetime: '2026-12-20T10:00:00+05:30',
      end_datetime: '2026-12-20T13:30:00+05:30',
      venue_name: 'T-Hub Phase 2',
      venue_address: 'Knowledge City, Raidurg, Hyderabad',
      is_online: false,
      registration_status: 'waitlist',
      registration_url: 'https://lu.ma/hyd-ai-summit',
      banner_image_url: 'https://cdn.example.com/banner.jpg',
      organizer_name: 'Not Specified',
      price: '₹499',
    },
    { sourceUrl: 'https://lu.ma/hyd-ai-summit' },
  )

  assert.equal(result.isEmpty, false)
  assert.equal(result.isCancelled, false)
  assert.equal(result.fields.name, 'Hyderabad AI Summit')
  assert.equal(result.fields.start_date, '2026-12-20')
  assert.equal(result.fields.start_time, '10:00')
  assert.equal(result.fields.end_date, '2026-12-20')
  assert.equal(result.fields.end_time, '13:30')
  assert.equal(result.fields.attendance_mode, 'offline')
  assert.equal(result.fields.venue_name, 'T-Hub Phase 2')
  assert.equal(result.fields.city, 'Hyderabad')
  assert.equal(result.fields.registration_status, 'waitlist')
  assert.equal(result.fields.organizer_name, null)
  assert.equal(result.fields.registration_fee_type, 'paid')
  assert.equal(result.fields.registration_amount, 499)
  assert.equal(result.fields.registration_currency, 'INR')
})

test('normalizeFirecrawlExtraction converts UTC datetimes to Asia/Kolkata without storing IST text', () => {
  const utcResult = normalizeFirecrawlExtraction(
    {
      title: 'Morning Event',
      start_datetime: '2026-12-19T03:30:00Z',
    },
    { sourceUrl: 'https://example.com/morning' },
  )
  assert.equal(utcResult.fields.start_date, '2026-12-19')
  assert.equal(utcResult.fields.start_time, '09:00')
  assert.equal(utcResult.fields.start_at, '2026-12-19T03:30:00.000Z')
  assert.equal(utcResult.fields.timezone, 'Asia/Kolkata')

  const istLabelResult = normalizeFirecrawlExtraction(
    {
      title: 'Local Text Event',
      start_datetime: '2026-12-19 09:00 AM IST',
    },
    { sourceUrl: 'https://example.com/local' },
  )
  assert.equal(istLabelResult.fields.start_date, '2026-12-19')
  assert.equal(istLabelResult.fields.start_time, '09:00')
  assert.equal(istLabelResult.fields.start_at, '2026-12-19T03:30:00.000Z')
})

test('extractEventWithFallback uses Firecrawl first and falls back to extractEvent on failure, timeout, or empty result', async () => {
  const firecrawlSuccess = await extractEventWithFallback('https://example.com/event-1', {
    skipDns: true,
    firecrawlScrape: async () => ({
      notFound: false,
      isEmpty: false,
      isCancelled: false,
      rawStatus: 'open',
      finalUrl: 'https://example.com/event-1',
      fields: {
        name: 'Firecrawl Primary Event',
        description: 'Extracted cleanly',
        start_date: '2026-12-25',
        start_time: '10:00',
        start_at: '2026-12-25T04:30:00.000Z',
        end_date: '2026-12-25',
        end_time: '12:00',
        end_at: '2026-12-25T06:30:00.000Z',
        timezone: 'Asia/Kolkata',
        registration_status: 'open',
        source_url: 'https://example.com/event-1',
      },
    }),
    fallbackExtract: async () => {
      throw new Error('Fallback should not be called when Firecrawl succeeds')
    },
  })
  assert.equal(firecrawlSuccess.fields.name, 'Firecrawl Primary Event')
  assert.equal(firecrawlSuccess.research.provider, 'firecrawl')

  const fallbackOnTimeout = await extractEventWithFallback('https://example.com/event-2', {
    skipDns: true,
    firecrawlScrape: async () => {
      const err = new Error('Firecrawl extraction timed out.')
      err.code = 'ETIMEDOUT'
      throw err
    },
    fallbackExtract: async (url) => ({
      fields: { name: 'Fallback Extracted Event', source_url: url, registration_status: 'open' },
      warnings: [],
      missing_fields: [],
      field_provenance: {},
      research: { status: 'succeeded' },
      extracted_field_count: 3,
      extracted_at: '2026-12-17T00:00:00.000Z',
    }),
  })
  assert.equal(fallbackOnTimeout.fields.name, 'Fallback Extracted Event')
  assert.equal(fallbackOnTimeout.research.provider, 'extractEvent')

  const fallbackOnEmpty = await extractEventWithFallback('https://example.com/event-3', {
    skipDns: true,
    firecrawlScrape: async () => ({ notFound: false, isEmpty: true, fields: {} }),
    fallbackExtract: async (url) => ({
      fields: { name: 'HTML Fallback Event', source_url: url, registration_status: 'not_announced' },
      warnings: [],
      missing_fields: [],
      field_provenance: {},
      research: { status: 'unavailable' },
      extracted_field_count: 2,
      extracted_at: '2026-12-17T00:00:00.000Z',
    }),
  })
  assert.equal(fallbackOnEmpty.fields.name, 'HTML Fallback Event')

  const bothFailed = await extractEventWithFallback('https://example.com/event-4', {
    skipDns: true,
    firecrawlScrape: async () => {
      throw new Error('Firecrawl down')
    },
    fallbackExtract: async () => {
      throw new Error('Target blocked')
    },
  })
  assert.equal(bothFailed.research.status, 'failed')
  assert.equal(bothFailed.fields.source_url, 'https://example.com/event-4')
  assert.ok(bothFailed.warnings.length >= 1)
})

test('registration URL and fee type extraction handle free, paid, separate registration URL, and missing info', () => {
  // 1. Explicitly free event (via JSON-LD fallback when Firecrawl returns generic /discover link)
  const freeEvent = normalizeFirecrawlExtraction(
    {
      title: 'Hyderabad Postgres Meetup',
      registration_url: 'https://luma.com/discover',
      price: 'Free',
    },
    {
      sourceUrl: 'https://luma.com/11mrxsh8',
      metadata: {
        jsonLd: [{
          '@type': 'Event',
          offers: [{ '@type': 'Offer', price: 0, url: 'https://luma.com/11mrxsh8' }],
        }],
      },
    },
  )
  assert.equal(freeEvent.fields.registration_url, 'https://luma.com/11mrxsh8')
  assert.equal(freeEvent.fields.registration_fee_type, 'free')

  // 2. Paid event with ticket booking link and non-numeric "Paid" price text
  const paidEvent = normalizeFirecrawlExtraction(
    {
      title: 'Cloud Native Summit',
      registration_url: 'https://tickets.example.com/cloud-summit',
      price: 'Paid',
    },
    { sourceUrl: 'https://example.com/cloud-summit' },
  )
  assert.equal(paidEvent.fields.registration_url, 'https://tickets.example.com/cloud-summit')
  assert.equal(paidEvent.fields.registration_fee_type, 'paid')

  // 3. Fallback HTML parser extracts separate registration/application URL from DOM and isAccessibleForFree
  const html = `
    <html>
      <head>
        <title>AI Builders Workshop</title>
        <script type="application/ld+json">
          {"@type":"Event","name":"AI Builders Workshop","isAccessibleForFree":true}
        </script>
      </head>
      <body>
        <nav><a href="/discover">Discover</a></nav>
        <main>
          <h1>AI Builders Workshop</h1>
          <a href="https://apply.example.org/ai-builders">Apply Now</a>
        </main>
      </body>
    </html>
  `
  const domExtracted = parseEventHtml(html, 'https://example.org/events/ai-builders')
  assert.equal(domExtracted.fields.registration_url, 'https://apply.example.org/ai-builders')
  assert.equal(domExtracted.fields.registration_fee_type, 'free')

  // 4. Event with unavailable registration info -> registration_url: null, registration_fee_type: 'unknown'
  const unavailable = normalizeFirecrawlExtraction(
    {
      title: 'Community Announcement',
      description: 'Details coming soon.',
    },
    { sourceUrl: 'https://example.com/announcement' },
  )
  assert.equal(unavailable.fields.registration_url, null)
  assert.equal(unavailable.fields.registration_fee_type, 'unknown')
})

test('Firecrawl cache normalizes tracking params, deduplicates concurrent requests, respects TTL, and supports forceRefresh', async () => {
  resetFirecrawlState()
  assert.equal(
    normalizeScrapeCacheKey('https://lu.ma/hyd-ai/?utm_source=twitter&fbclid=123#details'),
    'https://lu.ma/hyd-ai',
  )

  let calls = 0
  const mockFetch = async () => {
    calls += 1
    await new Promise((r) => setTimeout(r, 15))
    return new Response(JSON.stringify({
      success: true,
      data: {
        metadata: { statusCode: 200, sourceURL: 'https://lu.ma/hyd-ai' },
        json: { title: 'Hyd AI', price: 'Free', registration_url: 'https://lu.ma/hyd-ai' },
      },
    }), { status: 200 })
  }

  // Concurrent imports of the same URL (one with UTM params) -> 1 Firecrawl call
  const [r1, r2] = await Promise.all([
    scrapeEventWithFirecrawl('https://lu.ma/hyd-ai', { apiKey: 'fc-test', fetchImpl: mockFetch, skipDns: true }),
    scrapeEventWithFirecrawl('https://lu.ma/hyd-ai/?utm_source=newsletter', { apiKey: 'fc-test', fetchImpl: mockFetch, skipDns: true }),
  ])
  assert.equal(calls, 1)
  assert.equal(r1.fields.name, 'Hyd AI')
  assert.equal(r2.fields.name, 'Hyd AI')

  // Repeated import within TTL -> cache hit, still 1 Firecrawl call
  await scrapeEventWithFirecrawl('https://lu.ma/hyd-ai/', { apiKey: 'fc-test', fetchImpl: mockFetch, skipDns: true })
  assert.equal(calls, 1)

  // forceRefresh bypasses cache -> 2nd Firecrawl call
  await scrapeEventWithFirecrawl('https://lu.ma/hyd-ai', { apiKey: 'fc-test', fetchImpl: mockFetch, skipDns: true, forceRefresh: true })
  assert.equal(calls, 2)

  const telemetry = getFirecrawlTelemetry()
  assert.equal(telemetry.deduplicated_requests, 1)
  assert.equal(telemetry.cache_hits, 1)
  assert.equal(telemetry.requests_saved, 2)
})

test('Firecrawl retries transient 429/5xx errors and does not retry permanent 4xx errors', async () => {
  resetFirecrawlState()
  let attempts = 0
  const retryFetch = async () => {
    attempts += 1
    if (attempts === 1) {
      return new Response(JSON.stringify({ success: false, error: 'Rate limit exceeded' }), {
        status: 429,
        headers: { 'Retry-After': '1' },
      })
    }
    return new Response(JSON.stringify({
      success: true,
      data: {
        metadata: { statusCode: 200, sourceURL: 'https://example.com/retry-ok' },
        json: { title: 'Recovered Event', price: 'Free' },
      },
    }), { status: 200 })
  }

  const recovered = await scrapeEventWithFirecrawl('https://example.com/retry-ok', {
    apiKey: 'fc-test',
    fetchImpl: retryFetch,
    sleep: async () => {},
    skipDns: true,
  })
  assert.equal(attempts, 2)
  assert.equal(recovered.fields.name, 'Recovered Event')
  assert.equal(getFirecrawlTelemetry().retry_attempts, 1)

  // Permanent 400 error should not retry
  let badAttempts = 0
  await assert.rejects(
    scrapeEventWithFirecrawl('https://example.com/bad', {
      apiKey: 'fc-test',
      fetchImpl: async () => {
        badAttempts += 1
        return new Response(JSON.stringify({ success: false, error: 'Bad request' }), { status: 400 })
      },
      sleep: async () => {},
      skipDns: true,
    }),
    (err) => err.status === 400,
  )
  assert.equal(badAttempts, 1)
})
