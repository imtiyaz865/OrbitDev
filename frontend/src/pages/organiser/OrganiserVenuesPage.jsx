import { useCallback, useEffect, useState } from 'react'
import { ExternalLink, RefreshCw, Search, X } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import {
  CAPACITY_RANGE_OPTIONS,
  COST_TYPE_OPTIONS,
  VENUE_TYPE_OPTIONS,
} from '../../config/venueOptions.js'
import { organiserApi } from '../../services/organiserApi.js'
import { extractShortArea } from '../../utils/organiserFormat.js'

const VALID_SORT_OPTIONS = new Set(['name_asc', 'name_desc', 'capacity_desc', 'capacity_asc'])

function parseSortOption(option) {
  const safe = VALID_SORT_OPTIONS.has(option) ? option : 'name_asc'
  const idx = safe.lastIndexOf('_')
  return { sort: safe.slice(0, idx), order: safe.slice(idx + 1) }
}

function findCapacityRangeValue(minStr, maxStr) {
  const match = CAPACITY_RANGE_OPTIONS.find(
    (opt) => opt.value !== '' && opt.min === String(minStr || '') && opt.max === String(maxStr || ''),
  )
  return match ? match.value : ''
}

function formatOptionOrDash(options, value) {
  if (!value) return '—'
  return options.find((item) => item.value === value)?.label || value
}

