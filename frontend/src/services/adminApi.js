import { resolveApiBaseUrl } from '../config/csp.js'
import { getSupabaseClient } from './supabase.js'

const API_BASE_URL = resolveApiBaseUrl(import.meta.env.VITE_API_BASE_URL)

function notifySessionExpired() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('orbit:admin-session-expired'))
  }
}

async function request(path, options = {}) {
  const { data: { session } } = await getSupabaseClient().auth.getSession()
  if (!session?.access_token) {
    notifySessionExpired()
    throw new Error('Your session has ended. Sign in again.')
  }
  const { raw = false, ...fetchOptions } = options
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...fetchOptions,
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${session.access_token}`,
      ...(fetchOptions.body ? { 'Content-Type': 'application/json' } : {}),
      ...fetchOptions.headers,
    },
  })
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) {
    if (response.status === 401) notifySessionExpired()
    const error = new Error(payload.error?.message || `Request failed (${response.status})`)
    error.status = response.status
    error.code = payload.error?.code || null
    // A 409 duplicate_event response lists the existing events that match.
    error.duplicates = Array.isArray(payload.error?.duplicates) ? payload.error.duplicates : []
    throw error
  }
  return raw ? payload : (payload.data ?? payload)
}

async function download(path) {
  const { data: { session } } = await getSupabaseClient().auth.getSession()
  if (!session?.access_token) {
    notifySessionExpired()
    throw new Error('Your session has ended. Sign in again.')
  }
  const response = await fetch(`${API_BASE_URL}${path}`, {
    headers: { Authorization: `Bearer ${session.access_token}`, Accept: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet, application/json' },
  })
  if (!response.ok) {
    if (response.status === 401) notifySessionExpired()
    const payload = await response.json().catch(() => ({}))
    throw new Error(payload.error?.message || `Download failed (${response.status})`)
  }
  const disposition = response.headers.get('content-disposition') || ''
  const filename = disposition.match(/filename="([^"]+)"/i)?.[1] || 'the-orbit-events.xlsx'
  return { blob: await response.blob(), filename }
}

export const adminApi = {
  getDashboard: () => request('/admin/dashboard'),
  getUsage: () => request('/admin/usage'),
  getEvents: (query = {}, { signal } = {}) => {
    const params = new URLSearchParams(Object.entries(query).filter(([, value]) => value !== '' && value != null))
    return request(`/admin/events?${params}`, { signal })
  },
  getDeletedEvents: (query = {}, { signal } = {}) => {
    const params = new URLSearchParams(Object.entries(query).filter(([, value]) => value !== '' && value != null))
    return request(`/admin/events/deleted?${params}`, { signal })
  },
  getIntegrationSettings: () => request('/admin/settings/integrations'),
  rebuildSnapshot: () => request('/admin/snapshot/rebuild', { method: 'POST' }),
  getEvent: (id) => request(`/admin/events/${encodeURIComponent(id)}`),
  getEventChanges: (id) => request(`/admin/events/${encodeURIComponent(id)}/changes`),
  refreshEvent: (id) => request(`/admin/events/${encodeURIComponent(id)}/refresh`, { method: 'POST' }),
  importEvent: (url, { signal, updateExisting = false, allowDuplicate = false } = {}) => request('/admin/import', { method: 'POST', body: JSON.stringify({ url, update_existing: updateExisting, allow_duplicate: allowDuplicate }), signal }),
  checkDuplicates: (candidate) => request('/admin/events/check-duplicates', { method: 'POST', body: JSON.stringify(candidate) }),
  // allowDuplicate is sent only after the administrator confirms a flagged match is a different event.
  createEvent: (event, { allowDuplicate = false } = {}) => request('/admin/events', { method: 'POST', body: JSON.stringify(allowDuplicate ? { ...event, allow_duplicate: true } : event) }),
  updateEvent: (id, event) => request(`/admin/events/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(event) }),
  refetchEventBanner: (id, url) => request(`/admin/events/${encodeURIComponent(id)}/banner/refetch`, {
    method: 'POST',
    body: JSON.stringify(url ? { url } : {}),
  }),
  uploadEventBanner: async (id, file) => {
    const { data: { session } } = await getSupabaseClient().auth.getSession()
    if (!session?.access_token) {
      notifySessionExpired()
      throw new Error('Your session has ended. Sign in again.')
    }
    const response = await fetch(`${API_BASE_URL}/admin/events/${encodeURIComponent(id)}/banner/upload`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${session.access_token}`,
        'Content-Type': file?.type || 'application/octet-stream',
      },
      body: file,
    })
    const payload = await response.json().catch(() => ({}))
    if (!response.ok) {
      if (response.status === 401) notifySessionExpired()
      throw new Error(payload.error?.message || `Upload failed (${response.status})`)
    }
    return payload.data ?? payload
  },
  publishEvent: (id, { allowDuplicate = false } = {}) => request(`/admin/events/${encodeURIComponent(id)}/publish`, { method: 'POST', ...(allowDuplicate ? { body: JSON.stringify({ allow_duplicate: true }) } : {}) }),
  unpublishEvent: (id) => request(`/admin/events/${encodeURIComponent(id)}/unpublish`, { method: 'POST' }),
  deleteEvent: (id) => request(`/admin/events/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  restoreEvent: (id) => request(`/admin/events/${encodeURIComponent(id)}/restore`, { method: 'POST' }),
  permanentlyDeleteEvent: (id) => request(`/admin/events/${encodeURIComponent(id)}/permanent`, { method: 'DELETE' }),
  exportEvents: () => download('/admin/export/events.xlsx'),
  emailEventReport: () => request('/admin/reports/send', { method: 'POST' }),
  getCommunities: (query = {}, { signal } = {}) => {
    const params = new URLSearchParams(Object.entries(query).filter(([, value]) => value !== '' && value != null))
    return request(`/admin/communities?${params}`, { signal })
  },
  createCommunity: (community) => request('/admin/communities', { method: 'POST', body: JSON.stringify(community) }),
  updateCommunity: (id, community) => request(`/admin/communities/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(community) }),
  deleteCommunity: (id) => request(`/admin/communities/${encodeURIComponent(id)}`, { method: 'DELETE' }),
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
      incomplete = '',
      page,
      page_size,
    } = query || {}
    if (sort) params.set('sort', sort)
    if (order) params.set('order', order)
    if (search) params.set('search', search)
    if (capacity_min !== '' && capacity_min != null) params.set('capacity_min', String(capacity_min))
    if (capacity_max !== '' && capacity_max != null) params.set('capacity_max', String(capacity_max))
    if (venue_type) params.set('venue_type', venue_type)
    if (cost_type) params.set('cost_type', cost_type)
    if (incomplete === true || incomplete === 'true') params.set('incomplete', 'true')
    if (page != null && page !== '') params.set('page', String(page))
    if (page_size != null && page_size !== '') params.set('page_size', String(page_size))
    const qs = params.toString()
    return request(`/admin/venues${qs ? `?${qs}` : ''}`, { signal, raw: true })
  },
  getUnmatchedVenues: (signal) => request('/admin/venues/unmatched', { signal }),
  getVenueEvents: (id, signal) => request(`/admin/venues/${encodeURIComponent(id)}/events`, { signal }),
  createVenue: (payload) => request('/admin/venues', { method: 'POST', body: JSON.stringify(payload) }),
  updateVenue: (id, payload) => request(`/admin/venues/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteVenue: (id) => request(`/admin/venues/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  linkVenue: (id, payload) => request(`/admin/venues/${encodeURIComponent(id)}/link`, { method: 'POST', body: JSON.stringify(payload) }),
  mergeVenues: (payload) => request('/admin/venues/merge', { method: 'POST', body: JSON.stringify(payload) }),
  markVenuesTba: (eventIds) => request('/admin/venues/mark-tba', { method: 'POST', body: JSON.stringify({ event_ids: eventIds }) }),
  getCollaborations: (signal) => request('/admin/collaborations', { signal }),
  importDefaultCollaborations: () => request('/admin/collaborations/import-defaults', { method: 'POST' }),
  createCollaboration: (payload) => request('/admin/collaborations', { method: 'POST', body: JSON.stringify(payload) }),
  updateCollaboration: (id, payload) => request(`/admin/collaborations/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteCollaboration: (id) => request(`/admin/collaborations/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  uploadCollaborationImage: ({ dataUrl, nameHint }) => request('/admin/collaborations/image', {
    method: 'POST',
    body: JSON.stringify({ data_url: dataUrl, name_hint: nameHint }),
  }),
  uploadCommunityLogo: ({ dataUrl, nameHint }) => request('/admin/communities/logo', {
    method: 'POST',
    body: JSON.stringify({ data_url: dataUrl, name_hint: nameHint }),
  }),
  getSponsors: ({ search = '', industry = '', community_id = '' } = {}, signal) => {
    const params = new URLSearchParams()
    if (search) params.set('search', search)
    if (industry) params.set('industry', industry)
    if (community_id) params.set('community_id', community_id)
    const qs = params.toString()
    return request(`/admin/sponsors${qs ? `?${qs}` : ''}`, { signal })
  },
  getSponsorImportPreview: (signal) => request('/admin/sponsors/import-preview', { signal }),
  importSponsorsFromEvents: (groups) => request('/admin/sponsors/import', {
    method: 'POST',
    body: JSON.stringify({ groups }),
  }),
  getSponsor: (id, signal) => request(`/admin/sponsors/${encodeURIComponent(id)}`, { signal }),
  createSponsor: (payload) => request('/admin/sponsors', { method: 'POST', body: JSON.stringify(payload) }),
  updateSponsor: (id, payload) => request(`/admin/sponsors/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteSponsor: (id) => request(`/admin/sponsors/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  uploadSponsorLogo: ({ dataUrl, nameHint }) => request('/admin/sponsors/logo', {
    method: 'POST',
    body: JSON.stringify({ data_url: dataUrl, name_hint: nameHint }),
  }),
  addSponsorship: (sponsorId, payload) => request(`/admin/sponsors/${encodeURIComponent(sponsorId)}/sponsorships`, {
    method: 'POST',
    body: JSON.stringify(payload),
  }),
  deleteSponsorship: (sponsorshipId) => request(`/admin/sponsorships/${encodeURIComponent(sponsorshipId)}`, {
    method: 'DELETE',
  }),
  getOrganisers: (signal) => request('/admin/organisers', { signal }),
  createOrganiser: (payload) => request('/admin/organisers', { method: 'POST', body: JSON.stringify(payload) }),
  resetOrganiserPassword: (id, payload) => request(`/admin/organisers/${encodeURIComponent(id)}/reset-password`, {
    method: 'POST',
    ...(payload ? { body: JSON.stringify(payload) } : {}),
  }),
  setOrganiserStatus: (id, isActive) => request(`/admin/organisers/${encodeURIComponent(id)}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ is_active: isActive }),
  }),
  updateEventAttendance: (eventId, payload) => request(`/admin/events/${encodeURIComponent(eventId)}/attendance`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  }),
}
