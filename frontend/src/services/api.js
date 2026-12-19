const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '')

async function request(path, options = {}) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers: {
      Accept: 'application/json',
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
  })

  const payload = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error(payload.error?.message || payload.message || `Request failed (${response.status})`)
  }
  return payload.data ?? payload
}

export const api = {
  getWeekendEvents: (start, end, signal) => request(
    `/events/weekends?start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}`,
    { signal },
  ),
  getEvent: (slug, signal) => request(`/events/${encodeURIComponent(slug)}`, { signal }),
  getCommunities: (signal) => request('/communities', { signal }),
  getCollaborations: (signal) => request('/collaborations', { signal }),
  getCommunity: (slug, signal) => request(`/communities/${encodeURIComponent(slug)}`, { signal }),
}
