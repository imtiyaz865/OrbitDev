const NON_POSTER_PATH_RE = /(?:^|\/)(?:favicons?|apple-touch-icon|mstile|mask-icon|sprites?|spacers?|pixels?|tracking|1x1|blank|placeholders?|avatars?|profiles?|headshots?|badges?|emojis?)(?:[._/-]|$)/i
const LOGO_FILENAME_RE = /(?:^|\/)(?:site[-_]?logo|brand[-_]?logo|company[-_]?logo|org[-_]?logo|navbar[-_]?logo|header[-_]?logo|footer[-_]?logo|logo(?:[-_]?(?:dark|light|white|black|icon|mark|small|sm|header|nav))?|default[-_]?og|og[-_]?default|generic[-_]?og|hero[-_]?bg|website[-_]?hero)\.(?:png|jpe?g|webp|gif|avif)$/i
const VECTOR_OR_ICON_EXT_RE = /\.(?:svg|ico)(?:[?#]|$)/i

export function resolvePublicImageUrl(rawUrl, baseUrl) {
  if (typeof rawUrl !== 'string') return null
  const trimmed = rawUrl.trim()
  if (!trimmed || /^data:/i.test(trimmed)) return null
  try {
    const parsed = baseUrl ? new URL(trimmed, baseUrl) : new URL(trimmed)
    if (!['http:', 'https:'].includes(parsed.protocol)) return null
    if (parsed.username || parsed.password) return null
    return parsed.toString()
  } catch {
    return null
  }
}

export function isLikelyNonBannerImageUrl(url, { organizerLogoUrl = null } = {}) {
  if (typeof url !== 'string' || !url.trim()) return true
  const trimmed = url.trim()
  if (VECTOR_OR_ICON_EXT_RE.test(trimmed)) return true

  if (organizerLogoUrl) {
    const normCandidate = trimmed.split('#')[0]
    const normOrg = String(organizerLogoUrl).trim().split('#')[0]
    if (normCandidate === normOrg) return true
  }

  let pathname = trimmed
  try {
    const parsed = new URL(trimmed)
    pathname = parsed.pathname || ''
  } catch {
    return true
  }

  if (NON_POSTER_PATH_RE.test(pathname)) return true
  if (LOGO_FILENAME_RE.test(pathname)) return true
  return false
}

export function extractJsonLdImageUrls(imageValue) {
  if (!imageValue) return []
  const list = Array.isArray(imageValue) ? imageValue : [imageValue]
  const urls = []
  for (const item of list) {
    if (typeof item === 'string') {
      urls.push(item)
    } else if (item && typeof item === 'object') {
      if (typeof item.url === 'string') urls.push(item.url)
      else if (typeof item.contentUrl === 'string') urls.push(item.contentUrl)
    }
  }
  return urls
}

export function selectBestBannerUrl(candidates = [], { baseUrl, organizerLogoUrl = null } = {}) {
  const safeOrgLogo = resolvePublicImageUrl(organizerLogoUrl, baseUrl)
  const seen = new Set()

  for (const raw of candidates) {
    const resolved = resolvePublicImageUrl(raw, baseUrl)
    if (!resolved || seen.has(resolved)) continue
    seen.add(resolved)
    if (isLikelyNonBannerImageUrl(resolved, { organizerLogoUrl: safeOrgLogo })) continue
    return resolved
  }

  return null
}
