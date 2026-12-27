import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, ExternalLink, Eye, MoreHorizontal, Pencil, Plus, Search, Trash2, Users, X } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { toast } from 'react-toastify'
import { AdminDropdown } from '../../components/admin/AdminDropdown.jsx'
import { AdminMobileListRow, AdminMobilePagination } from '../../components/admin/AdminMobilePrimitives.jsx'
import { CommunityAvatar } from '../../components/CommunityAvatar.jsx'
import { CommunityFormFields } from '../../components/admin/CommunityFormFields.jsx'
import { QuickAddCommunityModal } from '../../components/admin/QuickAddCommunityModal.jsx'
import { adminApi } from '../../services/adminApi.js'
import { validateHttpUrl } from '../../utils/communityLogo.js'

const SEARCH_DEBOUNCE_MS = 250
const PAGE_SIZE = 10

const TYPE_FILTER_OPTIONS = [
  { value: '', label: 'All' },
  { value: 'student', label: 'Students' },
  { value: 'professional', label: 'Professionals' },
  { value: 'not_set', label: 'Not set' },
]

const INLINE_TYPE_OPTIONS = [
  { value: '', label: 'Not set' },
  { value: 'student', label: 'Students' },
  { value: 'professional', label: 'Professionals' },
]

const SORT_OPTIONS = [
  { value: 'name_asc', label: 'Name A–Z' },
  { value: 'name_desc', label: 'Name Z–A' },
  { value: 'created', label: 'Recently added' },
  { value: 'updated', label: 'Recently updated' },
]

const VALID_FILTERS = new Set(['all', 'incomplete', 'complete', 'no_type'])
const VALID_TYPES = new Set(TYPE_FILTER_OPTIONS.map((o) => o.value))
const VALID_SORTS = new Set(SORT_OPTIONS.map((o) => o.value))

function isAbort(err, signal) {
  return signal?.aborted || err?.name === 'AbortError'
}

function missingSummary(community) {
  const missing = []
  if (!community.logo_url?.trim()) missing.push('No logo')
  if (!community.website?.trim()) missing.push('No link')
  return missing
}

function isIncomplete(community) {
  return missingSummary(community).length > 0
}

