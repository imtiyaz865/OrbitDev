import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  Building2,
  Eye,
  EyeOff,
  ExternalLink,
  RefreshCw,
  SlidersHorizontal,
} from 'lucide-react'
import { useOutletContext } from 'react-router-dom'
import { organiserApi } from '../../services/organiserApi.js'

const VALID_WIDGETS = ['kpis', 'chart', 'recent', 'sponsors']
const DEFAULT_PREFS = {
  range: 'all',
  order: VALID_WIDGETS,
  hidden: [],
}

const WIDGET_LABELS = {
  kpis: 'Summary numbers',
  chart: 'Audience chart',
  recent: 'Recent events',
  sponsors: 'Past sponsors',
}

function loadPrefs(accountId) {
  if (!accountId || typeof window === 'undefined') return DEFAULT_PREFS
  try {
    const raw = window.localStorage.getItem(`organiser_dashboard_prefs:${accountId}`)
    if (!raw) return DEFAULT_PREFS
    const parsed = JSON.parse(raw)
    const order = Array.isArray(parsed.order)
      ? [...new Set([...parsed.order.filter((w) => VALID_WIDGETS.includes(w)), ...VALID_WIDGETS])]
      : DEFAULT_PREFS.order
    const hidden = Array.isArray(parsed.hidden)
      ? parsed.hidden.filter((w) => VALID_WIDGETS.includes(w))
      : []
    const range = ['all', '12m', '6m'].includes(parsed.range) ? parsed.range : 'all'
    return { range, order, hidden }
  } catch {
    return DEFAULT_PREFS
  }
}

