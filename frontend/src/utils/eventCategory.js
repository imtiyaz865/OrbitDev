/**
 * Shared category helpers used by Homepage Event Categories and EventsPage filters.
 */
export function eventCategoryName(event) {
  return event?.event_type?.trim() || 'Tech event'
}

export function eventCategorySlug(category) {
  return String(category || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export function findMatchingCategory(param, categories) {
  const raw = String(param || '').trim().toLowerCase()
  const targetSlug = eventCategorySlug(param)
  if (!raw && !targetSlug) return null

  return (
    categories.find((cat) => {
      if (cat === 'All') return false
      return cat.toLowerCase() === raw || eventCategorySlug(cat) === targetSlug
    }) || null
  )
}

export const FIXED_CATEGORIES = [
  { name: 'Meetup', slug: 'meetup', accent: 'rgba(45, 212, 191, 0.55)' },
  { name: 'Workshop', slug: 'workshop', accent: 'rgba(56, 189, 248, 0.55)' },
  { name: 'Hackathon', slug: 'hackathon', accent: 'rgba(129, 140, 248, 0.55)' },
  { name: 'Conference', slug: 'conference', accent: 'rgba(167, 139, 250, 0.55)' },
  { name: 'Networking', slug: 'networking', accent: 'rgba(96, 165, 250, 0.55)' },
  { name: 'Tech talk', slug: 'tech-talk', accent: 'rgba(85, 214, 223, 0.55)' },
  { name: 'Buildathon', slug: 'buildathon', accent: 'rgba(52, 211, 153, 0.55)' },
  { name: 'Webinar', slug: 'webinar', accent: 'rgba(145, 233, 223, 0.55)' },
]

export const CATEGORY_IMAGES = {
  meetup: 'https://www.meetup.com/blog/wp-content/uploads/2021/12/career-event_meetup-tech-groups-edited.jpeg',
  workshop: 'https://nexsonit.com/assets/workshop-development-C2o6yBQW.jpg',
  hackathon: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcRLBh509AHCCCGfwVsGLci_9urce7_SVqAp5O85b2BI7-dSD_rS1qIRnmlH&s=10',
  conference: 'https://storage.googleapis.com/techsauce-prod/ugc/uploads/2025/5/1748592693_2-GTCTechConference.webp',
  networking: 'https://images.unsplash.com/photo-1675716921224-e087a0cca69a?q=80&w=1170&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=NHwxMjA3fDA%3D',
  'tech-talk': 'https://img.magnific.com/premium-photo/tech-conference-stage-visionary-female-speaker-talks-about-product_1313853-217294.jpg?semt=ais_hybrid&w=740&q=80',
  buildathon: 'https://thebuildathon.com/wp-content/uploads/2026/07/Buildathon-Community2.png',
  Founders: 'https://echai.ventures/rails/active_storage/representations/proxy/eyJfcmFpbHMiOnsiZGF0YSI6ODgzMDYsInB1ciI6ImJsb2JfaWQifX0=--9ed9807c07fd85edc47a3feaebf3552ed4f2d647/eyJfcmFpbHMiOnsiZGF0YSI6eyJmb3JtYXQiOiJ3ZWJwIiwicmVzaXplX3RvX2xpbWl0IjpbMTYwMCwxMjAwXX0sInB1ciI6InZhcmlhdGlvbiJ9fQ==--c7e2203334caec9a3be289fdb167d807f1b3f9e3/WhatsApp%20Image%202026-08-30%20at%204.17.23%20PM.jpeg',
}

export function categoryImageUrl(slug) {
  const raw = CATEGORY_IMAGES[slug] || CATEGORY_IMAGES[slug === 'webinar' ? 'Founders' : slug] || ''
  if (!raw || raw === 'PASTE_URL_HERE') return ''
  return raw
}
