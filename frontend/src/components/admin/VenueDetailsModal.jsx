import { useEffect } from 'react'
import { ExternalLink, LoaderCircle, MapPin, Pencil, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import {
  getAmenityLabel,
  getCostTypeLabel,
  getVenueTypeLabel,
} from '../../config/venueOptions.js'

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
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open || !venue) return null

  const totalCount = Number(venue.event_count ?? events.length ?? 0)
  const upcomingCount = Number(venue.upcoming_count ?? 0)
  const pastCount = Math.max(0, totalCount - upcomingCount)
  const amenitiesList = Array.isArray(venue.amenities) ? venue.amenities : []

  return (
    <div
      className="event-preview-overlay"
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
            <span className="admin-eyebrow">VENUE DETAILS</span>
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
          <div className="venue-details-section">
            <span className="venue-details-label">Venue Information</span>
            <div className="venue-details-info-grid">
              <div className="venue-details-info-item">
                <small>Area</small>
                <span className={!venue.area ? 'venue-not-specified' : undefined}>
                  {venue.area || 'Not specified'}
                </span>
              </div>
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
              <div className="venue-details-info-item venue-details-info-full">
                <small>Amenities</small>
                {amenitiesList.length > 0 ? (
                  <div className="venue-details-amenities">
                    {amenitiesList.map((item) => (
                      <span key={item} className="venue-meta-chip">{getAmenityLabel(item)}</span>
                    ))}
                  </div>
                ) : (
                  <span className="venue-not-specified">Not specified</span>
                )}
              </div>
              <div className="venue-details-info-item">
                <small>Address</small>
                <span className={!venue.address ? 'venue-not-specified' : undefined}>
                  {venue.address || 'Not specified'}
                </span>
              </div>
              <div className="venue-details-info-item">
                <small>City</small>
                <span>{venue.city || 'Hyderabad'}</span>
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

          <div className="venue-details-section">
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
            <span className="venue-details-label">Associated Events</span>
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
                    <Link to={`/admin/events/${ev.id}/edit`} className="venue-details-event-title">
                      {ev.name}
                    </Link>
                    <div className="venue-details-event-meta">
                      <span>{ev.start_date || 'Date TBA'}</span>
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

        <footer className="venue-modal-footer">
          <button type="button" className="admin-secondary-button" onClick={onClose}>
            Close
          </button>
          <button
            type="button"
            className="admin-primary-button"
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
