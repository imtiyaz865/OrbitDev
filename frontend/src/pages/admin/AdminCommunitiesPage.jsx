import { useEffect, useRef, useState } from 'react'
import { Check, ExternalLink, Pencil, Plus, Search, Trash2, Users, X } from 'lucide-react'
import { toast } from 'react-toastify'
import { CommunityAvatar } from '../../components/CommunityAvatar.jsx'
import { CommunityFormFields } from '../../components/admin/CommunityFormFields.jsx'
import { QuickAddCommunityModal } from '../../components/admin/QuickAddCommunityModal.jsx'
import { adminApi } from '../../services/adminApi.js'
import { validateHttpUrl } from '../../utils/communityLogo.js'

const SEARCH_DEBOUNCE_MS = 220

function isAbort(err, signal) {
  return signal?.aborted || err?.name === 'AbortError'
}

function isIncomplete(community) {
  return !community.website?.trim() || !community.logo_url?.trim()
}

export function AdminCommunitiesPage() {
  const [communities, setCommunities] = useState([])
  const [counts, setCounts] = useState({ total: 0, incomplete: 0, complete: 0 })
  const [filter, setFilter] = useState('all')
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)

  const [addModalOpen, setAddModalOpen] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [editValues, setEditValues] = useState({ name: '', website: '', logo_url: '' })
  const [editSaving, setEditSaving] = useState(false)
  const [editError, setEditError] = useState('')

  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const dialogRef = useRef(null)

  useEffect(() => {
    const next = searchInput.trim()
    if (next === search) return undefined
    const timer = window.setTimeout(() => setSearch(next), SEARCH_DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [searchInput, search])

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    setLoading(true)
    adminApi.getCommunities({ search, filter, page_size: 500 }, { signal })
      .then((result) => {
        if (signal.aborted) return
        setCommunities(result.communities || [])
        setCounts(result.counts || { total: 0, incomplete: 0, complete: 0 })
        setError('')
      })
      .catch((err) => {
        if (!isAbort(err, signal)) setError(err.message)
      })
      .finally(() => {
        if (!signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [search, filter, refreshKey])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (deleteTarget && !dialog.open) dialog.showModal()
    if (!deleteTarget && dialog.open) dialog.close()
  }, [deleteTarget])

  function startInlineEdit(community) {
    setEditingId(community.id)
    setEditValues({
      name: community.name || '',
      website: community.website || '',
      logo_url: community.logo_url || '',
    })
    setEditError('')
  }

  function cancelInlineEdit() {
    if (editSaving) return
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

  const noTypeCount = communities.filter((item) => !item.audience_type).length

  const filterTabs = [
    { label: `All (${counts.total})`, value: 'all' },
    { label: `Incomplete (${counts.incomplete})`, value: 'incomplete' },
    { label: `Complete (${counts.complete})`, value: 'complete' },
    { label: `Type not set (${noTypeCount})`, value: 'no_type' },
  ]

  const displayedItems = filter === 'no_type'
    ? communities.filter((item) => !item.audience_type)
    : communities

  return (
    <div className="admin-page admin-communities-page">
      <div className="admin-page-heading">
        <div>
          <span className="admin-eyebrow">ECOSYSTEM</span>
          <h1>Communities</h1>
          <p>Manage Hyderabad communities, primary links, and logos. Use Incomplete to quickly fill missing details.</p>
        </div>
        <button type="button" className="admin-primary-button" onClick={() => setAddModalOpen(true)}>
          <Plus size={15} /> Add community
        </button>
      </div>

      <div className="event-library-controls">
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

        <div className="event-filter-tabs" role="group" aria-label="Filter communities">
          {filterTabs.map((tab) => (
            <button
              key={tab.value}
              type="button"
              className={filter === tab.value ? 'is-selected' : ''}
              aria-pressed={filter === tab.value}
              onClick={() => setFilter(tab.value)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <span className="admin-result-count">
          {communities.length} {communities.length === 1 ? 'community' : 'communities'}
        </span>
      </div>

      {error && <div className="admin-alert" role="alert">{error}</div>}

      <div className="community-library-list">
        <div className="community-library-head" aria-hidden="true">
          <span>COMMUNITY</span>
          <span>WEBSITE / SOCIAL LINK</span>
          <span>LOGO</span>
          <span>STATUS</span>
          <span />
        </div>

        {displayedItems.map((community) => {
          const incomplete = isIncomplete(community)
          const isEditing = editingId === community.id

          if (isEditing) {
            return (
              <form className="community-inline-editor" key={community.id} onSubmit={saveInlineEdit}>
                <div className="community-inline-editor-head">
                  <strong>Editing {community.name}</strong>
                  <button type="button" className="admin-row-action" onClick={cancelInlineEdit} disabled={editSaving} aria-label="Cancel editing">
                    <X size={14} />
                  </button>
                </div>
                {editError && <div className="admin-alert" role="alert">{editError}</div>}
                <CommunityFormFields values={editValues} onChange={setEditValues} disabled={editSaving} compact />
                <div className="community-inline-editor-actions">
                  <button type="button" className="admin-secondary-button" onClick={cancelInlineEdit} disabled={editSaving}>
                    Cancel
                  </button>
                  <button type="submit" className="admin-primary-button" disabled={editSaving || !editValues.name.trim()}>
                    <Check size={14} /> {editSaving ? 'Saving…' : 'Save'}
                  </button>
                </div>
              </form>
            )
          }

          return (
            <article className="community-library-row" key={community.id}>
              <div className="community-row-identity">
                <CommunityAvatar name={community.name} logoUrl={community.logo_url} size={38} />
                <div className="community-row-names">
                  <strong>{community.name}</strong>
                  <small>/{community.slug}</small>
                </div>
              </div>

              <div className="community-row-link">
                {community.website ? (
                  <a href={community.website} target="_blank" rel="noopener noreferrer">
                    <span>{community.website.replace(/^https?:\/\/(www\.)?/, '')}</span>
                    <ExternalLink size={12} aria-hidden="true" />
                  </a>
                ) : (
                  <button type="button" className="community-missing-pill" onClick={() => startInlineEdit(community)}>
                    + Add link
                  </button>
                )}
              </div>

              <div className="community-row-type">
                <select
                  aria-label={`Audience type for ${community.name}`}
                  value={community.audience_type || ''}
                  onChange={(event) => updateType(community, event.target.value)}
                >
                  <option value="">Not set</option>
                  <option value="student">Student</option>
                  <option value="professional">Professionals</option>
                </select>
              </div>

              <div className="community-row-logo-status">
                {community.logo_url ? (
                  <span className="community-ok-pill">Logo set</span>
                ) : (
                  <button type="button" className="community-missing-pill" onClick={() => startInlineEdit(community)}>
                    + Add logo
                  </button>
                )}
              </div>

              <div>
                <span className={`admin-status ${incomplete ? 'status-draft' : 'status-published'}`}>
                  <i />{incomplete ? 'Incomplete' : 'Complete'}
                </span>
              </div>

              <div className="library-row-actions">
                <button
                  type="button"
                  className="recent-event-action"
                  onClick={() => startInlineEdit(community)}
                  aria-label={`Edit ${community.name}`}
                >
                  <Pencil size={14} />
                </button>
                <button
                  type="button"
                  className="recent-event-action"
                  onClick={() => setDeleteTarget(community)}
                  aria-label={`Delete ${community.name}`}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </article>
          )
        })}

        {loading && <div className="admin-list-message">Loading communities…</div>}
        {!loading && !error && communities.length === 0 && (
          <div className="admin-empty">
            <Users size={20} />
            <strong>{search || filter !== 'all' ? 'No communities match this filter' : 'No communities yet'}</strong>
            <span>{search || filter !== 'all' ? 'Clear your search or switch filter tabs.' : 'Add your first community or run the seed import.'}</span>
          </div>
        )}
      </div>

      <QuickAddCommunityModal
        open={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        onCreated={() => setRefreshKey((key) => key + 1)}
      />

      <dialog
        className="event-confirm-dialog"
        ref={dialogRef}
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
