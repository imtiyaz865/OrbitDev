const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const MONTHS_LONG = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

const KNOWN_AREAS = [
  'Financial District',
  'HITEC City',
  'Hitech City',
  'Gachibowli',
  'Madhapur',
  'Kondapur',
  'Nanakramguda',
  'Raidurg',
  'Jubilee Hills',
  'Banjara Hills',
  'Begumpet',
  'Secunderabad',
  'Ameerpet',
  'Kukatpally',
  'Somajiguda',
  'Manikonda',
  'Kokapet',
  'Miyapur',
  'Banjara Hills',
  'Panjagutta',
  'Abids',
  'Uppal',
  'LB Nagar',
]

export function formatDisplayDate(isoDate) {
  if (!isoDate || typeof isoDate !== 'string') return '—'
  const parts = isoDate.slice(0, 10).split('-').map(Number)
  if (parts.length !== 3 || parts.some(Number.isNaN)) return isoDate
  const [year, month, day] = parts
  const mLabel = MONTHS_SHORT[month - 1]
  if (!mLabel) return isoDate
  return `${day} ${mLabel} ${year}`
}

export function formatDateBlock(isoDate) {
  if (!isoDate || typeof isoDate !== 'string') return { day: '—', month: '' }
  const parts = isoDate.slice(0, 10).split('-').map(Number)
  if (parts.length !== 3 || parts.some(Number.isNaN)) return { day: '—', month: '' }
  const [, month, day] = parts
  return {
    day: String(day),
    month: MONTHS_SHORT[month - 1] || '',
  }
}

export function formatMonthHeading(yyyyMm) {
  if (!yyyyMm || typeof yyyyMm !== 'string') return 'Other'
  const [year, month] = yyyyMm.split('-').map(Number)
  const label = MONTHS_LONG[month - 1]
  return label && year ? `${label} ${year}` : yyyyMm
}

export function formatMonthShort(yyyyMm) {
  if (!yyyyMm || typeof yyyyMm !== 'string') return ''
  const [year, month] = yyyyMm.split('-').map(Number)
  const label = MONTHS_SHORT[month - 1]
  return label && year ? `${label} '${String(year).slice(-2)}` : yyyyMm
}

export function formatDisplayTime(timeStr) {
  if (!timeStr || typeof timeStr !== 'string') return ''
  const match = timeStr.trim().match(/^(\d{1,2}):(\d{2})/)
  if (!match) return ''
  let hours = Number(match[1])
  const minutes = match[2]
  if (Number.isNaN(hours) || hours < 0 || hours > 23) return ''
  const suffix = hours >= 12 ? 'PM' : 'AM'
  hours = hours % 12 || 12
  return `${hours}:${minutes} ${suffix}`
}

export function extractShortArea(address, city = '') {
  if (!address || typeof address !== 'string') return city?.trim() || '—'
  const lower = address.toLowerCase()
  for (const area of KNOWN_AREAS) {
    if (lower.includes(area.toLowerCase())) {
      return area === 'Hitech City' ? 'HITEC City' : area
    }
  }
  const segments = address
    .split(',')
    .map((s) => s.trim())
    .filter((s) => (
      s
      && !/^(hyderabad|telangana|india)$/i.test(s)
      && !/^\d{6}$/.test(s)
      && !/^telangana\s+\d{6}$/i.test(s)
    ))
  if (segments.length >= 2) return segments[segments.length - 1]
  if (segments.length === 1) return segments[0]
  return city?.trim() || '—'
}

export function getInitials(name) {
  const words = String(name || '').trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return 'OR'
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase()
  return `${words[0][0]}${words[1][0]}`.toUpperCase()
}
