import { useCallback, useEffect, useMemo, useState } from 'react'
import { ExternalLink, RefreshCw } from 'lucide-react'
import { Link, useOutletContext } from 'react-router-dom'
import { organiserApi } from '../../services/organiserApi.js'
import {
  formatDisplayDate,
  formatDisplayTime,
  formatMonthShort,
  getInitials,
} from '../../utils/organiserFormat.js'

export function OrganiserDashboardPage() {
  const { organiser } = useOutletContext()
  const [dashboard, setDashboard] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const loadDashboard = useCallback(async (signal) => {
    setLoading(true)
    try {
      const res = await organiserApi.getDashboard(signal)
      if (!signal?.aborted) {
        setDashboard(res?.data || null)
        setError('')
      }
    } catch (err) {
      if (!signal?.aborted) {
        setError(err.message || 'Could not load dashboard. If the server is waking up, please retry.')
      }
    } finally {
      if (!signal?.aborted) setLoading(false)
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    loadDashboard(controller.signal)
    return () => controller.abort()
  }, [loadDashboard])

  const summary = dashboard?.summary || {
    events_held: 0,
    events_this_year: 0,
    sponsors_count: 0,
    next_upcoming_event: null,
  }
  const perMonth = useMemo(() => dashboard?.events_per_month || [], [dashboard])
  const recentEvents = useMemo(() => dashboard?.recent_events || [], [dashboard])
  const pastSponsors = useMemo(() => dashboard?.past_sponsors || [], [dashboard])

  const maxMonthCount = useMemo(() => {
    let max = 0
    for (const item of perMonth) {
      if (item.count > max) max = item.count
    }
    return max || 1
  }, [perMonth])

  const nextEv = summary.next_upcoming_event

  return (
    <div>
      <header className="org-page-header">
        <div>
          <h1>Dashboard</h1>
          <p className="org-page-subtitle">
            Activity overview for {organiser.community_name || 'your community'}.
          </p>
        </div>
      </header>

      {error && (
        <div className="org-alert" role="alert">
          <span>{error}</span>
          <button type="button" className="org-btn" onClick={() => loadDashboard()}>
            <RefreshCw size={13} aria-hidden="true" /> Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="org-skeleton-stack" role="status" aria-label="Loading dashboard">
          <div className="org-skeleton" />
          <div className="org-skeleton" />
          <div className="org-skeleton" />
        </div>
      ) : (
        <>
          <section className="org-stats-grid" aria-label="Community statistics">
            <article className="org-stat-card">
              <span className="org-stat-label">Events held</span>
              <strong className="org-stat-value">{summary.events_held}</strong>
              <span className="org-stat-sub">Published past events</span>
            </article>
            <article className="org-stat-card">
              <span className="org-stat-label">Events this year</span>
              <strong className="org-stat-value">{summary.events_this_year}</strong>
              <span className="org-stat-sub">Held in current year</span>
            </article>
            <article className="org-stat-card">
              <span className="org-stat-label">Sponsors</span>
              <strong className="org-stat-value">{summary.sponsors_count}</strong>
              <span className="org-stat-sub">Partnered with your events</span>
            </article>
            <article className="org-stat-card">
              <span className="org-stat-label">Next upcoming event</span>
              {nextEv ? (
                <>
                  <strong className="org-stat-value-sm">{nextEv.name}</strong>
                  <span className="org-stat-sub">
                    {formatDisplayDate(nextEv.start_date)}
                    {nextEv.start_time ? ` · ${formatDisplayTime(nextEv.start_time)}` : ''}
                  </span>
                </>
              ) : (
                <>
                  <strong className="org-stat-value-sm">None scheduled</strong>
                  <span className="org-stat-sub">Check upcoming events for clashes</span>
                </>
              )}
            </article>
          </section>

          <section className="org-card org-bar-chart-card" aria-labelledby="org-monthly-heading">
            <div className="org-card-head">
              <h2 id="org-monthly-heading">Events per month</h2>
              <span>{perMonth.length} {perMonth.length === 1 ? 'month' : 'months'}</span>
            </div>
            {perMonth.length === 0 ? (
              <p className="org-empty">No past events recorded yet.</p>
            ) : (
              <div className="org-bar-chart" role="list" aria-label="Events per month">
                {perMonth.map((item) => {
                  const pct = Math.max(10, Math.round((item.count / maxMonthCount) * 100))
                  return (
                    <div key={item.month} className="org-bar-col" role="listitem">
                      <span className="org-bar-count">{item.count}</span>
                      <div className="org-bar-track" aria-hidden="true">
                        <div className="org-bar-fill" style={{ height: `${pct}%` }} />
                      </div>
                      <span className="org-bar-label">{formatMonthShort(item.month)}</span>
                    </div>
                  )
                })}
              </div>
            )}
          </section>

          <div className="org-two-col">
            <section className="org-card" aria-labelledby="org-recent-heading">
              <div className="org-card-head">
                <h2 id="org-recent-heading">Recent events</h2>
                <Link to="/organiser/events" className="org-link">Upcoming events</Link>
              </div>
              {recentEvents.length === 0 ? (
                <p className="org-empty">No past events recorded yet.</p>
              ) : (
                <div className="org-simple-list">
                  {recentEvents.map((ev) => (
                    <div key={ev.id} className="org-simple-row">
                      <div className="org-simple-main">
                        <strong title={ev.name}>{ev.name}</strong>
                        <span>{ev.venue_name || 'Venue TBA'}</span>
                      </div>
                      <span className="org-simple-date">{formatDisplayDate(ev.start_date)}</span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="org-card" aria-labelledby="org-sponsors-heading">
              <div className="org-card-head">
                <h2 id="org-sponsors-heading">Past sponsors</h2>
                <Link to="/organiser/sponsors" className="org-link">View all</Link>
              </div>
              {pastSponsors.length === 0 ? (
                <p className="org-empty">No past sponsors recorded yet.</p>
              ) : (
                <div className="org-simple-list">
                  {pastSponsors.slice(0, 6).map((sp) => (
                    <div key={sp.id} className="org-simple-row">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                        {sp.logo_path ? (
                          <img src={sp.logo_path} alt={`${sp.name} logo`} className="org-sponsor-logo" style={{ width: 32, height: 32 }} loading="lazy" />
                        ) : (
                          <span className="org-sponsor-initials" style={{ width: 32, height: 32, fontSize: 11 }} aria-hidden="true">
                            {getInitials(sp.name)}
                          </span>
                        )}
                        <div className="org-simple-main">
                          <strong>{sp.name}</strong>
                          <span>
                            {sp.events_sponsored} {sp.events_sponsored === 1 ? 'event' : 'events'}
                            {sp.industry ? ` · ${sp.industry}` : ''}
                          </span>
                        </div>
                      </div>
                      {sp.website && (
                        <a href={sp.website} target="_blank" rel="noreferrer" className="org-link" aria-label={`Visit ${sp.name}`}>
                          <ExternalLink size={13} />
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  )
}
