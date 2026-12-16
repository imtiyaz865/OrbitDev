import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { matchCommunity } from './communityMatching.js'
import { slugifyCommunityName } from './communityService.js'

const seedNames = JSON.parse(
  readFileSync(new URL('../../../database/seeds/hyderabad-communities.json', import.meta.url), 'utf8'),
)

const communities = [
  ...seedNames.map((entry, index) => ({
    id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
    name: entry.name,
    slug: slugifyCommunityName(entry.name),
    website: null,
  })),
  {
    id: '00000000-0000-4000-8000-999999999999',
    name: 'AWS Student Builder Group',
    slug: 'aws-student-builder-group',
    website: 'https://www.linkedin.com/company/aws-sbg-hyd',
  },
]

test('matches prompt example "AWS Student Builder Group - MECS" to "AWS Student Builder Group"', () => {
  const match = matchCommunity({ organizer_name: 'AWS Student Builder Group - MECS' }, communities)
  assert.equal(match?.community_name, 'AWS Student Builder Group')
})

test('matches spacing, plural, and punctuation variations cleanly', () => {
  assert.equal(matchCommunity({ organizer_name: 'AICoThinkers' }, communities)?.community_name, 'AI CoThinkers')
  assert.equal(matchCommunity({ organizer_name: 'AIYatra' }, communities)?.community_name, 'AI Yatra')
  assert.equal(matchCommunity({ organizer_name: 'Google Developer Groups Hyderabad' }, communities)?.community_name, 'Google Developer Group Hyderabad')
  assert.equal(matchCommunity({ organizer_name: 'ElevateU.ai India' }, communities)?.community_name, 'ElevateU AI India')
  assert.equal(matchCommunity({ organizer_name: 'Hyderabad PostgreSQL UserGroup' }, communities)?.community_name, 'PostgreSQL User Group Hyderabad')
  assert.equal(matchCommunity({ organizer_name: 'MUG Hyderabad - MongoDB User Group' }, communities)?.community_name, 'MongoDB User Group Hyderabad')
})

test('matches known Hyderabad abbreviations and aliases', () => {
  assert.equal(matchCommunity({ organizer_name: ' IDC - Indian Data Club' }, communities)?.community_name, 'Indian Data Club')
  assert.equal(matchCommunity({ organizer_name: 'IDC Tech Talk' }, communities)?.community_name, 'Indian Data Club')
  assert.equal(matchCommunity({ organizer_name: 'Hydpy' }, communities)?.community_name, 'Hyderabad Python User Group')
  assert.equal(matchCommunity({ organizer_name: 'GDG Hyderabad' }, communities)?.community_name, 'Google Developer Group Hyderabad')
  assert.equal(matchCommunity({ organizer_name: 'Null Hyd Monthly Meet' }, communities)?.community_name, 'Null Hyderabad')
})

test('matches using event title when organizer is a personal host', () => {
  assert.equal(
    matchCommunity({ organizer_name: 'Tejj', name: 'Women in AI by Creativee Community' }, communities)?.community_name,
    'Creativee Community',
  )
  assert.equal(
    matchCommunity({ organizer_name: 'Jayant Acharya', name: "#3 Qwen Hyderabad x Kramer's Community" }, communities)?.community_name,
    "Kramer's Community",
  )
})

test('matches using community website / social handle', () => {
  const withWebsite = [
    ...communities,
    {
      id: '00000000-0000-4000-8000-888888888888',
      name: 'React Hyderabad',
      slug: 'react-hyderabad',
      website: 'https://www.linkedin.com/company/react-hyderabad/',
    },
  ]
  const match = matchCommunity({
    organizer_name: 'Someone Else',
    organizer_website: 'https://linkedin.com/company/react-hyderabad',
  }, withWebsite)
  assert.equal(match?.community_name, 'React Hyderabad')
})

test('matches core brand + Hyderabad context without false positives on unrelated user groups', () => {
  assert.equal(
    matchCommunity({ organizer_name: 'Friends of Figma', source_url: 'https://friends.figma.com/events/details/figma-hyderabad-presents-hyderabad-make-a-thon/' }, communities)?.community_name,
    'Friends of Figma Hyderabad',
  )
  assert.equal(
    matchCommunity({ organizer_name: 'n8n Community Events', name: 'n8n Workshop Hyderabad' }, communities)?.community_name,
    'n8n Hyderabad Community',
  )
  assert.equal(
    matchCommunity({ organizer_name: 'Global AI Community', organizer_website: 'https://globalai.community/chapters/hyderabad' }, communities)?.community_name,
    'Global AI Hyderabad',
  )
  assert.equal(
    matchCommunity({ organizer_name: 'SurrealDB Events', name: 'Beyond CRUD' }, communities)?.community_name,
    'SurrealDB Hyderabad',
  )
  assert.equal(
    matchCommunity({ organizer_name: 'Paytm Community', name: 'Paytm Build for India AI Hackathon – Hyderabad' }, communities)?.community_name,
    'Paytm Hyderabad',
  )
})

test('does not false-positive on distinct communities or generic phrases', () => {
  assert.equal(matchCommunity({ organizer_name: 'Codex Community Events', name: 'Codex Community LIVE: Hyderabad' }, communities), null)
  assert.equal(matchCommunity({ organizer_name: 'Snowflake User Group Hyderabad', name: 'Snowflake Meetup' }, communities), null)
  assert.equal(matchCommunity({ organizer_name: 'Nutanix User Group India', name: 'Nutanix Community Gathering' }, communities), null)
  assert.equal(matchCommunity({ organizer_name: 'DevDay Hyderabad', name: 'Agentic AI Reverse Engineering' }, communities), null)
  assert.equal(matchCommunity({ organizer_name: 'Airtribe', name: 'Build Personal Agents - Hyderabad Edition' }, communities), null)
  assert.equal(matchCommunity({ organizer_name: 'Hyderabad AI', name: 'Enterprise AI' }, communities), null)
  assert.equal(matchCommunity({ organizer_name: 'AI Build Commons', name: 'AI Build Commons Hyderabad' }, communities), null)
  assert.equal(matchCommunity({ organizer_name: 'Stripe Hyderabad Community', name: 'Founders worldwide' }, communities), null)
  assert.equal(matchCommunity({ organizer_name: 'HackCulture', name: 'Logitech MX Roadshow 2: AI IDEs & Agentic Workflows | HYD Edition' }, communities), null)
})
