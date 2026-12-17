import assert from 'node:assert/strict'
import test from 'node:test'
import { eventCategoryName, eventCategorySlug, findMatchingCategory } from './eventCategory.js'

test('extracts event category name with Tech event fallback', () => {
  assert.equal(eventCategoryName({ event_type: 'Meetup' }), 'Meetup')
  assert.equal(eventCategoryName({ event_type: '  Workshop  ' }), 'Workshop')
  assert.equal(eventCategoryName({ event_type: '' }), 'Tech event')
  assert.equal(eventCategoryName({ event_type: null }), 'Tech event')
  assert.equal(eventCategoryName({}), 'Tech event')
})

test('generates clean URL slugs from category names', () => {
  assert.equal(eventCategorySlug('Meetup'), 'meetup')
  assert.equal(eventCategorySlug('Tech event'), 'tech-event')
  assert.equal(eventCategorySlug('Tech Talk'), 'tech-talk')
})

test('matches category query params case-insensitively and by slug', () => {
  const categories = ['All', 'Conference', 'Meetup', 'Networking', 'Tech event', 'Workshop']
  assert.equal(findMatchingCategory('meetup', categories), 'Meetup')
  assert.equal(findMatchingCategory('Meetup', categories), 'Meetup')
  assert.equal(findMatchingCategory('tech-event', categories), 'Tech event')
  assert.equal(findMatchingCategory('Tech event', categories), 'Tech event')
  assert.equal(findMatchingCategory('All', categories), null)
  assert.equal(findMatchingCategory('hackathon', categories), null)
})
