import { useCallback, useEffect, useMemo, useState } from 'react'
import { Clock, MapPin, RefreshCw, Search } from 'lucide-react'
import { organiserApi } from '../../services/organiserApi.js'
import {
  formatDateBlock,
  formatDisplayTime,
  formatMonthHeading,
} from '../../utils/organiserFormat.js'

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

  const groupedByMonth = useMemo(() => {
    const groups = new Map()
    for (const ev of filtered) {
      const monthKey = ev.start_date ? ev.start_date.slice(0, 7) : 'unscheduled'
      if (!groups.has(monthKey)) groups.set(monthKey, [])
      groups.get(monthKey).push(ev)
    }
    return [...groups.entries()].map(([monthKey, items]) => ({
      monthKey,
      label: formatMonthHeading(monthKey),
      items,
    }))
  }, [filtered])

  return (
    <div>
      <header className="org-page-header">
        <div>
          <h1>Upcoming events ({filtered.length})</h1>
          <p className="org-page-subtitle">
            Published upcoming events across Hyderabad communities to help avoid date clashes.
          </p>
        </div>
        <div className="org-header-actions">
          <label className="org-search-field">
            <Search size={15} aria-hidden="true" />
            <input
              type="search"
              aria-label="Search upcoming events"
              placeholder="Search event, community, or venue…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
        </div>
      </header>

      {error && (
        <div className="org-alert" role="alert">
          <span>{error}</span>
          <button type="button" className="org-btn" onClick={() => loadEvents()}>
            <RefreshCw size={13} aria-hidden="true" /> Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="org-skeleton-stack" role="status" aria-label="Loading upcoming events">
          <div className="org-skeleton" />
          <div className="org-skeleton" />
          <div className="org-skeleton" />
          <div className="org-skeleton" />
        </div>
      ) : groupedByMonth.length === 0 ? (
        <p className="org-empty">
          {search.trim() ? 'No upcoming events match your search.' : 'No upcoming published events scheduled.'}
        </p>
      ) : (
        <div className="org-month-groups">
          {groupedByMonth.map((group) => (
            <section key={group.monthKey} className="org-month-group" aria-labelledby={`month-${group.monthKey}`}>
              <h2 id={`month-${group.monthKey}`} className="org-month-heading">{group.label}</h2>
              <div className="org-event-rows">
                {group.items.map((ev) => {
                  const dateBlock = formatDateBlock(ev.start_date)
                  const timeLabel = formatDisplayTime(ev.start_time)
                  const venueLabel = ev.venue_name || (ev.attendance_mode === 'online' ? 'Online' : 'Venue TBA')
                  return (
                    <article
                      key={ev.id}
                      className={`org-event-row${ev.is_own_event ? ' is-own' : ''}`}
                    >
                      <div className="org-date-block" aria-label={ev.start_date}>
                        <strong>{dateBlock.day}</strong>
                        <span>{dateBlock.month}</span>
                      </div>
                      <div className="org-event-body">
                        <div className="org-event-title-row">
                          <strong>{ev.name}</strong>
                          {ev.community_name && (
                            <span className={`org-pill${ev.is_own_event ? ' org-pill-own' : ''}`}>
                              {ev.community_name}
                            </span>
                          )}
                          {ev.is_own_event && (
                            <span className="org-pill org-pill-own">Your event</span>
                          )}
                        </div>
                        <div className="org-event-meta">
                          {timeLabel && (
                            <span>
                              <Clock size={13} aria-hidden="true" />
                              {timeLabel}
                            </span>
                          )}
                          <span>
                            <MapPin size={13} aria-hidden="true" />
                            {venueLabel}
                          </span>
                        </div>
                      </div>
                    </article>
                  )
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