export function AdminCommunitiesPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [communities, setCommunities] = useState([])
  const [total, setTotal] = useState(0)
  const [counts, setCounts] = useState({ total: 0, incomplete: 0, complete: 0, no_type: 0 })
  const [filter, setFilter] = useState(() => (VALID_FILTERS.has(searchParams.get('filter')) ? searchParams.get('filter') : 'all'))
  const [audienceType, setAudienceType] = useState(() => (VALID_TYPES.has(searchParams.get('type') || '') ? (searchParams.get('type') || '') : ''))
  const [sort, setSort] = useState(() => (VALID_SORTS.has(searchParams.get('sort') || '') ? searchParams.get('sort') : 'name_asc'))
  const [page, setPage] = useState(() => Math.max(1, Number(searchParams.get('page')) || 1))
  const initialSearch = searchParams.get('search') || ''
  const [searchInput, setSearchInput] = useState(initialSearch)
  const [search, setSearch] = useState(initialSearch)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)

  const [addModalOpen, setAddModalOpen] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [editValues, setEditValues] = useState({ name: '', website: '', logo_url: '', audience_type: null })
  const [initialEditValues, setInitialEditValues] = useState({ name: '', website: '', logo_url: '', audience_type: null })
  const [editSaving, setEditSaving] = useState(false)
  const [editError, setEditError] = useState('')
  const [openMenuId, setOpenMenuId] = useState(null)
  const [mobileMenuId, setMobileMenuId] = useState(null)
  const [detailsCommunity, setDetailsCommunity] = useState(null)

  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const dialogRef = useRef(null)

  useEffect(() => {
    const next = searchInput.trim()
    if (next === search) return undefined
    const timer = window.setTimeout(() => {
      setSearch(next)
      setPage(1)
    }, SEARCH_DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [searchInput, search])

  useEffect(() => {
    const next = new URLSearchParams()
    if (filter !== 'all') next.set('filter', filter)
    if (audienceType) next.set('type', audienceType)
    if (sort !== 'name_asc') next.set('sort', sort)
    if (search) next.set('search', search)
    if (page > 1) next.set('page', String(page))
    setSearchParams(next, { replace: true })
  }, [filter, audienceType, sort, search, page, setSearchParams])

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

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    setLoading(true)
    adminApi.getCommunities({
      search,
      filter,
      audience_type: audienceType,
      sort,
      page,
      page_size: PAGE_SIZE,
    }, { signal })
      .then((result) => {
        if (signal.aborted) return
        setCommunities(result.communities || [])
        setTotal(result.total ?? (result.communities || []).length)
        setCounts(result.counts || { total: 0, incomplete: 0, complete: 0, no_type: 0 })
        setError('')
      })
      .catch((err) => {
        if (!isAbort(err, signal)) setError(err.message)
      })
      .finally(() => {
        if (!signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [search, filter, audienceType, sort, page, refreshKey])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (deleteTarget && !dialog.open) dialog.showModal()
    if (!deleteTarget && dialog.open) dialog.close()
  }, [deleteTarget])

  function startInlineEdit(community) {
    const initial = {
      name: community.name || '',
      website: community.website || '',
      logo_url: community.logo_url || '',
      audience_type: community.audience_type || null,
    }
    setEditingId(community.id)
    setEditValues(initial)
    setInitialEditValues(initial)
    setEditError('')
  }

  const hasUnsavedEditChanges = Boolean(
    editingId && (
      editValues.name !== initialEditValues.name
      || editValues.website !== initialEditValues.website
      || editValues.logo_url !== initialEditValues.logo_url
      || (editValues.audience_type || null) !== (initialEditValues.audience_type || null)
    ),
  )

  function cancelInlineEdit() {
    if (editSaving) return
    if (hasUnsavedEditChanges && !window.confirm('Discard unsaved changes?')) return
    setEditingId(null)
    setEditError('')
  }

  async function saveInlineEdit(event) {
    event.preventDefault()
    if (!editingId || editSaving) return
    setEditError('')
    const trimmedName = editValues.name.trim()
    if (!trimmedName) {
      setEditError('Community name is required.')
      return
    }
    const websiteCheck = validateHttpUrl(editValues.website)
    if (!websiteCheck.valid) {
      setEditError(`Website / social link: ${websiteCheck.error}`)
      return
    }
    const logoCheck = validateHttpUrl(editValues.logo_url)
    if (!logoCheck.valid) {
      setEditError(`Logo URL: ${logoCheck.error}`)
      return
    }

    setEditSaving(true)
    try {
      const updated = await adminApi.updateCommunity(editingId, {
        name: trimmedName,
        website: websiteCheck.url,
        logo_url: logoCheck.url,
        audience_type: editValues.audience_type || null,
      })
      toast.success(`Updated "${updated.name}".`)
      setEditingId(null)
      setRefreshKey((key) => key + 1)
    } catch (err) {
      setEditError(err.message || 'Could not save changes.')
    } finally {
      setEditSaving(false)
    }
  }

  async function updateType(community, value) {
    const previous = community.audience_type ?? null
    const nextType = value || null
    if (previous === nextType) return
    setCommunities((list) => list.map((item) => (
      item.id === community.id ? { ...item, audience_type: nextType } : item
    )))
    try {
      await adminApi.updateCommunity(community.id, { audience_type: nextType })
      toast.success('Type saved')
      setRefreshKey((key) => key + 1)
    } catch (err) {
      setCommunities((list) => list.map((item) => (
        item.id === community.id ? { ...item, audience_type: previous } : item
      )))
      toast.error(err.message || 'Could not update type.')
    }
  }

  async function confirmDelete() {
    if (!deleteTarget || deleting) return
    setDeleting(true)
    setError('')
    try {
      await adminApi.deleteCommunity(deleteTarget.id)
      toast.success(`Deleted "${deleteTarget.name}".`)
      if (editingId === deleteTarget.id) setEditingId(null)
      setDeleteTarget(null)
      setRefreshKey((key) => key + 1)
    } catch (err) {
      setError(err.message || 'Could not delete community.')
    } finally {
      setDeleting(false)
    }
  }

  const filterTabs = [
    { label: 'All', shortLabel: 'All', count: counts.total, value: 'all' },
    { label: 'Incomplete', shortLabel: 'Incomplete', count: counts.incomplete, value: 'incomplete' },
    { label: 'Complete', shortLabel: 'Complete', count: counts.complete, value: 'complete' },
    { label: 'Type not set', shortLabel: 'No type', count: counts.no_type ?? 0, value: 'no_type' },
  ]

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const currentPage = Math.min(page, totalPages)

  function formatAudienceLabel(type) {
    if (type === 'student') return 'Students'
    if (type === 'professional') return 'Professionals'
    return 'Type not set'
  }

  return (
    <div className="admin-page admin-communities-page ev-page cm-page">
      {/* Row 1: Heading + total count + Add community */}
      <div className="admin-page-heading ev-heading">
        <div className="ev-heading-title">
          <h1>Communities</h1>
          <span className="ev-heading-count admin-desktop-only" aria-label={`${counts.total} total communities`}>
            {counts.total}
          </span>
        </div>
        <button
          type="button"
          className="admin-primary-button admin-mobile-add-btn ev-add-btn"
          aria-label="Add community"
          onClick={() => setAddModalOpen(true)}
        >
          <Plus size={16} />
          <span className="admin-desktop-only">Add community</span>
        </button>
      </div>

      {/* Desktop Row 2: Tabs with counts */}
      <div className="ev-tabs admin-desktop-only" role="tablist" aria-label="Filter communities">
        {filterTabs.map((t) => {
          const isSelected = filter === t.value
          return (
            <button
              key={t.value}
              type="button"
              role="tab"
              aria-selected={isSelected}
              className={`ev-tab${isSelected ? ' is-selected' : ''}`}
              onClick={() => { setFilter(t.value); setPage(1) }}
            >
              <span>{t.label}</span>
              <span className="ev-tab-count">{t.count}</span>
            </button>
          )
        })}
      </div>

      {/* Desktop Row 3: Search, Type filter, Sort */}
      <div className="ev-toolbar admin-desktop-only">
        <label className="admin-search ev-search">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="Search communities"
            aria-label="Search communities"
          />
        </label>

        <AdminDropdown
          labelPrefix="Type"
          value={audienceType}
          options={TYPE_FILTER_OPTIONS}
          onChange={(val) => { setAudienceType(val); setPage(1) }}
          ariaLabel="Filter communities by type"
        />

        <div className="ev-sort-slot">
          <AdminDropdown
            labelPrefix="Sort"
            value={sort}
            options={SORT_OPTIONS}
            onChange={(val) => { setSort(val); setPage(1) }}
            ariaLabel="Sort communities"
            align="right"
          />
        </div>
      </div>

      {/* Mobile toolbar (unchanged) */}
      <div className="event-library-controls admin-mobile-only">
        <label className="admin-search">
          <Search size={16} />
          <input
            type="search"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="Search communities"
            aria-label="Search communities"
          />
        </label>

        <div className="event-filter-tabs admin-mobile-tabs" role="group" aria-label="Filter communities">
          {filterTabs.map((t) => (
            <button
              key={t.value}
              type="button"
              className={filter === t.value ? 'is-selected' : ''}
              aria-pressed={filter === t.value}
              onClick={() => { setFilter(t.value); setPage(1) }}
            >
              <span className="community-tab-stack admin-mobile-only">
                <strong className="community-tab-count">{t.count}</strong>
                <small className="community-tab-label">{t.shortLabel}</small>
              </span>
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="admin-alert" role="alert">
          <span>{error}</span>
          <button type="button" className="admin-inline-retry" onClick={() => setRefreshKey((key) => key + 1)}>Try again</button>
        </div>
      )}

      {/* Desktop table: Community | Website | Type | Status | Actions */}
      <div className="ev-table cm-table venue-desktop-only">
        <div className="cm-table-head" aria-hidden="true">
          <span>Community</span>
          <span>Website</span>
          <span>Type</span>
          <span>Status</span>
          <span className="ev-col-actions">Actions</span>
        </div>

        {!loading && communities.map((community) => {
          const missing = missingSummary(community)
          const incomplete = missing.length > 0
          return (
            <div className="cm-table-row" key={community.id}>
              <div className="ev-cell-event">
                <CommunityAvatar name={community.name} logoUrl={community.logo_url} size={38} />
                <div className="ev-row-copy">
                  <strong className="ev-row-title">{community.name}</strong>
                </div>
              </div>

              <div className="cm-cell-website">
                {community.website ? (
                  <a href={community.website} target="_blank" rel="noopener noreferrer" title={community.website}>
                    <span className="cm-website-text">{community.website.replace(/^https?:\/\/(www\.)?/, '')}</span>
                    <ExternalLink size={12} aria-hidden="true" />
                  </a>
                ) : (
                  <span className="cm-website-empty">—</span>
                )}
              </div>

              <div className="cm-cell-type">
                <AdminDropdown
                  value={community.audience_type || ''}
                  options={INLINE_TYPE_OPTIONS}
                  onChange={(val) => updateType(community, val)}
                  ariaLabel={`Audience type for ${community.name}`}
                  className="cm-type-dropdown"
                />
              </div>

              <div className="ev-cell-status">
                {incomplete ? (
                  <span className="admin-status status-draft" title={missing.join(', ')}>
                    <i />{missing.join(', ')}
                  </span>
                ) : (
                  <span className="admin-status status-published">
                    <i />Complete
                  </span>
                )}
              </div>

              <div className="ev-cell-actions">
                <div className="ev-row-menu-wrap">
                  <button
                    type="button"
                    className="ev-row-more-btn"
                    aria-label={`Actions for ${community.name}`}
                    aria-expanded={openMenuId === community.id}
                    aria-haspopup="menu"
                    onClick={() => setOpenMenuId((curr) => (curr === community.id ? null : community.id))}
                  >
                    <MoreHorizontal size={17} />
                  </button>
                  {openMenuId === community.id && (
                    <div className="ev-row-menu" role="menu">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setOpenMenuId(null)
                          startInlineEdit(community)
                        }}
                      >
                        <Pencil size={14} /> Edit
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        className="is-danger"
                        onClick={() => {
                          setOpenMenuId(null)
                          setDeleteTarget(community)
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

        {loading && (
          <div className="admin-skeleton-list" role="status" aria-label="Loading communities">
            {Array.from({ length: 6 }).map((_, idx) => <div key={idx} className="admin-skeleton-row" />)}
          </div>
        )}
        {!loading && !error && communities.length === 0 && (
          <div className="admin-list-message">
            {search || filter !== 'all' || audienceType ? 'No communities match this filter.' : 'No communities yet.'}
          </div>
        )}
      </div>

      {/* Mobile list (unchanged) */}
      <div className="admin-mobile-list admin-mobile-only">
        {communities.map((community) => (
          <AdminMobileListRow
            key={community.id}
            logo={<CommunityAvatar name={community.name} logoUrl={community.logo_url} size={40} />}
            title={community.name}
            subtitle={formatAudienceLabel(community.audience_type)}
            actionLabel={`Actions for ${community.name}`}
            menuOpen={mobileMenuId === community.id}
            onToggleMenu={() => setMobileMenuId(mobileMenuId === community.id ? null : community.id)}
            onRowClick={() => {
              setMobileMenuId(null)
              setDetailsCommunity(community)
            }}
            menuItems={[
              {
                label: 'View details',
                icon: <Eye size={14} />,
                onClick: () => {
                  setMobileMenuId(null)
                  setDetailsCommunity(community)
                },
              },
              {
                label: 'Edit',
                icon: <Pencil size={14} />,
                onClick: () => {
                  setMobileMenuId(null)
                  startInlineEdit(community)
                },
              },
              {
                label: 'Delete',
                icon: <Trash2 size={14} />,
                danger: true,
                onClick: () => {
                  setMobileMenuId(null)
                  setDeleteTarget(community)
                },
              },
            ]}
          />
        ))}
        {loading && (
          <div className="admin-skeleton-list" role="status" aria-label="Loading communities">
            {Array.from({ length: 5 }).map((_, idx) => <div key={idx} className="admin-skeleton-row" />)}
          </div>
        )}
        {!loading && !error && communities.length === 0 && (
          <div className="admin-empty">
            <Users size={20} />
            <strong>{search || filter !== 'all' ? 'No communities match this filter' : 'No communities yet'}</strong>
            <span>{search || filter !== 'all' ? 'Clear your search or switch filter tabs.' : 'Add your first community or run the seed import.'}</span>
          </div>
        )}
      </div>

      {/* Pagination: single row */}
      {total > PAGE_SIZE && (
        <>
          <nav className="ev-pagination venue-desktop-only" aria-label="Community pages">
            <button
              type="button"
              className="admin-secondary-button ev-btn-compact"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={currentPage <= 1}
            >
              <ArrowLeft size={14} /> Previous
            </button>
            <span className="ev-pagination-label">Page {currentPage} of {totalPages}</span>
            <button
              type="button"
              className="admin-secondary-button ev-btn-compact"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={currentPage >= totalPages}
            >
              Next <ArrowRight size={14} />
            </button>
          </nav>
          <div className="admin-mobile-only">
            <AdminMobilePagination
              page={currentPage}
              totalPages={totalPages}
              ariaLabel="Community pages"
              onPrev={() => setPage((p) => Math.max(1, p - 1))}
              onNext={() => setPage((p) => Math.min(totalPages, p + 1))}
            />
          </div>
        </>
      )}

      {/* Edit community popup */}
      {editingId && (
        <div
          className="event-preview-overlay"
          role="presentation"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) cancelInlineEdit()
          }}
        >
          <section className="event-preview-modal community-edit-modal" role="dialog" aria-modal="true" aria-labelledby="edit-community-title">
            <header className="venue-modal-header">
              <h2 id="edit-community-title" className="venue-modal-title">Edit community</h2>
              <button type="button" className="venue-modal-close" onClick={cancelInlineEdit} disabled={editSaving} aria-label="Close">
                <X size={16} />
              </button>
            </header>
            <form className="community-edit-form" onSubmit={saveInlineEdit}>
              <div className="community-edit-body">
                {editError && <div className="admin-alert" role="alert">{editError}</div>}
                <CommunityFormFields values={editValues} onChange={setEditValues} disabled={editSaving} compact hideSlugHint />
              </div>
              <footer className="community-edit-footer">
                <button type="button" className="admin-secondary-button" onClick={cancelInlineEdit} disabled={editSaving}>
                  Cancel
                </button>
                <button type="submit" className="admin-primary-button" disabled={editSaving || !editValues.name.trim()}>
                  {editSaving ? 'Saving…' : 'Save'}
                </button>
              </footer>
            </form>
          </section>
        </div>
      )}

      {/* Mobile details modal */}
      {detailsCommunity && (
        <div
          className="event-preview-overlay"
          role="presentation"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setDetailsCommunity(null)
          }}
        >
          <section className="event-preview-modal venue-details-modal" role="dialog" aria-modal="true" aria-labelledby="community-details-title">
            <header className="venue-modal-header">
              <div className="venue-modal-header-copy">
                <h2 id="community-details-title" className="venue-modal-title">{detailsCommunity.name}</h2>
              </div>
              <button type="button" className="venue-modal-close" onClick={() => setDetailsCommunity(null)} aria-label="Close">
                <X size={16} />
              </button>
            </header>
            <div className="venue-modal-body venue-details-body">
              <div className="venue-mobile-kv-list">
                <div className="venue-mobile-kv-row">
                  <span className="venue-mobile-kv-label">Type</span>
                  <span className="venue-mobile-kv-value">{formatAudienceLabel(detailsCommunity.audience_type)}</span>
                </div>
                <div className="venue-mobile-kv-row">
                  <span className="venue-mobile-kv-label">Website</span>
                  <span className="venue-mobile-kv-value">
                    {detailsCommunity.website ? (
                      <a href={detailsCommunity.website} target="_blank" rel="noopener noreferrer" className="venue-details-maps-link">
                        Open link <ExternalLink size={12} />
                      </a>
                    ) : '—'}
                  </span>
                </div>
                <div className="venue-mobile-kv-row">
                  <span className="venue-mobile-kv-label">Status</span>
                  <span className="venue-mobile-kv-value">{isIncomplete(detailsCommunity) ? 'Incomplete' : 'Complete'}</span>
                </div>
              </div>
            </div>
          </section>
        </div>
      )}

      <QuickAddCommunityModal
        open={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        onCreated={() => setRefreshKey((key) => key + 1)}
      />

      <dialog
        className="event-confirm-dialog"
        ref={dialogRef}
        onClick={(event) => {
          if (event.target === dialogRef.current && !deleting) setDeleteTarget(null)
        }}
        onCancel={(event) => {
          event.preventDefault()
          if (!deleting) setDeleteTarget(null)
        }}
      >
        <span className="admin-eyebrow">DELETE COMMUNITY</span>
        <h2>Delete “{deleteTarget?.name}”?</h2>
        <p>
          Linked events will remain intact and keep their plain-text organizer name, with their community link cleared.
        </p>
        <div className="event-confirm-actions">
          <button className="admin-secondary-button" type="button" onClick={() => setDeleteTarget(null)} disabled={deleting}>
            Cancel
          </button>
          <button className="admin-danger-button" type="button" onClick={confirmDelete} disabled={deleting}>
            {deleting ? 'Deleting…' : 'Delete community'}
          </button>
        </div>
      </dialog>
    </div>
  )
}
