import {
  addressMatches,
  distinctiveTokens,
  extractBranchOrBuilding,
  extractLocalities,
  hasAcronymConflict,
  hasSharedDistinctiveToken,
  isGenericVenue,
  matchVenue,
  normalizeAddress,
  normalizeVenue,
  similarityScore,
  tokenOverlapScore,
} from './venueMatching.js'

const VAGUE_ONLY_TOKENS = new Set([
  'office',
  'campus',
  'auditorium',
  'hall',
  'room',
  'venue',
  'conference',
  'center',
  'centre',
  'meetup',
  'space',
  'hub',
  'building',
  'floor',
  'ground',
  'terrace',
  'cafe',
  'lounge',
  'hotel',
  'location',
  'main',
  'seminar',
])

const ONLINE_KEYWORDS = /\b(?:online|virtual|remote|zoom|google\s*meet|gmeet|microsoft\s*teams|ms\s*teams|webinar|livestream|live\s*stream|youtube\s*live|discord|slack)\b/i

function toTokens(str) {
  const norm = normalizeVenue(str)
  return norm ? norm.split(/\s+/).filter(Boolean) : []
}

function hasConflictingBranchOrBuilding(infoA, infoB) {
  // Check explicit building/tower/block/phase/campus/wing units
  if (infoA.units.length > 0 && infoB.units.length > 0) {
    const byKindA = new Map(infoA.units.map((u) => u.split(':')))
    const byKindB = new Map(infoB.units.map((u) => u.split(':')))
    for (const [kind, valA] of byKindA.entries()) {
      if (byKindB.has(kind) && byKindB.get(kind) !== valA) {
        return `different ${kind}: ${valA} vs ${byKindB.get(kind)}`
      }
    }
  } else if (infoA.units.length !== infoB.units.length) {
    // e.g. "T-Hub" vs "T-Hub Phase 2" -> keep as distinct unless one is an alias
    const hasPhaseOrCampus = [...infoA.units, ...infoB.units].some((u) => /^(?:phase|building|tower|block|campus|wing):/.test(u))
    if (hasPhaseOrCampus) {
      return `branch/building qualifier present on only one venue (${[...infoA.units, ...infoB.units].join(', ')})`
    }
  }

  // Check version qualifiers like "2.0" vs none or "1.0" vs "2.0"
  const verA = infoA.versions.join(',')
  const verB = infoB.versions.join(',')
  if (verA !== verB) {
    return `different version qualifier: ${verA || 'none'} vs ${verB || 'none'}`
  }

  // Check localities (e.g. "Kavuri Hills" vs "Kondapur")
  if (infoA.localities.length > 0 && infoB.localities.length > 0) {
    const overlap = infoA.localities.some((loc) => infoB.localities.includes(loc))
    if (!overlap) {
      return `different area/locality: ${infoA.localities.join('/')} vs ${infoB.localities.join('/')}`
    }
  }

  return null
}

function venueBranchInfo(venue) {
  const fromName = extractBranchOrBuilding(venue?.name || '')
  const fromArea = venue?.area ? extractLocalities(venue.area) : []
  const fromAddr = venue?.address ? extractLocalities(venue.address) : []
  const localities = [...new Set([
    ...fromName.localities,
    ...(fromArea.length > 0 ? fromArea : (venue?.area ? [normalizeVenue(venue.area)] : [])),
    ...fromAddr,
  ].filter(Boolean))]
  return {
    units: fromName.units,
    versions: fromName.versions,
    localities,
  }
}

