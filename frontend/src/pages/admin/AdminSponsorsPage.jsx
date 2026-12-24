import { useCallback, useEffect, useState } from 'react'
import {
  Building2,
  CalendarPlus,
  ExternalLink,
  Filter,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { toast } from 'react-toastify'
import { SponsorFormModal } from '../../components/admin/SponsorFormModal.jsx'
import { SponsorImportModal } from '../../components/admin/SponsorImportModal.jsx'
import { SponsorSponsorshipsModal } from '../../components/admin/SponsorSponsorshipsModal.jsx'
import { adminApi } from '../../services/adminApi.js'

export function AdminSponsorsPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [sponsors, setSponsors] = useState([])
  const [facets, setFacets] = useState({ industries: [], communities: [] })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const initialSearch = searchParams.get('search') || ''
  const [searchInput, setSearchInput] = useState(initialSearch)
  const [search, setSearch] = useState(initialSearch)
  const [industry, setIndustry] = useState(() => searchParams.get('industry') || '')
  const [communityId, setCommunityId] = useState(() => searchParams.get('community_id') || '')

  const [formModal, setFormModal] = useState({ open: false, sponsor: null })
  const [importModalOpen, setImportModalOpen] = useState(false)
  const [sponsorshipSponsor, setSponsorshipSponsor] = useState(null)
  const [venues, setVenues] = useState([])
  const [events, setEvents] = useState([])

  useEffect(() => {
    const next = searchInput.trim()
    if (next === search) return undefined
    const timer = window.setTimeout(() => setSearch(next), 250)
    return () => window.clearTimeout(timer)
  }, [searchInput, search])

  useEffect(() => {
    const next = new URLSearchParams()
    if (search) next.set('search', search)
    if (industry) next.set('industry', industry)
    if (communityId) next.set('community_id', communityId)
    setSearchParams(next, { replace: true })
  }, [search, industry, communityId, setSearchParams])

  const loadSponsors = useCallback(async (signal) => {
    setLoading(true)
    try {
      const res = await adminApi.getSponsors({
        search,
        industry,
        community_id: communityId,
      }, signal)
      if (signal?.aborted) return
      setSponsors(Array.isArray(res) ? res : res?.data || [])
      setFacets(res?.facets || { industries: [], communities: [] })
      setError('')
    } catch (err) {
      if (signal?.aborted) return
      setError(err.message || 'Could not load sponsors.')
    } finally {
      if (!signal?.aborted) setLoading(false)
    }
  }, [search, industry, communityId])

  useEffect(() => {
    const controller = new AbortController()
    loadSponsors(controller.signal)
    return () => controller.abort()
  }, [loadSponsors])

  // Load venues and events lazily when managing sponsorships
  useEffect(() => {
    if (!sponsorshipSponsor) return undefined
    if (venues.length > 0 && events.length > 0) return undefined
    const controller = new AbortController()
    Promise.all([
      venues.length ? Promise.resolve(null) : adminApi.getVenues({ sort: 'name', order: 'asc' }, controller.signal),
      events.length ? Promise.resolve(null) : adminApi.getEvents({ status: 'published', sort: 'date', direction: 'desc', page_size: 100 }, controller.signal),
    ])
      .then(([vRes, eRes]) => {
        if (controller.signal.aborted) return
        if (vRes) setVenues(Array.isArray(vRes) ? vRes : vRes?.data || [])
        if (eRes) setEvents(eRes?.data?.events || eRes?.events || [])
      })
      .catch(() => {})
    return () => controller.abort()
  }, [sponsorshipSponsor, venues.length, events.length])

  async function handleDelete(sponsor) {
    if (!window.confirm(`Delete sponsor "${sponsor.name}" and all of its recorded sponsorships?`)) return
    try {
      await adminApi.deleteSponsor(sponsor.id)
      toast.success(`Deleted "${sponsor.name}".`)
      await loadSponsors()
    } catch (err) {
      toast.error(err.message || 'Could not delete sponsor.')
    }
  }

  function clearFilters() {
    setSearchInput('')
    setSearch('')
    setIndustry('')
    setCommunityId('')
  }

  const hasActiveFilters = Boolean(search || industry || communityId)

  return (
    <div className="admin-page admin-sponsors-page">
      <div className="admin-page-heading">
        <div>
          <span className="admin-eyebrow">PARTNERS</span>
          <h1>Sponsors</h1>
          <p>Sponsor directory, logos, and recorded past event sponsorships.</p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="admin-secondary-button"
            onClick={() => setImportModalOpen(true)}
          >
            Import from events
          </button>
          <button
            type="button"
            className="admin-primary-button"
            onClick={() => setFormModal({ open: true, sponsor: null })}
          >
            <Plus size={15} /> Add sponsor
          </button>
        </div>
      </div>

      <section className="venue-filter-bar" aria-label="Search and filter sponsors">
        <div className="venue-filter-row">
          <label className="admin-search">
            <Search size={16} />
            <input
              type="search"
              placeholder="Search sponsors by name…"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
          </label>
          <span className="venue-filter-label">
            <Filter size={14} /> Filters
          </span>
          <select
            className="venue-filter-select"
            aria-label="Filter by industry"
            value={industry}
            onChange={(e) => setIndustry(e.target.value)}
          >
            <option value="">All industries</option>
            {(facets.industries || []).map((ind) => (
              <option key={ind} value={ind}>{ind}</option>
            ))}
          </select>
          <select
            className="venue-filter-select"
            aria-label="Filter by community"
            value={communityId}
            onChange={(e) => setCommunityId(e.target.value)}
          >
            <option value="">All communities</option>
            {(facets.communities || []).map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
          {hasActiveFilters && (
            <button type="button" className="venue-clear-filters-btn" onClick={clearFilters}>
              <X size={13} /> Clear filters
            </button>
          )}
        </div>
      </section>

      {error && (
        <div className="admin-alert" role="alert">
          <span>{error}</span>
          <button type="button" className="admin-inline-retry" onClick={() => loadSponsors()}>Try again</button>
        </div>
      )}

      {loading ? (
        <div className="admin-skeleton-list" role="status" aria-label="Loading sponsors">
          {Array.from({ length: 5 }).map((_, idx) => <div key={idx} className="admin-skeleton-row" />)}
        </div>
      ) : sponsors.length === 0 ? (
        <div className="venue-empty-state">
          <p className="admin-muted">
            {hasActiveFilters ? 'No sponsors match the selected filters.' : 'No sponsors added yet.'}
          </p>
          {hasActiveFilters && (
            <button type="button" className="admin-secondary-button" onClick={clearFilters}>
              Clear filters
            </button>
          )}
        </div>
      ) : (
        <div className="sponsor-list">
          {sponsors.map((sp) => (
            <article key={sp.id} className="sponsor-card">
              <div className="sponsor-card-left">
                {sp.logo_path ? (
                  <img
                    src={sp.logo_path}
                    alt={`${sp.name} logo`}
                    className="sponsor-card-logo"
                    loading="lazy"
                  />
                ) : (
                  <div className="sponsor-card-logo-fallback" aria-hidden="true">
                    <Building2 size={18} />
                  </div>
                )}
                <div className="sponsor-card-info">
                  <div className="sponsor-card-title-row">
                    <strong>{sp.name}</strong>
                    {sp.industry && <span className="venue-meta-chip">{sp.industry}</span>}
                    {sp.website && (
                      <a
                        href={sp.website}
                        target="_blank"
                        rel="noreferrer"
                        className="sponsor-website-link"
                      >
                        Website <ExternalLink size={11} />
                      </a>
                    )}
                  </div>
                  <div className="venue-meta-row">
                    <span>
                      Recorded sponsorships: <strong>{sp.total_events_sponsored ?? 0}</strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className={!sp.recent_event_name ? 'venue-not-specified' : undefined}>
                      Recent event: {sp.recent_event_name
                        ? `${sp.recent_event_name}${sp.recent_event_date ? ` (${sp.recent_event_date})` : ''}`
                        : 'Not recorded'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className={!sp.recent_venue_name ? 'venue-not-specified' : undefined}>
                      Venue: {sp.recent_venue_name || 'Not recorded'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className={!sp.communities?.length ? 'venue-not-specified' : undefined}>
                      Communities: {sp.communities?.length
                        ? sp.communities.map((c) => c.name).join(', ')
                        : 'Not recorded'}
                    </span>
                  </div>
                </div>
              </div>
              <div className="sponsor-card-actions">
                <button
                  type="button"
                  className="admin-secondary-button"
                  onClick={() => setSponsorshipSponsor(sp)}
                >
                  <CalendarPlus size={14} /> Sponsorships
                </button>
                <button
                  type="button"
                  className="admin-icon-button"
                  aria-label={`Edit ${sp.name}`}
                  onClick={() => setFormModal({ open: true, sponsor: sp })}
                >
                  <Pencil size={14} />
                </button>
                <button
                  type="button"
                  className="admin-icon-button"
                  aria-label={`Delete ${sp.name}`}
                  onClick={() => handleDelete(sp)}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      <SponsorFormModal
        open={formModal.open}
        sponsor={formModal.sponsor}
        onClose={() => setFormModal({ open: false, sponsor: null })}
        onSaved={() => loadSponsors()}
      />

      <SponsorSponsorshipsModal
        open={Boolean(sponsorshipSponsor)}
        sponsor={sponsorshipSponsor}
        communities={facets.communities || []}
        venues={venues}
        events={events}
        onClose={() => setSponsorshipSponsor(null)}
        onChanged={() => loadSponsors()}
      />

      <SponsorImportModal
        open={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        onImported={() => loadSponsors()}
      />
    </div>
  )
}
