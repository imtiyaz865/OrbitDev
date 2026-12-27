import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CalendarPlus,
  Eye,
  Filter,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { toast } from 'react-toastify'
import { AdminDropdown } from '../../components/admin/AdminDropdown.jsx'
import { AdminMobileListRow } from '../../components/admin/AdminMobilePrimitives.jsx'
import { SponsorDetailsModal } from '../../components/admin/SponsorDetailsModal.jsx'
import { SponsorFormModal } from '../../components/admin/SponsorFormModal.jsx'
import { SponsorImportModal } from '../../components/admin/SponsorImportModal.jsx'
import { SponsorSponsorshipsModal } from '../../components/admin/SponsorSponsorshipsModal.jsx'
import { adminApi } from '../../services/adminApi.js'

const PAGE_SIZE = 10

const TABS = [
  { key: 'all', label: 'All' },
  { key: 'with_events', label: 'With events' },
  { key: 'no_logo', label: 'No logo' },
]

const VALID_TABS = new Set(TABS.map((t) => t.key))

const SORT_OPTIONS = [
  { value: 'name_asc', label: 'Name A–Z' },
  { value: 'name_desc', label: 'Name Z–A' },
  { value: 'most_sponsorships', label: 'Most sponsorships' },
  { value: 'latest_sponsorship', label: 'Latest sponsorship' },
  { value: 'created_desc', label: 'Recently added' },
]

const VALID_SORTS = new Set(SORT_OPTIONS.map((o) => o.value))

function SponsorLogo({ name, logoPath }) {
  const [failed, setFailed] = useState(false)
  useEffect(() => { setFailed(false) }, [logoPath])

  if (logoPath && !failed) {
    return (
      <span className="sp-logo-box">
        <img
          src={logoPath}
          alt={`${name} logo`}
          className="sp-logo-img"
          loading="lazy"
          onError={() => setFailed(true)}
        />
      </span>
    )
  }
  return (
    <span className="sp-logo-box sp-logo-fallback" aria-hidden="true">
      {(name || '?').trim().charAt(0).toUpperCase()}
    </span>
  )
}

