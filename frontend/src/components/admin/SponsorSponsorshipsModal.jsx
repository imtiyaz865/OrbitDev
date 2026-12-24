import { useEffect, useState } from 'react'
import { Calendar, LoaderCircle, Plus, Trash2, X } from 'lucide-react'
import { toast } from 'react-toastify'
import { adminApi } from '../../services/adminApi.js'

export function SponsorSponsorshipsModal({
  open,
  sponsor,
  communities = [],
  venues = [],
  events = [],
  onClose,
  onChanged,
}) {
  const [detail, setDetail] = useState(null)
  const [loading, setLoading] = useState(false)
  const [mode, setMode] = useState('existing') // 'existing' | 'legacy'
  const [eventId, setEventId] = useState('')
  const [eventName, setEventName] = useState('')
  const [eventDate, setEventDate] = useState('')
  const [venueId, setVenueId] = useState('')
  const [communityId, setCommunityId] = useState('')
  const [saving, setSaving] = useState(false)
  const [deletingId, setDeletingId] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open || !sponsor?.id) return undefined
    const controller = new AbortController()
    setLoading(true)
    setError('')
    adminApi.getSponsor(sponsor.id, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) setDetail(res?.data || res)
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.message || 'Could not load sponsorships.')
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [open, sponsor?.id])

  useEffect(() => {
    if (!open) return
    setMode('existing')
    setEventId('')
    setEventName('')
    setEventDate('')
    setVenueId('')
    setCommunityId('')
    setError('')
  }, [open, sponsor?.id])

  useEffect(() => {
    if (!open) return undefined
    const onKey = (e) => {
      if (e.key === 'Escape' && !saving) onClose?.()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, saving, onClose])

  if (!open || !sponsor) return null

  async function handleAdd(e) {
    e.preventDefault()
    if (mode === 'existing' && !eventId) {
      setError('Select an event.')
      return
    }
    if (mode === 'legacy' && !eventName.trim()) {
      setError('Enter the past event name.')
      return
    }

    setError('')
    setSaving(true)
    try {
      const payload = mode === 'existing'
        ? { event_id: eventId }
        : {
            event_id: null,
            event_name: eventName.trim(),
            event_date: eventDate || null,
            venue_id: venueId || null,
            community_id: communityId || null,
          }
      await adminApi.addSponsorship(sponsor.id, payload)
      toast.success('Sponsorship recorded.')
      setEventId('')
      setEventName('')
      setEventDate('')
      setVenueId('')
      setCommunityId('')
      const refreshed = await adminApi.getSponsor(sponsor.id)
      setDetail(refreshed?.data || refreshed)
      onChanged?.()
    } catch (err) {
      setError(err.message || 'Could not add sponsorship.')
    } finally {
      setSaving(false)
    }
  }

  async function handleDeleteSponsorship(item) {
    if (!window.confirm(`Remove sponsorship for "${item.event_name}"?`)) return
    setDeletingId(item.id)
    try {
      await adminApi.deleteSponsorship(item.id)
      toast.success('Sponsorship removed.')
      const refreshed = await adminApi.getSponsor(sponsor.id)
      setDetail(refreshed?.data || refreshed)
      onChanged?.()
    } catch (err) {
      toast.error(err.message || 'Could not remove sponsorship.')
    } finally {
      setDeletingId(null)
    }
  }

  const sponsorships = detail?.sponsorships || []

  return (
    <div
      className="event-preview-overlay"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !saving) onClose?.()
      }}
    >
      <section className="event-preview-modal venue-modal venue-details-modal" role="dialog" aria-modal="true" aria-labelledby="sponsorships-modal-title">
        <header className="venue-modal-header">
          <div className="venue-modal-header-copy">
            <span className="admin-eyebrow">SPONSORSHIPS</span>
            <h2 id="sponsorships-modal-title" className="venue-modal-title">
              {sponsor.name}
            </h2>
          </div>
          <button type="button" className="venue-modal-close" onClick={onClose} disabled={saving} aria-label="Close modal">
            <X size={16} />
          </button>
        </header>

        <div className="venue-modal-body venue-details-body">
          {error && <div className="admin-alert" role="alert">{error}</div>}

          <form className="sponsor-add-sponsorship-box" onSubmit={handleAdd}>
            <div className="admin-filter-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'existing'}
                className={`admin-filter-tab${mode === 'existing' ? ' is-active' : ''}`}
                onClick={() => setMode('existing')}
              >
                Existing event
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'legacy'}
                className={`admin-filter-tab${mode === 'legacy' ? ' is-active' : ''}`}
                onClick={() => setMode('legacy')}
              >
                Past / off-system event
              </button>
            </div>

            {mode === 'existing' ? (
              <label className="admin-field">
                <span>Event</span>
                <select disabled={saving} value={eventId} onChange={(e) => setEventId(e.target.value)}>
                  <option value="">Select an event…</option>
                  {events.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.name}{ev.start_date ? ` (${ev.start_date})` : ''}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <>
                <div className="venue-modal-grid">
                  <label className="admin-field">
                    <span>Event name <span className="required-mark">*</span></span>
                    <input
                      type="text"
                      disabled={saving}
                      value={eventName}
                      onChange={(e) => setEventName(e.target.value)}
                      placeholder="e.g. React Meetup #12"
                    />
                  </label>
                  <label className="admin-field">
                    <span>Event date</span>
                    <input
                      type="date"
                      disabled={saving}
                      value={eventDate}
                      onChange={(e) => setEventDate(e.target.value)}
                    />
                  </label>
                </div>
                <div className="venue-modal-grid">
                  <label className="admin-field">
                    <span>Venue <span className="admin-field-optional">(optional)</span></span>
                    <select disabled={saving} value={venueId} onChange={(e) => setVenueId(e.target.value)}>
                      <option value="">Not specified</option>
                      {venues.map((v) => (
                        <option key={v.id} value={v.id}>{v.name}</option>
                      ))}
                    </select>
                  </label>
                  <label className="admin-field">
                    <span>Community <span className="admin-field-optional">(optional)</span></span>
                    <select disabled={saving} value={communityId} onChange={(e) => setCommunityId(e.target.value)}>
                      <option value="">Not specified</option>
                      {communities.map((c) => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </select>
                  </label>
                </div>
              </>
            )}

            <div className="sponsor-add-sponsorship-actions">
              <button type="submit" className="admin-primary-button" disabled={saving}>
                {saving ? <LoaderCircle className="spin" size={14} /> : <Plus size={14} />}
                {saving ? 'Adding…' : 'Add sponsorship'}
              </button>
            </div>
          </form>

          <div className="venue-details-section">
            <span className="venue-details-label">
              Recorded sponsorships ({sponsorships.length})
            </span>
            {loading ? (
              <div className="venue-details-loading">
                <LoaderCircle className="spin" size={15} />
                <span>Loading sponsorships…</span>
              </div>
            ) : sponsorships.length === 0 ? (
              <p className="admin-muted" style={{ margin: 0 }}>No sponsorships recorded yet.</p>
            ) : (
              <ul className="venue-details-events-list">
                {sponsorships.map((item) => (
                  <li key={item.id} className="venue-details-event-row">
                    <div className="sponsor-sponsorship-info">
                      <strong>{item.event_name}</strong>
                      <small>
                        <Calendar size={11} /> {item.event_date || 'Date not recorded'}
                        {item.venue_name ? ` · ${item.venue_name}` : ''}
                        {item.community_name ? ` · ${item.community_name}` : ''}
                      </small>
                    </div>
                    <button
                      type="button"
                      className="admin-icon-button"
                      aria-label={`Remove ${item.event_name}`}
                      disabled={deletingId === item.id}
                      onClick={() => handleDeleteSponsorship(item)}
                    >
                      <Trash2 size={14} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <footer className="venue-modal-footer">
          <button type="button" className="admin-secondary-button" onClick={onClose} disabled={saving}>
            Done
          </button>
        </footer>
      </section>
    </div>
  )
}
