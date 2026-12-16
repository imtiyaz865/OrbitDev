/**
 * Automatic community matching for URL event imports and existing-event migration.
 *
 * Prioritizes high-precision signals (exact/compact organizer name, URL/social handle,
 * safe phrase containment, and well-known Hyderabad short aliases) before falling back
 * to multi-word fuzzy similarity. Single short brand tokens never use edit-distance
 * matching so distinct brands (e.g. "Codex" vs "Copex") cannot collide.
 */

const GENERIC_TOKENS = new Set([
  'the', 'a', 'an', 'and', 'of', 'in', 'at', 'on', 'by', 'for', 'with', 'from', 'to', 'x', 'vs',
  'hyderabad', 'hyd', 'hyderabadi', 'india', 'indian',
  'community', 'communities', 'user', 'group', 'groups', 'chapter', 'chapters',
  'club', 'hub', 'squad', 'team', 'network', 'org', 'official',
  'event', 'events', 'meetup', 'meetups', 'meet', 'conference', 'summit', 'workshop',
  'hackathon', 'edition', 'session', 'sessions', 'talk', 'talks', 'live',
  'tech', 'technology', 'developer', 'developers', 'builder', 'builders',
  'ai', 'data', 'student', 'students', 'careers', 'innovators', 'friends',
])

const SHARED_PLATFORMS = new Set([
  'lu.ma', 'luma.com', 'meetup.com', 'eventbrite.com', 'eventbrite.in',
  'linkedin.com', 'instagram.com', 'facebook.com', 'twitter.com', 'x.com',
  'whatsapp.com', 'chat.whatsapp.com', 'youtube.com', 'youtu.be',
  'docs.google.com', 'forms.gle', 'forms.cloud.microsoft', 'forms.zohopublic.com',
  'rsvp.withgoogle.com', 'withgoogle.com', 'goavo.ai', 'share.goavo.ai',
  'meraevents.com', 'hasgeek.com', 'allevents.in', 'tickets.tixly.in', 'tixly.in',
  'devsemble.com', 'nexoverse.in', 'techmilap.com', 'events.mlh.com', 'mlh.com',
  'github.com', 'notion.so', 'notion.site',
])

// Verified short codes / local abbreviations where initials differ from the full name.
const KNOWN_ALIASES = new Map([
  ['indian-data-club', ['idc']],
  ['hyderabad-python-user-group', ['hydpy']],
  ['google-developer-group-hyderabad', ['gdg hyderabad', 'gdg hyd']],
  ['mongodb-user-group-hyderabad', ['mug hyderabad', 'mug hyd']],
  ['null-hyderabad', ['null hyd']],
])

const TOKEN_SYNONYMS = new Map([
  ['groups', 'group'],
  ['developers', 'developer'],
  ['communities', 'community'],
  ['meetups', 'meetup'],
  ['events', 'event'],
  ['chapters', 'chapter'],
  ['builders', 'builder'],
  ['hyd', 'hyderabad'],
  ['hyderabadi', 'hyderabad'],
])

