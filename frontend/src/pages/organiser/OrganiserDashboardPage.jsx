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

const DEFAULT_PREFS = {
  range: 'all',
  order: ['kpis', 'chart', 'sponsors'],
  hidden: [],
}

function loadPrefs(accountId) {
  if (!accountId || typeof window === 'undefined') return DEFAULT_PREFS
  try {
    const raw = window.localStorage.getItem(`organiser_dashboard_prefs:${accountId}`)
    if (!raw) return DEFAULT_PREFS
    const parsed = JSON.parse(raw)
    const validWidgets = ['kpis', 'chart', 'sponsors']
    const order = Array.isArray(parsed.order)
      ? [...new Set([...parsed.order.filter((w) => validWidgets.includes(w)), ...validWidgets])]
      : DEFAULT_PREFS.order
    const hidden = Array.isArray(parsed.hidden)
      ? parsed.hidden.filter((w) => validWidgets.includes(w))
      : []
    const range = ['all', '12m', '6m'].includes(parsed.range) ? parsed.range : 'all'
    return { range, order, hidden }
  } catch {
    return DEFAULT_PREFS
  }
}

const WIDGET_LABELS = {
  kpis: 'Summary KPIs',
  chart: 'Audience over time',
  sponsors: 'Past sponsors',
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
      totalAttendance: recordedAtt > 0 ? totalAtt : null,
      averageAttendance: recordedAtt > 0 ? Math.round(totalAtt / recordedAtt) : null,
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
        <section key="kpis" className="organiser-kpi-grid" aria-label="Community summary">
          <article className="organiser-kpi-card">
            <span className="organiser-kpi-label">Events held</span>
            <strong className="organiser-kpi-value">{kpis.eventsHeld}</strong>
            <small className="organiser-kpi-sub">Published past events</small>
          </article>
          <article className="organiser-kpi-card">
            <span className="organiser-kpi-label">Total attendance</span>
            <strong className={`organiser-kpi-value${kpis.totalAttendance == null ? ' is-muted' : ''}`}>
              {kpis.totalAttendance != null ? kpis.totalAttendance.toLocaleString() : 'Not recorded'}
            </strong>
            <small className="organiser-kpi-sub">
              {kpis.recordedAtt > 0
                ? `Recorded for ${kpis.recordedAtt} of ${kpis.eventsHeld} events`
                : 'No attendance recorded yet'}
            </small>
          </article>
          <article className="organiser-kpi-card">
            <span className="organiser-kpi-label">Average attendance</span>
            <strong className={`organiser-kpi-value${kpis.averageAttendance == null ? ' is-muted' : ''}`}>
              {kpis.averageAttendance != null ? kpis.averageAttendance.toLocaleString() : 'Not recorded'}
            </strong>
            <small className="organiser-kpi-sub">
              {kpis.recordedAtt > 0
                ? `Based on ${kpis.recordedAtt} of ${kpis.eventsHeld} events`
                : 'Awaiting recorded attendance'}
            </small>
          </article>
          {kpis.totalRegistrations != null && (
            <article className="organiser-kpi-card">
              <span className="organiser-kpi-label">Total registrations</span>
              <strong className="organiser-kpi-value">{kpis.totalRegistrations.toLocaleString()}</strong>
              <small className="organiser-kpi-sub">
                Separate from attendance ({kpis.recordedReg} of {kpis.eventsHeld} events)
              </small>
            </article>
          )}
        </section>
      )
    }

    if (widgetId === 'chart') {
      return (
        <section key="chart" className="organiser-widget-card" aria-labelledby="chart-heading">
          <div className="organiser-widget-head">
            <div>
              <h2 id="chart-heading">Audience over time</h2>
              <p>Actual attendance per past event. Missing values are shown as "Not recorded".</p>
            </div>
          </div>
          {filteredSeries.length === 0 ? (
            <p className="admin-muted">No past events in this date range.</p>
          ) : (
            <div className="organiser-chart-list">
              {filteredSeries.map((ev) => {
                const pct = ev.actual_attendance != null
                  ? Math.max(4, Math.round((ev.actual_attendance / maxAttendance) * 100))
                  : 0
                return (
                  <div key={ev.id} className="organiser-chart-row">
                    <div className="organiser-chart-meta">
                      <strong title={ev.name}>{ev.name}</strong>
                      <small>{ev.start_date}{ev.venue_name ? ` · ${ev.venue_name}` : ''}</small>
                    </div>
                    <div className="organiser-chart-bar-wrap">
                      {ev.actual_attendance != null ? (
                        <div className="organiser-chart-bar" style={{ width: `${pct}%` }} />
                      ) : (
                        <span className="venue-not-specified">Not recorded</span>
                      )}
                    </div>
                    <div className="organiser-chart-val">
                      <span>
                        {ev.actual_attendance != null ? `${ev.actual_attendance} attended` : 'Not recorded'}
                      </span>
                      {ev.registrations_count != null && (
                        <small>Registrations: {ev.registrations_count}</small>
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

    if (widgetId === 'sponsors') {
      const sponsors = dashboard?.past_sponsors || []
      return (
        <section key="sponsors" className="organiser-widget-card" aria-labelledby="org-sponsors-heading">
          <div className="organiser-widget-head">
            <div>
              <h2 id="org-sponsors-heading">Past sponsors ({sponsors.length})</h2>
              <p>Sponsors from {organiser.community_name || 'your community'}&apos;s recorded past events.</p>
            </div>
          </div>
          {sponsors.length === 0 ? (
            <p className="admin-muted">No past sponsors recorded for your community yet.</p>
          ) : (
            <div className="sponsor-list">
              {sponsors.map((sp) => (
                <article key={sp.id} className="sponsor-card">
                  <div className="sponsor-card-left">
                    {sp.logo_path ? (
                      <img src={sp.logo_path} alt={`${sp.name} logo`} className="sponsor-card-logo" loading="lazy" />
                    ) : (
                      <div className="sponsor-card-logo-fallback" aria-hidden="true"><Building2 size={18} /></div>
                    )}
                    <div className="sponsor-card-info">
                      <div className="sponsor-card-title-row">
                        <strong>{sp.name}</strong>
                        {sp.industry && <span className="venue-meta-chip">{sp.industry}</span>}
                        {sp.website && (
                          <a href={sp.website} target="_blank" rel="noreferrer" className="sponsor-website-link">
                            Website <ExternalLink size={11} />
                          </a>
                        )}
                      </div>
                      <div className="venue-meta-row">
                        <span>Sponsored: <strong>{sp.events_sponsored}</strong></span>
                        <span aria-hidden="true">·</span>
                        <span>
                          Recent: {sp.recent_event_name || 'Not recorded'}
                          {sp.recent_event_date ? ` (${sp.recent_event_date})` : ''}
                        </span>
                        {sp.recent_venue_name && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>Venue: {sp.recent_venue_name}</span>
                          </>
                        )}
                      </div>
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
    <div className="admin-page">
      <div className="admin-page-heading">
        <div>
          <span className="admin-eyebrow">{organiser.community_name || 'COMMUNITY'}</span>
          <h1>Dashboard</h1>
          <p>Read-only overview of past events, recorded attendance, and community sponsors.</p>
        </div>
        <div className="organiser-header-controls">
          <select
            className="venue-filter-select"
            aria-label="Date range filter"
            value={prefs.range}
            onChange={(e) => setPrefs((prev) => ({ ...prev, range: e.target.value }))}
          >
            <option value="all">All time</option>
            <option value="12m">Last 12 months</option>
            <option value="6m">Last 6 months</option>
          </select>
          <button
            type="button"
            className="admin-secondary-button"
            onClick={() => setCustomising((c) => !c)}
          >
            <SlidersHorizontal size={14} /> Customise view
          </button>
        </div>
      </div>

      {customising && (
        <section className="organiser-customise-panel" aria-label="Customise dashboard widgets">
          <p className="admin-muted" style={{ margin: 0, fontSize: 12.5 }}>
            View preferences are saved on this device for your account.
          </p>
          <div className="organiser-customise-list">
            {prefs.order.map((widgetId, idx) => {
              const isHidden = prefs.hidden.includes(widgetId)
              return (
                <div key={widgetId} className="organiser-customise-item">
                  <span>{WIDGET_LABELS[widgetId]}</span>
                  <div className="organiser-customise-actions">
                    <button
                      type="button"
                      className="admin-icon-button"
                      aria-label={`Move ${WIDGET_LABELS[widgetId]} up`}
                      disabled={idx === 0}
                      onClick={() => moveWidget(widgetId, -1)}
                    >
                      <ArrowUp size={13} />
                    </button>
                    <button
                      type="button"
                      className="admin-icon-button"
                      aria-label={`Move ${WIDGET_LABELS[widgetId]} down`}
                      disabled={idx === prefs.order.length - 1}
                      onClick={() => moveWidget(widgetId, 1)}
                    >
                      <ArrowDown size={13} />
                    </button>
                    <button
                      type="button"
                      className="admin-secondary-button"
                      onClick={() => toggleWidget(widgetId)}
                    >
                      {isHidden ? <Eye size={13} /> : <EyeOff size={13} />}
                      {isHidden ? 'Show' : 'Hide'}
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      )}

      {error && (
        <div className="admin-alert" role="alert">
          <span>{error}</span>
          <button type="button" className="admin-inline-retry" onClick={() => loadDashboard()}>
            <RefreshCw size={13} /> Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="admin-skeleton-list" role="status" aria-label="Loading dashboard">
          {Array.from({ length: 4 }).map((_, idx) => <div key={idx} className="admin-skeleton-row" />)}
        </div>
      ) : (
        <div className="organiser-widgets-stack">
          {prefs.order.map((widgetId) => renderWidget(widgetId))}
        </div>
      )}
    </div>
  )
}
