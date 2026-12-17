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
