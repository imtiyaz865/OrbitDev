import { GENERIC_VENUE_PHRASES, GENERIC_VENUE_TOKENS } from '../config/genericVenues.js'

const ABBREVIATIONS = new Map([
  ['hyd', 'hyderabad'],
  ['rd', 'road'],
  ['st', 'street'],
  ['ave', 'avenue'],
  ['blvd', 'boulevard'],
  ['opp', 'opposite'],
  ['nr', 'near'],
  ['ft', 'feet'],
  ['flr', 'floor'],
  ['fl', 'floor'],
  ['bldg', 'building'],
  ['blk', 'block'],
  ['twr', 'tower'],
  ['dept', 'department'],
  ['univ', 'university'],
  ['inst', 'institute'],
  ['ctr', 'center'],
  ['cnt', 'center'],
  ['sq', 'square'],
])

const NOISE_WORDS = new Set([
  'pvt',
  'ltd',
  'private',
  'limited',
  'llp',
  'inc',
  'the',
  'building',
  'block',
  'tower',
  'floor',
])

const FLOOR_PATTERN = /\b(?:\d+(?:st|nd|rd|th)?\s+floor|floor\s+\d+)\b/gi
const UNIT_NO_PATTERN = /\b(?:building|block|tower)\s+[a-z0-9]+\b/gi

function stripDiacritics(value) {
  return String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
}

function tokenizeClean(str) {
  return stripDiacritics(str)
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((tok) => ABBREVIATIONS.get(tok) || tok)
}

export function normalizeVenue(str) {
  if (typeof str !== 'string') return ''
  const rawClean = stripDiacritics(str)
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
  if (!rawClean) return ''

  const expanded = rawClean
    .split(/\s+/)
    .filter(Boolean)
    .map((tok) => ABBREVIATIONS.get(tok) || tok)
    .join(' ')

  const withoutFloors = expanded
    .replace(FLOOR_PATTERN, ' ')
    .replace(UNIT_NO_PATTERN, ' ')
    .trim()

  const tokens = withoutFloors.split(/\s+/).filter(Boolean)
  const filtered = tokens.filter((tok) => !NOISE_WORDS.has(tok))
  if (filtered.length > 0) return filtered.join(' ')
  return expanded
}

export function isGenericVenue(str) {
  if (typeof str !== 'string') return true
  const raw = stripDiacritics(str)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
  if (!raw) return true
  if (GENERIC_VENUE_PHRASES.has(raw)) return true
  if (/^\/(?:null|email|undefined|none)$/i.test(str.trim())) return true

  const tokens = raw.split(/\s+/).filter(Boolean)
  if (tokens.length === 0) return true
  if (tokens.every((tok) => GENERIC_VENUE_TOKENS.has(tok))) return true
  return false
}

function nameTokens(str) {
  const norm = normalizeVenue(str)
  return norm ? norm.split(/\s+/).filter(Boolean) : []
}

function significantTokens(str) {
  const norm = normalizeVenue(str)
  if (!norm) return []
  return norm.split(/\s+/).filter((tok) => tok.length > 1 && !GENERIC_VENUE_TOKENS.has(tok))
}

function tokenOverlapScore(tokensA, tokensB) {
  if (tokensA.length === 0 || tokensB.length === 0) return { jaccard: 0, containment: 0 }
  const setA = new Set(tokensA)
  const setB = new Set(tokensB)
  let shared = 0
  for (const tok of setA) {
    if (setB.has(tok)) shared += 1
  }
  const union = new Set([...setA, ...setB]).size
  const jaccard = union > 0 ? shared / union : 0
  const containment = shared / Math.min(setA.size, setB.size)
  return { jaccard, containment }
}

function addressMatches(addrA, addrB) {
  const normA = normalizeVenue(addrA)
  const normB = normalizeVenue(addrB)
  if (!normA || !normB) return false
  if (normA === normB) return true

  const sigA = significantTokens(addrA)
  const sigB = significantTokens(addrB)
  if (sigA.length < 3 || sigB.length < 3) return false

  const prefixA = sigA.slice(0, 3).join(' ')
  const prefixB = sigB.slice(0, 3).join(' ')
  const joinedA = sigA.join(' ')
  const joinedB = sigB.join(' ')
  return joinedA.includes(prefixB) || joinedB.includes(prefixA)
}

