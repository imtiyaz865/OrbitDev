export const VENUE_TYPE_OPTIONS = [
  { value: 'coworking', label: 'Coworking Space' },
  { value: 'tech_park', label: 'Tech Park / Hub' },
  { value: 'office', label: 'Corporate Office' },
  { value: 'auditorium', label: 'Auditorium' },
  { value: 'conference_hall', label: 'Conference Hall' },
  { value: 'university', label: 'University / College' },
  { value: 'cafe_lounge', label: 'Cafe / Lounge' },
  { value: 'hotel', label: 'Hotel / Convention' },
  { value: 'other', label: 'Other' },
]

export const COST_TYPE_OPTIONS = [
  { value: 'free', label: 'Free' },
  { value: 'paid', label: 'Paid' },
  { value: 'sponsored', label: 'Sponsored' },
]

export const CAPACITY_RANGE_OPTIONS = [
  { value: '', label: 'Any capacity', min: '', max: '' },
  { value: '0-50', label: 'Up to 50', min: '0', max: '50' },
  { value: '51-150', label: '51 – 150', min: '51', max: '150' },
  { value: '151-300', label: '151 – 300', min: '151', max: '300' },
  { value: '301+', label: '300+', min: '301', max: '' },
]

export function getVenueTypeLabel(value) {
  if (!value) return 'Not specified'
  return VENUE_TYPE_OPTIONS.find((item) => item.value === value)?.label || value
}

export function getCostTypeLabel(value) {
  if (!value) return 'Not specified'
  return COST_TYPE_OPTIONS.find((item) => item.value === value)?.label || value
}
