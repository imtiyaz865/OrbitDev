import { useEffect, useMemo, useState } from 'react'
import { Check, Link2, LoaderCircle, Plus, Search, X } from 'lucide-react'

export function VenueMatchModal({
  open,
  group,
  venues = [],
  onClose,
  onLinkVenue,
  onCreateNew,
  onMarkTba,
}) {
  const [query, setQuery] = useState('')
  const [busyAction, setBusyAction] = useState('')
  const [selectedVenueId, setSelectedVenueId] = useState('')

  useEffect(() => {
    if (!open) return
    setQuery('')
    setBusyAction('')
    setSelectedVenueId('')
  }, [open, group])

  useEffect(() => {
    if (!open) return undefined
    const onKey = (e) => {
      if (e.key === 'Escape' && !busyAction) onClose?.()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, busyAction, onClose])

  const filteredVenues = useMemo(() => {
    const q = query.trim().toLowerCase()
    const suggestionId = group?.suggestion?.id
    const list = venues.filter((v) => {
      if (v.id === suggestionId && !q) return false
      if (!q) return true
      const hay = [
        v.name,
        v.address,
        v.city,
        ...(Array.isArray(v.aliases) ? v.aliases : []),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
      return hay.includes(q)
    })
    return list.slice(0, 30)
  }, [venues, query, group])

  if (!open || !group) return null

  async function handleLink(venueId) {
    setBusyAction(`link:${venueId}`)
    try {
      await onLinkVenue?.(venueId, group)
      onClose?.()
    } finally {
      setBusyAction('')
    }
  }

  async function handleTba() {
    setBusyAction('tba')
    try {
      await onMarkTba?.(group)
      onClose?.()
    } finally {
      setBusyAction('')
    }
  }

  return (
    <div
      className="event-preview-overlay"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busyAction) onClose?.()
      }}
    >
      <section
        className="event-preview-modal venue-modal venue-match-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="venue-match-title"
      >
        <header className="venue-modal-header">
          <div className="venue-modal-header-copy">
            <span className="admin-eyebrow venue-desktop-only">MATCH VENUE</span>
            <span className="venue-match-mobile-kicker venue-mobile-only">Match venue</span>
            <h2 id="venue-match-title" className="venue-modal-title">
              {group.venue_name}
            </h2>
          </div>
          <button
            type="button"
            className="venue-modal-close"
            onClick={onClose}
            disabled={Boolean(busyAction)}
            aria-label="Close modal"
          >
            <X size={16} />
          </button>
        </header>

        <div className="venue-modal-body venue-match-body">
          <div className="venue-match-source-box venue-desktop-only">
            {group.address && <p className="venue-match-addr">{group.address}</p>}
            <p className="venue-match-events">
              <strong>{group.count}</strong> {group.count === 1 ? 'event' : 'events'}:{' '}
              {group.event_names.slice(0, 4).join(', ')}
              {group.event_names.length > 4 ? ` (+${group.event_names.length - 4} more)` : ''}
            </p>
          </div>

          {group.event_names?.length > 0 && (
            <p className="venue-match-mobile-events venue-mobile-only">
              {group.event_names[0]}
              {group.event_names.length > 1 ? ` +${group.event_names.length - 1} more` : ''}
            </p>
          )}

          {group.suggestion && (
            <>
              <div className="venue-match-suggestion-box venue-desktop-only">
                <div className="venue-match-suggestion-info">
                  <span className="venue-details-label">Suggested Match</span>
                  <strong>{group.suggestion.name}</strong>
                  <small>{Math.round(group.suggestion.confidence * 100)}% confidence</small>
                </div>
                <button
                  type="button"
                  className="admin-primary-button"
                  disabled={Boolean(busyAction)}
                  onClick={() => handleLink(group.suggestion.id)}
                >
                  {busyAction === `link:${group.suggestion.id}` ? <LoaderCircle className="spin" size={14} /> : <Link2 size={14} />}
                  Link Venue
                </button>
              </div>

              <button
                type="button"
                className={`venue-match-mobile-suggestion venue-mobile-only${selectedVenueId === group.suggestion.id ? ' is-selected' : ''}`}
                disabled={Boolean(busyAction)}
                onClick={() => setSelectedVenueId(group.suggestion.id)}
              >
                <div className="venue-match-mobile-suggestion-copy">
                  <span className="venue-match-mobile-suggestion-label">
                    Suggested · {Math.round(group.suggestion.confidence * 100)}%
                  </span>
                  <strong>{group.suggestion.name}</strong>
                </div>
                {selectedVenueId === group.suggestion.id && <Check size={16} className="venue-match-check" />}
              </button>
            </>
          )}

          <div className="venue-match-search-section">
            <label className="admin-search venue-match-search">
              <Search size={15} />
              <input
                type="search"
                autoFocus
                placeholder="Search venues"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                disabled={Boolean(busyAction)}
              />
            </label>

            <div className="venue-match-results venue-desktop-only">
              {filteredVenues.length === 0 ? (
                <p className="admin-muted" style={{ margin: '10px 0', textAlign: 'center' }}>
                  No matching canonical venues found.
                </p>
              ) : (
                filteredVenues.map((v) => (
                  <div key={v.id} className="venue-match-result-row">
                    <div className="venue-match-result-info">
                      <strong>{v.name}</strong>
                      <small>{v.address || v.city || 'Hyderabad'}</small>
                    </div>
                    <button
                      type="button"
                      className="admin-secondary-button"
                      disabled={Boolean(busyAction)}
                      onClick={() => handleLink(v.id)}
                    >
                      {busyAction === `link:${v.id}` ? <LoaderCircle className="spin" size={13} /> : <Link2 size={13} />}
                      Link Venue
                    </button>
                  </div>
                ))
              )}
            </div>

            <div className="venue-match-mobile-results venue-mobile-only">
              {filteredVenues.length === 0 ? (
                <p className="admin-muted" style={{ margin: '12px 0', textAlign: 'center' }}>
                  No matching venues found.
                </p>
              ) : (
                filteredVenues.map((v) => {
                  const isSelected = selectedVenueId === v.id
                  return (
                    <button
                      key={v.id}
                      type="button"
                      className={`venue-match-mobile-row${isSelected ? ' is-selected' : ''}`}
                      disabled={Boolean(busyAction)}
                      onClick={() => setSelectedVenueId(v.id)}
                    >
                      <div className="venue-match-mobile-row-copy">
                        <strong>{v.name}</strong>
                        {(v.address || v.city) && <small>{v.address || v.city}</small>}
                      </div>
                      {isSelected && <Check size={16} className="venue-match-check" />}
                    </button>
                  )
                })
              )}
            </div>
          </div>
        </div>

        <footer className="venue-modal-footer venue-match-footer venue-desktop-only">
          <button
            type="button"
            className="admin-secondary-button"
            disabled={Boolean(busyAction)}
            onClick={handleTba}
          >
            {busyAction === 'tba' && <LoaderCircle className="spin" size={13} />}
            Mark as TBA
          </button>
          <button
            type="button"
            className="admin-primary-button"
            disabled={Boolean(busyAction)}
            onClick={() => {
              onClose?.()
              onCreateNew?.(group)
            }}
          >
            <Plus size={14} /> Create New Venue
          </button>
        </footer>

        <footer className="venue-match-mobile-footer venue-mobile-only">
          <button
            type="button"
            className="admin-primary-button venue-match-mobile-link-btn"
            disabled={!selectedVenueId || Boolean(busyAction)}
            onClick={() => handleLink(selectedVenueId)}
          >
            {busyAction === `link:${selectedVenueId}` && <LoaderCircle className="spin" size={14} />}
            Link venue
          </button>
          <div className="venue-match-mobile-footer-row">
            <button
              type="button"
              className="venue-match-mobile-text-btn"
              disabled={Boolean(busyAction)}
              onClick={handleTba}
            >
              Mark as TBA
            </button>
            <button
              type="button"
              className="venue-match-mobile-text-btn"
              disabled={Boolean(busyAction)}
              onClick={() => {
                onClose?.()
                onCreateNew?.(group)
              }}
            >
              Create new
            </button>
          </div>
        </footer>
      </section>
    </div>
  )
}