function scoreVenuePairForFuzzy(rawName, rawAddress, venue) {
  const evidence = []
  const normInput = normalizeVenue(rawName)
  const normVenue = normalizeVenue(venue?.name || '')
  const aliases = Array.isArray(venue?.aliases) ? venue.aliases : []

  if (normInput && normVenue && normInput === normVenue) {
    return { venue, score: 1.0, evidence: ['exact normalized name match'] }
  }

  for (const alias of aliases) {
    const normAlias = normalizeVenue(alias)
    if (normInput && normAlias && normInput === normAlias) {
      return { venue, score: 0.99, evidence: [`exact normalized alias match ("${alias}")`] }
    }
  }

  const inputDistinct = distinctiveTokens(rawName)
  const venueNames = [venue?.name || '', ...aliases].filter(Boolean)
  const acronymConflict = venueNames.some((cand) => hasAcronymConflict(rawName, cand))
  if (acronymConflict) {
    return null
  }

  const sharesDistinctive = venueNames.some((cand) => hasSharedDistinctiveToken(rawName, cand))

  // Check fuzzy match strictly on distinctive tokens (prevents "Feuji Software Solutions" matching "Novitates")
  const inputDistJoined = inputDistinct.join(' ')
  let bestFuzzy = 0
  let matchedLabel = venue?.name || ''
  for (const cand of venueNames) {
    const candDistJoined = distinctiveTokens(cand).join(' ')
    if (!inputDistJoined || !candDistJoined) continue
    // Never fuzzy-match short acronyms (<=4 chars)
    if (inputDistJoined.length <= 4 && candDistJoined.length <= 4 && inputDistJoined !== candDistJoined) {
      continue
    }
    const s = similarityScore(inputDistJoined, candDistJoined)
    if (s > bestFuzzy) {
      bestFuzzy = s
      matchedLabel = cand
    }
  }

  // Require a shared distinctive token OR very high distinctive-token fuzzy match (>= 0.85, e.g. typos)
  if (!sharesDistinctive && bestFuzzy < 0.85) {
    return null
  }

  const inputInfo = extractBranchOrBuilding(rawName)
  const venueInfo = venueBranchInfo(venue)
  const conflict = hasConflictingBranchOrBuilding(inputInfo, venueInfo)

  let bestJaccard = 0
  let bestContainment = 0
  for (const cand of venueNames) {
    const { jaccard, containment } = tokenOverlapScore(inputDistinct, distinctiveTokens(cand))
    if (jaccard > bestJaccard) bestJaccard = jaccard
    if (containment > bestContainment) bestContainment = containment
  }

  const addrMatch = Boolean(rawAddress && venue?.address && addressMatches(rawAddress, venue.address))
  if (addrMatch) evidence.push('matching normalized address')
  if (bestFuzzy >= 0.72) evidence.push(`fuzzy distinctive similarity ${Math.round(bestFuzzy * 100)}% against "${matchedLabel}"`)
  if (bestJaccard >= 0.5) evidence.push(`distinctive token Jaccard ${Math.round(bestJaccard * 100)}%`)
  else if (bestContainment >= 0.6) evidence.push(`distinctive token containment ${Math.round(bestContainment * 100)}%`)

  if (conflict) {
    evidence.push(`branch/building mismatch: ${conflict}`)
  }

  let score = bestFuzzy >= 0.99
    ? bestFuzzy
    : Math.max(
      bestFuzzy * 0.92,
      bestJaccard * 0.9,
      bestContainment * 0.72,
    )

  // Shared address can ONLY boost a match when there is a shared distinctive name token
  if (addrMatch && sharesDistinctive && (bestContainment >= 0.5 || bestFuzzy >= 0.6)) {
    score = Math.max(score, Math.min(0.95, 0.85 + bestJaccard * 0.1))
  }

  // Penalise when branch/building/area explicitly conflicts so we never auto-link distinct branches
  if (conflict && score > 0.78) {
    score = 0.72
  }

  if (score < 0.35) return null
  return {
    venue,
    score: Number(Math.min(1, score).toFixed(3)),
    conflict,
    evidence: evidence.length > 0 ? evidence : [`similarity score ${score.toFixed(2)}`],
  }
}