export function AdminSponsorsPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [sponsors, setSponsors] = useState([])
  const [facets, setFacets] = useState({ industries: [], communities: [] })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const initialSearch = searchParams.get('search') || ''
  const [tab, setTab] = useState(() => (VALID_TABS.has(searchParams.get('tab')) ? searchParams.get('tab') : 'all'))
  const [searchInput, setSearchInput] = useState(initialSearch)
  const [search, setSearch] = useState(initialSearch)
  const [industry, setIndustry] = useState(() => searchParams.get('industry') || '')
  const [communityId, setCommunityId] = useState(() => searchParams.get('community_id') || '')
  const [sort, setSort] = useState(() => (VALID_SORTS.has(searchParams.get('sort')) ? searchParams.get('sort') : 'name_asc'))
  const [page, setPage] = useState(() => Math.max(1, Number(searchParams.get('page')) || 1))

  const [formModal, setFormModal] = useState({ open: false, sponsor: null })
  const [importModalOpen, setImportModalOpen] = useState(false)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [desktopMenuId, setDesktopMenuId] = useState(null)
  const [mobileMenuId, setMobileMenuId] = useState(null)
  const [detailsSponsor, setDetailsSponsor] = useState(null)
  const [sponsorshipSponsor, setSponsorshipSponsor] = useState(null)
  const [venues, setVenues] = useState([])
  const [events, setEvents] = useState([])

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
    if (tab !== 'all') next.set('tab', tab)
    if (search) next.set('search', search)
    if (industry) next.set('industry', industry)
    if (communityId) next.set('community_id', communityId)
    if (sort !== 'name_asc') next.set('sort', sort)
    if (page > 1) next.set('page', String(page))
    setSearchParams(next, { replace: true })
  }, [tab, search, industry, communityId, sort, page, setSearchParams])

  // Close desktop row menu on outside click or Escape
  useEffect(() => {
    if (!desktopMenuId) return undefined
    function handleOutside(e) {
      if (!e.target.closest('.ev-row-menu-wrap')) setDesktopMenuId(null)
    }
    function handleKey(e) {
      if (e.key === 'Escape') setDesktopMenuId(null)
    }
    document.addEventListener('mousedown', handleOutside)
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      document.removeEventListener('keydown', handleKey)
    }
  }, [desktopMenuId])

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

  const tabCounts = useMemo(() => ({
    all: sponsors.length,
    with_events: sponsors.filter((sp) => (sp.total_events_sponsored ?? 0) > 0).length,
    no_logo: sponsors.filter((sp) => !sp.logo_path?.trim()).length,
  }), [sponsors])

  const filteredByTab = useMemo(() => {
    if (tab === 'with_events') return sponsors.filter((sp) => (sp.total_events_sponsored ?? 0) > 0)
    if (tab === 'no_logo') return sponsors.filter((sp) => !sp.logo_path?.trim())
    return sponsors
  }, [sponsors, tab])

  const sortedSponsors = useMemo(() => {
    const byName = (a, b) => (a.name || '').localeCompare(b.name || '', 'en', { sensitivity: 'base' })
    const byId = (a, b) => String(a.id || '').localeCompare(String(b.id || ''))
    const parseTs = (val) => (val ? Date.parse(val) : null)

    return [...filteredByTab].sort((a, b) => {
      if (sort === 'name_desc') return -byName(a, b) || byId(a, b)
      if (sort === 'most_sponsorships') {
        return (b.total_events_sponsored ?? 0) - (a.total_events_sponsored ?? 0) || byName(a, b) || byId(a, b)
      }
      if (sort === 'latest_sponsorship') {
        const aTs = parseTs(a.recent_event_date)
        const bTs = parseTs(b.recent_event_date)
        if (aTs === null && bTs === null) return byName(a, b) || byId(a, b)
        if (aTs === null) return 1
        if (bTs === null) return -1
        return bTs - aTs || byName(a, b) || byId(a, b)
      }
      if (sort === 'created_desc') {
        const aTs = parseTs(a.created_at)
        const bTs = parseTs(b.created_at)
        if (aTs === null && bTs === null) return byName(a, b) || byId(a, b)
        if (aTs === null) return 1
        if (bTs === null) return -1
        return bTs - aTs || byId(a, b)
      }
      return byName(a, b) || byId(a, b)
    })
  }, [filteredByTab, sort])

  const totalSponsors = sortedSponsors.length
  const totalPages = Math.max(1, Math.ceil(totalSponsors / PAGE_SIZE))
  const currentPage = Math.min(page, totalPages)
  const pagedSponsors = useMemo(
    () => sortedSponsors.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE),
    [sortedSponsors, currentPage],
  )

  useEffect(() => {
    if (!loading && totalSponsors > 0 && page > totalPages) setPage(totalPages)
  }, [loading, totalSponsors, page, totalPages])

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
    setTab('all')
    setSearchInput('')
    setSearch('')
    setIndustry('')
    setCommunityId('')
    setSort('name_asc')
    setPage(1)
  }

  const industryOptions = useMemo(() => [
    { value: '', label: 'All' },
    ...(facets.industries || []).map((ind) => ({ value: ind, label: ind })),
  ], [facets.industries])

  const communityOptions = useMemo(() => [
    { value: '', label: 'All' },
    ...(facets.communities || []).map((c) => ({ value: c.id, label: c.name })),
  ], [facets.communities])

  const hasActiveFilters = Boolean(search || industry || communityId)
  const hasDesktopActive = Boolean(tab !== 'all' || search || industry || communityId || sort !== 'name_asc')

  return (
    <div className="admin-page admin-sponsors-page ev-page sp-page">
      {/* Row 1: Heading + total + actions */}
      <div className="admin-page-heading ev-heading">
        <div className="ev-heading-title">
          <h1>Sponsors</h1>
          <span className="ev-heading-count admin-desktop-only" aria-label={`${tabCounts.all} total sponsors`}>
            {tabCounts.all}
          </span>
        </div>
        <div className="admin-heading-actions">
          <button
            type="button"
            className="admin-secondary-button venue-desktop-only ev-add-btn"
            onClick={() => setImportModalOpen(true)}
          >
            Import from events
          </button>
          <button
            type="button"
            className="admin-primary-button admin-mobile-add-btn ev-add-btn"
            aria-label="Add sponsor"
            onClick={() => setFormModal({ open: true, sponsor: null })}
          >
            <Plus size={16} /><span className="venue-desktop-only">Add sponsor</span>
          </button>
        </div>
      </div>

      {/* Desktop Row 2: Tabs with counts */}
      <div className="ev-tabs admin-desktop-only" role="tablist" aria-label="Filter sponsors">
        {TABS.map((t) => {
          const isSelected = tab === t.key
          return (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={isSelected}
              className={`ev-tab${isSelected ? ' is-selected' : ''}`}
              onClick={() => { setTab(t.key); setPage(1) }}
            >
              <span>{t.label}</span>
              <span className="ev-tab-count">{tabCounts[t.key]}</span>
            </button>
          )
        })}
      </div>

      {/* Desktop Row 3: Search, Industry, Community, Clear filters, Sort */}
      <div className="ev-toolbar admin-desktop-only">
        <label className="admin-search ev-search">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            placeholder="Search sponsors"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            aria-label="Search sponsors"
          />
        </label>
        <AdminDropdown
          labelPrefix="Industry"
          value={industry}
          options={industryOptions}
          onChange={(val) => { setIndustry(val); setPage(1) }}
          ariaLabel="Filter by industry"
        />
        <AdminDropdown
          labelPrefix="Community"
          value={communityId}
          options={communityOptions}
          onChange={(val) => { setCommunityId(val); setPage(1) }}
          ariaLabel="Filter by community"
        />
        {hasDesktopActive && (
          <button type="button" className="ev-clear-filters" onClick={clearFilters}>
            Clear filters
          </button>
        )}
        <div className="ev-sort-slot">
          <AdminDropdown
            labelPrefix="Sort"
            value={sort}
            options={SORT_OPTIONS}
            onChange={(val) => { setSort(val); setPage(1) }}
            ariaLabel="Sort sponsors"
            align="right"
          />
        </div>
      </div>

      {/* Mobile filter bar (unchanged) */}
      <section className="venue-filter-bar admin-mobile-only" aria-label="Search and filter sponsors">
        <div className="venue-filter-row">
          <div className="admin-mobile-search-row">
            <label className="admin-search">
              <Search size={16} />
              <input
                type="search"
                placeholder="Search sponsors by name…"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
              />
            </label>
            <button
              type="button"
              className={`mobile-filters-toggle${filtersOpen ? ' is-open' : ''}`}
              onClick={() => setFiltersOpen((v) => !v)}
              aria-expanded={filtersOpen}
            >
              <Filter size={15} />
              <span>Filters{(industry ? 1 : 0) + (communityId ? 1 : 0) > 0 ? ` (${(industry ? 1 : 0) + (communityId ? 1 : 0)})` : ''}</span>
            </button>
          </div>
          <div className={`sponsor-filter-controls${filtersOpen ? ' is-open' : ''}`}>
            <span className="venue-filter-label">
              <Filter size={14} /> Filters
            </span>
            <select
              className="venue-filter-select"
              aria-label="Filter by industry"
              value={industry}
              onChange={(e) => { setIndustry(e.target.value); setPage(1) }}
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
              onChange={(e) => { setCommunityId(e.target.value); setPage(1) }}
            >
              <option value="">All communities</option>
              {(facets.communities || []).map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            {hasActiveFilters && (
              <button type="button" className="venue-clear-filters-btn" onClick={clearFilters}>
                Clear filters
              </button>
            )}
          </div>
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
      ) : totalSponsors === 0 ? (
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
        <>
          {/* Desktop table: same bordered filled .ev-table style */}
          <div className="ev-table venue-desktop-only">
            <div className="sp-table-head" aria-hidden="true">
              <span>Sponsor</span>
              <span className="sp-col-count">Events sponsored</span>
              <span className="ev-col-actions">Actions</span>
            </div>
            {pagedSponsors.map((sp) => {
              const count = sp.total_events_sponsored ?? 0
              return (
                <div
                  key={sp.id}
                  className="sp-table-row is-clickable"
                  role="row"
                  tabIndex={0}
                  onClick={() => setDetailsSponsor(sp)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && e.target === e.currentTarget) setDetailsSponsor(sp)
                  }}
                >
                  <div className="sp-cell-sponsor">
                    <SponsorLogo name={sp.name} logoPath={sp.logo_path} />
                    <strong className="ev-row-title">{sp.name}</strong>
                  </div>

                  <div className={`sp-cell-count vn-tabular${count === 0 ? ' is-zero' : ''}`}>
                    {count}
                  </div>

                  <div className="sp-cell-actions" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      className="ev-row-more-btn"
                      aria-label={`Edit ${sp.name}`}
                      onClick={() => setFormModal({ open: true, sponsor: sp })}
                    >
                      <Pencil size={15} />
                    </button>
                    <div className="ev-row-menu-wrap">
                      <button
                        type="button"
                        className="ev-row-more-btn"
                        aria-label={`Actions for ${sp.name}`}
                        aria-expanded={desktopMenuId === sp.id}
                        aria-haspopup="menu"
                        onClick={() => setDesktopMenuId((curr) => (curr === sp.id ? null : sp.id))}
                      >
                        <MoreHorizontal size={17} />
                      </button>
                      {desktopMenuId === sp.id && (
                        <div className="ev-row-menu" role="menu">
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setDesktopMenuId(null)
                              setDetailsSponsor(sp)
                            }}
                          >
                            <Eye size={14} /> View details
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setDesktopMenuId(null)
                              setSponsorshipSponsor(sp)
                            }}
                          >
                            <CalendarPlus size={14} /> Sponsorships
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            className="is-danger"
                            onClick={() => {
                              setDesktopMenuId(null)
                              handleDelete(sp)
                            }}
                          >
                            <Trash2 size={14} /> Delete
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>

          {totalSponsors > PAGE_SIZE && (
            <nav className="ev-pagination venue-desktop-only" aria-label="Sponsor pages">
              <button
                type="button"
                className="admin-secondary-button ev-btn-compact"
                disabled={currentPage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ArrowLeft size={14} /> Previous
              </button>
              <span className="ev-pagination-label">Page {currentPage} of {totalPages}</span>
              <button
                type="button"
                className="admin-secondary-button ev-btn-compact"
                disabled={currentPage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Next <ArrowRight size={14} />
              </button>
            </nav>
          )}
        </>
      )}

      {/* Mobile list (unchanged) */}
      {!loading && sponsors.length > 0 && (
        <div className="admin-mobile-list admin-mobile-only">
          {sponsors.map((sp) => (
            <AdminMobileListRow
              key={sp.id}
              logo={sp.logo_path ? (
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
              title={sp.name}
              subtitle={`${sp.total_events_sponsored ?? 0} sponsorship${(sp.total_events_sponsored ?? 0) === 1 ? '' : 's'}${sp.industry ? ` · ${sp.industry}` : ''}`}
              actionLabel={`Actions for ${sp.name}`}
              menuOpen={mobileMenuId === sp.id}
              onToggleMenu={() => setMobileMenuId(mobileMenuId === sp.id ? null : sp.id)}
              onRowClick={() => {
                setMobileMenuId(null)
                setSponsorshipSponsor(sp)
              }}
              menuItems={[
                {
                  label: 'Sponsorships',
                  icon: <CalendarPlus size={14} />,
                  onClick: () => {
                    setMobileMenuId(null)
                    setSponsorshipSponsor(sp)
                  },
                },
                {
                  label: 'Edit',
                  icon: <Pencil size={14} />,
                  onClick: () => {
                    setMobileMenuId(null)
                    setFormModal({ open: true, sponsor: sp })
                  },
                },
                {
                  label: 'Delete',
                  icon: <Trash2 size={14} />,
                  danger: true,
                  onClick: () => {
                    setMobileMenuId(null)
                    handleDelete(sp)
                  },
                },
              ]}
            />
          ))}
        </div>
      )}

      <SponsorDetailsModal
        open={Boolean(detailsSponsor)}
        sponsor={detailsSponsor}
        onClose={() => setDetailsSponsor(null)}
      />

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
