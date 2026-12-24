import { Fragment, useEffect, useState } from 'react'
import { AlertTriangle, Check, CheckCircle2, ChevronDown, ChevronRight, ExternalLink, GitMerge, LoaderCircle, Pencil, X } from 'lucide-react'
import { toast } from 'react-toastify'
import { adminApi } from '../../services/adminApi.js'

function shortHost(url) {
  try {
    return new URL(url).hostname.replace(/^www\./i, '')
  } catch {
    return url
  }
}

function LogoThumb({ url, name }) {
  const [failed, setFailed] = useState(false)
  if (!url || failed) {
    return <span className="admin-muted" style={{ fontSize: 12 }}>—</span>
  }
  return (
    <img
      src={url}
      alt={`${name} logo`}
      title={url}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      style={{
        width: 28,
        height: 28,
        objectFit: 'contain',
        borderRadius: 4,
        border: '1px solid var(--line)',
        background: 'rgba(255,255,255,0.04)',
      }}
    />
  )
}

export function SponsorImportModal({ open, onClose, onImported }) {
  const [groups, setGroups] = useState([])
  const [selectedKeys, setSelectedKeys] = useState(() => new Set())
  const [expandedKeys, setExpandedKeys] = useState(() => new Set())
  const [editingKey, setEditingKey] = useState(null)
  const [editingName, setEditingName] = useState('')
  const [loading, setLoading] = useState(false)
  const [importing, setImporting] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open) return undefined
    const controller = new AbortController()
    setLoading(true)
    setError('')
    setResult(null)
    setExpandedKeys(new Set())
    setEditingKey(null)
    adminApi.getSponsorImportPreview(controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return
        const list = (Array.isArray(res) ? res : res?.data || []).map((g) => ({
          ...g,
          sourceKeys: [g.key],
        }))
        setGroups(list)
        setSelectedKeys(new Set(list.map((g) => g.key)))
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.message || 'Could not load sponsor import preview.')
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [open])

  useEffect(() => {
    if (!open) return undefined
    const onKey = (e) => {
      if (e.key === 'Escape' && !importing) onClose?.()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, importing, onClose])

  if (!open) return null

  const allSelected = groups.length > 0 && selectedKeys.size === groups.length

  function toggleAll() {
    setSelectedKeys(allSelected ? new Set() : new Set(groups.map((g) => g.key)))
  }

  function toggleOne(key) {
    setSelectedKeys((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  function toggleExpanded(key) {
    setExpandedKeys((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  function saveRename(key) {
    const trimmed = editingName.trim()
    if (trimmed) {
      setGroups((prev) => prev.map((g) => (g.key === key ? { ...g, name: trimmed } : g)))
    }
    setEditingKey(null)
    setEditingName('')
  }

  function mergeSelected() {
    const toMerge = groups.filter((g) => selectedKeys.has(g.key))
    if (toMerge.length < 2) return
    const primary = toMerge[0]
    const mergedKeys = [...new Set(toMerge.flatMap((g) => g.sourceKeys || [g.key]))]
    const eventMap = new Map()
    const websites = new Set()
    const logoUrls = new Set()
    for (const g of toMerge) {
      for (const ev of g.events) {
        if (!eventMap.has(ev.id)) eventMap.set(ev.id, ev)
      }
      for (const w of g.websites || []) websites.add(w)
      for (const l of g.logo_urls || []) logoUrls.add(l)
    }
    const mergedGroup = {
      ...primary,
      sourceKeys: mergedKeys,
      events: [...eventMap.values()],
      websites: [...websites],
      logo_urls: [...logoUrls],
      website: [...websites][0] || null,
      logo_url: [...logoUrls][0] || null,
      differs_across_events: websites.size > 1 || logoUrls.size > 1,
    }
    const mergedKeySet = new Set(toMerge.map((g) => g.key))
    setGroups((prev) => prev.flatMap((g) => {
      if (g.key === primary.key) return [mergedGroup]
      if (mergedKeySet.has(g.key)) return []
      return [g]
    }))
    setSelectedKeys((prev) => {
      const next = new Set(prev)
      for (const k of mergedKeySet) {
        if (k !== primary.key) next.delete(k)
      }
      return next
    })
    toast.success(`Merged ${toMerge.length} groups into "${primary.name}".`)
  }

  async function handleConfirmImport() {
    const chosen = groups.filter((g) => selectedKeys.has(g.key))
    if (chosen.length === 0 || importing) return
    setImporting(true)
    setError('')
    try {
      const payload = chosen.map((g) => ({
        keys: g.sourceKeys || [g.key],
        name: g.name,
      }))
      const res = await adminApi.importSponsorsFromEvents(payload)
      const summary = res?.data || res
      setResult(summary)
      toast.success(`Imported ${summary.created_sponsors} sponsor(s) and ${summary.created_sponsorships} sponsorship(s).`)
      onImported?.(summary)
    } catch (err) {
      setError(err.message || 'Could not import sponsors.')
    } finally {
      setImporting(false)
    }
  }

  return (
    <div
      className="event-preview-overlay"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !importing) onClose?.()
      }}
    >
      <section
        className="event-preview-modal venue-modal"
        style={{ width: 'min(820px, 96vw)' }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="sponsor-import-title"
      >
        <header className="venue-modal-header">
          <div className="venue-modal-header-copy">
            <span className="admin-eyebrow">IMPORT</span>
            <h2 id="sponsor-import-title" className="venue-modal-title">
              Import sponsors from events
            </h2>
          </div>
          <button type="button" className="venue-modal-close" onClick={onClose} disabled={importing} aria-label="Close modal">
            <X size={16} />
          </button>
        </header>

        <div className="venue-modal-body" style={{ gap: 12 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <p className="admin-muted" style={{ margin: 0, fontSize: 13 }}>
              Scans active events with non-empty <code>public.events.sponsors</code>. Rename or merge groups before confirming.
            </p>
            {!result && !loading && selectedKeys.size >= 2 && (
              <button
                type="button"
                className="admin-secondary-button"
                style={{ height: 28, padding: '0 10px', fontSize: 12 }}
                onClick={mergeSelected}
              >
                <GitMerge size={13} /> Merge selected ({selectedKeys.size})
              </button>
            )}
          </div>

          {error && <div className="admin-alert" role="alert">{error}</div>}

          {result ? (
            <div style={{ display: 'grid', gap: 10, padding: 14, border: '1px solid var(--line)', borderRadius: 8, background: 'rgba(255,255,255,0.02)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
                <CheckCircle2 size={16} />
                <span>Import complete</span>
              </div>
              <p className="admin-muted" style={{ margin: 0, fontSize: 13 }}>
                Created {result.created_sponsors} sponsor(s), linked {result.linked_sponsors} existing, created {result.created_sponsorships} sponsorship(s)
                {result.skipped_sponsorships ? ` (${result.skipped_sponsorships} already linked)` : ''}.
              </p>
              {result.sponsors_needing_logo?.length > 0 && (
                <div style={{ display: 'grid', gap: 4 }}>
                  <strong style={{ fontSize: 12.5 }}>Sponsors still needing a logo ({result.sponsors_needing_logo.length}):</strong>
                  <p className="admin-muted" style={{ margin: 0, fontSize: 12.5 }}>
                    {result.sponsors_needing_logo.map((s) => s.name).join(', ')}
                  </p>
                </div>
              )}
            </div>
          ) : loading ? (
            <div className="venue-details-loading">
              <LoaderCircle className="spin" size={16} />
              <span>Scanning events…</span>
            </div>
          ) : groups.length === 0 ? (
            <p className="admin-muted" style={{ margin: 0 }}>No sponsors found in active events.</p>
          ) : (
            <div style={{ border: '1px solid var(--line)', borderRadius: 8, maxHeight: 'min(420px, 52vh)', overflowY: 'auto', overflowX: 'hidden' }}>
              <table style={{ tableLayout: 'fixed', width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead style={{ position: 'sticky', top: 0, zIndex: 1, background: 'var(--bg, #0d1530)' }}>
                  <tr style={{ borderBottom: '1px solid var(--line)', textAlign: 'left' }}>
                    <th style={{ padding: '9px 10px', width: 38 }}>
                      <input
                        type="checkbox"
                        aria-label="Select all sponsor groups"
                        checked={allSelected}
                        disabled={importing}
                        onChange={toggleAll}
                      />
                    </th>
                    <th style={{ padding: '9px 10px', width: '32%' }}>Sponsor</th>
                    <th style={{ padding: '9px 10px', width: 54 }}>Logo</th>
                    <th style={{ padding: '9px 10px', width: '22%' }}>Website</th>
                    <th style={{ padding: '9px 10px', width: '28%' }}>Events</th>
                  </tr>
                </thead>
                <tbody>
                  {groups.map((g) => {
                    const isExpanded = expandedKeys.has(g.key)
                    const isEditing = editingKey === g.key
                    return (
                      <Fragment key={g.key}>
                        <tr style={{ borderBottom: '1px solid var(--line)' }}>
                          <td style={{ padding: '9px 10px' }}>
                            <input
                              type="checkbox"
                              aria-label={`Select ${g.name}`}
                              checked={selectedKeys.has(g.key)}
                              disabled={importing}
                              onChange={() => toggleOne(g.key)}
                            />
                          </td>
                          <td style={{ padding: '9px 10px', overflow: 'hidden' }} title={g.name}>
                            {isEditing ? (
                              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                                <input
                                  type="text"
                                  autoFocus
                                  value={editingName}
                                  onChange={(e) => setEditingName(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') saveRename(g.key)
                                    if (e.key === 'Escape') setEditingKey(null)
                                  }}
                                  style={{ width: '100%', height: 26, padding: '0 6px', fontSize: 12.5 }}
                                />
                                <button type="button" className="admin-icon-button" aria-label="Save name" onClick={() => saveRename(g.key)}>
                                  <Check size={12} />
                                </button>
                              </div>
                            ) : (
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                <span style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{g.name}</span>
                                <button
                                  type="button"
                                  className="admin-icon-button"
                                  style={{ width: 22, height: 22, flexShrink: 0 }}
                                  aria-label={`Rename ${g.name}`}
                                  onClick={() => {
                                    setEditingKey(g.key)
                                    setEditingName(g.name)
                                  }}
                                >
                                  <Pencil size={11} />
                                </button>
                              </div>
                            )}
                            <span className="admin-muted" style={{ fontSize: 11.5 }}>
                              {g.status === 'link_existing' ? 'Will link to existing' : 'Will create new'}
                            </span>
                          </td>
                          <td style={{ padding: '9px 10px' }}>
                            <LogoThumb url={g.logo_url} name={g.name} />
                          </td>
                          <td style={{ padding: '9px 10px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {g.website ? (
                              <a
                                href={g.website}
                                target="_blank"
                                rel="noreferrer"
                                title={g.websites.join(', ')}
                                className="sponsor-website-link"
                                style={{ display: 'inline-flex', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                              >
                                {shortHost(g.website)} <ExternalLink size={10} style={{ flexShrink: 0 }} />
                              </a>
                            ) : (
                              <span className="admin-muted">—</span>
                            )}
                            {g.differs_across_events && (
                              <div title="Website or logo URL differs across events" style={{ display: 'inline-flex', alignItems: 'center', gap: 3, color: '#fbbf24', fontSize: 11, marginLeft: 6 }}>
                                <AlertTriangle size={11} /> Differs
                              </div>
                            )}
                          </td>
                          <td style={{ padding: '9px 10px' }}>
                            <button
                              type="button"
                              className="admin-secondary-button"
                              style={{ height: 26, padding: '0 8px', fontSize: 12 }}
                              aria-expanded={isExpanded}
                              onClick={() => toggleExpanded(g.key)}
                            >
                              {isExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                              {g.events.length} {g.events.length === 1 ? 'event' : 'events'} · {isExpanded ? 'Hide' : 'Show events'}
                            </button>
                          </td>
                        </tr>
                        {isExpanded && (
                          <tr style={{ borderBottom: '1px solid var(--line)', background: 'rgba(255,255,255,0.02)' }}>
                            <td colSpan={5} style={{ padding: '8px 14px 10px 48px' }}>
                              <ul style={{ margin: 0, paddingLeft: 16, display: 'grid', gap: 3, fontSize: 12.5 }}>
                                {g.events.map((ev) => (
                                  <li key={ev.id}>
                                    {ev.name} <span className="admin-muted">({ev.start_date || 'Date TBA'})</span>
                                  </li>
                                ))}
                              </ul>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <footer className="venue-modal-footer" style={{ justifyContent: 'space-between' }}>
          <span className="admin-muted" style={{ fontSize: 12.5 }}>
            {result ? 'Done' : `${selectedKeys.size} of ${groups.length} selected`}
          </span>
          <div style={{ display: 'inline-flex', gap: 8 }}>
            <button type="button" className="admin-secondary-button" onClick={onClose} disabled={importing}>
              Close
            </button>
            {!result && (
              <button
                type="button"
                className="admin-primary-button"
                disabled={loading || importing || selectedKeys.size === 0}
                onClick={handleConfirmImport}
              >
                {importing && <LoaderCircle className="spin" size={14} />}
                {importing ? 'Importing…' : 'Confirm import'}
              </button>
            )}
          </div>
        </footer>
      </section>
    </div>
  )
}