function classifyUnlinkedGroup(group, venues) {
  const { venue_name: rawName, address: rawAddress, attendance_modes: modes } = group
  const normName = normalizeVenue(rawName)
  const normAddr = normalizeAddress(rawAddress)
  const allOnline = modes.length > 0 && modes.every((m) => String(m).toLowerCase() === 'online')
  const nameTokensList = toTokens(rawName)

  // 0. Empty venue name: separate online events from missing in-person venue data
  if (!rawName || !normName) {
    if (allOnline) {
      return {
        classification: 'generic_online_tba',
        score: 1.0,
        candidate: null,
        evidence: ['venue_name is empty and attendance_mode is online'],
      }
    }
    const modeNote = modes.length > 0 ? `attendance_mode: ${modes.join(', ')}` : 'attendance_mode not set'
    return {
      classification: 'missing_venue_name',
      score: 1.0,
      candidate: null,
      evidence: ['venue_name is empty', modeNote],
    }
  }

  // 1. Generic / online / TBA
  if (isGenericVenue(rawName)) {
    const evidence = [`matched generic/TBA/locality list ("${rawName}")`]
    if (allOnline) evidence.push('event attendance_mode is online')
    return {
      classification: 'generic_online_tba',
      score: 1.0,
      candidate: null,
      evidence,
    }
  }
  if (ONLINE_KEYWORDS.test(rawName) && nameTokensList.length <= 4) {
    return {
      classification: 'generic_online_tba',
      score: 0.95,
      candidate: null,
      evidence: ['venue_name indicates an online/virtual event platform'],
    }
  }
  if (allOnline && nameTokensList.length <= 2) {
    return {
      classification: 'generic_online_tba',
      score: 0.9,
      candidate: null,
      evidence: ['attendance_mode is online and venue_name is short/non-physical'],
    }
  }

  // 2. Try deterministic matchVenue first (reuses existing production logic)
  const detMatch = matchVenue(rawName, rawAddress, venues)

  // Also run fuzzy scan to collect rich evidence & branch conflict checks
  const fuzzyCandidates = venues
    .map((v) => scoreVenuePairForFuzzy(rawName, rawAddress, v))
    .filter(Boolean)
    .sort((a, b) => b.score - a.score || String(a.venue.name).localeCompare(String(b.venue.name)))

  const topFuzzy = fuzzyCandidates[0] || null
  const secondFuzzy = fuzzyCandidates[1] || null

  if (detMatch.venue && (!topFuzzy?.conflict)) {
    const evidence = [`deterministic matchVenue reason: ${detMatch.reason}`]
    if (topFuzzy?.evidence?.length) {
      for (const item of topFuzzy.evidence) {
        if (!evidence.includes(item)) evidence.push(item)
      }
    }
    return {
      classification: detMatch.confidence >= 0.9 ? 'exact_match' : 'possible_match',
      score: detMatch.confidence,
      candidate: {
        id: detMatch.venue.id,
        name: detMatch.venue.name,
        address: detMatch.venue.address || null,
        area: detMatch.venue.area || null,
      },
      evidence,
    }
  }

  if (topFuzzy) {
    if (topFuzzy.score >= 0.98 && !topFuzzy.conflict && (!secondFuzzy || topFuzzy.score - secondFuzzy.score >= 0.08)) {
      return {
        classification: 'exact_match',
        score: topFuzzy.score,
        candidate: {
          id: topFuzzy.venue.id,
          name: topFuzzy.venue.name,
          address: topFuzzy.venue.address || null,
          area: topFuzzy.venue.area || null,
        },
        evidence: topFuzzy.evidence,
      }
    }

    if (topFuzzy.score >= 0.55) {
      const evidence = [...topFuzzy.evidence]
      if (detMatch.reason === 'ambiguous') evidence.push('multiple canonical venues have similar scores')
      if (secondFuzzy && topFuzzy.score - secondFuzzy.score < 0.1) {
        evidence.push(`runner-up "${secondFuzzy.venue.name}" scored ${secondFuzzy.score.toFixed(2)}`)
      }
      return {
        classification: 'possible_match',
        score: topFuzzy.score,
        candidate: {
          id: topFuzzy.venue.id,
          name: topFuzzy.venue.name,
          address: topFuzzy.venue.address || null,
          area: topFuzzy.venue.area || null,
        },
        evidence,
      }
    }

    if (topFuzzy.score >= 0.35) {
      return {
        classification: 'unclear',
        score: topFuzzy.score,
        candidate: {
          id: topFuzzy.venue.id,
          name: topFuzzy.venue.name,
          address: topFuzzy.venue.address || null,
          area: topFuzzy.venue.area || null,
        },
        evidence: [...topFuzzy.evidence, 'weak similarity below possible_match threshold (0.55)'],
      }
    }
  }

  // 3. Unclear vague/short names
  if (normName.length <= 2 || (nameTokensList.length === 1 && VAGUE_ONLY_TOKENS.has(nameTokensList[0]))) {
    return {
      classification: 'unclear',
      score: 0.2,
      candidate: null,
      evidence: ['venue_name is too short or vague to confirm as a specific place'],
    }
  }
  if (nameTokensList.length > 0 && nameTokensList.every((t) => VAGUE_ONLY_TOKENS.has(t))) {
    return {
      classification: 'unclear',
      score: 0.25,
      candidate: null,
      evidence: ['venue_name contains only generic building/room words without a proper name'],
    }
  }

  // 4. Otherwise: New venue
  const evidence = ['no matching canonical venue found']
  if (normAddr) evidence.push('includes address details')
  return {
    classification: 'new_venue',
    score: normAddr ? 0.85 : 0.7,
    candidate: null,
    evidence,
  }
}

