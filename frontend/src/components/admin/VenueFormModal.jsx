import { useEffect, useId, useMemo, useState } from 'react'
import { LoaderCircle, Plus, X } from 'lucide-react'
import { toast } from 'react-toastify'
import {
  AMENITY_OPTIONS,
  COMMON_HYDERABAD_AREAS,
  COST_TYPE_OPTIONS,
  VENUE_TYPE_OPTIONS,
} from '../../config/venueOptions.js'
import { adminApi } from '../../services/adminApi.js'

const EMPTY_VENUE = {
  name: '',
  address: '',
  area: '',
  city: 'Hyderabad',
  capacity: '',
  venue_type: '',
  cost_type: '',
  amenities: [],
  maps_url: '',
  aliases: [],
}

export function VenueFormModal({
  open,
  venue = null,
  initialValues = null,
  knownAreas = [],
  onClose,
  onSaved,
}) {
  const isEdit = Boolean(venue?.id)
  const areaListId = useId()
  const [form, setForm] = useState(EMPTY_VENUE)
  const [aliasInput, setAliasInput] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const areaSuggestions = useMemo(() => {
    const seen = new Set()
    const merged = []
    for (const raw of [...knownAreas, ...COMMON_HYDERABAD_AREAS]) {
      const trimmed = String(raw || '').trim()
      if (!trimmed) continue
      const key = trimmed.toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      merged.push(trimmed)
    }
    return merged.sort((a, b) => a.localeCompare(b))
  }, [knownAreas])

  useEffect(() => {
    if (!open) return
    const seed = venue || initialValues || {}
    setForm({
      name: seed.name || '',
      address: seed.address || '',
      area: seed.area || '',
      city: seed.city || 'Hyderabad',
      capacity: seed.capacity !== null && seed.capacity !== undefined ? String(seed.capacity) : '',
      venue_type: seed.venue_type || '',
      cost_type: seed.cost_type || '',
      amenities: Array.isArray(seed.amenities) ? seed.amenities : [],
      maps_url: seed.maps_url || '',
      aliases: Array.isArray(seed.aliases) ? seed.aliases : [],
    })
    setAliasInput('')
    setError('')
    setSaving(false)
  }, [open, venue, initialValues])

  useEffect(() => {
    if (!open) return undefined
    const onKey = (e) => {
      if (e.key === 'Escape' && !saving) onClose?.()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, saving, onClose])

  if (!open) return null

  function toggleAmenity(value) {
    setForm((prev) => {
      const exists = prev.amenities.includes(value)
      return {
        ...prev,
        amenities: exists
          ? prev.amenities.filter((item) => item !== value)
          : [...prev.amenities, value],
      }
    })
  }

  function addAlias() {
    const trimmed = aliasInput.trim()
    if (!trimmed) return
    if (!form.aliases.some((a) => a.toLowerCase() === trimmed.toLowerCase())) {
      setForm((prev) => ({ ...prev, aliases: [...prev.aliases, trimmed] }))
    }
    setAliasInput('')
  }

  function removeAlias(idx) {
    setForm((prev) => ({ ...prev, aliases: prev.aliases.filter((_, i) => i !== idx) }))
  }

  async function handleSubmit(e) {
    e.preventDefault()
    e.stopPropagation()
    if (!form.name.trim()) {
      setError('Venue name is required.')
      return
    }
    let parsedCapacity = null
    if (form.capacity.trim() !== '') {
      const num = Number(form.capacity)
      if (!Number.isInteger(num) || num < 0) {
        setError('Capacity must be a whole non-negative number.')
        return
      }
      parsedCapacity = num
    }

    setError('')
    setSaving(true)
    try {
      const payload = {
        name: form.name.trim(),
        address: form.address.trim() || null,
        area: form.area.trim() || null,
        city: form.city.trim() || 'Hyderabad',
        capacity: parsedCapacity,
        venue_type: form.venue_type || null,
        cost_type: form.cost_type || null,
        amenities: form.amenities.length > 0 ? form.amenities : null,
        maps_url: form.maps_url.trim() || null,
        aliases: form.aliases,
      }
      const saved = isEdit
        ? await adminApi.updateVenue(venue.id, payload)
        : await adminApi.createVenue(payload)
      const data = saved?.data || saved
      toast.success(isEdit ? `Updated "${data.name}".` : `Added venue "${data.name}".`)
      onSaved?.(data)
      onClose?.()
    } catch (err) {
      setError(err.message || 'Could not save venue.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      className="event-preview-overlay"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !saving) onClose?.()
      }}
    >
      <section className="event-preview-modal venue-modal" role="dialog" aria-modal="true" aria-labelledby="venue-modal-title">
        <header className="venue-modal-header">
          <div className="venue-modal-header-copy">
            <span className="admin-eyebrow">VENUE</span>
            <h2 id="venue-modal-title" className="venue-modal-title">
              {isEdit ? 'Edit venue' : 'Add venue'}
            </h2>
          </div>
          <button
            type="button"
            className="venue-modal-close"
            onClick={onClose}
            disabled={saving}
            aria-label="Close modal"
          >
            <X size={16} />
          </button>
        </header>
        <form className="venue-modal-form" onSubmit={handleSubmit}>
          <div className="venue-modal-body">
            {error && <div className="admin-alert" role="alert">{error}</div>}
            <label className="admin-field">
              <span>Venue name <span className="required-mark">*</span></span>
              <input
                autoFocus
                type="text"
                required
                disabled={saving}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. T-Hub 2.0"
              />
            </label>
            <div className="venue-modal-grid">
              <label className="admin-field">
                <span>Area / Locality</span>
                <input
                  type="text"
                  list={areaListId}
                  disabled={saving}
                  value={form.area}
                  onChange={(e) => setForm({ ...form, area: e.target.value })}
                  placeholder="e.g. HITEC City"
                />
                <datalist id={areaListId}>
                  {areaSuggestions.map((areaName) => (
                    <option key={areaName} value={areaName} />
                  ))}
                </datalist>
              </label>
              <label className="admin-field">
                <span>Capacity</span>
                <input
                  type="number"
                  min={0}
                  step={1}
                  disabled={saving}
                  value={form.capacity}
                  onChange={(e) => setForm({ ...form, capacity: e.target.value })}
                  placeholder="Not specified"
                />
              </label>
            </div>
            <div className="venue-modal-grid">
              <label className="admin-field">
                <span>Venue type</span>
                <select
                  disabled={saving}
                  value={form.venue_type}
                  onChange={(e) => setForm({ ...form, venue_type: e.target.value })}
                >
                  <option value="">Not specified</option>
                  {VENUE_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </label>
              <label className="admin-field">
                <span>Cost type</span>
                <select
                  disabled={saving}
                  value={form.cost_type}
                  onChange={(e) => setForm({ ...form, cost_type: e.target.value })}
                >
                  <option value="">Not specified</option>
                  {COST_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </label>
            </div>
            <div className="admin-field">
              <span>Amenities</span>
              <div className="venue-amenity-pills">
                {AMENITY_OPTIONS.map((opt) => {
                  const selected = form.amenities.includes(opt.value)
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      disabled={saving}
                      aria-pressed={selected}
                      className={`venue-amenity-pill${selected ? ' is-selected' : ''}`}
                      onClick={() => toggleAmenity(opt.value)}
                    >
                      {opt.label}
                    </button>
                  )
                })}
              </div>
            </div>
            <label className="admin-field">
              <span>Address</span>
              <textarea
                rows={2}
                disabled={saving}
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                placeholder="Full street address"
              />
            </label>
            <div className="venue-modal-grid">
              <label className="admin-field">
                <span>City</span>
                <input
                  type="text"
                  disabled={saving}
                  value={form.city}
                  onChange={(e) => setForm({ ...form, city: e.target.value })}
                />
              </label>
              <label className="admin-field">
                <span>Maps link <span className="admin-field-optional">(optional)</span></span>
                <input
                  type="url"
                  className="venue-maps-input"
                  disabled={saving}
                  value={form.maps_url}
                  onChange={(e) => setForm({ ...form, maps_url: e.target.value })}
                  placeholder="https://maps.google.com/..."
                />
              </label>
            </div>
            <div className="admin-field">
              <span>Aliases <span className="admin-field-optional">(type and press Enter)</span></span>
              <div className="venue-alias-input-row">
                <input
                  type="text"
                  disabled={saving}
                  value={aliasInput}
                  onChange={(e) => setAliasInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      addAlias()
                    }
                  }}
                  placeholder="Add spelling variant or short name"
                />
                <button
                  type="button"
                  className="admin-secondary-button venue-alias-add-btn"
                  onClick={addAlias}
                  disabled={saving || !aliasInput.trim()}
                >
                  <Plus size={14} /> Add
                </button>
              </div>
              {form.aliases.length > 0 && (
                <div className="venue-alias-list">
                  {form.aliases.map((alias, idx) => (
                    <span key={`${alias}-${idx}`} className="venue-alias-chip">
                      <span className="venue-alias-chip-label">{alias}</span>
                      <button type="button" onClick={() => removeAlias(idx)} aria-label={`Remove alias ${alias}`}>
                        <X size={11} />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
          <footer className="venue-modal-footer">
            <button type="button" className="admin-secondary-button" onClick={onClose} disabled={saving}>
              Cancel
            </button>
            <button type="submit" className="admin-primary-button" disabled={saving || !form.name.trim()}>
              {saving && <LoaderCircle className="spin" size={15} />}
              {saving ? 'Saving…' : 'Save venue'}
            </button>
          </footer>
        </form>
      </section>
    </div>
  )
}
