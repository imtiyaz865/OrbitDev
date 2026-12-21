const GENERIC_VENUES = new Set([
  '',
  'tba',
  'tbd',
  'to be announced',
  'to be announced soon',
  'to be decided',
  'to be confirmed',
  'not specified',
  'not announced',
  'online',
  'online only',
  'online event',
  'virtual',
  'remote',
  'zoom',
  'google meet',
  'n/a',
  'na',
  'none',
  'unknown',
  'null',
  'undefined',
  'hyderabad',
  'hyderabad telangana',
  'hyderabad telangana india',
  'hyderabad india',
  'hyd',
  'telangana',
  'telangana india',
  'india',
  'secunderabad',
  'hitech city',
  'hi tech city',
  'gachibowli',
  'madhapur',
  'kondapur',
  'banjara hills',
  'jubilee hills',
  'begumpet',
  'ameerpet',
  'kukatpally',
  'financial district',
  'nanakramguda',
  'manikonda',
])

const GENERIC_TOKENS = new Set([
  'hyderabad', 'hyd', 'secunderabad', 'telangana', 'tg', 'ts', 'india', 'in',
  'online', 'virtual', 'remote', 'hitech', 'hi', 'tech', 'city', 'gachibowli',
  'madhapur', 'kondapur', 'banjara', 'jubilee', 'hills', 'begumpet', 'ameerpet',
  'kukatpally', 'financial', 'district', 'nanakramguda', 'manikonda', 'tba', 'tbd', 'na',
])

export function isGenericVenue(value) {
  if (typeof value !== 'string') return true
  const raw = value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
  if (!raw) return true
  if (GENERIC_VENUES.has(raw)) return true
  if (/^\/(?:null|email|undefined|none)$/i.test(value.trim())) return true
  const tokens = raw.split(/\s+/).filter(Boolean)
  return tokens.length === 0 || tokens.every((t) => GENERIC_TOKENS.has(t))
}

export function formatVenue(event) {
  if (!event) return 'To be announced'
  const mode = event.attendance_mode?.trim().toLowerCase()
  if (mode === 'online') return 'Online'
  const venue = event.venue_name?.trim()
  if (venue && !isGenericVenue(venue)) return venue
  if (mode === 'mixed') return 'Online · Venue to be announced'
  return 'To be announced'
}

export function formatVenueFull(event) {
  if (!event) return 'To be announced'
  const mode = event.attendance_mode?.trim().toLowerCase()
  if (mode === 'online') return 'Online'
  const venue = event.venue_name?.trim()
  if (!venue || isGenericVenue(venue)) return 'To be announced'
  const parts = [venue, event.address?.trim(), event.city?.trim()].filter(Boolean)
  return parts.join(', ')
}
