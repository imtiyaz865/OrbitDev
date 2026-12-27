import { useEffect, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  Check,
  ExternalLink,
  LoaderCircle,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import { toast } from 'react-toastify'
import { AdminMobileListRow } from '../../components/admin/AdminMobilePrimitives.jsx'
import { adminApi } from '../../services/adminApi.js'
import { formatCollaborationDate } from '../../data/collaborations.js'
import { compressLogoToWebp, validateHttpUrl } from '../../utils/communityLogo.js'

const EMPTY_FORM = {
  community_name: '',
  event_name: '',
  date_type: 'single',
  event_date: '',
  event_end_date: '',
  date_label: '',
  post_url: '',
  image_url: '',
  sort_order: 0,
  is_published: true,
}

const DATE_TYPES = [
  { value: 'single', label: 'Single day' },
  { value: 'range', label: 'Date range' },
  { value: 'custom', label: 'Custom text' },
]

function deriveDateType(item) {
  if (item?.date_label && !item?.event_date) return 'custom'
  if (item?.event_end_date && item?.event_end_date !== item?.event_date) return 'range'
  return 'single'
}

function isValidImageUrl(value) {
  const trimmed = String(value || '').trim()
  if (!trimmed || trimmed.startsWith('/')) return true
  return validateHttpUrl(trimmed).valid
}

function sortByOrder(list) {
  return [...list].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
}

function hasDuplicateOrder(list) {
  const seen = new Set()
  return list.some((row) => {
    const value = row.sort_order ?? 0
    if (seen.has(value)) return true
    seen.add(value)
    return false
  })
}

function withSequentialOrders(list) {
  return sortByOrder(list).map((row, index) => ({ ...row, sort_order: index }))
}

function shiftOrdersFor(list, targetId, desiredOrder) {
  const others = sortByOrder(list).filter((row) => row.id !== targetId)
  const slot = Math.max(0, Math.min(others.length, desiredOrder))
  let cursor = 0
  return others.map((row) => {
    if (cursor === slot) cursor += 1
    const shifted = { ...row, sort_order: cursor }
    cursor += 1
    return shifted
  })
}

async function persistOrderChanges(nextRows, sourceRows) {
  const previous = new Map(sourceRows.map((row) => [row.id, row.sort_order ?? 0]))
  await Promise.all(
    nextRows
      .filter((row) => previous.has(row.id) && previous.get(row.id) !== row.sort_order)
      .map((row) => adminApi.updateCollaboration(row.id, { sort_order: row.sort_order })),
  )
}

export function AdminCollaborationsPage() {
  const [items, setItems] = useState([])
  const [communities, setCommunities] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [modalOpen, setModalOpen] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [mobileMenuId, setMobileMenuId] = useState(null)
  const [desktopMenuId, setDesktopMenuId] = useState(null)
  const [statusTab, setStatusTab] = useState('all')
  const [searchInput, setSearchInput] = useState('')
  const [reordering, setReordering] = useState(false)
  const [importing, setImporting] = useState(false)
  const [saveError, setSaveError] = useState('')
  const firstFieldRef = useRef(null)
  const normalizedRef = useRef(false)

  async function loadAll(signal) {
    setLoading(true)
    try {
      const [collabRes, commRes] = await Promise.all([
        adminApi.getCollaborations(signal),
        adminApi.getCommunities({ page_size: 500 }, { signal }),
      ])
      if (signal?.aborted) return
      const loaded = Array.isArray(collabRes) ? collabRes : collabRes?.data || []
      setCommunities(commRes?.communities || commRes?.data || [])
      setError('')
      // Repair legacy duplicate sort orders once, then reload the clean list.
      if (!normalizedRef.current && hasDuplicateOrder(loaded)) {
        normalizedRef.current = true
        await persistOrderChanges(withSequentialOrders(loaded), loaded)
        if (signal?.aborted) return
        await loadAll(signal)
        return
      }
      setItems(sortByOrder(loaded))
    } catch (err) {
      if (signal?.aborted) return
      setError(err.message || 'Could not load collaborations.')
    } finally {
      if (!signal?.aborted) setLoading(false)
    }
  }

  useEffect(() => {
    const controller = new AbortController()
    loadAll(controller.signal)
    return () => controller.abort()
  }, [])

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

  useEffect(() => {
    if (!modalOpen) return undefined
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const frame = window.requestAnimationFrame(() => firstFieldRef.current?.focus())
    const onKeyDown = (event) => {
      if (event.key === 'Escape' && !saving) setModalOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      window.cancelAnimationFrame(frame)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [modalOpen, saving])

  function closeModal() {
    if (saving) return
    setModalOpen(false)
    setSaveError('')
  }

  async function handleImportDefaults() {
    setImporting(true)
    try {
      const result = await adminApi.importDefaultCollaborations()
      toast.success(`Imported ${result?.inserted ?? 0} post${result?.inserted === 1 ? '' : 's'}.`)
      await loadAll()
    } catch (err) {
      toast.error(err.message || 'Could not import collaboration posts.')
    } finally {
      setImporting(false)
    }
  }

  function openCreate() {
    setEditingId(null)
    setSaveError('')
    setForm({ ...EMPTY_FORM, sort_order: items.length })
    setModalOpen(true)
  }

  function openEdit(item) {
    setEditingId(item.id)
    setSaveError('')
    setForm({
      community_name: item.community_name || '',
      event_name: item.event_name || '',
      date_type: deriveDateType(item),
      event_date: item.event_date || '',
      event_end_date: item.event_end_date || '',
      date_label: item.date_label || '',
      post_url: item.post_url || '',
      image_url: item.image_url || '',
      sort_order: item.sort_order ?? 0,
      is_published: Boolean(item.is_published),
    })
    setModalOpen(true)
  }

  function changeDateType(nextType) {
    setSaveError('')
    setForm((prev) => ({
      ...prev,
      date_type: nextType,
      event_date: nextType === 'custom' ? '' : prev.event_date,
      event_end_date: nextType === 'range' ? prev.event_end_date : '',
      date_label: nextType === 'custom' ? prev.date_label : '',
    }))
  }

  async function handleImageUpload(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setSaveError('')
    setUploading(true)
    try {
      const compressed = await compressLogoToWebp(file, { maxDimension: 1000 })
      const res = await adminApi.uploadCollaborationImage({
        dataUrl: compressed.dataUrl,
        nameHint: form.event_name || form.community_name || file.name,
      })
      const url = res?.image_url || res?.data?.image_url || ''
      setForm((prev) => ({ ...prev, image_url: url }))
      toast.success('Image uploaded')
    } catch (err) {
      setSaveError(err.message || 'Could not upload image.')
    } finally {
      setUploading(false)
    }
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setSaveError('')

    const desiredOrder = Math.max(0, Math.min(items.length, Number(form.sort_order) || 0))
    const shiftedOthers = shiftOrdersFor(items, editingId, desiredOrder)
    const payload = {
      community_name: form.community_name.trim(),
      event_name: form.event_name.trim(),
      event_date: null,
      event_end_date: null,
      date_label: null,
      post_url: form.post_url.trim() || null,
      image_url: form.image_url.trim() || null,
      sort_order: desiredOrder,
      is_published: form.is_published,
    }

    if (!payload.community_name || !payload.event_name) {
      setSaveError('Community name and event name are required.')
      return
    }
    if (form.date_type === 'single') {
      if (!form.event_date) {
        setSaveError('Choose a date for a single-day event.')
        return
      }
      payload.event_date = form.event_date
    } else if (form.date_type === 'range') {
      if (!form.event_date || !form.event_end_date) {
        setSaveError('Choose both a start date and an end date.')
        return
      }
      if (form.event_end_date < form.event_date) {
        setSaveError('End date must be on or after the start date.')
        return
      }
      payload.event_date = form.event_date
      payload.event_end_date = form.event_end_date
    } else if (!form.date_label.trim()) {
      setSaveError('Enter custom date text, for example "Date TBC".')
      return
    } else {
      payload.date_label = form.date_label.trim()
    }

    const postCheck = validateHttpUrl(form.post_url)
    if (!postCheck.valid) {
      setSaveError(`Post link: ${postCheck.error}`)
      return
    }
    if (!isValidImageUrl(form.image_url)) {
      setSaveError('Image URL must be a valid http(s) URL or a local path.')
      return
    }

    setSaving(true)
    try {
      // Free the requested slot so the saved row has a unique sort order.
      await persistOrderChanges(shiftedOthers, items)
      if (editingId) {
        await adminApi.updateCollaboration(editingId, payload)
        toast.success('Collaboration updated')
      } else {
        await adminApi.createCollaboration(payload)
        toast.success('Collaboration added')
      }
      setModalOpen(false)
      await loadAll()
    } catch (err) {
      setSaveError(err.message || 'Could not save collaboration.')
      toast.error(err.message || 'Could not save collaboration.')
    } finally {
      setSaving(false)
    }
  }

  async function togglePublished(item) {
    try {
      await adminApi.updateCollaboration(item.id, { is_published: !item.is_published })
      toast.success(item.is_published ? 'Unpublished' : 'Published')
      await loadAll()
    } catch (err) {
      toast.error(err.message || 'Could not update status.')
    }
  }

  async function moveOrder(item, delta) {
    if (reordering) return
    const ordered = sortByOrder(items)
    const from = ordered.findIndex((row) => row.id === item.id)
    const to = Math.max(0, Math.min(ordered.length - 1, from + delta))
    if (from < 0 || from === to) return
    const moved = [...ordered]
    const [row] = moved.splice(from, 1)
    moved.splice(to, 0, row)
    const next = moved.map((entry, index) => ({ ...entry, sort_order: index }))
    setReordering(true)
    setError('')
    try {
      await persistOrderChanges(next, items)
      setItems(next)
      await loadAll()
    } catch (err) {
      const msg = err.message || 'Could not update order.'
      setError(msg)
      toast.error(msg)
    } finally {
      setReordering(false)
    }
  }

  async function handleDelete(item) {
    if (!window.confirm(`Delete "${item.event_name}"?`)) return
    try {
      await adminApi.deleteCollaboration(item.id)
      toast.success('Collaboration deleted')
      await loadAll()
    } catch (err) {
      toast.error(err.message || 'Could not delete collaboration.')
    }
  }

  const trimmedSearch = searchInput.trim().toLowerCase()
  const isFiltered = statusTab !== 'all' || Boolean(trimmedSearch)
  const publishedCount = items.filter((item) => item.is_published).length
  const hiddenCount = items.length - publishedCount
  const filteredItems = items.filter((item) => {
    if (statusTab === 'published' && !item.is_published) return false
    if (statusTab === 'hidden' && item.is_published) return false
    if (trimmedSearch) {
      const hay = `${item.event_name || ''} ${item.community_name || ''}`.toLowerCase()
      if (!hay.includes(trimmedSearch)) return false
    }
    return true
  })

  return (
    <div className="admin-page admin-collaborations-page ev-page cl-page">
      {/* Row 1: Heading + total + Add collaboration */}
      <div className="admin-page-heading ev-heading">
        <div className="ev-heading-title">
          <h1>Collaborations</h1>
          <span className="ev-heading-count admin-desktop-only" aria-label={`${items.length} total collaborations`}>
            {items.length}
          </span>
        </div>
        <button
          type="button"
          className="admin-primary-button admin-mobile-add-btn ev-add-btn"
          aria-label="Add collaboration"
          onClick={openCreate}
        >
          <Plus size={16} /><span className="venue-desktop-only">Add collaboration</span>
        </button>
      </div>

      {/* Desktop Row 2: Tabs with counts */}
      <div className="ev-tabs admin-desktop-only" role="tablist" aria-label="Filter collaborations">
        {[
          { key: 'all', label: 'All', count: items.length },
          { key: 'published', label: 'Published', count: publishedCount },
          { key: 'hidden', label: 'Hidden', count: hiddenCount },
        ].map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={statusTab === t.key}
            className={`ev-tab${statusTab === t.key ? ' is-selected' : ''}`}
            onClick={() => setStatusTab(t.key)}
          >
            <span>{t.label}</span>
            <span className="ev-tab-count">{t.count}</span>
          </button>
        ))}
      </div>

      {/* Desktop Row 3: Search */}
      <div className="ev-toolbar admin-desktop-only">
        <label className="admin-search ev-search">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search collaborations"
            aria-label="Search collaborations"
          />
        </label>
        {isFiltered && (
          <button
            type="button"
            className="ev-clear-filters"
            onClick={() => { setStatusTab('all'); setSearchInput('') }}
          >
            Clear filters
          </button>
        )}
      </div>

      {error && <div className="admin-alert" role="alert"><span>{error}</span></div>}

      {loading ? (
        <div className="admin-skeleton-list" role="status" aria-label="Loading collaborations">
          {Array.from({ length: 5 }).map((_, idx) => <div key={idx} className="admin-skeleton-row" />)}
        </div>
      ) : items.length === 0 ? (
        <div className="admin-empty">
          <strong>No collaborations yet.</strong>
          <span>Import the posts already published on the homepage.</span>
          <button type="button" className="admin-primary-button" onClick={handleImportDefaults} disabled={importing}>
            {importing ? 'Importing…' : 'Import existing posts'}
          </button>
        </div>
      ) : (
        <>
          {/* Desktop table: Order | Collaboration | Date | Status | Actions */}
          <div className="ev-table cl-table venue-desktop-only">
            <div className="cl-table-head" aria-hidden="true">
              <span>Order</span>
              <span>Collaboration</span>
              <span>Date</span>
              <span>Status</span>
              <span className="ev-col-actions">Actions</span>
            </div>
            {filteredItems.map((item, idx) => {
              const isFirst = idx === 0
              const isLast = idx === filteredItems.length - 1
              const disableMove = isFiltered || reordering
              return (
                <div className="cl-table-row" key={item.id}>
                  <div className="cl-cell-order">
                    <button
                      type="button"
                      className="cl-order-btn"
                      aria-label={`Move ${item.event_name} up`}
                      disabled={disableMove || isFirst}
                      onClick={() => moveOrder(item, -1)}
                    >
                      <ArrowUp size={14} />
                    </button>
                    <span className="cl-order-num vn-tabular">{idx + 1}</span>
                    <button
                      type="button"
                      className="cl-order-btn"
                      aria-label={`Move ${item.event_name} down`}
                      disabled={disableMove || isLast}
                      onClick={() => moveOrder(item, 1)}
                    >
                      <ArrowDown size={14} />
                    </button>
                  </div>

                  <div className="ev-cell-event">
                    {item.image_url ? (
                      <img className="cl-row-thumb" src={item.image_url} alt="" width={48} height={48} loading="lazy" />
                    ) : (
                      <span className="cl-row-thumb cl-row-thumb-empty">—</span>
                    )}
                    <div className="ev-row-copy">
                      <strong className="ev-row-title">{item.event_name}</strong>
                      <span className="ev-row-sub">{item.community_name}</span>
                    </div>
                  </div>

                  <div className="vn-cell-meta">
                    {formatCollaborationDate({
                      event_date: item.event_date,
                      event_end_date: item.event_end_date,
                      date_label: item.date_label,
                    }) || 'Date TBC'}
                  </div>

                  <div className="ev-cell-status">
                    <button
                      type="button"
                      className={`collab-status-pill ${item.is_published ? 'is-published' : 'is-draft'}`}
                      onClick={() => togglePublished(item)}
                      aria-label={item.is_published ? 'Hide collaboration' : 'Publish collaboration'}
                    >
                      {item.is_published ? 'Published' : 'Hidden'}
                    </button>
                  </div>

                  <div className="ev-cell-actions">
                    <div className="ev-row-menu-wrap">
                      <button
                        type="button"
                        className="ev-row-more-btn"
                        aria-label={`Actions for ${item.event_name}`}
                        aria-expanded={desktopMenuId === item.id}
                        aria-haspopup="menu"
                        onClick={() => setDesktopMenuId((curr) => (curr === item.id ? null : item.id))}
                      >
                        <MoreHorizontal size={17} />
                      </button>
                      {desktopMenuId === item.id && (
                        <div className="ev-row-menu" role="menu">
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setDesktopMenuId(null)
                              openEdit(item)
                            }}
                          >
                            <Pencil size={14} /> Edit
                          </button>
                          {item.post_url && (
                            <a
                              role="menuitem"
                              className="cl-menu-link"
                              href={item.post_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() => setDesktopMenuId(null)}
                            >
                              <ExternalLink size={14} /> Open post
                            </a>
                          )}
                          <button
                            type="button"
                            role="menuitem"
                            className="is-danger"
                            onClick={() => {
                              setDesktopMenuId(null)
                              handleDelete(item)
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
            {filteredItems.length === 0 && (
              <div className="admin-list-message">No collaborations match this filter.</div>
            )}
          </div>

        <div className="admin-mobile-list admin-mobile-only">
          {items.map((item) => (
            <AdminMobileListRow
              key={item.id}
              logo={item.image_url ? (
                <img className="admin-mobile-thumb" src={item.image_url} alt="" width={40} height={40} loading="lazy" />
              ) : null}
              title={item.event_name}
              subtitle={`${item.community_name} · ${item.is_published ? 'Published' : 'Draft'}`}
              actionLabel={`Actions for ${item.event_name}`}
              menuOpen={mobileMenuId === item.id}
              onToggleMenu={() => setMobileMenuId(mobileMenuId === item.id ? null : item.id)}
              onRowClick={() => {
                setMobileMenuId(null)
                openEdit(item)
              }}
              menuItems={[
                {
                  label: 'Edit',
                  icon: <Pencil size={14} />,
                  onClick: () => {
                    setMobileMenuId(null)
                    openEdit(item)
                  },
                },
                {
                  label: item.is_published ? 'Unpublish' : 'Publish',
                  icon: <Check size={14} />,
                  onClick: () => {
                    setMobileMenuId(null)
                    togglePublished(item)
                  },
                },
                {
                  label: 'Delete',
                  icon: <Trash2 size={14} />,
                  danger: true,
                  onClick: () => {
                    setMobileMenuId(null)
                    handleDelete(item)
                  },
                },
              ]}
            />
          ))}
        </div>
        </>
      )}

      {modalOpen && (
        <div
          className="event-preview-overlay collab-modal-overlay"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeModal()
          }}
        >
          <section
            className="event-preview-modal community-modal collab-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="collab-modal-title"
          >
            <div className="event-preview-top collab-modal-head">
              <div>
                <span className="admin-eyebrow">COLLABORATIONS</span>
                <h2 id="collab-modal-title">{editingId ? 'Edit collaboration' : 'Add collaboration'}</h2>
              </div>
              <button type="button" onClick={closeModal} disabled={saving} aria-label="Close modal">
                <X size={16} />
              </button>
            </div>

            <form className="collab-form" onSubmit={handleSubmit}>
              <div className="collab-form-grid">
                <label className="admin-field collab-field collab-field-wide">
                  Community name <span className="required-mark">*</span>
                  <input
                    ref={firstFieldRef}
                    type="text"
                    required
                    maxLength={160}
                    list="collab-communities-list"
                    value={form.community_name}
                    onChange={(event) => setForm((prev) => ({ ...prev, community_name: event.target.value }))}
                    placeholder="Select a community or type a name"
                  />
                  <datalist id="collab-communities-list">
                    {communities.map((community) => (
                      <option key={community.id} value={community.name} />
                    ))}
                  </datalist>
                </label>

                <label className="admin-field collab-field">
                  Event name <span className="required-mark">*</span>
                  <input
                    type="text"
                    required
                    maxLength={200}
                    value={form.event_name}
                    onChange={(event) => setForm((prev) => ({ ...prev, event_name: event.target.value }))}
                    placeholder="e.g. DevFest Hyderabad 2026"
                  />
                </label>

                <fieldset className="collab-date-section collab-field-wide">
                  <legend>Date type</legend>
                  <div className="collab-segmented" role="group" aria-label="Date type">
                    {DATE_TYPES.map((type) => (
                      <button
                        key={type.value}
                        type="button"
                        className={form.date_type === type.value ? 'is-active' : ''}
                        aria-pressed={form.date_type === type.value}
                        onClick={() => changeDateType(type.value)}
                      >
                        {type.label}
                      </button>
                    ))}
                  </div>

                  {form.date_type === 'single' && (
                    <label className="admin-field">
                      Date <span className="required-mark">*</span>
                      <input
                        type="date"
                        value={form.event_date}
                        onChange={(event) => setForm((prev) => ({ ...prev, event_date: event.target.value }))}
                      />
                    </label>
                  )}

                  {form.date_type === 'range' && (
                    <div className="collab-two-col">
                      <label className="admin-field">
                        Start date <span className="required-mark">*</span>
                        <input
                          type="date"
                          value={form.event_date}
                          onChange={(event) => setForm((prev) => ({ ...prev, event_date: event.target.value }))}
                        />
                      </label>
                      <label className="admin-field">
                        End date <span className="required-mark">*</span>
                        <input
                          type="date"
                          min={form.event_date || undefined}
                          value={form.event_end_date}
                          onChange={(event) => setForm((prev) => ({ ...prev, event_end_date: event.target.value }))}
                        />
                      </label>
                    </div>
                  )}

                  {form.date_type === 'custom' && (
                    <label className="admin-field">
                      Custom date text <span className="required-mark">*</span>
                      <input
                        type="text"
                        maxLength={80}
                        value={form.date_label}
                        onChange={(event) => setForm((prev) => ({ ...prev, date_label: event.target.value }))}
                        placeholder="e.g. Date TBC"
                      />
                    </label>
                  )}
                </fieldset>

                <label className="admin-field collab-field collab-field-wide">
                  Post link <span className="admin-field-optional">optional</span>
                  <input
                    type="url"
                    maxLength={2048}
                    value={form.post_url}
                    onChange={(event) => setForm((prev) => ({ ...prev, post_url: event.target.value }))}
                    placeholder="https://..."
                  />
                </label>

                <div className="collab-image-section collab-field-wide">
                  <div className="collab-image-preview">
                    {form.image_url ? (
                      <img src={form.image_url} alt="Collaboration preview" width={96} height={96} />
                    ) : (
                      <span>No image</span>
                    )}
                  </div>
                  <div className="collab-image-controls">
                    <label className="admin-field">
                      Image URL
                      <input
                        type="text"
                        maxLength={2048}
                        value={form.image_url}
                        onChange={(event) => setForm((prev) => ({ ...prev, image_url: event.target.value }))}
                        placeholder="https://... or /images/collaborations/..."
                      />
                    </label>
                    <label className="admin-secondary-button collab-upload-button">
                      {uploading ? <LoaderCircle className="spin" size={14} /> : <Upload size={14} />}
                      {uploading ? 'Uploading…' : 'Upload WebP'}
                      <input type="file" accept="image/*" hidden disabled={uploading} onChange={handleImageUpload} />
                    </label>
                  </div>
                </div>

                <label className="admin-field collab-field">
                  Sort order
                  <input
                    type="number"
                    min={0}
                    max={10000}
                    value={form.sort_order}
                    onChange={(event) => setForm((prev) => ({ ...prev, sort_order: event.target.value }))}
                  />
                </label>

                <div className="collab-published-field">
                  <span>Published</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={form.is_published}
                    className={`collab-switch${form.is_published ? ' is-on' : ''}`}
                    onClick={() => setForm((prev) => ({ ...prev, is_published: !prev.is_published }))}
                  >
                    <span />
                  </button>
                </div>
              </div>

              {saveError && <p className="admin-alert collab-form-error" role="alert">{saveError}</p>}

              <div className="collab-modal-footer">
                <button type="button" className="admin-secondary-button" onClick={closeModal} disabled={saving}>
                  Cancel
                </button>
                <button type="submit" className="admin-primary-button" disabled={saving || uploading}>
                  {saving ? <LoaderCircle className="spin" size={14} /> : <Check size={14} />}
                  {saving ? 'Saving…' : 'Save'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  )
}