export function OrganiserVenuesPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [venues, setVenues] = useState([])
  const [pagination, setPagination] = useState({ page: 1, page_size: 20, total: 0, total_pages: 1 })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const initialSearch = searchParams.get('search') || ''
  const [searchInput, setSearchInput] = useState(initialSearch)
  const [search, setSearch] = useState(initialSearch)
  const [capacityMin, setCapacityMin] = useState(() => searchParams.get('capacity_min') || '')
  const [capacityMax, setCapacityMax] = useState(() => searchParams.get('capacity_max') || '')
  const [venueType, setVenueType] = useState(() => searchParams.get('venue_type') || '')
  const [costType, setCostType] = useState(() => searchParams.get('cost_type') || '')
  const [sortOption, setSortOption] = useState(() => (
    VALID_SORT_OPTIONS.has(searchParams.get('sort')) ? searchParams.get('sort') : 'name_asc'
  ))
  const [page, setPage] = useState(() => Math.max(1, Number(searchParams.get('page')) || 1))
  const pageSize = 20

  useEffect(() => {
    const next = searchInput.trim()
    if (next === search) return undefined
    const timer = window.setTimeout(() => {
      setSearch(next)
      setPage(1)
    }, 250)
    return () => window.clearTimeout(timer)
  }, [searchInput, search])

  useEffect(() => {
    const next = new URLSearchParams()
    if (search) next.set('search', search)
    if (capacityMin !== '') next.set('capacity_min', capacityMin)
    if (capacityMax !== '') next.set('capacity_max', capacityMax)
    if (venueType) next.set('venue_type', venueType)
    if (costType) next.set('cost_type', costType)
    if (sortOption !== 'name_asc') next.set('sort', sortOption)
    if (page > 1) next.set('page', String(page))
    setSearchParams(next, { replace: true })
  }, [search, capacityMin, capacityMax, venueType, costType, sortOption, page, setSearchParams])

  const loadVenues = useCallback(async (signal) => {
    setLoading(true)
    try {
      const { sort, order } = parseSortOption(sortOption)
      const res = await organiserApi.getVenues({
        sort,
        order,
        search,
        capacity_min: capacityMin,
        capacity_max: capacityMax,
        venue_type: venueType,
        cost_type: costType,
        page,
        page_size: pageSize,
      }, signal)
      if (!signal?.aborted) {
        setVenues(res?.data || [])
        setPagination(res?.pagination || { page, page_size: pageSize, total: 0, total_pages: 1 })
        setError('')
      }
    } catch (err) {
      if (!signal?.aborted) setError(err.message || 'Could not load venues.')
    } finally {
      if (!signal?.aborted) setLoading(false)
    }
  }, [sortOption, search, capacityMin, capacityMax, venueType, costType, page])

  useEffect(() => {
    const controller = new AbortController()
    loadVenues(controller.signal)
    return () => controller.abort()
  }, [loadVenues])

  function clearFilters() {
    setSearchInput('')
    setSearch('')
    setCapacityMin('')
    setCapacityMax('')
    setVenueType('')
    setCostType('')
    setPage(1)
  }

  const hasActiveFilters = Boolean(search || capacityMin !== '' || capacityMax !== '' || venueType || costType)
  const capacityPresetValue = findCapacityRangeValue(capacityMin, capacityMax)
  const totalVenues = pagination.total ?? venues.length
  const totalPages = pagination.total_pages ?? 1
  const currentPage = Math.min(page, totalPages)
  const startIndex = totalVenues === 0 ? 0 : (currentPage - 1) * pageSize

  return (
    <div>
      <header className="org-page-header">
        <div>
          <h1>Venues ({totalVenues})</h1>
          <p className="org-page-subtitle">Find Hyderabad venues by capacity, type, and cost.</p>
        </div>
      </header>

      <div className="org-toolbar" role="search" aria-label="Search and filter venues">
        <label className="org-search-field">
          <Search size={15} aria-hidden="true" />
          <input
            type="search"
            aria-label="Search venues"
            placeholder="Search venues…"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
        </label>
        <select
          className="org-select"
          aria-label="Filter by capacity range"
          value={capacityPresetValue}
          onChange={(e) => {
            const found = CAPACITY_RANGE_OPTIONS.find((opt) => opt.value === e.target.value)
            setCapacityMin(found ? found.min : '')
            setCapacityMax(found ? found.max : '')
            setPage(1)
          }}
        >
          {CAPACITY_RANGE_OPTIONS.map((opt) => (
            <option key={opt.value || 'any'} value={opt.value}>{opt.label}</option>
          ))}
        </select>
        <select
          className="org-select"
          aria-label="Filter by venue type"
          value={venueType}
          onChange={(e) => {
            setVenueType(e.target.value)
            setPage(1)
          }}
        >
          <option value="">All venue types</option>
          {VENUE_TYPE_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>{opt.label}</option>
          ))}
        </select>
        <select
          className="org-select"
          aria-label="Filter by cost type"
          value={costType}
          onChange={(e) => {
            setCostType(e.target.value)
            setPage(1)
          }}
        >
          <option value="">All cost types</option>
          {COST_TYPE_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>{opt.label}</option>
          ))}
        </select>
        <select
          className="org-select"
          aria-label="Sort venues"
          value={sortOption}
          onChange={(e) => {
            setSortOption(e.target.value)
            setPage(1)
          }}
        >
          <option value="name_asc">Name: A to Z</option>
          <option value="name_desc">Name: Z to A</option>
          <option value="capacity_desc">Capacity: High to low</option>
          <option value="capacity_asc">Capacity: Low to high</option>
        </select>
        {hasActiveFilters && (
          <button type="button" className="org-btn" onClick={clearFilters}>
            <X size={13} aria-hidden="true" /> Clear
          </button>
        )}
      </div>

      {error && (
        <div className="org-alert" role="alert">
          <span>{error}</span>
          <button type="button" className="org-btn" onClick={() => loadVenues()}>
            <RefreshCw size={13} aria-hidden="true" /> Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="org-skeleton-stack" role="status" aria-label="Loading venues">
          <div className="org-skeleton" />
          <div className="org-skeleton" />
          <div className="org-skeleton" />
          <div className="org-skeleton" />
        </div>
      ) : venues.length === 0 ? (
        <div className="org-empty">
          <p>{hasActiveFilters ? 'No venues match these filters.' : 'No venues found.'}</p>
          {hasActiveFilters && (
            <button type="button" className="org-btn" onClick={clearFilters}>Clear filters</button>
          )}
        </div>
      ) : (
        <>
          <div className="org-table-wrap">
            <table className="org-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Area</th>
                  <th>Capacity</th>
                  <th>Type</th>
                  <th>Cost</th>
                  <th>Map</th>
                </tr>
              </thead>
              <tbody>
                {venues.map((v) => (
                  <tr key={v.id}>
                    <td className="org-table-name">{v.name}</td>
                    <td>{extractShortArea(v.address, v.city)}</td>
                    <td>{v.capacity != null ? v.capacity.toLocaleString() : '—'}</td>
                    <td>{formatOptionOrDash(VENUE_TYPE_OPTIONS, v.venue_type)}</td>
                    <td>{formatOptionOrDash(COST_TYPE_OPTIONS, v.cost_type)}</td>
                    <td>
                      {v.maps_url ? (
                        <a href={v.maps_url} target="_blank" rel="noreferrer" className="org-btn">
                          Map <ExternalLink size={12} aria-hidden="true" />
                        </a>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="org-mobile-cards">
            {venues.map((v) => (
              <article key={v.id} className="org-venue-card">
                <div className="org-venue-card-head">
                  <strong>{v.name}</strong>
                  {v.maps_url && (
                    <a href={v.maps_url} target="_blank" rel="noreferrer" className="org-btn">
                      Map <ExternalLink size={12} aria-hidden="true" />
                    </a>
                  )}
                </div>
                <div className="org-venue-card-meta">
                  <span>Area<strong>{extractShortArea(v.address, v.city)}</strong></span>
                  <span>Capacity<strong>{v.capacity != null ? v.capacity.toLocaleString() : '—'}</strong></span>
                  <span>Type<strong>{formatOptionOrDash(VENUE_TYPE_OPTIONS, v.venue_type)}</strong></span>
                  <span>Cost<strong>{formatOptionOrDash(COST_TYPE_OPTIONS, v.cost_type)}</strong></span>
                </div>
              </article>
            ))}
          </div>

          <div className="org-pagination">
            <span>
              Showing {startIndex + 1}–{Math.min(startIndex + venues.length, totalVenues)} of {totalVenues}
            </span>
            <div className="org-pagination-controls">
              <button
                type="button"
                className="org-btn"
                disabled={currentPage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </button>
              <span>Page {currentPage} of {totalPages}</span>
              <button
                type="button"
                className="org-btn"
                disabled={currentPage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Next
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