export function detectDuplicateVenues(venues = []) {
  const duplicates = []
  let skippedDistinctBranches = 0

  for (let i = 0; i < venues.length; i += 1) {
    const a = venues[i]
    const normA = normalizeVenue(a?.name || '')
    const infoA = venueBranchInfo(a)
    const tokensA = toTokens(a?.name || '')
    const aliasesA = Array.isArray(a?.aliases) ? a.aliases.map(normalizeVenue).filter(Boolean) : []

    for (let j = i + 1; j < venues.length; j += 1) {
      const b = venues[j]
      const normB = normalizeVenue(b?.name || '')
      const infoB = venueBranchInfo(b)
      const tokensB = toTokens(b?.name || '')
      const aliasesB = Array.isArray(b?.aliases) ? b.aliases.map(normalizeVenue).filter(Boolean) : []

      const evidence = []
      const exactName = Boolean(normA && normB && normA === normB)
      const aliasOverlap = (normA && aliasesB.includes(normA)) || (normB && aliasesA.includes(normB))
      const acronymConflict = hasAcronymConflict(a?.name || '', b?.name || '')
      if (acronymConflict && !aliasOverlap) continue

      const sharesDistinctive = hasSharedDistinctiveToken(a?.name || '', b?.name || '')
      const distA = distinctiveTokens(a?.name || '')
      const distB = distinctiveTokens(b?.name || '')
      const distJoinedA = distA.join(' ')
      const distJoinedB = distB.join(' ')
      const fuzzy = (distJoinedA && distJoinedB)
        ? ((distJoinedA.length <= 4 && distJoinedB.length <= 4 && distJoinedA !== distJoinedB) ? 0 : similarityScore(distJoinedA, distJoinedB))
        : 0
      const { jaccard, containment } = tokenOverlapScore(distA, distB)
      const sameAddress = Boolean(a?.address && b?.address && addressMatches(a.address, b.address))

      // Quick skip when unrelated or when only address/generic words match
      if (!exactName && !aliasOverlap && !sharesDistinctive && fuzzy < 0.85) continue
      if (!exactName && !aliasOverlap && fuzzy < 0.72 && jaccard < 0.55 && !sameAddress) continue

      // Check branch/building distinction: different branches/buildings of one company are NOT duplicates
      const conflict = hasConflictingBranchOrBuilding(infoA, infoB)
      if (conflict && !aliasOverlap) {
        skippedDistinctBranches += 1
        continue
      }

      let score = 0
      if (exactName) {
        score = 1.0
        evidence.push('identical normalized name')
      } else if (aliasOverlap) {
        score = 0.98
        evidence.push('one venue name matches the other venue alias')
      } else {
        if (fuzzy >= 0.85) {
          score = Math.max(score, Number((fuzzy * 0.95).toFixed(3)))
          evidence.push(`high fuzzy name similarity (${Math.round(fuzzy * 100)}%)`)
        }
        if (jaccard >= 0.8) {
          score = Math.max(score, Number((0.82 + jaccard * 0.12).toFixed(3)))
          evidence.push(`high token Jaccard overlap (${Math.round(jaccard * 100)}%)`)
        }
        if (sameAddress && (containment >= 0.5 || fuzzy >= 0.6)) {
          score = Math.max(score, 0.88)
          evidence.push('matching normalized address and overlapping name')
        }
      }

      if (sameAddress && !evidence.some((e) => e.includes('address'))) {
        evidence.push('matching normalized address')
      }

      if (score >= 0.8) {
        duplicates.push({
          venue_a: { id: a.id, name: a.name, address: a.address || null, area: a.area || null },
          venue_b: { id: b.id, name: b.name, address: b.address || null, area: b.area || null },
          score: Number(score.toFixed(3)),
          evidence,
        })
      }
    }
  }

  duplicates.sort((x, y) => y.score - x.score || x.venue_a.name.localeCompare(y.venue_a.name))
  return { duplicates, skipped_distinct_branches: skippedDistinctBranches }
}