export function OrganiserDashboardPage() {
  const { organiser } = useOutletContext()
  const [dashboard, setDashboard] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [customising, setCustomising] = useState(false)
  const [prefs, setPrefs] = useState(() => loadPrefs(organiser?.id))

  useEffect(() => {
    if (!organiser?.id) return
    try {
      window.localStorage.setItem(`organiser_dashboard_prefs:${organiser.id}`, JSON.stringify(prefs))
    } catch {
      // ignore storage quota errors
    }
  }, [organiser?.id, prefs])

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

  const filteredSeries = useMemo(() => {
    const all = dashboard?.events_series || []
    if (prefs.range === 'all') return all
    const months = prefs.range === '6m' ? 6 : 12
    const cutoff = new Date()
    cutoff.setMonth(cutoff.getMonth() - months)
    const cutoffStr = cutoff.toISOString().slice(0, 10)
    return all.filter((ev) => ev.start_date && ev.start_date >= cutoffStr)
  }, [dashboard, prefs.range])

  const recentEvents = useMemo(
    () => [...filteredSeries].sort((a, b) => String(b.start_date).localeCompare(String(a.start_date))).slice(0, 6),
    [filteredSeries],
  )

  const kpis = useMemo(() => {
    let totalAtt = 0
    let recordedAtt = 0
    let totalReg = 0
    let recordedReg = 0
    for (const ev of filteredSeries) {
      if (ev.actual_attendance != null) {
        totalAtt += ev.actual_attendance
        recordedAtt += 1
      }
      if (ev.registrations_count != null) {
        totalReg += ev.registrations_count
        recordedReg += 1
      }
    }
    return {
      eventsHeld: filteredSeries.length,
      totalAudience: recordedAtt > 0 ? totalAtt : null,
      averageAudience: recordedAtt > 0 ? Math.round(totalAtt / recordedAtt) : null,
      recordedAtt,
      totalRegistrations: recordedReg > 0 ? totalReg : null,
      recordedReg,
    }
  }, [filteredSeries])

  const maxAttendance = useMemo(() => {
    let max = 0
    for (const ev of filteredSeries) {
      if (ev.actual_attendance != null && ev.actual_attendance > max) {
        max = ev.actual_attendance
      }
    }
    return max || 1
  }, [filteredSeries])

  function moveWidget(widgetId, dir) {
    setPrefs((prev) => {
      const idx = prev.order.indexOf(widgetId)
      const nextIdx = idx + dir
      if (idx < 0 || nextIdx < 0 || nextIdx >= prev.order.length) return prev
      const nextOrder = [...prev.order]
      ;[nextOrder[idx], nextOrder[nextIdx]] = [nextOrder[nextIdx], nextOrder[idx]]
      return { ...prev, order: nextOrder }
    })
  }

  function toggleWidget(widgetId) {
    setPrefs((prev) => {
      const hidden = prev.hidden.includes(widgetId)
        ? prev.hidden.filter((w) => w !== widgetId)
        : [...prev.hidden, widgetId]
      return { ...prev, hidden }
    })
  }

  function renderWidget(widgetId) {
    if (prefs.hidden.includes(widgetId)) return null

    if (widgetId === 'kpis') {
      return (
        <section key="kpis" className="org-kpi-strip" aria-label="Event summary">
          <div className="org-kpi-cell">
            <span className="org-kpi-label">Events held</span>
            <strong className="org-kpi-value">{kpis.eventsHeld}</strong>
            <span className="org-kpi-note">Published past events</span>
          </div>
          <div className="org-kpi-cell">
            <span className="org-kpi-label">Total audience</span>
            <strong className={`org-kpi-value${kpis.totalAudience == null ? ' is-unrecorded' : ''}`}>
              {kpis.totalAudience != null ? kpis.totalAudience.toLocaleString() : 'Not recorded'}
            </strong>
            <span className="org-kpi-note">
              {kpis.totalRegistrations != null
                ? `Registrations (separate): ${kpis.totalRegistrations.toLocaleString()}`
                : 'Actual attendance recorded'}
            </span>
          </div>
          <div className="org-kpi-cell">
            <span className="org-kpi-label">Average audience</span>
            <strong className={`org-kpi-value${kpis.averageAudience == null ? ' is-unrecorded' : ''}`}>
              {kpis.averageAudience != null ? kpis.averageAudience.toLocaleString() : 'Not recorded'}
            </strong>
            <span className="org-kpi-note">
              based on {kpis.recordedAtt} of {kpis.eventsHeld} events
            </span>
          </div>
        </section>
      )
    }

    if (widgetId === 'chart') {
      return (
        <section key="chart" className="org-section" aria-labelledby="org-chart-heading">
          <div className="org-section-head">
            <h2 id="org-chart-heading">Audience over time</h2>
            <span>Actual attendance per event</span>
          </div>
          {filteredSeries.length === 0 ? (
            <p className="org-empty">No past events in this date range.</p>
          ) : (
            <div className="org-chart">
              {filteredSeries.map((ev) => {
                const pct = ev.actual_attendance != null
                  ? Math.max(3, Math.round((ev.actual_attendance / maxAttendance) * 100))
                  : 0
                return (
                  <div key={ev.id} className="org-chart-row">
                    <div className="org-chart-label">
                      <strong title={ev.name}>{ev.name}</strong>
                      <small>{ev.start_date}</small>
                    </div>
                    <div className="org-chart-track" aria-hidden="true">
                      {ev.actual_attendance != null && (
                        <div className="org-chart-fill" style={{ width: `${pct}%` }} />
                      )}
                    </div>
                    <div className="org-chart-num">
                      <span className={ev.actual_attendance == null ? 'org-muted' : undefined}>
                        {ev.actual_attendance != null ? ev.actual_attendance.toLocaleString() : 'Not recorded'}
                      </span>
                      {ev.registrations_count != null && (
                        <small>Reg: {ev.registrations_count.toLocaleString()}</small>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </section>
      )
    }

    if (widgetId === 'recent') {
      return (
        <section key="recent" className="org-section" aria-labelledby="org-recent-heading">
          <div className="org-section-head">
            <h2 id="org-recent-heading">Recent events</h2>
            <span>{recentEvents.length} shown</span>
          </div>
          {recentEvents.length === 0 ? (
            <p className="org-empty">No past events recorded yet.</p>
          ) : (
            <div className="org-list">
              {recentEvents.map((ev) => (
                <div key={ev.id} className="org-list-row">
                  <div className="org-list-main">
                    <strong>{ev.name}</strong>
                    <div className="org-list-meta">
                      <span>{ev.start_date}</span>
                      <span>·</span>
                      <span>{ev.venue_name || 'Venue TBA'}</span>
                    </div>
                  </div>
                  <div className="org-list-right">
                    <span className={ev.actual_attendance == null ? 'org-muted' : undefined}>
                      {ev.actual_attendance != null ? `${ev.actual_attendance.toLocaleString()} attended` : 'Not recorded'}
                    </span>
                    {ev.registrations_count != null && (
                      <small>Registrations: {ev.registrations_count.toLocaleString()}</small>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )
    }

    if (widgetId === 'sponsors') {
      const sponsors = dashboard?.past_sponsors || []
      return (
        <section key="sponsors" className="org-section" aria-labelledby="org-sponsors-heading">
          <div className="org-section-head">
            <h2 id="org-sponsors-heading">Past sponsors</h2>
            <span>{sponsors.length} total</span>
          </div>
          {sponsors.length === 0 ? (
            <p className="org-empty">No past sponsors recorded for {organiser.community_name || 'your community'} yet.</p>
          ) : (
            <div className="org-sponsor-grid">
              {sponsors.map((sp) => (
                <article key={sp.id} className="org-sponsor-item">
                  {sp.logo_path ? (
                    <img src={sp.logo_path} alt={`${sp.name} logo`} className="org-sponsor-logo" loading="lazy" />
                  ) : (
                    <div className="org-sponsor-logo-fallback" aria-hidden="true"><Building2 size={18} /></div>
                  )}
                  <div className="org-sponsor-body">
                    <div className="org-sponsor-head">
                      <strong>{sp.name}</strong>
                      {sp.website && (
                        <a href={sp.website} target="_blank" rel="noreferrer" className="org-link" aria-label={`Visit ${sp.name} website`}>
                          <ExternalLink size={12} />
                        </a>
                      )}
                    </div>
                    {sp.industry && <div className="org-sponsor-meta">{sp.industry}</div>}
                    <div className="org-sponsor-meta">
                      {sp.events_sponsored} {sp.events_sponsored === 1 ? 'event' : 'events'} with us
                      {sp.recent_event_name ? ` · ${sp.recent_event_name}` : ''}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )
    }

    return null
  }

  return (
    <div>
      <header className="org-page-header">
        <div>
          <span className="org-eyebrow">{organiser.community_name || 'COMMUNITY'} · READ-ONLY</span>
          <h1>Dashboard</h1>
          <p className="org-page-subtitle">Past events, recorded audience numbers, and sponsors.</p>
        </div>
        <div className="org-header-actions">
          <select
            className="org-select"
            aria-label="Date range"
            value={prefs.range}
            onChange={(e) => setPrefs((prev) => ({ ...prev, range: e.target.value }))}
          >
            <option value="all">All time</option>
            <option value="12m">Last 12 months</option>
            <option value="6m">Last 6 months</option>
          </select>
          <button
            type="button"
            className="org-btn"
            aria-expanded={customising}
            onClick={() => setCustomising((c) => !c)}
          >
            <SlidersHorizontal size={14} aria-hidden="true" />
            <span>Customise</span>
          </button>
        </div>
      </header>

      {customising && (
        <section className="org-customise-panel" aria-label="Customise dashboard widgets">
          <div className="org-customise-head">
            <span>Show, hide, or reorder sections. Saved on this device.</span>
            <button type="button" className="org-btn org-btn-ghost" onClick={() => setCustomising(false)}>Done</button>
          </div>
          <div className="org-customise-items">
            {prefs.order.map((widgetId, idx) => {
              const isHidden = prefs.hidden.includes(widgetId)
              return (
                <div key={widgetId} className="org-customise-row">
                  <span>{WIDGET_LABELS[widgetId]}</span>
                  <div className="org-header-actions">
                    <button
                      type="button"
                      className="org-icon-btn"
                      aria-label={`Move ${WIDGET_LABELS[widgetId]} up`}
                      disabled={idx === 0}
                      onClick={() => moveWidget(widgetId, -1)}
                    >
                      <ArrowUp size={14} />
                    </button>
                    <button
                      type="button"
                      className="org-icon-btn"
                      aria-label={`Move ${WIDGET_LABELS[widgetId]} down`}
                      disabled={idx === prefs.order.length - 1}
                      onClick={() => moveWidget(widgetId, 1)}
                    >
                      <ArrowDown size={14} />
                    </button>
                    <button
                      type="button"
                      className="org-btn"
                      onClick={() => toggleWidget(widgetId)}
                    >
                      {isHidden ? <Eye size={13} /> : <EyeOff size={13} />}
                      <span>{isHidden ? 'Show' : 'Hide'}</span>
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      )}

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
        <div className="org-sections-stack">
          {prefs.order.map((widgetId) => renderWidget(widgetId))}
        </div>
      )}
    </div>
  )
}