function scoreCandidate(rawName, rawAddress, venue) {
  const normInputName = normalizeVenue(rawName)
  const normVenueName = normalizeVenue(venue?.name || '')
  const aliases = Array.isArray(venue?.aliases) ? venue.aliases : []

  if (normInputName && normVenueName && normInputName === normVenueName) {
    return { venue, confidence: 1.0, reason: 'exact_name' }
  }

  for (const alias of aliases) {
    const normAlias = normalizeVenue(alias)
    if (normInputName && normAlias && normInputName === normAlias) {
      return { venue, confidence: 1.0, reason: 'exact_alias' }
    }
  }

  const inputNameTokens = nameTokens(rawName)
  const venueNameTokens = nameTokens(venue?.name || '')
  const nameTokensToCheck = [
    venueNameTokens,
    ...aliases.map((a) => nameTokens(a)),
  ].filter((list) => list.length > 0)

  let bestNameJaccard = 0
  let bestNameContainment = 0
  for (const candidateTokens of nameTokensToCheck) {
    const { jaccard, containment } = tokenOverlapScore(inputNameTokens, candidateTokens)
    if (jaccard > bestNameJaccard) bestNameJaccard = jaccard
    if (containment > bestNameContainment) bestNameContainment = containment
  }

  if (rawAddress && venue?.address && addressMatches(rawAddress, venue.address)) {
    if (bestNameContainment >= 0.5 || bestNameJaccard >= 0.5) {
      const confidence = Math.min(0.96, 0.87 + bestNameJaccard * 0.08)
      return { venue, confidence: Number(confidence.toFixed(3)), reason: 'address_and_name' }
    }
  }

  const nameScore = Math.max(bestNameJaccard, bestNameContainment * 0.92)
  if (bestNameJaccard >= 0.8 || (bestNameContainment >= 0.85 && inputNameTokens.length >= 2 && nameTokensToCheck[0]?.length >= 2)) {
    const confidence = Math.min(0.92, 0.8 + bestNameJaccard * 0.12)
    return { venue, confidence: Number(confidence.toFixed(3)), reason: 'name_similarity' }
  }

  if (nameScore >= 0.35) {
    return { venue, confidence: Number(Math.min(0.79, nameScore * 0.78).toFixed(3)), reason: 'partial_name' }
  }

  return null
}

export function matchVenue(rawName, rawAddress, venues = []) {
  const nameGeneric = isGenericVenue(rawName)
  const addrGeneric = isGenericVenue(rawAddress)
  if (nameGeneric && addrGeneric) {
    return { venue: null, confidence: 0, reason: 'generic', suggestions: [] }
  }
  if (!Array.isArray(venues) || venues.length === 0) {
    return { venue: null, confidence: 0, reason: 'no_venues', suggestions: [] }
  }

  const scored = []
  for (const venue of venues) {
    const candidate = scoreCandidate(nameGeneric ? '' : rawName, addrGeneric ? '' : rawAddress, venue)
    if (candidate) scored.push(candidate)
  }

  scored.sort((a, b) => b.confidence - a.confidence || String(a.venue.name).localeCompare(String(b.venue.name)))
  const suggestions = scored.slice(0, 3)

  if (scored.length === 0) {
    return { venue: null, confidence: 0, reason: 'no_match', suggestions: [] }
  }

  const best = scored[0]
  const second = scored[1] || null
  const isUnique = !second || (best.confidence - second.confidence >= 0.1)

  if (best.confidence >= 0.85 && isUnique) {
    return {
      venue: best.venue,
      confidence: best.confidence,
      reason: best.reason,
      suggestions,
    }
  }

  return {
    venue: null,
    confidence: best.confidence,
    reason: second && best.confidence >= 0.85 ? 'ambiguous' : 'low_confidence',
    suggestions,
  }
}

export function applyVenue(event, venue) {
  if (!venue) return { ...event }
  return {
    ...event,
    venue_id: venue.id,
    venue_name: venue.name,
    address: venue.address || event.address || null,
  }
}