export function normalizeCommunityText(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[®™©]/g, ' ')
    .replace(/\.ai\b/g, ' ai')
    .replace(/\.dev\b/g, ' dev')
    .replace(/\.io\b/g, ' io')
    .replace(/&/g, ' and ')
    .replace(/['’`]/g, '')
    .replace(/\busergroup\b/g, 'user group')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((token) => TOKEN_SYNONYMS.get(token) || token)
    .join(' ')
}

function compactText(value) {
  return normalizeCommunityText(value).replace(/\s+/g, '')
}

function tokenize(value) {
  const norm = normalizeCommunityText(value)
  return norm ? norm.split(' ') : []
}

function distinctiveTokens(value) {
  return tokenize(value).filter((token) => !GENERIC_TOKENS.has(token))
}

function hasWholePhrase(haystackNorm, needleNorm) {
  if (!haystackNorm || !needleNorm) return false
  if (haystackNorm === needleNorm) return true
  return ` ${haystackNorm} `.includes(` ${needleNorm} `)
}

function extractUrlIdentity(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return null
  let url
  try {
    url = new URL(rawUrl.trim())
  } catch {
    return null
  }
  if (!['http:', 'https:'].includes(url.protocol)) return null
  const host = url.hostname.toLowerCase().replace(/^(?:www|m|mobile)\./, '')
  const segments = decodeURIComponent(url.pathname).toLowerCase().split('/').filter(Boolean)

  const handles = []
  if (host === 'linkedin.com' && ['company', 'in', 'groups', 'showcase'].includes(segments[0]) && segments[1]) {
    handles.push(`linkedin:${segments[1]}`)
  } else if ((host === 'instagram.com' || host === 'x.com' || host === 'twitter.com') && segments[0]) {
    handles.push(`social:${segments[0]}`)
  } else if (host === 'meetup.com' && segments[0] && segments[0] !== 'events') {
    handles.push(`meetup:${segments[0]}`)
  } else if ((host === 'lu.ma' || host === 'luma.com') && segments[0] && !['user', 'calendar'].includes(segments[0])) {
    handles.push(`luma:${segments[0]}`)
  } else if ((host === 'lu.ma' || host === 'luma.com') && segments[0] === 'user' && segments[1]) {
    handles.push(`luma-user:${segments[1]}`)
  } else if (host === 'chat.whatsapp.com' && segments[0]) {
    handles.push(`whatsapp:${segments[0]}`)
  }

  const parts = host.split('.')
  const registrableDomain = parts.length >= 2 ? parts.slice(-2).join('.') : host
  const isShared = SHARED_PLATFORMS.has(host) || SHARED_PLATFORMS.has(registrableDomain)

  return {
    normalizedUrl: `${host}${segments.length ? `/${segments.join('/')}` : ''}`,
    host,
    registrableDomain: isShared ? null : registrableDomain,
    handles,
  }
}

function matchUrls(candidateUrls, communityWebsite) {
  const target = extractUrlIdentity(communityWebsite)
  if (!target) return null
  for (const rawUrl of candidateUrls) {
    const source = extractUrlIdentity(rawUrl)
    if (!source) continue
    if (source.normalizedUrl === target.normalizedUrl || source.normalizedUrl.startsWith(`${target.normalizedUrl}/`)) {
      return { score: 0.99, reason: 'Matched community website URL' }
    }
    for (const handle of target.handles) {
      if (source.handles.includes(handle)) {
        return { score: 0.96, reason: `Matched social handle (${handle})` }
      }
    }
    if (target.registrableDomain && source.registrableDomain === target.registrableDomain) {
      return { score: 0.93, reason: `Matched domain (${target.registrableDomain})` }
    }
  }
  return null
}

function tokenDice(tokensA, tokensB) {
  if (!tokensA.length || !tokensB.length) return 0
  const setA = new Set(tokensA)
  const setB = new Set(tokensB)
  let shared = 0
  for (const token of setA) if (setB.has(token)) shared += 1
  return (2 * shared) / (setA.size + setB.size)
}

function buildCommunityProfile(community) {
  const name = String(community.name || '').trim()
  const norm = normalizeCommunityText(name)
  const compact = norm.replace(/\s+/g, '')
  const tokens = norm ? norm.split(' ') : []
  const coreTokens = tokens.filter((token) => !GENERIC_TOKENS.has(token))
  const corePhrase = coreTokens.join(' ')
  const slug = String(community.slug || '').trim().toLowerCase()
  const aliases = KNOWN_ALIASES.get(slug) || []
  return {
    community,
    name,
    norm,
    compact,
    tokens,
    coreTokens,
    corePhrase,
    aliases,
    mentionsHyderabad: tokens.includes('hyderabad'),
  }
}

function scoreProfile(candidate, profile) {
  const { name: commName, norm: commNorm, compact: commCompact, tokens: commTokens, coreTokens, corePhrase, aliases, mentionsHyderabad } = profile
  if (!commNorm) return null

  const orgRaw = String(candidate.organizer_name || '').trim()
  const titleRaw = String(candidate.name || '').trim()
  const descRaw = String(candidate.description || '').trim()

  const orgNorm = normalizeCommunityText(orgRaw)
  const orgCompact = compactText(orgRaw)
  const titleNorm = normalizeCommunityText(titleRaw)
  const titleCompact = compactText(titleRaw)
  const descNorm = normalizeCommunityText(descRaw)

  // 1. URL / social handle match
  const urlMatch = matchUrls(
    [candidate.organizer_website, candidate.source_url, candidate.registration_url],
    profile.community.website,
  )
  if (urlMatch) {
    return { ...urlMatch, profile }
  }

  // 2. Exact or compact match on organizer_name
  if (orgNorm && (orgNorm === commNorm || (orgCompact && orgCompact === commCompact))) {
    return { score: 1.0, reason: 'Exact organizer name match', profile }
  }

  // 3. Organizer contains full community name or community contains full multi-word organizer
  if (orgNorm) {
    if (hasWholePhrase(orgNorm, commNorm)) {
      return { score: 0.96, reason: 'Organizer name includes community name', profile }
    }
    const orgTokens = orgNorm.split(' ')
    if (orgTokens.length >= 2 && hasWholePhrase(commNorm, orgNorm)) {
      const orgDistinct = orgTokens.filter((token) => !GENERIC_TOKENS.has(token))
      if (orgDistinct.length >= 1) {
        return { score: 0.92, reason: 'Community name includes organizer name', profile }
      }
    }
  }

  // 4. Verified short alias / acronym in organizer_name (or title if organizer is missing/generic)
  for (const alias of aliases) {
    if (orgNorm && (hasWholePhrase(orgNorm, alias) || orgCompact === alias.replace(/\s+/g, ''))) {
      return { score: 0.94, reason: `Matched community alias (${alias})`, profile }
    }
    if (titleNorm && hasWholePhrase(titleNorm, alias)) {
      return { score: 0.87, reason: `Event title includes community alias (${alias})`, profile }
    }
  }

  // 5. Core-identity match on organizer_name (strips "hyderabad", "community", "events", etc.)
  //    Never fires if the community has no distinctive core tokens (e.g. "AI Community Hyderabad").
  if (orgNorm && coreTokens.length >= 1) {
    const orgCore = distinctiveTokens(orgRaw)
    const orgHasCorePhrase = hasWholePhrase(orgNorm, corePhrase)
    const contextHasHyderabad = hasWholePhrase(orgNorm, 'hyderabad')
      || hasWholePhrase(titleNorm, 'hyderabad')
      || String(candidate.organizer_website || candidate.source_url || '').toLowerCase().includes('hyderabad')

    if (orgHasCorePhrase) {
      // Multi-word distinctive core (e.g. "friends of figma", "apache kafka", "indian data", "global ai")
      if (coreTokens.length >= 2) {
        if (!mentionsHyderabad || contextHasHyderabad || coreTokens.every((t) => t.length >= 4) || orgCore.length === coreTokens.length) {
          return { score: 0.91, reason: 'Matched core community name in organizer', profile }
        }
      } else if (coreTokens.length === 1 && coreTokens[0].length >= 3) {
        // Single distinctive brand token (e.g. "n8n", "surrealdb", "paytm", "copado", "kramers")
        // Only match if orgCore is small/focused (not an unrelated org mentioning it in passing)
        if (orgCore.length <= 2 && (!mentionsHyderabad || contextHasHyderabad || orgNorm.includes('community') || orgNorm.includes('event') || orgNorm.includes('user group'))) {
          return { score: 0.88, reason: 'Matched brand name in organizer', profile }
        }
      }
    }

    // Multi-word fuzzy token overlap on organizer_name (only when >= 2 core tokens exist)
    if (coreTokens.length >= 2 && orgCore.length >= 2) {
      const coreDice = tokenDice(coreTokens, orgCore)
      const fullDice = tokenDice(commTokens, orgNorm.split(' '))
      if (coreDice >= 0.85 && fullDice >= 0.65) {
        return { score: 0.85, reason: 'Fuzzy organizer name match', profile }
      }
    }
  }

  // 6. Event title contains the full community name (e.g. "Women in AI by Creativee Community",
  //    "#3 Qwen Hyderabad x Kramer's Community", "Hyderabad PostgreSQL UserGroup Meetup")
  if (titleNorm) {
    if (hasWholePhrase(titleNorm, commNorm) || (commCompact.length >= 8 && titleCompact.includes(commCompact))) {
      return { score: 0.89, reason: 'Event title includes community name', profile }
    }
    if (coreTokens.length >= 2 && hasWholePhrase(titleNorm, corePhrase)) {
      const titleHasHyd = hasWholePhrase(titleNorm, 'hyderabad')
      if (!mentionsHyderabad || titleHasHyd) {
        return { score: 0.82, reason: 'Event title includes core community name', profile }
      }
    }
    // Single distinctive brand token in title only for 2-word "<Brand> Hyderabad" communities
    // (e.g. "AAIF Hyderabad #2: AAIF x CNCF" -> "CNCF Hyderabad"), never for 3+ word descriptive names.
    if (coreTokens.length === 1 && commTokens.length <= 2 && coreTokens[0].length >= 4 && hasWholePhrase(titleNorm, coreTokens[0]) && hasWholePhrase(titleNorm, 'hyderabad')) {
      return { score: 0.8, reason: 'Event title mentions community and Hyderabad', profile }
    }
  }

  // 7. Description fallback: only match full community name (never single words)
  if (descNorm && commTokens.length >= 2 && hasWholePhrase(descNorm, commNorm)) {
    return { score: 0.78, reason: 'Event description mentions community name', profile }
  }

  // Also check if event title or organizer is a direct prefix/substring match for longer community names
  // like "AWS Student Builder Group - MECS" -> "AWS Student Builder Group"
  if (orgNorm && commNorm.length >= 10 && orgNorm.startsWith(commNorm)) {
    return { score: 0.95, reason: 'Organizer starts with community name', profile }
  }
  if (!commName) return null
  return null
}

const MATCH_CONFIDENCE_THRESHOLD = 0.78

/**
 * Finds the single best matching community for an extracted or existing event.
 * Returns `{ community_id, community_name, confidence, match_reason }` or `null`.
 */
export function matchCommunity(candidate, communities = []) {
  if (!candidate || !Array.isArray(communities) || communities.length === 0) return null
  const matches = []
  for (const community of communities) {
    if (!community?.id || !community?.name) continue
    const profile = buildCommunityProfile(community)
    const scored = scoreProfile(candidate, profile)
    if (scored && scored.score >= MATCH_CONFIDENCE_THRESHOLD) {
      matches.push(scored)
    }
  }
  if (!matches.length) return null
  matches.sort((a, b) => b.score - a.score)
  const best = matches[0]
  return {
    community_id: best.profile.community.id,
    community_name: best.profile.community.name,
    confidence: Number(best.score.toFixed(2)),
    match_reason: best.reason,
  }
}
