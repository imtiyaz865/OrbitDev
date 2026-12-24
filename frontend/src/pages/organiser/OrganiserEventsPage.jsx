import { useCallback, useEffect, useMemo, useState } from 'react'
import { CalendarDays, MapPin, RefreshCw, Search } from 'lucide-react'
import { organiserApi } from '../../services/organiserApi.js'

export function OrganiserEventsPage() {
  const [events, setEvents] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')

  const loadEvents = useCallback(async (signal) => {
    setLoading(true)
    try {
      const res = await organiserApi.getEvents(signal)
      if (!signal?.aborted) {
        setEvents(res?.data || [])
        setError('')
      }
    } catch (err) {
      if (!signal?.aborted) setError(err.message || 'Could not load upcoming events.')
    } finally {
      if (!signal?.aborted) setLoading(false)
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    loadEvents(controller.signal)
    return () => controller.abort()
  }, [loadEvents])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return events
    return events.filter((ev) => (
      ev.name.toLowerCase().includes(q)
      || (ev.community_name && ev.community_name.toLowerCase().includes(q))
      || (ev.venue_name && ev.venue_name.toLowerCase().includes(q))
    ))
  }, [events, search])

  return (
    <div className="admin-page">
      <div className="admin-page-heading">
        <div>
          <span className="admin-eyebrow">CLASH CHECK · READ-ONLY</span>
          <h1>Upcoming events ({filtered.length})</h1>
          <p>All published upcoming events across Hyderabad communities so you can avoid date clashes.</p>
        </div>
        <label className="admin-search">
          <Search size={16} />
          <input
            type="search"
            placeholder="Search event, community, or venue…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
      </div>

      {error && (
        <div className="admin-alert" role="alert">
          <span>{error}</span>
          <button type="button" className="admin-inline-retry" onClick={() => loadEvents()}>
            <RefreshCw size={13} /> Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="admin-skeleton-list" role="status" aria-label="Loading upcoming events">
          {Array.from({ length: 5 }).map((_, idx) => <div key={idx} className="admin-skeleton-row" />)}
        </div>
      ) : filtered.length === 0 ? (
        <p className="admin-muted">No upcoming published events match your search.</p>
      ) : (
        <div className="sponsor-list">
          {filtered.map((ev) => (
            <article key={ev.id} className="sponsor-card">
              <div className="sponsor-card-info">
                <div className="sponsor-card-title-row">
                  <strong>{ev.name}</strong>
                  {ev.community_name && <span className="venue-meta-chip">{ev.community_name}</span>}
                </div>
                <div className="venue-meta-row">
                  <span>
                    <CalendarDays size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                    {ev.start_date}{ev.start_time ? ` · ${ev.start_time.slice(0, 5)}` : ''}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className={!ev.venue_name ? 'venue-not-specified' : undefined}>
                    <MapPin size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                    {ev.venue_name || (ev.attendance_mode === 'online' ? 'Online' : 'Venue TBA')}
                  </span>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  )
}
