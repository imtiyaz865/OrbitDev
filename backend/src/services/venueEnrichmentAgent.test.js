import assert from 'node:assert/strict'
import test from 'node:test'
import { enrichSingleVenue, sanitizeVenueProposal } from './venueEnrichmentAgent.js'

test('sanitizeVenueProposal accepts valid official source with high confidence and never overwrites existing fields', () => {
  const raw = {
    venue_type: {
      value: 'coworking',
      source_url: 'https://example.com/hitech',
      evidence_line: 'Flexible coworking space in Hitech City, Hyderabad.',
      confidence: 'high',
      is_official: true,
    },
    capacity: {
      value: 120,
      source_url: 'https://example.com/hitech',
      evidence_line: 'Event hall seating capacity: 120 guests.',
      confidence: 'high',
      is_official: true,
    },
    cost_type: {
      value: 'paid',
      source_url: 'https://example.com/pricing',
      evidence_line: 'Venue rental pricing starts at Rs 15,000 per day.',
      confidence: 'review',
      is_official: true,
    },
    branch_verified: true,
  }
  const result = sanitizeVenueProposal(raw, { venue_type: 'office', capacity: null, cost_type: null })
  assert.equal(result.ok, true)
  // Must NOT overwrite existing venue_type
  assert.equal(result.proposals.venue_type.value, null)
  assert.equal(result.proposals.capacity.value, 120)
  assert.equal(result.proposals.capacity.confidence, 'high')
  assert.equal(result.proposals.cost_type.value, 'paid')
  assert.equal(result.proposals.cost_type.confidence, 'high')
})

test('sanitizeVenueProposal rejects Google Maps URLs and missing quotes', () => {
  const raw = {
    venue_type: {
      value: 'cafe_lounge',
      source_url: 'https://www.google.com/maps/place/Test',
      evidence_line: 'Listed as cafe.',
      confidence: 'high',
      is_official: true,
    },
    capacity: {
      value: 80,
      source_url: 'https://example.com/venue',
      evidence_line: '',
      confidence: 'high',
      is_official: true,
    },
    cost_type: {
      value: null,
      source_url: null,
      evidence_line: null,
      confidence: 'review',
    },
    branch_verified: true,
  }
  const result = sanitizeVenueProposal(raw, {})
  assert.equal(result.proposals.venue_type.value, null)
  assert.equal(result.proposals.capacity.value, null)
})

test('sanitizeVenueProposal rejects attendance masquerading as capacity and free event as free venue', () => {
  const raw = {
    venue_type: { value: null, source_url: null, evidence_line: null, confidence: 'review' },
    capacity: {
      value: 200,
      source_url: 'https://luma.com/some-event',
      evidence_line: 'Over 200 attendees registered for the meetup.',
      confidence: 'high',
      is_official: true,
    },
    cost_type: {
      value: 'free',
      source_url: 'https://luma.com/some-event',
      evidence_line: 'This is a free event with free registration.',
      confidence: 'high',
      is_official: true,
    },
    branch_verified: true,
  }
  const result = sanitizeVenueProposal(raw, {})
  assert.equal(result.proposals.capacity.value, null)
  assert.equal(result.proposals.cost_type.value, null)
})

test('sanitizeVenueProposal downgrades non-official single-source confidence to review', () => {
  const raw = {
    venue_type: {
      value: 'auditorium',
      source_url: 'https://blog.example.org/post',
      evidence_line: 'The auditorium hosted our summit.',
      confidence: 'high',
      is_official: false,
    },
    capacity: { value: null, source_url: null, evidence_line: null, confidence: 'review' },
    cost_type: { value: null, source_url: null, evidence_line: null, confidence: 'review' },
    branch_verified: true,
  }
  const result = sanitizeVenueProposal(raw, {})
  assert.equal(result.proposals.venue_type.value, 'auditorium')
  assert.equal(result.proposals.venue_type.confidence, 'review')
})

test('enrichSingleVenue works with mocked Gemini client and rejects unverified branch', async () => {
  let called = 0
  const mockCreateClient = () => ({
    interactions: {
      create: async () => {
        called += 1
        return {
          output_text: JSON.stringify({
            venue_type: {
              value: 'hotel',
              source_url: 'https://hotel.example.com',
              evidence_line: 'Conference hotel in Mumbai.',
              confidence: 'high',
              is_official: true,
            },
            capacity: { value: null, source_url: null, evidence_line: null, confidence: 'review' },
            cost_type: { value: null, source_url: null, evidence_line: null, confidence: 'review' },
            branch_verified: false,
            notes: 'Result matched Mumbai branch, not Hyderabad.',
          }),
        }
      },
    },
  })

  const out = await enrichSingleVenue(
    { id: 'v1', name: 'Sample Hotel', city: 'Hyderabad', venue_type: null, capacity: null, cost_type: null },
    [],
    {
      env: { GEMINI_API_KEY: 'test-key' },
      fetchPage: async () => ({ html: '', finalUrl: '' }),
      createClient: mockCreateClient,
    },
  )
  assert.equal(called, 1)
  assert.equal(out.branch_verified, false)
  assert.equal(out.proposals.venue_type.value, null)
  assert.equal(out.stats.gemini_calls, 1)
})
