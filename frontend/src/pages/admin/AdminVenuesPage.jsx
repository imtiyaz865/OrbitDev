import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import {
  ArrowDownUp,
  ChevronRight,
  Eye,
  GitMerge,
  Link2,
  MapPin,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { toast } from 'react-toastify'
import { VenueDetailsModal } from '../../components/admin/VenueDetailsModal.jsx'
import { VenueFormModal } from '../../components/admin/VenueFormModal.jsx'
import { VenueMatchModal } from '../../components/admin/VenueMatchModal.jsx'
import { adminApi } from '../../services/adminApi.js'

export function AdminVenuesPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [tab, setTab] = useState(() => (searchParams.get('tab') === 'unmatched' ? 'unmatched' : 'all'))
  const [venues, setVenues] = useState([])
  const [unmatched, setUnmatched] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const initialSearch = searchParams.get('search') || ''
  const [searchInput, setSearchInput] = useState(initialSearch)
  const [search, setSearch] = useState(initialSearch)
  const [sortOption, setSortOption] = useState(() => searchParams.get('sort') || 'name_asc')
  const [page, setPage] = useState(() => Math.max(1, Number(searchParams.get('page')) || 1))
  const [pageSize, setPageSize] = useState(() => ([5, 10, 20].includes(Number(searchParams.get('size'))) ? Number(searchParams.get('size')) : 10))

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
    if (sortOption !== 'name_asc') next.set('sort', sortOption)
    if (page > 1) next.set('page', String(page))
    if (pageSize !== 10) next.set('size', String(pageSize))
    if (searchParams.get('edit')) next.set('edit', searchParams.get('edit'))
    setSearchParams(next, { replace: true })
  }, [tab, search, sortOption, page, pageSize, setSearchParams]) // eslint-disable-line react-hooks/exhaustive-deps

  const [detailsVenue, setDetailsVenue] = useState(null)
  const [eventsByVenue, setEventsByVenue] = useState({})
  const [loadingEventsId, setLoadingEventsId] = useState(null)

  const [modalState, setModalState] = useState({ open: false, venue: null, initialValues: null, linkAfterCreate: null })
  const [matchGroup, setMatchGroup] = useState(null)
  const [mergeSource, setMergeSource] = useState(null)
  const [mergeTargetId, setMergeTargetId] = useState('')
  const [merging, setMerging] = useState(false)

  const loadData = useCallback(async (signal) => {
    setLoading(true)
    try {
      const [venuesRes, unmatchedRes] = await Promise.all([
        adminApi.getVenues({ sort: 'name', order: 'asc', search }, signal),
        adminApi.getUnmatchedVenues(signal),
      ])
      if (signal?.aborted) return
      const vList = Array.isArray(venuesRes) ? venuesRes : venuesRes?.data || []
      const uList = Array.isArray(unmatchedRes) ? unmatchedRes : unmatchedRes?.data || []
      setVenues(vList)
      setUnmatched(uList)
      setError('')

      const editParam = searchParams.get('edit')
      if (editParam) {
        const target = vList.find((v) => v.id === editParam)
        if (target) {
          setModalState({ open: true, venue: target, initialValues: null, linkAfterCreate: null })
          const next = new URLSearchParams(searchParams)
          next.delete('edit')
          setSearchParams(next, { replace: true })
        }
      }
    } catch (err) {
      if (signal?.aborted) return
      setError(err.message || 'Could not load venues.')
    } finally {
      if (!signal?.aborted) setLoading(false)
    }
  }, [search]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setPage(1)
  }, [search, sortOption, pageSize])

  const sortedVenues = useMemo(() => {
    const list = [...venues]
    const nameKey = (v) => (v.name || '').trim().toLowerCase()
    const eventCount = (v) => Number(v.event_count ?? v.events_count ?? 0)
    const createdTime = (v) => (v.created_at ? Date.parse(v.created_at) || 0 : 0)
    const upcomingCount = (v) => Number(v.upcoming_count ?? 0)
    const lastEventTime = (v) => (v.last_event_date ? Date.parse(v.last_event_date) || 0 : 0)

    list.sort((a, b) => {
      switch (sortOption) {
        case 'name_desc':
          return nameKey(b).localeCompare(nameKey(a))
        case 'events_desc':
          return eventCount(b) - eventCount(a) || nameKey(a).localeCompare(nameKey(b))
        case 'events_asc':
          return eventCount(a) - eventCount(b) || nameKey(a).localeCompare(nameKey(b))
        case 'created_desc':
          return createdTime(b) - createdTime(a) || nameKey(a).localeCompare(nameKey(b))
        case 'created_asc':
          return createdTime(a) - createdTime(b) || nameKey(a).localeCompare(nameKey(b))
        case 'upcoming_desc':
          return upcomingCount(b) - upcomingCount(a) || nameKey(a).localeCompare(nameKey(b))
        case 'upcoming_asc':
          return upcomingCount(a) - upcomingCount(b) || nameKey(a).localeCompare(nameKey(b))
        case 'last_desc':
          return lastEventTime(b) - lastEventTime(a) || nameKey(a).localeCompare(nameKey(b))
        case 'last_asc':
          return lastEventTime(a) - lastEventTime(b) || nameKey(a).localeCompare(nameKey(b))
        case 'name_asc':
        default:
          return nameKey(a).localeCompare(nameKey(b))
      }
    })
    return list
  }, [venues, sortOption])

  const totalVenues = sortedVenues.length
  const totalPages = Math.max(1, Math.ceil(totalVenues / pageSize))
  const currentPage = Math.min(page, totalPages)
  const startIndex = totalVenues === 0 ? 0 : (currentPage - 1) * pageSize
  const paginatedVenues = useMemo(
    () => sortedVenues.slice(startIndex, startIndex + pageSize),
    [sortedVenues, startIndex, pageSize],
  )

  useEffect(() => {
    const controller = new AbortController()
    loadData(controller.signal)
    return () => controller.abort()
  }, [loadData])

  function toggleSort(col) {
    setSortOption((prev) => {
      if (col === 'name') return prev === 'name_asc' ? 'name_desc' : 'name_asc'
      if (col === 'events') return prev === 'events_desc' ? 'events_asc' : 'events_desc'
      if (col === 'upcoming') return prev === 'upcoming_desc' ? 'upcoming_asc' : 'upcoming_desc'
      if (col === 'last') return prev === 'last_desc' ? 'last_asc' : 'last_desc'
      return 'name_asc'
    })
  }

  async function openVenueDetails(venue) {
    setDetailsVenue(venue)
    if (eventsByVenue[venue.id]) return
    setLoadingEventsId(venue.id)
    try {
      const res = await adminApi.getVenueEvents(venue.id)
      const list = Array.isArray(res) ? res : res?.data || []
      setEventsByVenue((prev) => ({ ...prev, [venue.id]: list }))
    } catch (err) {
      toast.error(err.message || 'Could not load venue events.')
    } finally {
      setLoadingEventsId(null)
    }
  }

  async function handleDelete(venue) {
    if (!window.confirm(`Delete venue "${venue.name}"? Linked events will keep their text but lose the venue link.`)) return
    try {
      await adminApi.deleteVenue(venue.id)
      toast.success(`Deleted "${venue.name}".`)
      await loadData()
    } catch (err) {
      toast.error(err.message || 'Could not delete venue.')
    }
  }

  async function handleLinkGroup(venueId, group) {
    try {
      await adminApi.linkVenue(venueId, {
        venue_names: group.raw_variants,
        event_ids: group.event_ids,
      })
      toast.success(`Linked ${group.count} event(s).`)
      setEventsByVenue({})
      await loadData()
    } catch (err) {
      toast.error(err.message || 'Could not link events.')
    }
  }

  async function handleMarkTba(group) {
    try {
      await adminApi.markVenuesTba(group.event_ids)
      toast.success(`Marked ${group.count} event(s) as To be announced.`)
      await loadData()
    } catch (err) {
      toast.error(err.message || 'Could not mark events as TBA.')
    }
  }

  async function handleMergeConfirm(e) {
    e.preventDefault()
    if (!mergeSource || !mergeTargetId) return
    setMerging(true)
    try {
      await adminApi.mergeVenues({ source_ids: [mergeSource.id], target_id: mergeTargetId })
      toast.success(`Merged "${mergeSource.name}".`)
      setMergeSource(null)
      setMergeTargetId('')
      setEventsByVenue({})
      await loadData()
    } catch (err) {
      toast.error(err.message || 'Could not merge venues.')
    } finally {
      setMerging(false)
    }
  }

  const mergeTargets = useMemo(
    () => venues.filter((v) => v.id !== mergeSource?.id),
    [venues, mergeSource],
  )

  return (
    <div className="admin-page admin-venues-page">
      <div className="admin-page-heading">
        <div>
          <span className="admin-eyebrow">DIRECTORY</span>
          <h1>Venues</h1>
          <p>Canonical Hyderabad venues, aliases, and event matching.</p>
        </div>
        <button
          type="button"
          className="admin-primary-button"
          onClick={() => setModalState({ open: true, venue: null, initialValues: null, linkAfterCreate: null })}
        >
          <Plus size={15} /> Add venue
        </button>
      </div>

      <div className="event-library-controls">
        <div className="admin-filter-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'all'}
            className={`admin-filter-tab${tab === 'all' ? ' is-active' : ''}`}
            onClick={() => setTab('all')}
          >
            All venues ({venues.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'unmatched'}
            className={`admin-filter-tab${tab === 'unmatched' ? ' is-active' : ''}`}
            onClick={() => setTab('unmatched')}
          >
            Needs matching ({unmatched.length})
          </button>
        </div>

        {tab === 'all' && (
          <div className="venue-controls-right">
            <label className="admin-search">
              <Search size={16} />
              <input
                type="search"
                placeholder="Search venues, addresses, or aliases…"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
              />
            </label>
            <select
              className="venue-sort-select"
              aria-label="Sort venues"
              value={sortOption}
              onChange={(e) => setSortOption(e.target.value)}
            >
              <option value="name_asc">Name: A to Z</option>
              <option value="name_desc">Name: Z to A</option>
              <option value="events_desc">Most events</option>
              <option value="events_asc">Least events</option>
              <option value="created_desc">Recently added</option>
              <option value="created_asc">Oldest added</option>
            </select>
          </div>
        )}
      </div>

      {error && (
        <div className="admin-alert" role="alert">
          <span>{error}</span>
          <button type="button" className="admin-inline-retry" onClick={() => loadData()}>Try again</button>
        </div>
      )}

      {loading ? (
        <div className="admin-skeleton-list" role="status" aria-label="Loading venues">
          {Array.from({ length: 5 }).map((_, idx) => <div key={idx} className="admin-skeleton-row" />)}
        </div>
      ) : tab === 'all' ? (
        venues.length === 0 ? (
          <p className="admin-muted">No venues found.</p>
        ) : (
          <>
          <div className="venue-desktop-list">
            {paginatedVenues.map((v) => (
              <article
                key={v.id}
                className="venue-desktop-card"
                onClick={() => openVenueDetails(v)}
              >
                <button
                  type="button"
                  className="venue-desktop-card-main"
                  onClick={(e) => {
                    e.stopPropagation()
                    openVenueDetails(v)
                  }}
                >
                  <strong>{v.name}</strong>
                </button>
                <div className="venue-desktop-card-right" onClick={(e) => e.stopPropagation()}>
                  <span className="venue-count-pill">
                    {v.event_count} {v.event_count === 1 ? 'event' : 'events'}
                  </span>
                  <div className="venue-row-actions">
                    <button
                      type="button"
                      className="admin-icon-button"
                      aria-label={`View ${v.name}`}
                      onClick={() => openVenueDetails(v)}
                    >
                      <Eye size={14} />
                    </button>
                    <button
                      type="button"
                      className="admin-icon-button"
                      aria-label={`Edit ${v.name}`}
                      onClick={() => setModalState({ open: true, venue: v, initialValues: null, linkAfterCreate: null })}
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      type="button"
                      className="admin-icon-button"
                      aria-label={`Merge ${v.name}`}
                      onClick={() => {
                        setMergeSource(v)
                        setMergeTargetId('')
                      }}
                    >
                      <GitMerge size={14} />
                    </button>
                    <button
                      type="button"
                      className="admin-icon-button"
                      aria-label={`Delete ${v.name}`}
                      onClick={() => handleDelete(v)}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                  <ChevronRight size={15} className="venue-desktop-card-chevron" aria-hidden="true" />
                </div>
              </article>
            ))}
          </div>
          <div className="venue-mobile-list">
            {paginatedVenues.map((v) => (
              <article key={v.id} className="venue-mobile-card">
                <button
                  type="button"
                  className="venue-mobile-card-head"
                  onClick={() => openVenueDetails(v)}
                >
                  <div className="venue-mobile-card-title">
                    <strong>{v.name}</strong>
                  </div>
                  <div className="venue-mobile-card-meta">
                    <span className="venue-count-pill">{v.event_count} {v.event_count === 1 ? 'event' : 'events'}</span>
                    <ChevronRight size={15} />
                  </div>
                </button>
              </article>
            ))}
          </div>
          <div className="venue-pagination">
            <span>
              Showing {startIndex + 1}–{Math.min(startIndex + pageSize, totalVenues)} of {totalVenues} {totalVenues === 1 ? 'venue' : 'venues'}
            </span>
            <div className="venue-pagination-controls">
              <button
                type="button"
                className="admin-secondary-button"
                disabled={currentPage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </button>
              <span className="venue-pagination-page">
                Page {currentPage} of {totalPages}
              </span>
              <button
                type="button"
                className="admin-secondary-button"
                disabled={currentPage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Next
              </button>
            </div>
            <label className="venue-page-size-label">
              Rows per page
              <select
                className="venue-page-size-select"
                value={pageSize}
                onChange={(e) => setPageSize(Number(e.target.value))}
              >
                <option value={5}>5</option>
                <option value={10}>10</option>
                <option value={20}>20</option>
              </select>
            </label>
          </div>
          </>
        )
      ) : unmatched.length === 0 ? (
        <p className="admin-muted">All non-generic event venues are matched.</p>
      ) : (
        <div className="venue-unmatched-list">
          {unmatched.map((group) => (
            <article key={group.venue_name} className="venue-unmatched-card">
              <div className="venue-unmatched-info">
                <div className="venue-unmatched-head">
                  <strong>{group.venue_name}</strong>
                  <span className="venue-count-pill">{group.count} event{group.count === 1 ? '' : 's'}</span>
                </div>
                {group.address && <p className="venue-unmatched-addr">{group.address}</p>}
                <p className="venue-unmatched-events">
                  Events: {group.event_names.slice(0, 4).join(', ')}
                  {group.event_names.length > 4 ? ` (+${group.event_names.length - 4} more)` : ''}
                </p>
                {group.suggestion && (
                  <p className="venue-unmatched-suggestion">
                    Suggested: <strong>{group.suggestion.name}</strong> ({Math.round(group.suggestion.confidence * 100)}% match)
                  </p>
                )}
              </div>

              <div className="venue-unmatched-actions">
                <button
                  type="button"
                  className="admin-primary-button"
                  onClick={() => setMatchGroup(group)}
                >
                  <Link2 size={14} /> Match Venue
                </button>
                <button
                  type="button"
                  className="admin-secondary-button"
                  onClick={() => handleMarkTba(group)}
                >
                  Mark as TBA
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      <VenueDetailsModal
        open={Boolean(detailsVenue)}
        venue={detailsVenue}
        events={detailsVenue ? (eventsByVenue[detailsVenue.id] || []) : []}
        loadingEvents={Boolean(detailsVenue && loadingEventsId === detailsVenue.id)}
        onClose={() => setDetailsVenue(null)}
        onEdit={(v) => setModalState({ open: true, venue: v, initialValues: null, linkAfterCreate: null })}
      />

      <VenueMatchModal
        open={Boolean(matchGroup)}
        group={matchGroup}
        venues={venues}
        onClose={() => setMatchGroup(null)}
        onLinkVenue={handleLinkGroup}
        onCreateNew={(group) => setModalState({
          open: true,
          venue: null,
          initialValues: {
            name: group.venue_name,
            address: group.address || '',
            city: 'Hyderabad',
            aliases: (group.raw_variants || []).filter((v) => v !== group.venue_name),
          },
          linkAfterCreate: group,
        })}
        onMarkTba={handleMarkTba}
      />

      <VenueFormModal
        open={modalState.open}
        venue={modalState.venue}
        initialValues={modalState.initialValues}
        onClose={() => setModalState({ open: false, venue: null, initialValues: null, linkAfterCreate: null })}
        onSaved={async (created) => {
          if (modalState.linkAfterCreate && created?.id) {
            await handleLinkGroup(created.id, modalState.linkAfterCreate)
          } else {
            setEventsByVenue({})
            await loadData()
          }
        }}
      />

      {mergeSource && (
        <div
          className="event-preview-overlay"
          role="presentation"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !merging) setMergeSource(null)
          }}
        >
          <section className="event-preview-modal community-modal" role="dialog" aria-modal="true" aria-labelledby="merge-venue-title">
            <div className="event-preview-top">
              <span className="admin-eyebrow">MERGE VENUE</span>
              <button type="button" onClick={() => setMergeSource(null)} disabled={merging} aria-label="Close">
                <X size={16} />
              </button>
            </div>
            <h2 id="merge-venue-title" className="community-modal-title">Merge "{mergeSource.name}"</h2>
            <p className="community-modal-copy">
              All {mergeSource.event_count} event(s) and aliases from "{mergeSource.name}" will move into the target venue, and "{mergeSource.name}" will be added as an alias and removed.
            </p>
            <form onSubmit={handleMergeConfirm} style={{ display: 'grid', gap: 12 }}>
              <label className="admin-field">
                Target venue
                <select
                  required
                  value={mergeTargetId}
                  onChange={(e) => setMergeTargetId(e.target.value)}
                  disabled={merging}
                >
                  <option value="">Choose target venue…</option>
                  {mergeTargets.map((v) => (
                    <option key={v.id} value={v.id}>{v.name}</option>
                  ))}
                </select>
              </label>
              <div className="community-modal-actions">
                <button type="button" className="admin-secondary-button" onClick={() => setMergeSource(null)} disabled={merging}>
                  Cancel
                </button>
                <button type="submit" className="admin-primary-button" disabled={merging || !mergeTargetId}>
                  {merging ? 'Merging…' : 'Confirm merge'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  )
}
