import { useCallback, useEffect, useState } from 'react'
import { Building2, ExternalLink, Filter, RefreshCw, Search, X } from 'lucide-react'
import { useOutletContext } from 'react-router-dom'
import { organiserApi } from '../../services/organiserApi.js'

export function OrganiserSponsorsPage() {
  const { organiser } = useOutletContext()
  const [sponsors, setSponsors] = useState([])
  const [industries, setIndustries] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [industry, setIndustry] = useState('')

  useEffect(() => {
    const next = searchInput.trim()
    if (next === search) return undefined
    const timer = window.setTimeout(() => setSearch(next), 250)
    return () => window.clearTimeout(timer)
  }, [searchInput, search])

  const loadSponsors = useCallback(async (signal) => {
    setLoading(true)
    try {
      const res = await organiserApi.getSponsors({ search, industry }, signal)
      if (!signal?.aborted) {
        setSponsors(res?.data || [])
        setIndustries(res?.facets?.industries || [])
        setError('')
      }
    } catch (err) {
      if (!signal?.aborted) setError(err.message || 'Could not load sponsors.')
    } finally {
      if (!signal?.aborted) setLoading(false)
    }
  }, [search, industry])

  useEffect(() => {
    const controller = new AbortController()
    loadSponsors(controller.signal)
    return () => controller.abort()
  }, [loadSponsors])

  const hasFilters = Boolean(search || industry)

  return (
    <div className="admin-page">
      <div className="admin-page-heading">
        <div>
          <span className="admin-eyebrow">{organiser.community_name || 'COMMUNITY'} · READ-ONLY</span>
          <h1>Past sponsors ({sponsors.length})</h1>
          <p>Sponsors recorded for {organiser.community_name || 'your community'}&apos;s past events.</p>
        </div>
      </div>

      <section className="venue-filter-bar" aria-label="Filter sponsors">
        <div className="venue-filter-row">
          <label className="admin-search">
            <Search size={16} />
            <input
              type="search"
              placeholder="Search sponsors…"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
          </label>
          <span className="venue-filter-label"><Filter size={14} /> Industry</span>
          <select
            className="venue-filter-select"
            aria-label="Filter by industry"
            value={industry}
            onChange={(e) => setIndustry(e.target.value)}
          >
            <option value="">All industries</option>
            {industries.map((ind) => (
              <option key={ind} value={ind}>{ind}</option>
            ))}
          </select>
          {hasFilters && (
            <button
              type="button"
              className="venue-clear-filters-btn"
              onClick={() => {
                setSearchInput('')
                setSearch('')
                setIndustry('')
              }}
            >
              <X size={13} /> Clear filters
            </button>
          )}
        </div>
      </section>

      {error && (
        <div className="admin-alert" role="alert">
          <span>{error}</span>
          <button type="button" className="admin-inline-retry" onClick={() => loadSponsors()}>
            <RefreshCw size={13} /> Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="admin-skeleton-list" role="status" aria-label="Loading sponsors">
          {Array.from({ length: 5 }).map((_, idx) => <div key={idx} className="admin-skeleton-row" />)}
        </div>
      ) : sponsors.length === 0 ? (
        <p className="admin-muted">
          {hasFilters ? 'No sponsors match these filters.' : 'No past sponsors recorded for your community yet.'}
        </p>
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
                    <span>Sponsored for your community: <strong>{sp.events_sponsored}</strong></span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Recent event: {sp.recent_event_name || 'Not recorded'}
                      {sp.recent_event_date ? ` (${sp.recent_event_date})` : ''}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className={!sp.recent_venue_name ? 'venue-not-specified' : undefined}>
                      Venue: {sp.recent_venue_name || 'Not recorded'}
                    </span>
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  )
}