export function analyzeVenues({ events = [], venues = [], communitiesById = new Map() } = {}) {
  const activeEvents = events.filter((ev) => !ev.deleted_at)
  const linkedEvents = activeEvents.filter((ev) => ev.venue_id)
  const unlinkedEvents = activeEvents.filter((ev) => !ev.venue_id)

  const groupsMap = new Map()
  for (const ev of unlinkedEvents) {
    const rawName = String(ev.venue_name || '').trim()
    const isOnlineEmpty = !rawName && String(ev.attendance_mode || '').trim().toLowerCase() === 'online'
    const key = rawName
      ? rawName.toLowerCase().replace(/\s+/g, ' ')
      : (isOnlineEmpty ? '__empty_online__' : '__empty_missing__')
    let group = groupsMap.get(key)
    if (!group) {
      group = {
        venue_name: rawName,
        raw_variants: new Set(),
        address: String(ev.address || '').trim(),
        city: String(ev.city || '').trim(),
        communities: new Set(),
        attendance_modes: new Set(),
        event_ids: [],
        event_names: [],
      }
      groupsMap.set(key, group)
    }
    if (rawName) group.raw_variants.add(rawName)
    const addr = String(ev.address || '').trim()
    if (addr.length > group.address.length) group.address = addr
    const city = String(ev.city || '').trim()
    if (!group.city && city) group.city = city

    const communityName = (ev.community_id && communitiesById.get(ev.community_id)) || String(ev.organizer_name || '').trim()
    if (communityName) group.communities.add(communityName)
    if (ev.attendance_mode) group.attendance_modes.add(String(ev.attendance_mode).trim())

    group.event_ids.push(ev.id)
    if (group.event_names.length < 10) group.event_names.push(ev.name)
  }

  const classifications = []
  const counts = {
    exact_match: 0,
    possible_match: 0,
    new_venue: 0,
    generic_online_tba: 0,
    missing_venue_name: 0,
    unclear: 0,
  }

  for (const rawGroup of groupsMap.values()) {
    const normalizedGroup = {
      venue_name: rawGroup.venue_name,
      raw_variants: [...rawGroup.raw_variants],
      normalized_name: normalizeVenue(rawGroup.venue_name),
      address: rawGroup.address || null,
      normalized_address: normalizeAddress(rawGroup.address),
      city: rawGroup.city || null,
      communities: [...rawGroup.communities],
      attendance_modes: [...rawGroup.attendance_modes],
      event_count: rawGroup.event_ids.length,
      event_ids: rawGroup.event_ids,
      event_names: rawGroup.event_names,
    }

    const result = classifyUnlinkedGroup(normalizedGroup, venues)
    counts[result.classification] += 1
    classifications.push({
      ...normalizedGroup,
      classification: result.classification,
      score: result.score,
      candidate: result.candidate,
      evidence: result.evidence,
    })
  }

  classifications.sort((a, b) => b.event_count - a.event_count || b.score - a.score || a.venue_name.localeCompare(b.venue_name))

  const { duplicates, skipped_distinct_branches } = detectDuplicateVenues(venues)

  return {
    summary: {
      total_events: activeEvents.length,
      linked_events: linkedEvents.length,
      unlinked_events: unlinkedEvents.length,
      total_venues: venues.length,
      unlinked_groups: classifications.length,
      classifications: counts,
      duplicate_venue_pairs: duplicates.length,
      skipped_distinct_branches,
    },
    unlinked: classifications,
    duplicates,
  }
}

