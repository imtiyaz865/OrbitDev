const ORGANISER_API_BASE = '/api/organiser'

function notifyOrganiserExpired() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('orbit:organiser-session-expired'))
  }
}

async function organiserRequest(path, options = {}) {
  const response = await fetch(`${ORGANISER_API_BASE}${path}`, {
    ...options,
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
  })
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) {
    if (response.status === 401 && path !== '/login') {
      notifyOrganiserExpired()
    }
    const error = new Error(payload.error?.message || `Request failed (${response.status})`)
    error.status = response.status
    error.retryAfterSeconds = payload.error?.retry_after_seconds || null
    throw error
  }
  return payload
}

export const organiserApi = {
  login: ({ username, password }) => organiserRequest('/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  }),
  logout: () => organiserRequest('/logout', { method: 'POST' }),
  me: (signal) => organiserRequest('/me', { signal }),
  getDashboard: (signal) => organiserRequest('/dashboard', { signal }),
  getVenues: (query = {}, signal) => {
    const params = new URLSearchParams()
    const {
      sort = 'name',
      order = 'asc',
      search = '',
      capacity_min = '',
      capacity_max = '',
      venue_type = '',
      cost_type = '',
      page = 1,
      page_size = 20,
    } = query || {}
    if (sort) params.set('sort', sort)
    if (order) params.set('order', order)
    if (search) params.set('search', search)
    if (capacity_min !== '' && capacity_min != null) params.set('capacity_min', String(capacity_min))
    if (capacity_max !== '' && capacity_max != null) params.set('capacity_max', String(capacity_max))
    if (venue_type) params.set('venue_type', venue_type)
    if (cost_type) params.set('cost_type', cost_type)
    if (page != null) params.set('page', String(page))
    if (page_size != null) params.set('page_size', String(page_size))
    const qs = params.toString()
    return organiserRequest(`/venues${qs ? `?${qs}` : ''}`, { signal })
  },
  getEvents: (signal) => organiserRequest('/events', { signal }),
  getSponsors: ({ search = '', industry = '' } = {}, signal) => {
    const params = new URLSearchParams()
    if (search) params.set('search', search)
    if (industry) params.set('industry', industry)
    const qs = params.toString()
    return organiserRequest(`/sponsors${qs ? `?${qs}` : ''}`, { signal })
  },
}
