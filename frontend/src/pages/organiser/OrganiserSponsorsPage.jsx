import { useCallback, useEffect, useState } from 'react'
import { ExternalLink, RefreshCw, Search, X } from 'lucide-react'
import { useOutletContext } from 'react-router-dom'
import { organiserApi } from '../../services/organiserApi.js'
import { formatDisplayDate, getInitials } from '../../utils/organiserFormat.js'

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
    <div>
      <header className="org-page-header">
        <div>
          <h1>Past sponsors ({sponsors.length})</h1>
          <p className="org-page-subtitle">
            Sponsors from {organiser.community_name || 'your community'}&apos;s past events.
          </p>
        </div>
      </header>

      <div className="org-toolbar" role="search" aria-label="Search and filter sponsors">
        <label className="org-search-field">
          <Search size={15} aria-hidden="true" />
          <input
            type="search"
            aria-label="Search sponsors"
            placeholder="Search sponsors…"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
        </label>
        <select
          className="org-select"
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
            className="org-btn"
            onClick={() => {
              setSearchInput('')
              setSearch('')
              setIndustry('')
            }}
          >
            <X size={13} aria-hidden="true" /> Clear
          </button>
        )}
      </div>

      {error && (
        <div className="org-alert" role="alert">
          <span>{error}</span>
          <button type="button" className="org-btn" onClick={() => loadSponsors()}>
            <RefreshCw size={13} aria-hidden="true" /> Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="org-skeleton-stack" role="status" aria-label="Loading sponsors">
          <div className="org-skeleton" />
          <div className="org-skeleton" />
          <div className="org-skeleton" />
        </div>
      ) : sponsors.length === 0 ? (
        <p className="org-empty">
          {hasFilters ? 'No sponsors match these filters.' : 'No past sponsors recorded for your community yet.'}
        </p>
      ) : (
        <div className="org-sponsor-grid">
          {sponsors.map((sp) => (
            <article key={sp.id} className="org-sponsor-card">
              {sp.logo_path ? (
                <img src={sp.logo_path} alt={`${sp.name} logo`} className="org-sponsor-logo" loading="lazy" />
              ) : (
                <div className="org-sponsor-initials" aria-hidden="true">
                  {getInitials(sp.name)}
                </div>
              )}
              <div className="org-sponsor-body">
                <div className="org-sponsor-top">
                  <strong>{sp.name}</strong>
                  {sp.website && (
                    <a href={sp.website} target="_blank" rel="noreferrer" className="org-link">
                      Website <ExternalLink size={12} aria-hidden="true" />
                    </a>
                  )}
                </div>
                {sp.industry && <div className="org-sponsor-meta">{sp.industry}</div>}
                <div className="org-sponsor-meta">
                  {sp.events_sponsored} {sp.events_sponsored === 1 ? 'event' : 'events'} with us
                </div>
                {sp.recent_event_name && (
                  <div className="org-sponsor-meta">
                    Most recent: {sp.recent_event_name}
                    {sp.recent_event_date ? ` (${formatDisplayDate(sp.recent_event_date)})` : ''}
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  )
}