export function groupNearIdenticalNewGroups(groups = []) {
  const newGroups = groups.filter((g) => g.classification === 'new_venue')
  const otherGroups = groups.filter((g) => g.classification !== 'new_venue')
  const used = new Set()
  const merged = []

  for (let i = 0; i < newGroups.length; i += 1) {
    if (used.has(i)) continue
    const base = newGroups[i]
    const baseDistinct = distinctiveTokens(base.venue_name)
    const baseKey = baseDistinct.join(' ')
    const cluster = [base]
    used.add(i)

    for (let j = i + 1; j < newGroups.length; j += 1) {
      if (used.has(j)) continue
      const cand = newGroups[j]
      const candDistinct = distinctiveTokens(cand.venue_name)
      const candKey = candDistinct.join(' ')
      if (!baseKey || !candKey) continue
      if (hasAcronymConflict(base.venue_name, cand.venue_name)) continue

      const { containment } = tokenOverlapScore(baseDistinct, candDistinct)
      const sameDistExact = baseKey === candKey
      const sameDistPrefix = containment >= 1 && Math.min(baseDistinct.length, candDistinct.length) >= 2
      if (sameDistExact || sameDistPrefix) {
        cluster.push(cand)
        used.add(j)
      }
    }

    if (cluster.length === 1) {
      merged.push({ ...base, grouped_variants: [] })
      continue
    }

    // Prefer the name with an address (or highest event count, then longest descriptive name)
    const ordered = [...cluster].sort((a, b) => (
      Number(Boolean(b.address)) - Number(Boolean(a.address))
      || b.event_count - a.event_count
      || b.venue_name.length - a.venue_name.length
    ))
    const primary = ordered[0]
    const allVariants = [...new Set(cluster.flatMap((c) => c.raw_variants || [c.venue_name]))]
    const allEventIds = [...new Set(cluster.flatMap((c) => c.event_ids || []))]
    const allEventNames = [...new Set(cluster.flatMap((c) => c.event_names || []))].slice(0, 10)
    const longestAddress = cluster
      .map((c) => String(c.address || '').trim())
      .sort((a, b) => b.length - a.length)[0] || null

    merged.push({
      ...primary,
      address: longestAddress,
      raw_variants: allVariants,
      event_ids: allEventIds,
      event_names: allEventNames,
      event_count: allEventIds.length,
      grouped_variants: cluster.map((c) => c.venue_name),
      evidence: [
        ...primary.evidence,
        `grouped ${cluster.length} near-identical names (${allVariants.join(' / ')})`,
      ],
    })
  }

  return [...otherGroups, ...merged]
}

export async function runVenueAssistantAnalysis(supabase) {
  const [venuesRes, eventsRes, communitiesRes] = await Promise.all([
    supabase.from('venues').select('id,name,address,city,aliases,area').limit(5000),
    supabase
      .from('events')
      .select('id,name,venue_name,address,city,venue_id,community_id,organizer_name,attendance_mode,start_date')
      .is('deleted_at', null)
      .limit(5000),
    supabase.from('communities').select('id,name').limit(2000),
  ])

  if (venuesRes.error) throw venuesRes.error
  if (eventsRes.error) throw eventsRes.error
  if (communitiesRes.error) throw communitiesRes.error

  const communitiesById = new Map((communitiesRes.data || []).map((c) => [c.id, c.name]))
  return analyzeVenues({
    events: eventsRes.data || [],
    venues: venuesRes.data || [],
    communitiesById,
  })
}
