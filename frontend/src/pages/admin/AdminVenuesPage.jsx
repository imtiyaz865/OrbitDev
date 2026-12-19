import { useEffect, useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, MapPin, Search } from 'lucide-react'
import { Link } from 'react-router-dom'
import { adminApi } from '../../services/adminApi.js'

export function AdminVenuesPage() {
  const [venues, setVenues] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [upcomingOnly, setUpcomingOnly] = useState(false)
  const [expandedVenue, setExpandedVenue] = useState(null)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    adminApi.getVenues(controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return
        setVenues(Array.isArray(res) ? res : res?.data || [])
        setError('')
      })
      .catch((err) => {
        if (controller.signal.aborted) return
        setError(err.message || 'Could not load venues.')
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return venues.filter((v) => {
      if (upcomingOnly && v.upcoming_count === 0) return false
      if (!q) return true
      if (v.venue_name.toLowerCase().includes(q)) return true
      if (v.city && v.city.toLowerCase().includes(q)) return true
      return v.events.some((ev) => ev.community_name?.toLowerCase().includes(q))
    })
  }, [venues, search, upcomingOnly])

  return (
    <div className="admin-page">
      <div className="admin-page-heading">
        <div>
          <span className="admin-eyebrow">DIRECTORY</span>
          <h1>Venues</h1>
          <p>Venues aggregated from published and draft events.</p>
        </div>
      </div>

      <div className="event-library-controls">
        <label className="admin-search">
          <Search size={16} />
          <input
            type="search"
            placeholder="Search by venue or community…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <label className="admin-checkbox-inline" style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <input
            type="checkbox"
            checked={upcomingOnly}
            onChange={(e) => setUpcomingOnly(e.target.checked)}
          />
          <span>Upcoming only</span>
        </label>
      </div>

      {error && <p className="admin-error">{error}</p>}

      {loading ? (
        <p className="admin-muted">Loading venues…</p>
      ) : filtered.length === 0 ? (
        <p className="admin-muted">No venues found.</p>
      ) : (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Venue</th>
                <th>Area / City</th>
                <th>Events</th>
                <th>Upcoming</th>
                <th>Last Event</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((v) => {
                const isOpen = expandedVenue === v.venue_name
                return (
                  <>
                    <tr
                      key={v.venue_name}
                      onClick={() => setExpandedVenue(isOpen ? null : v.venue_name)}
                      style={{ cursor: 'pointer' }}
                    >
                      <td>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                          {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                          {v.venue_name}
                        </span>
                      </td>
                      <td>{v.city || '—'}</td>
                      <td>{v.total_count}</td>
                      <td>{v.upcoming_count}</td>
                      <td>{v.last_event_date || '—'}</td>
                    </tr>
                    {isOpen && (
                      <tr key={`${v.venue_name}-details`}>
                        <td colSpan={5} style={{ background: 'rgba(255,255,255,0.02)', padding: '12px 16px' }}>
                          {v.address && (
                            <p style={{ margin: '0 0 10px', fontSize: 13, opacity: 0.8, display: 'flex', alignItems: 'center', gap: 6 }}>
                              <MapPin size={14} /> {v.address}
                            </p>
                          )}
                          <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'grid', gap: 6 }}>
                            {v.events.map((ev) => (
                              <li key={ev.id} style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 14px', fontSize: 13 }}>
                                <span style={{ opacity: 0.7, minWidth: 92 }}>{ev.start_date || 'TBD'}</span>
                                <Link to={`/admin/events/${ev.id}`} style={{ fontWeight: 600 }}>
                                  {ev.name}
                                </Link>
                                {ev.community_name && <span style={{ color: '#2DD4BF' }}>{ev.community_name}</span>}
                                <span style={{ opacity: 0.65 }}>{ev.registration_status}</span>
                              </li>
                            ))}
                          </ul>
                        </td>
                      </tr>
                    )}
                  </>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
