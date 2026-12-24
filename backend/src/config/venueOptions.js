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

export const VENUE_TYPE_VALUES = VENUE_TYPE_OPTIONS.map((item) => item.value)

export const COST_TYPE_OPTIONS = [
  { value: 'free', label: 'Free' },
  { value: 'paid', label: 'Paid' },
  { value: 'sponsored', label: 'Sponsored' },
]

export const COST_TYPE_VALUES = COST_TYPE_OPTIONS.map((item) => item.value)
