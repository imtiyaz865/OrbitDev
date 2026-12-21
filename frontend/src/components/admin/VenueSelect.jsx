import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, ExternalLink, MapPin, Plus, Search } from 'lucide-react'
import { Link } from 'react-router-dom'
import { VenueFormModal } from './VenueFormModal.jsx'

export function VenueSelect({
  venues = [],
  value = null,
  venueName = '',
  address = '',
  suggestions = [],
  loading = false,
  onSelectVenue,
  onCustomChange,
  onVenueCreated,
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [modalOpen, setModalOpen] = useState(false)
  const [customMode, setCustomMode] = useState(() => Boolean(!value && venueName))
  const containerRef = useRef(null)
  const searchRef = useRef(null)

  const selected = useMemo(
    () => venues.find((v) => v.id === value) || null,
    [venues, value],
  )

  useEffect(() => {
    if (value) setCustomMode(false)
  }, [value])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return venues
    return venues.filter((v) => (
      v.name?.toLowerCase().includes(q)
      || v.address?.toLowerCase().includes(q)
      || (v.aliases || []).some((a) => a.toLowerCase().includes(q))
    ))
  }, [venues, query])

  useEffect(() => {
    if (!open) return undefined
    requestAnimationFrame(() => searchRef.current?.focus())
    function handleOutside(e) {
      if (containerRef.current && !containerRef.current.contains(e.target)) setOpen(false)
    }
    function handleKey(e) {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', handleOutside)
    window.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      window.removeEventListener('keydown', handleKey)
    }
  }, [open])

  function chooseVenue(venue) {
    setOpen(false)
    setQuery('')
    setCustomMode(false)
    onSelectVenue?.(venue)
  }

  const topSuggestion = !value && suggestions?.length > 0 ? suggestions[0] : null

  return (
    <div className="community-select-wrap" ref={containerRef}>
      <div className="community-select-header">
        <span className="community-select-label">Venue</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button
            type="button"
            className="community-add-shortcut"
            onClick={() => {
              const next = !customMode
              setCustomMode(next)
              if (next) onSelectVenue?.(null)
            }}
          >
            {customMode ? 'Pick from saved venues' : 'Use a custom venue name'}
          </button>
          <button
            type="button"
            className="community-add-shortcut"
            onClick={() => {
              setOpen(false)
              setModalOpen(true)
            }}
          >
            <Plus size={13} /> Add new venue
          </button>
        </div>
      </div>

      {!customMode ? (
        <>
          <button
            type="button"
            className={`community-select-trigger${open ? ' is-open' : ''}`}
            aria-haspopup="listbox"
            aria-expanded={open}
            onClick={() => setOpen((c) => !c)}
          >
            <span className="community-select-value">
              {selected ? (
                <>
                  <MapPin size={15} aria-hidden="true" />
                  <span>{selected.name}</span>
                </>
              ) : (
                <span className="community-select-placeholder">
                  {loading ? 'Loading venues…' : 'To be announced'}
                </span>
              )}
            </span>
            <ChevronDown size={15} className="community-select-caret" aria-hidden="true" />
          </button>

          {open && (
            <div className="community-select-popover" role="listbox" aria-label="Select venue">
              <div className="community-select-search">
                <Search size={14} aria-hidden="true" />
                <input
                  ref={searchRef}
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search venues or aliases…"
                  aria-label="Search venues"
                />
              </div>

              <div className="community-select-options">
                <button
                  type="button"
                  role="option"
                  aria-selected={!value}
                  className={`community-select-option${!value ? ' is-selected' : ''}`}
                  onClick={() => chooseVenue(null)}
                >
                  <span>To be announced</span>
                  {!value && <Check size={14} />}
                </button>
                {filtered.map((v) => {
                  const isSelected = v.id === value
                  return (
                    <button
                      key={v.id}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      className={`community-select-option${isSelected ? ' is-selected' : ''}`}
                      onClick={() => chooseVenue(v)}
                    >
                      <span style={{ display: 'grid', textAlign: 'left' }}>
                        <span>{v.name}</span>
                        {v.address && <small style={{ opacity: 0.65 }}>{v.address}</small>}
                      </span>
                      {isSelected && <Check size={14} />}
                    </button>
                  )
                })}
                {filtered.length === 0 && (
                  <p style={{ padding: '10px 12px', margin: 0, fontSize: 13, opacity: 0.65 }}>
                    No matching venues.
                  </p>
                )}
              </div>
            </div>
          )}

          {selected && (
            <div className="venue-preview-line">
              <span>{selected.address || selected.city || 'No street address saved'}</span>
              <Link to={`/admin/venues?edit=${encodeURIComponent(selected.id)}`} className="venue-edit-link">
                Edit venue <ExternalLink size={12} />
              </Link>
            </div>
          )}

          {topSuggestion?.venue && (
            <div className="venue-suggestion-hint">
              <span>Did you mean <strong>{topSuggestion.venue.name}</strong>?</span>
              <button type="button" onClick={() => chooseVenue(topSuggestion.venue)}>
                Apply match
              </button>
            </div>
          )}
        </>
      ) : (
        <div style={{ display: 'grid', gap: 8 }}>
          <input
            type="text"
            value={venueName}
            onChange={(e) => onCustomChange?.('venue_name', e.target.value)}
            placeholder="Custom venue name (or leave empty for TBA)"
          />
          <input
            type="text"
            value={address}
            onChange={(e) => onCustomChange?.('address', e.target.value)}
            placeholder="Street address (optional)"
          />
        </div>
      )}

      <VenueFormModal
        open={modalOpen}
        initialValues={{ name: venueName || '', address: address || '', city: 'Hyderabad' }}
        onClose={() => setModalOpen(false)}
        onSaved={(created) => {
          onVenueCreated?.(created)
          chooseVenue(created)
        }}
      />
    </div>
  )
}
