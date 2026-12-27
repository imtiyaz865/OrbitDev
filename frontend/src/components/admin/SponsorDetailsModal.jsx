import { useEffect, useState } from 'react'
import { ExternalLink, X } from 'lucide-react'
import { format, parseISO } from 'date-fns'
import { adminApi } from '../../services/adminApi.js'

function formatEventDate(value) {
  if (!value) return ''
  try {
    return format(parseISO(value), 'd MMM yyyy')
  } catch {
    return value
  }
}

export function SponsorDetailsModal({ open, sponsor, onClose }) {
  const [detail, setDetail] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open || !sponsor?.id) return undefined
    const controller = new AbortController()
    setLoading(true)
    setError('')
    setDetail(null)
    adminApi.getSponsor(sponsor.id, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return
        setDetail(res?.data || res)
      })
      .catch((err) => {
        if (controller.signal.aborted) return
        setError(err.message || 'Could not load sponsor details.')
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [open, sponsor?.id])

  useEffect(() => {
    if (!open) return undefined
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    function onKeyDown(e) {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [open, onClose])

  if (!open || !sponsor) return null

  const active = detail || sponsor
  const initial = (active.name || '?').trim().charAt(0).toUpperCase()
  const communitiesList = Array.isArray(active.communities) && active.communities.length > 0
    ? active.communities.map((c) => c.name).filter(Boolean).join(', ')
    : ''
  const eventsCount = active.total_events_sponsored ?? 0
  const sponsorships = Array.isArray(detail?.sponsorships) ? detail.sponsorships : []

  return (
    <div
      className="event-preview-overlay sp-details-overlay"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <section
        className="event-preview-modal sp-details-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="sponsor-details-title"
      >
        <header className="sp-details-header">
          <div className="sp-details-title-wrap">
            {active.logo_path ? (
              <img src={active.logo_path} alt={`${active.name} logo`} className="sp-row-logo" />
            ) : (
              <span className="sp-row-logo sp-row-logo-initial" aria-hidden="true">{initial}</span>
            )}
            <h2 id="sponsor-details-title" className="sp-details-title">{active.name}</h2>
          </div>
          <button type="button" className="sp-details-close" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </header>

        <div className="sp-details-body">
          {active.website && (
            <a
              href={active.website}
              target="_blank"
              rel="noopener noreferrer"
              className="admin-secondary-button sp-details-website-btn"
            >
              <ExternalLink size={14} /> Open website
            </a>
          )}

          <div className="sp-details-kv-list">
            {active.industry && (
              <div className="sp-details-kv-row">
                <span className="sp-details-kv-label">Industry</span>
                <span className="sp-details-kv-value">{active.industry}</span>
              </div>
            )}
            <div className="sp-details-kv-row">
              <span className="sp-details-kv-label">Events sponsored</span>
              <span className="sp-details-kv-value vn-tabular">{eventsCount}</span>
            </div>
            {communitiesList && (
              <div className="sp-details-kv-row">
                <span className="sp-details-kv-label">Communities</span>
                <span className="sp-details-kv-value">{communitiesList}</span>
              </div>
            )}
          </div>

          <div className="sp-details-events-section">
            <h3 className="sp-details-section-title">Sponsored events</h3>
            {loading && <p className="sp-details-muted">Loading events…</p>}
            {error && <div className="admin-alert" role="alert"><span>{error}</span></div>}
            {!loading && !error && sponsorships.length === 0 && (
              <p className="sp-details-muted">No sponsored events recorded yet.</p>
            )}
            {!loading && !error && sponsorships.length > 0 && (
              <ul className="sp-details-events-list">
                {sponsorships.map((sp) => {
                  const meta = [
                    sp.event_date ? formatEventDate(sp.event_date) : '',
                    sp.venue_name || '',
                    sp.community_name || '',
                  ].filter(Boolean).join(' · ')
                  return (
                    <li key={sp.id} className="sp-details-event-item">
                      <strong>{sp.event_name || 'Untitled event'}</strong>
                      {meta && <span>{meta}</span>}
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        </div>
      </section>
    </div>
  )
}
