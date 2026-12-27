import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, ArrowLeft, ArrowRight, ArrowUpRight, CalendarDays, MoreHorizontal, Plus, RotateCcw, Search, SlidersHorizontal, Ticket, Trash2, X } from 'lucide-react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'react-toastify'
import { format, parseISO } from 'date-fns'
import { AdminDropdown } from '../../components/admin/AdminDropdown.jsx'
import { AdminMobileListRow, AdminMobilePagination } from '../../components/admin/AdminMobilePrimitives.jsx'
import { adminApi } from '../../services/adminApi.js'
import { formatEventTimeInIndia } from '../../utils/times.js'
import { Status } from './AdminDashboardPage.jsx'
import { EventImage } from '../../components/EventImage.jsx'

const RETENTION_PERIOD_MS = 30 * 24 * 60 * 60 * 1000
const PAGE_SIZE = 10
const DELETED_PAGE_SIZE = 100
const SEARCH_DEBOUNCE_MS = 250

const TABS = [
  { key: 'all', label: 'All' },
  { key: 'published', label: 'Published' },
  { key: 'draft', label: 'Drafts' },
  { key: 'needs_review', label: 'Needs review' },
  { key: 'deleted', label: 'Deleted' },
]

const MOBILE_TABS = [
  { key: 'all', label: 'All' },
  { key: 'published', label: 'Published' },
  { key: 'draft', label: 'Drafts' },
]

const WHEN_OPTIONS = [
  { value: '', label: 'All' },
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'weekend', label: 'This weekend' },
  { value: 'next_30_days', label: 'Next 30 days' },
  { value: 'past', label: 'Past' },
]

const SORT_OPTIONS = [
  { value: 'upcoming', label: 'Upcoming first' },
  { value: 'date_desc', label: 'Event date: newest' },
  { value: 'date_asc', label: 'Event date: oldest' },
  { value: 'created', label: 'Recently added' },
  { value: 'updated', label: 'Recently updated' },
  { value: 'name_asc', label: 'Name: A–Z' },
  { value: 'name_desc', label: 'Name: Z–A' },
  { value: 'organiser_asc', label: 'Organiser: A–Z' },
]

const VALID_TABS = new Set(TABS.map((t) => t.key))
const VALID_WHEN = new Set(WHEN_OPTIONS.map((w) => w.value))
const VALID_SORT = new Set(SORT_OPTIONS.map((s) => s.value))

function displayDate(value) {
  if (!value) return 'Date TBD'
  try {
    return format(parseISO(value), 'EEE, d MMM yyyy')
  } catch {
    return value
  }
}

function recoveryDays(deletedAt) {
  return Math.max(0, Math.ceil((RETENTION_PERIOD_MS - (Date.now() - Date.parse(deletedAt))) / (24 * 60 * 60 * 1000)))
}

function isAbort(err, signal) {
  return signal?.aborted || err?.name === 'AbortError'
}

function initialTabFromParams(params) {
  const explicit = params.get('tab')
  if (explicit && VALID_TABS.has(explicit)) return explicit
  if (params.get('deleted') === 'true') return 'deleted'
  if (params.get('needs_review') === 'true') return 'needs_review'
  if (params.get('status') === 'published') return 'published'
  if (params.get('status') === 'draft') return 'draft'
  return 'all'
}

