import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, Plus, Search } from 'lucide-react'
import { CommunityAvatar } from '../CommunityAvatar.jsx'
import { QuickAddCommunityModal } from './QuickAddCommunityModal.jsx'

export function CommunitySelect({
  communities = [],
  value = null,
  fallbackName = '',
  detectionHint = '',
  detectionMatchedName = '',
  loading = false,
  onSelectCommunity,
  onFallbackNameChange,
  onCommunityCreated,
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [modalOpen, setModalOpen] = useState(false)
  const containerRef = useRef(null)
  const searchRef = useRef(null)

  const selected = useMemo(
    () => communities.find((item) => item.id === value) || null,
    [communities, value],
  )

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return communities
    return communities.filter((item) => (
      item.name?.toLowerCase().includes(q)
      || item.slug?.toLowerCase().includes(q)
    ))
  }, [communities, query])

  useEffect(() => {
    if (!open) return undefined
    requestAnimationFrame(() => searchRef.current?.focus())
    function handleOutside(event) {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpen(false)
      }
    }
    function handleKey(event) {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', handleOutside)
    window.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      window.removeEventListener('keydown', handleKey)
    }
  }, [open])

  function chooseCommunity(community) {
    setOpen(false)
    setQuery('')
    onSelectCommunity?.(community)
  }

  return (
    <div className="community-select-wrap" ref={containerRef}>
      <div className="community-select-header">
        <span className="community-select-label">Community / organizer</span>
        <button
          type="button"
          className="community-add-shortcut"
          onClick={() => {
            setOpen(false)
            setModalOpen(true)
          }}
        >
          <Plus size={13} /> Add new community
        </button>
      </div>

      <button
        type="button"
        className={`community-select-trigger${open ? ' is-open' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        <span className="community-select-value">
          {selected ? (
            <>
              <CommunityAvatar name={selected.name} logoUrl={selected.logo_url} size={22} />
              <span>{selected.name}</span>
            </>
          ) : (
            <span className="community-select-placeholder">
              {loading ? 'Loading communities…' : 'Other / Not listed'}
            </span>
          )}
        </span>
        <ChevronDown size={15} className="community-select-caret" aria-hidden="true" />
      </button>

      {open && (
        <div className="community-select-popover" role="listbox" aria-label="Select community">
          <div className="community-select-search">
            <Search size={14} aria-hidden="true" />
            <input
              ref={searchRef}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search communities…"
              aria-label="Search communities"
            />
          </div>

          <div className="community-select-options">
            {filtered.map((item) => {
              const isSelected = item.id === value
              return (
                <button
                  key={item.id}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  className={`community-select-option${isSelected ? ' is-selected' : ''}`}
                  onClick={() => chooseCommunity(item)}
                >
                  <CommunityAvatar name={item.name} logoUrl={item.logo_url} size={24} />
                  <span className="community-select-option-name">{item.name}</span>
                  {isSelected && <Check size={14} aria-hidden="true" />}
                </button>
              )
            })}
            {filtered.length === 0 && (
              <div className="community-select-empty">No matching communities</div>
            )}
          </div>

          <div className="community-select-footer">
            <button
              type="button"
              role="option"
              aria-selected={!value}
              className={`community-select-option is-other${!value ? ' is-selected' : ''}`}
              onClick={() => chooseCommunity(null)}
            >
              <span className="community-select-option-name">Other / Not listed</span>
              {!value && <Check size={14} aria-hidden="true" />}
            </button>
          </div>
        </div>
      )}

      {detectionMatchedName && selected && (
        <p className="community-detection-hint is-matched">
          Auto-matched community: <strong>{detectionMatchedName}</strong>
        </p>
      )}
      {!selected && detectionHint && (
        <p className="community-detection-hint">{detectionHint}</p>
      )}

      {!selected && (
        <label className="admin-field community-fallback-field">
          Organizer name (plain-text fallback)
          <input
            type="text"
            value={fallbackName || ''}
            onChange={(event) => onFallbackNameChange?.(event.target.value)}
            placeholder="Optional organizer or host name"
          />
        </label>
      )}

      <QuickAddCommunityModal
        open={modalOpen}
        initialName={!selected ? fallbackName : ''}
        onClose={() => setModalOpen(false)}
        onCreated={(created) => {
          onCommunityCreated?.(created)
          onSelectCommunity?.(created)
        }}
      />
    </div>
  )
}
