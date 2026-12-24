import { useEffect, useMemo, useState } from 'react'
import { Building2, Plus, Search, Trash2 } from 'lucide-react'
import { toast } from 'react-toastify'
import { adminApi } from '../../services/adminApi.js'
import { SponsorFormModal } from './SponsorFormModal.jsx'

export function EventSponsorsField({ eventId, entries = [], onChange }) {
  const [allSponsors, setAllSponsors] = useState([])
  const [query, setQuery] = useState('')
  const [dropdownOpen, setDropdownOpen] = useState(false)
  const [linking, setLinking] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    adminApi.getSponsors({}, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setAllSponsors(Array.isArray(res) ? res : res?.data || [])
        }
      })
      .catch(() => {})
    return () => controller.abort()
  }, [])

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return allSponsors.slice(0, 8)
    return allSponsors.filter((s) => s.name.toLowerCase().includes(q)).slice(0, 8)
  }, [allSponsors, query])

  const hasExactMatch = useMemo(() => {
    const q = query.trim().toLowerCase()
    return q ? allSponsors.some((s) => s.name.trim().toLowerCase() === q) : true
  }, [allSponsors, query])

  async function attachSponsor(sponsor) {
    if (!sponsor?.id || linking) return
    setLinking(true)
    try {
      if (eventId && eventId !== 'new') {
        try {
          await adminApi.addSponsorship(sponsor.id, { event_id: eventId })
        } catch (err) {
          if (err.status !== 409) throw err
        }
      }
      const alreadyInList = entries.some(
        (item) => String(item?.name || '').trim().toLowerCase() === sponsor.name.trim().toLowerCase(),
      )
      if (!alreadyInList) {
        onChange([
          ...entries,
          {
            name: sponsor.name,
            website: sponsor.website || '',
            logo_url: sponsor.logo_path || '',
          },
        ])
      }
      setQuery('')
      setDropdownOpen(false)
      toast.success(`Linked sponsor "${sponsor.name}".`)
    } catch (err) {
      toast.error(err.message || 'Could not link sponsor.')
    } finally {
      setLinking(false)
    }
  }

  return (
    <details className="editor-disclosure" open={entries.length > 0}>
      <summary>Sponsors ({entries.length})</summary>
      <div className="editor-disclosure-content" style={{ display: 'grid', gap: 12 }}>
        <div style={{ position: 'relative' }}>
          <label className="admin-search" style={{ width: '100%' }}>
            <Search size={15} />
            <input
              type="search"
              disabled={linking}
              placeholder="Search sponsors by name to link…"
              value={query}
              onFocus={() => setDropdownOpen(true)}
              onBlur={() => window.setTimeout(() => setDropdownOpen(false), 180)}
              onChange={(e) => {
                setQuery(e.target.value)
                setDropdownOpen(true)
              }}
            />
          </label>

          {dropdownOpen && (
            <div
              style={{
                position: 'absolute',
                top: '100%',
                left: 0,
                right: 0,
                zIndex: 20,
                marginTop: 4,
                border: '1px solid var(--line)',
                borderRadius: 8,
                background: 'var(--bg, #0d1530)',
                maxHeight: 240,
                overflowY: 'auto',
              }}
            >
              {matches.map((sp) => (
                <button
                  key={sp.id}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => attachSponsor(sp)}
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '8px 12px',
                    border: 0,
                    borderBottom: '1px solid var(--line)',
                    background: 'transparent',
                    color: 'inherit',
                    textAlign: 'left',
                    cursor: 'pointer',
                    fontSize: 13,
                  }}
                >
                  {sp.logo_path ? (
                    <img src={sp.logo_path} alt="" style={{ width: 22, height: 22, objectFit: 'contain', borderRadius: 4 }} />
                  ) : (
                    <Building2 size={16} style={{ opacity: 0.6 }} />
                  )}
                  <span style={{ fontWeight: 600 }}>{sp.name}</span>
                  {sp.industry && <span className="admin-muted" style={{ fontSize: 12 }}>· {sp.industry}</span>}
                </button>
              ))}
              {!hasExactMatch && (
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setDropdownOpen(false)
                    setCreateOpen(true)
                  }}
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '9px 12px',
                    border: 0,
                    background: 'rgba(96, 165, 250, 0.08)',
                    color: 'var(--accent, #60a5fa)',
                    textAlign: 'left',
                    cursor: 'pointer',
                    fontSize: 13,
                    fontWeight: 600,
                  }}
                >
                  <Plus size={14} /> Add new sponsor &ldquo;{query.trim()}&rdquo;
                </button>
              )}
            </div>
          )}
        </div>

        {entries.length > 0 && (
          <div style={{ display: 'grid', gap: 6 }}>
            {entries.map((entry, idx) => (
              <div
                key={`${entry.name}-${idx}`}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  padding: '8px 12px',
                  border: '1px solid var(--line)',
                  borderRadius: 8,
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <strong style={{ fontSize: 13.5 }}>{entry.name}</strong>
                  {entry.website && (
                    <div className="admin-muted" style={{ fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {entry.website}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  className="admin-icon-button"
                  aria-label={`Remove ${entry.name}`}
                  onClick={() => onChange(entries.filter((_, i) => i !== idx))}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <SponsorFormModal
        open={createOpen}
        sponsor={query.trim() ? { name: query.trim() } : null}
        onClose={() => setCreateOpen(false)}
        onSaved={async (created) => {
          setAllSponsors((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)))
          await attachSponsor(created)
        }}
      />
    </details>
  )
}
