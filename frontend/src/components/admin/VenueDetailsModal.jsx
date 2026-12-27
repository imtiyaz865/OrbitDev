import { useEffect } from 'react'
import { ExternalLink, LoaderCircle, MapPin, Pencil, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import {
  getCostTypeLabel,
  getVenueTypeLabel,
} from '../../config/venueOptions.js'

const AMENITY_LABELS = {
  projector: 'Projector',
  wifi: 'Wi-Fi',
  mic: 'Mic',
  parking: 'Parking',
}

function formatMobileEventDate(value) {
  if (!value) return '—'
  const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!match) return String(value)
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])))
  if (Number.isNaN(date.getTime())) return String(value)
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date)
}

export function VenueDetailsModal({
  open,
  venue,
  events = [],
  loadingEvents = false,
  onClose,
  onEdit,
}) {
  useEffect(() => {
    if (!open) return undefined
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    document.body.classList.add('venue-details-open')
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prevOverflow
      document.body.classList.remove('venue-details-open')
      window.removeEventListener('keydown', onKey)
    }
  }, [open, onClose])

  if (!open || !venue) return null

  const totalCount = Number(venue.event_count ?? events.length ?? 0)
  const upcomingCount = Number(venue.upcoming_count ?? 0)
  const pastCount = Math.max(0, totalCount - upcomingCount)

  const amenityLabels = Array.isArray(venue.amenities) && venue.amenities.length > 0
    ? venue.amenities.map((val) => AMENITY_LABELS[val] || val).join(', ')
    : ''
  const aliasesText = Array.isArray(venue.aliases) && venue.aliases.length > 0
    ? venue.aliases.join(', ')
    : ''

  const mobileRows = [
    venue.capacity != null ? { label: 'Capacity', value: `${venue.capacity} people` } : null,
    venue.venue_type ? { label: 'Type', value: getVenueTypeLabel(venue.venue_type) } : null,
    venue.cost_type ? { label: 'Cost', value: getCostTypeLabel(venue.cost_type) } : null,
    venue.area ? { label: 'Area', value: venue.area } : null,
    venue.city ? { label: 'City', value: venue.city } : null,
    amenityLabels ? { label: 'Amenities', value: amenityLabels } : null,
    aliasesText ? { label: 'Aliases', value: aliasesText } : null,
  ].filter(Boolean)

  return (
    <div
      className="event-preview-overlay venue-details-overlay"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose?.()
      }}
    >
      <section
        className="event-preview-modal venue-modal venue-details-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="venue-details-title"
      >
        <header className="venue-modal-header">
          <div className="venue-modal-header-copy">
            <span className="admin-eyebrow venue-desktop-only">VENUE DETAILS</span>
            <h2 id="venue-details-title" className="venue-modal-title">
              {venue.name}
            </h2>
          </div>
          <button
            type="button"
            className="venue-modal-close"
            onClick={onClose}
            aria-label="Close modal"
          >
            <X size={16} />
          </button>
        </header>

        <div className="venue-modal-body venue-details-body">
          <div className="venue-details-section venue-desktop-only">
            <span className="venue-details-label">Venue Information</span>
            <div className="venue-details-info-grid">
              <div className="venue-details-info-item">
                <small>Capacity</small>
                <span className={venue.capacity == null ? 'venue-not-specified' : undefined}>
                  {venue.capacity != null ? `${venue.capacity} people` : 'Not specified'}
                </span>
              </div>
              <div className="venue-details-info-item">
                <small>Venue type</small>
                <span className={!venue.venue_type ? 'venue-not-specified' : undefined}>
                  {getVenueTypeLabel(venue.venue_type)}
                </span>
              </div>
              <div className="venue-details-info-item">
                <small>Cost type</small>
                <span className={!venue.cost_type ? 'venue-not-specified' : undefined}>
                  {getCostTypeLabel(venue.cost_type)}
                </span>
              </div>
              <div className="venue-details-info-item">
                <small>City</small>
                <span>{venue.city || 'Hyderabad'}</span>
              </div>
              <div className="venue-details-info-item venue-details-info-full">
                <small>Address</small>
                <span className={!venue.address ? 'venue-not-specified' : undefined}>
                  {venue.address || 'Not specified'}
                </span>
              </div>
              {venue.maps_url && (
                <div className="venue-details-info-item venue-details-info-full">
                  <small>Maps Link</small>
                  <a
                    href={venue.maps_url}
                    target="_blank"
                    rel="noreferrer"
                    className="venue-details-maps-link"
                  >
                    <MapPin size={13} />
                    <span>Open in Maps</span>
                    <ExternalLink size={12} />
                  </a>
                </div>
              )}
            </div>
          </div>

          {venue.maps_url && (
            <div className="venue-details-section venue-mobile-only venue-mobile-address-block">
              <a
                href={venue.maps_url}
                target="_blank"
                rel="noreferrer"
                className="admin-secondary-button venue-mobile-maps-btn"
              >
                <MapPin size={15} />
                <span>Open in Maps</span>
                <ExternalLink size={13} />
              </a>
            </div>
          )}

          {mobileRows.length > 0 && (
            <div className="venue-details-section venue-mobile-only">
              <div className="venue-mobile-kv-list">
                {mobileRows.map((row) => (
                  <div key={row.label} className="venue-mobile-kv-row">
                    <span className="venue-mobile-kv-label">{row.label}</span>
                    <span className="venue-mobile-kv-value">{row.value}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="venue-details-section venue-desktop-only">
            <span className="venue-details-label">Event Summary</span>
            <div className="venue-details-stats">
              <div className="venue-details-stat">
                <strong>{totalCount}</strong>
                <small>Total events</small>
              </div>
              <div className="venue-details-stat">
                <strong>{upcomingCount}</strong>
                <small>Upcoming</small>
              </div>
              <div className="venue-details-stat">
                <strong>{pastCount}</strong>
                <small>Past</small>
              </div>
            </div>
          </div>

          <div className="venue-details-section">
            <span className="venue-details-label venue-desktop-only">Associated Events</span>
            <span className="venue-details-label venue-mobile-only">Events ({totalCount})</span>
            {loadingEvents ? (
              <div className="venue-details-loading">
                <LoaderCircle className="spin" size={15} />
                <span>Loading associated events…</span>
              </div>
            ) : events.length === 0 ? (
              <p className="admin-muted" style={{ margin: 0 }}>No events linked to this venue yet.</p>
            ) : (
              <ul className="venue-details-events-list">
                {events.map((ev) => (
                  <li key={ev.id} className="venue-details-event-row">
                    <span className="venue-details-event-title venue-mobile-only">{ev.name}</span>
                    <Link to={`/admin/events/${ev.id}/edit`} className="venue-details-event-title venue-desktop-only">
                      {ev.name}
                    </Link>
                    <div className="venue-details-event-meta">
                      <span className="venue-desktop-only">{ev.start_date || 'Date TBA'}</span>
                      <span className="venue-mobile-only">{formatMobileEventDate(ev.start_date)}</span>
                      {ev.status && (
                        <span className={`venue-status-pill is-${ev.status}`}>{ev.status}</span>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <footer className="venue-modal-footer venue-desktop-only">
          <button type="button" className="admin-secondary-button" onClick={onClose}>
            Close
          </button>
          <button
            type="button"
            className="admin-primary-button venue-desktop-only"
            onClick={() => {
              onClose?.()
              onEdit?.(venue)
            }}
          >
            <Pencil size={14} /> Edit venue
          </button>
        </footer>
      </section>
    </div>
  )
}