export function AdminEventsPage() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const [events, setEvents] = useState([])
  const [deletedEvents, setDeletedEvents] = useState([])
  const [total, setTotal] = useState(0)
  const [deletedTotal, setDeletedTotal] = useState(0)
  const [counts, setCounts] = useState({ all: null, published: null, draft: null, needs_review: null, deleted: null })

  const [tab, setTab] = useState(() => initialTabFromParams(searchParams))
  const [page, setPage] = useState(() => Math.max(1, Number(searchParams.get('page')) || 1))
  const [when, setWhen] = useState(() => (VALID_WHEN.has(searchParams.get('when') || '') ? (searchParams.get('when') || '') : ''))
  const [sort, setSort] = useState(() => (VALID_SORT.has(searchParams.get('sort') || '') ? searchParams.get('sort') : 'upcoming'))
  const [date, setDate] = useState(() => searchParams.get('date') || '')
  const [missingVenue, setMissingVenue] = useState(() => searchParams.get('missing_venue') === 'true')
  const [refreshFailing, setRefreshFailing] = useState(() => searchParams.get('refresh_failing') === 'true')
  const initialSearch = searchParams.get('search') || ''
  const [searchInput, setSearchInput] = useState(initialSearch)
  const [search, setSearch] = useState(initialSearch)

  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [confirmation, setConfirmation] = useState(null)
  const [busy, setBusy] = useState(false)

  // Desktop row ⋯ menu
  const [openMenuId, setOpenMenuId] = useState(null)
  // Mobile row ⋯ menu & filter sheet
  const [mobileMenuId, setMobileMenuId] = useState(null)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [draftTab, setDraftTab] = useState('all')
  const [draftWhen, setDraftWhen] = useState('')
  const [draftSort, setDraftSort] = useState('upcoming')
  const [draftDate, setDraftDate] = useState('')

  const [refreshKey, setRefreshKey] = useState(0)
  const dialogRef = useRef(null)

  const showDeleted = tab === 'deleted'
  const status = tab === 'published' || tab === 'draft' ? tab : ''
  const needsReview = tab === 'needs_review'

  // Keep state synced with URL so Back restores search, tab, filters, sort and page.
  useEffect(() => {
    const next = new URLSearchParams()
    if (tab !== 'all') next.set('tab', tab)
    if (when) next.set('when', when)
    if (sort !== 'upcoming') next.set('sort', sort)
    if (date) next.set('date', date)
    if (missingVenue) next.set('missing_venue', 'true')
    if (refreshFailing) next.set('refresh_failing', 'true')
    if (search) next.set('search', search)
    if (page > 1) next.set('page', String(page))
    setSearchParams(next, { replace: true })
  }, [tab, when, sort, date, missingVenue, refreshFailing, search, page, setSearchParams])

  // Debounce search typing
  useEffect(() => {
    const next = searchInput.trim()
    if (next === search) return undefined
    const timer = window.setTimeout(() => {
      setSearch(next)
      setPage(1)
    }, SEARCH_DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [searchInput, search])

  // Close desktop row menu on outside click or Escape
  useEffect(() => {
    if (!openMenuId) return undefined
    function handleOutside(e) {
      if (!e.target.closest('.ev-row-menu-wrap')) setOpenMenuId(null)
    }
    function handleKey(e) {
      if (e.key === 'Escape') setOpenMenuId(null)
    }
    document.addEventListener('mousedown', handleOutside)
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      document.removeEventListener('keydown', handleKey)
    }
  }, [openMenuId])

  // Fetch events for current tab/filters/sort/page
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    setLoading(true)
    const request = showDeleted
      ? adminApi.getDeletedEvents({ page: 1, page_size: DELETED_PAGE_SIZE, search }, { signal })
      : adminApi.getEvents({
          page,
          page_size: PAGE_SIZE,
          status,
          needs_review: needsReview ? 'true' : '',
          search,
          sort,
          when,
          date,
          missing_venue: missingVenue ? 'true' : '',
          refresh_failing: refreshFailing ? 'true' : '',
        }, { signal })
    request
      .then((result) => {
        if (signal.aborted) return
        if (showDeleted) {
          setDeletedEvents(result.events || [])
          setDeletedTotal(result.total || 0)
          setCounts((prev) => ({ ...prev, deleted: result.total ?? prev.deleted }))
        } else {
          setEvents(result.events || [])
          setTotal(result.total || 0)
          if (result.counts) setCounts(result.counts)
        }
        setError('')
      })
      .catch((err) => { if (!isAbort(err, signal)) setError(err.message) })
      .finally(() => { if (!signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [showDeleted, page, status, needsReview, search, sort, when, date, missingVenue, refreshFailing, refreshKey])

  // If landing directly on Deleted tab, fetch active counts once for tab badges
  useEffect(() => {
    if (!showDeleted || counts.all !== null) return undefined
    const controller = new AbortController()
    adminApi.getEvents({ page: 1, page_size: 1 }, { signal: controller.signal })
      .then((result) => {
        if (!controller.signal.aborted && result.counts) setCounts(result.counts)
      })
      .catch(() => {})
    return () => controller.abort()
  }, [showDeleted, counts.all])

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  useEffect(() => {
    if (!loading && !showDeleted && total > 0 && page > totalPages) setPage(totalPages)
  }, [loading, showDeleted, total, page, totalPages])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (confirmation && !dialog.open) dialog.showModal()
    if (!confirmation && dialog.open) dialog.close()
  }, [confirmation])

  async function confirmAction() {
    if (!confirmation) return
    setBusy(true)
    setError('')
    try {
      if (confirmation.permanent) {
        await adminApi.permanentlyDeleteEvent(confirmation.event.id)
        toast.success(`Deleted "${confirmation.event.name}" permanently.`)
      } else {
        await adminApi.deleteEvent(confirmation.event.id)
        toast.success(`Moved "${confirmation.event.name}" to Recently Deleted.`)
      }
      setConfirmation(null)
      setRefreshKey((key) => key + 1)
    } catch (err) {
      setError(err.message)
      toast.error(err.message || 'Could not delete event.')
    } finally {
      setBusy(false)
    }
  }

  async function restoreEvent(event) {
    setBusy(true)
    setError('')
    try {
      await adminApi.restoreEvent(event.id)
      toast.success(`Restored "${event.name}".`)
      setRefreshKey((key) => key + 1)
    } catch (err) {
      setError(err.message)
      toast.error(err.message || 'Could not restore event.')
    } finally {
      setBusy(false)
    }
  }

  function changeTab(nextTab) {
    setTab(nextTab)
    setPage(1)
    setOpenMenuId(null)
  }

  function clearFilters() {
    setSearchInput('')
    setSearch('')
    setWhen('')
    setDate('')
    setMissingVenue(false)
    setRefreshFailing(false)
    setSort('upcoming')
    setTab('all')
    setPage(1)
  }

  const visibleEvents = showDeleted ? deletedEvents : events
  const headingCount = showDeleted
    ? (counts.deleted ?? deletedTotal)
    : (counts.all ?? total)

  const hasActiveFilters = Boolean(
    search ||
    tab !== 'all' ||
    when ||
    date ||
    missingVenue ||
    refreshFailing ||
    sort !== 'upcoming'
  )

  const mobileFilterCount =
    (tab === 'needs_review' || tab === 'deleted' ? 1 : 0) +
    (when ? 1 : 0) +
    (date ? 1 : 0) +
    (sort !== 'upcoming' ? 1 : 0)

  function openFilterSheet() {
    setDraftTab(tab)
    setDraftWhen(when)
    setDraftSort(sort)
    setDraftDate(date)
    setFiltersOpen(true)
  }

  function applyFilterSheet() {
    setTab(draftTab)
    setWhen(draftWhen)
    setSort(draftSort)
    setDate(draftDate)
    setPage(1)
    setFiltersOpen(false)
  }

  function resetFilterSheet() {
    setDraftTab('all')
    setDraftWhen('')
    setDraftSort('upcoming')
    setDraftDate('')
    setTab('all')
    setWhen('')
    setSort('upcoming')
    setDate('')
    setPage(1)
    setFiltersOpen(false)
  }

  return (
    <div className="admin-page admin-events-page ev-page">
      {/* Row 1: Heading + total count + Add event */}
      <div className="admin-page-heading ev-heading">
        <div className="ev-heading-title">
          <h1>Events</h1>
          {headingCount !== null && headingCount !== undefined && (
            <span className="ev-heading-count admin-desktop-only" aria-label={`${headingCount} total events`}>{headingCount}</span>
          )}
        </div>
        <Link className="admin-secondary-button admin-mobile-add-btn ev-add-btn" to="/admin/import" aria-label="Add event">
          <Plus size={16} />
          <span className="venue-desktop-only">Add event</span>
        </Link>
      </div>

      {/* Desktop Row 2: Tabs with counts */}
      <div className="ev-tabs admin-desktop-only" role="tablist" aria-label="Event status tabs">
        {TABS.map((t) => {
          const isSelected = tab === t.key
          const count = counts[t.key]
          return (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={isSelected}
              className={`ev-tab${isSelected ? ' is-selected' : ''}`}
              onClick={() => changeTab(t.key)}
            >
              <span>{t.label}</span>
              {count !== null && count !== undefined && (
                <span className="ev-tab-count">{count}</span>
              )}
            </button>
          )
        })}
      </div>

      {/* Desktop Row 3: Search, When, Date, Clear filters, Sort */}
      <div className="ev-toolbar admin-desktop-only">
        <label className="admin-search ev-search">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search events"
            aria-label="Search events"
          />
        </label>

        {!showDeleted && (
          <>
            <AdminDropdown
              labelPrefix="When"
              value={when}
              options={WHEN_OPTIONS}
              onChange={(val) => { setWhen(val); setPage(1) }}
              ariaLabel="Filter events by time"
            />

            <div className={`ev-date-control${date ? ' is-active' : ''}`}>
              <CalendarDays size={15} aria-hidden="true" />
              <label htmlFor="ev-date-input" className="ev-date-label">Date</label>
              <input
                id="ev-date-input"
                type="date"
                value={date}
                onChange={(e) => { setDate(e.target.value); setPage(1) }}
                aria-label="Show events on date"
              />
              {date && (
                <button
                  type="button"
                  className="ev-date-clear"
                  onClick={() => { setDate(''); setPage(1) }}
                  aria-label="Clear date filter"
                >
                  <X size={14} />
                </button>
              )}
            </div>
          </>
        )}

        {hasActiveFilters && (
          <button type="button" className="ev-clear-filters" onClick={clearFilters}>
            Clear filters
          </button>
        )}

        {!showDeleted && (
          <div className="ev-sort-slot">
            <AdminDropdown
              labelPrefix="Sort"
              value={sort}
              options={SORT_OPTIONS}
              onChange={(val) => { setSort(val); setPage(1) }}
              ariaLabel="Sort events"
              align="right"
            />
          </div>
        )}
      </div>

      {/* Mobile toolbar (unchanged layout, new options live in filter sheet) */}
      <div className="event-library-controls admin-mobile-only">
        <div className="admin-mobile-search-row">
          <label className="admin-search">
            <Search size={16} />
            <input type="search" value={searchInput} onChange={(e) => setSearchInput(e.target.value)} placeholder="Search events" aria-label="Search events" />
          </label>
          <button
            type="button"
            className={`mobile-filters-toggle venue-mobile-filter-btn${filtersOpen ? ' is-open' : ''}`}
            onClick={openFilterSheet}
            aria-label="Filter and sort"
            aria-expanded={filtersOpen}
          >
            <SlidersHorizontal size={17} />
            {mobileFilterCount > 0 && <span className="venue-filter-badge" aria-hidden="true">{mobileFilterCount}</span>}
          </button>
        </div>
        {!showDeleted && (
          <div className="event-filter-tabs" role="group" aria-label="Filter events">
            {MOBILE_TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                className={tab === t.key ? 'is-selected' : ''}
                onClick={() => changeTab(t.key)}
                aria-pressed={tab === t.key}
              >
                {t.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {error && (
        <div className="admin-alert" role="alert">
          <span>{error}</span>
          <button type="button" className="admin-inline-retry" onClick={() => setRefreshKey((key) => key + 1)}>Try again</button>
        </div>
      )}

      {showDeleted && (
        <p className="trash-retention-note">
          Deleted events are recoverable for 30 days. Restoring keeps the existing publication status.
          {deletedTotal > DELETED_PAGE_SIZE && ` Showing the ${DELETED_PAGE_SIZE} most recently deleted; search to find others.`}
        </p>
      )}

      {/* Desktop table */}
      <div className="ev-table venue-desktop-only">
        <div className={`ev-table-head${showDeleted ? ' is-deleted' : ''}`} aria-hidden="true">
          <span>Event</span>
          <span>{showDeleted ? 'Deleted' : 'Date'}</span>
          {!showDeleted && (
            <>
              <span>Organiser</span>
              <span>Status</span>
            </>
          )}
          <span className="ev-col-actions">Actions</span>
        </div>

        {!loading && visibleEvents.map((event) => (
          showDeleted ? (
            <div className="ev-table-row is-deleted" key={event.id}>
              <div className="ev-cell-event">
                <EventImage
                  className="ev-row-thumb"
                  src={event.banner_url}
                  width={96}
                  fallback={<span className="ev-row-thumb ev-row-thumb-empty"><Ticket size={15} /></span>}
                />
                <div className="ev-row-copy">
                  <strong className="ev-row-title">{event.name}</strong>
                  <span className="ev-row-sub">{event.event_type || event.source_platform || 'Event'} · {event.status}</span>
                </div>
              </div>
              <div className="ev-cell-date">
                <span>{displayDate(event.deleted_at)}</span>
                <small>{recoveryDays(event.deleted_at)} days left</small>
              </div>
              <div className="ev-cell-deleted-actions">
                <button className="admin-secondary-button ev-btn-compact" type="button" onClick={() => restoreEvent(event)} disabled={busy} aria-label={`Restore ${event.name}`}>
                  <RotateCcw size={14} /> Restore
                </button>
                <button className="admin-danger-button ev-btn-compact" type="button" onClick={() => setConfirmation({ event, permanent: true })} disabled={busy} aria-label={`Delete ${event.name} permanently`}>
                  <Trash2 size={14} /> Delete permanently
                </button>
              </div>
            </div>
          ) : (
            <div
              className="ev-table-row is-clickable"
              key={event.id}
              role="row"
              tabIndex={0}
              onClick={() => navigate(`/admin/events/${event.id}/edit`)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && e.target === e.currentTarget) {
                  navigate(`/admin/events/${event.id}/edit`)
                }
              }}
            >
              <div className="ev-cell-event">
                <EventImage
                  className="ev-row-thumb"
                  src={event.banner_url}
                  width={96}
                  fallback={<span className="ev-row-thumb ev-row-thumb-empty"><Ticket size={15} /></span>}
                />
                <div className="ev-row-copy">
                  <Link
                    to={`/admin/events/${event.id}/edit`}
                    className="ev-row-title"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {event.name}
                  </Link>
                  <span className="ev-row-sub">
                    {event.event_type || event.source_platform || 'Event'}
                    {event.needs_review && (
                      <span className="admin-status status-needs_review library-review-badge" title={event.review_reason || 'Flagged for review'}>
                        <AlertTriangle size={10} aria-hidden="true" /> Needs review
                      </span>
                    )}
                  </span>
                </div>
              </div>
              <div className="ev-cell-date">
                <span>{displayDate(event.start_date)}</span>
                {event.start_time && <small>{formatEventTimeInIndia(event)}</small>}
              </div>
              <div className="ev-cell-organiser" title={event.organizer_name || ''}>
                {event.organizer_name || '—'}
              </div>
              <div className="ev-cell-status">
                <Status status={event.status} />
              </div>
              <div className="ev-cell-actions" onClick={(e) => e.stopPropagation()}>
                <div className="ev-row-menu-wrap">
                  <button
                    type="button"
                    className="ev-row-more-btn"
                    aria-label={`Actions for ${event.name}`}
                    aria-expanded={openMenuId === event.id}
                    aria-haspopup="menu"
                    onClick={() => setOpenMenuId((curr) => (curr === event.id ? null : event.id))}
                  >
                    <MoreHorizontal size={17} />
                  </button>
                  {openMenuId === event.id && (
                    <div className="ev-row-menu" role="menu">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setOpenMenuId(null)
                          navigate(`/admin/events/${event.id}/edit`)
                        }}
                      >
                        <ArrowUpRight size={14} /> Open
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        className="is-danger"
                        onClick={() => {
                          setOpenMenuId(null)
                          setConfirmation({ event, permanent: false })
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
        ))}

        {loading && (
          <div className="admin-skeleton-list" role="status" aria-label="Loading events">
            {Array.from({ length: 6 }).map((_, idx) => <div key={idx} className="admin-skeleton-row" />)}
          </div>
        )}
        {!loading && !error && visibleEvents.length === 0 && (
          <div className="admin-list-message">
            {showDeleted ? 'Recently Deleted is empty.' : hasActiveFilters ? 'No events match these filters.' : 'No events yet.'}
          </div>
        )}
      </div>

      {/* Mobile list */}
      <div className="admin-mobile-list admin-mobile-only">
        {visibleEvents.map((event) => {
          const subtitle = showDeleted
            ? `${displayDate(event.deleted_at)} · ${recoveryDays(event.deleted_at)}d left`
            : `${displayDate(event.start_date)}${event.start_time ? ` · ${formatEventTimeInIndia(event)}` : ''} · ${event.status}`
          const menuItems = showDeleted
            ? [
              { label: 'Restore', icon: <RotateCcw size={14} />, disabled: busy, onClick: () => { setMobileMenuId(null); restoreEvent(event) } },
              { label: 'Delete permanently', icon: <Trash2 size={14} />, danger: true, disabled: busy, onClick: () => { setMobileMenuId(null); setConfirmation({ event, permanent: true }) } },
            ]
            : [
              { label: 'Open', icon: <ArrowUpRight size={14} />, onClick: () => { setMobileMenuId(null); navigate(`/admin/events/${event.id}/edit`) } },
              { label: 'Delete', icon: <Trash2 size={14} />, danger: true, onClick: () => { setMobileMenuId(null); setConfirmation({ event, permanent: false }) } },
            ]
          return (
            <AdminMobileListRow
              key={event.id}
              logo={<EventImage className="admin-mobile-thumb" src={event.banner_url} width={120} fallback={<span className="admin-mobile-thumb-empty"><Ticket size={16} /></span>} />}
              title={event.name}
              subtitle={subtitle}
              actionLabel={`Actions for ${event.name}`}
              menuOpen={mobileMenuId === event.id}
              onToggleMenu={() => setMobileMenuId(mobileMenuId === event.id ? null : event.id)}
              onRowClick={!showDeleted ? () => { setMobileMenuId(null); navigate(`/admin/events/${event.id}/edit`) } : undefined}
              menuItems={menuItems}
            />
          )
        })}
        {loading && (
          <div className="admin-skeleton-list" role="status" aria-label="Loading events">
            {Array.from({ length: 5 }).map((_, idx) => <div key={idx} className="admin-skeleton-row" />)}
          </div>
        )}
        {!loading && !error && visibleEvents.length === 0 && (
          <div className="admin-list-message">
            {showDeleted ? 'Recently Deleted is empty.' : hasActiveFilters ? 'No events match these filters.' : 'No events yet.'}
          </div>
        )}
      </div>

      {/* Pagination (single row on both desktop and mobile) */}
      {!showDeleted && total > 0 && (
        <>
          <nav className="ev-pagination venue-desktop-only" aria-label="Event pages">
            <button
              type="button"
              className="admin-secondary-button ev-btn-compact"
              onClick={() => setPage((v) => Math.max(1, v - 1))}
              disabled={page <= 1}
            >
              <ArrowLeft size={14} /> Previous
            </button>
            <span className="ev-pagination-label">Page {page} of {totalPages}</span>
            <button
              type="button"
              className="admin-secondary-button ev-btn-compact"
              onClick={() => setPage((v) => Math.min(totalPages, v + 1))}
              disabled={page >= totalPages}
            >
              Next <ArrowRight size={14} />
            </button>
          </nav>
          <div className="admin-mobile-only">
            <AdminMobilePagination
              page={page}
              totalPages={totalPages}
              ariaLabel="Event pages"
              onPrev={() => setPage((v) => Math.max(1, v - 1))}
              onNext={() => setPage((v) => Math.min(totalPages, v + 1))}
            />
          </div>
        </>
      )}

      {/* Mobile Filter & Sort Sheet */}
      {filtersOpen && (
        <div
          className="venue-mobile-sheet-overlay"
          role="presentation"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setFiltersOpen(false)
          }}
        >
          <section className="venue-mobile-sheet" role="dialog" aria-modal="true" aria-labelledby="events-sheet-title">
            <div className="venue-mobile-sheet-head">
              <h2 id="events-sheet-title">Filter &amp; sort</h2>
              <button type="button" onClick={() => setFiltersOpen(false)} aria-label="Close">
                <X size={18} />
              </button>
            </div>
            <div className="venue-mobile-sheet-body">
              <div className="events-sheet-toggles">
                <button
                  type="button"
                  className={`event-review-toggle${draftTab === 'needs_review' ? ' is-selected' : ''}`}
                  aria-pressed={draftTab === 'needs_review'}
                  onClick={() => setDraftTab((v) => (v === 'needs_review' ? 'all' : 'needs_review'))}
                >
                  <AlertTriangle size={14} aria-hidden="true" /> Needs review
                </button>
                <button
                  type="button"
                  className={`event-trash-toggle${draftTab === 'deleted' ? ' is-selected' : ''}`}
                  aria-pressed={draftTab === 'deleted'}
                  onClick={() => setDraftTab((v) => (v === 'deleted' ? 'all' : 'deleted'))}
                >
                  <Trash2 size={14} /> Recently Deleted <span>{counts.deleted ?? 0}</span>
                </button>
              </div>
              {draftTab !== 'deleted' && (
                <>
                  <label className="admin-field">
                    When
                    <select value={draftWhen} onChange={(e) => setDraftWhen(e.target.value)}>
                      {WHEN_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                      ))}
                    </select>
                  </label>
                  <label className="admin-field">
                    Sort
                    <select value={draftSort} onChange={(e) => setDraftSort(e.target.value)}>
                      {SORT_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                      ))}
                    </select>
                  </label>
                  <div className="admin-field">
                    <span>Date</span>
                    <div className="events-sheet-date-row">
                      <input
                        type="date"
                        aria-label="Date"
                        value={draftDate}
                        onChange={(e) => setDraftDate(e.target.value)}
                      />
                      <button
                        type="button"
                        className="admin-secondary-button"
                        onClick={() => setDraftDate('')}
                        disabled={!draftDate}
                      >
                        Clear
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
            <div className="venue-mobile-sheet-footer">
              <button type="button" className="admin-secondary-button" onClick={resetFilterSheet}>Reset</button>
              <button type="button" className="admin-primary-button" onClick={applyFilterSheet}>Apply</button>
            </div>
          </section>
        </div>
      )}

      {/* Confirmation dialog */}
      <dialog
        className="event-confirm-dialog"
        ref={dialogRef}
        onClick={(event) => {
          if (event.target === dialogRef.current && !busy) setConfirmation(null)
        }}
        onCancel={(event) => { event.preventDefault(); if (!busy) setConfirmation(null) }}
      >
        <span className="admin-eyebrow">{confirmation?.permanent ? 'PERMANENT ACTION' : 'RECOVERABLE ACTION'}</span>
        <h2>{confirmation?.permanent ? 'Delete this event permanently?' : 'Move this event to Recently Deleted?'}</h2>
        <p>{confirmation?.permanent
          ? 'This event will be removed now and cannot be restored.'
          : 'It will disappear from public listings immediately and can be restored for 30 days.'}</p>
        <div className="event-confirm-actions">
          <button className="admin-secondary-button" type="button" onClick={() => setConfirmation(null)} disabled={busy}>Cancel</button>
          <button className={confirmation?.permanent ? 'admin-danger-button' : 'admin-primary-button'} type="button" onClick={confirmAction} disabled={busy}>
            {busy ? 'Working…' : confirmation?.permanent ? 'Delete permanently' : 'Delete event'}
          </button>
        </div>
      </dialog>
    </div>
  )
}
