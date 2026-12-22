import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Globe, Instagram, Linkedin, Search, X } from 'lucide-react'
import { api } from '../services/api.js'
import { useSeo } from '../seo/useSeo.js'

const TYPE_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'student', label: 'Students' },
  { key: 'professional', label: 'Working professionals' },
]

function detectPlatform(url) {
  if (!url) return null
  const lower = url.toLowerCase()
  if (lower.includes('linkedin.com')) return 'linkedin'
  if (lower.includes('instagram.com')) return 'instagram'
  if (lower.includes('lu.ma') || lower.includes('luma.com')) return 'luma'
  return 'website'
}

function PlatformIcon({ platform }) {
  if (platform === 'linkedin') return <Linkedin size={13} strokeWidth={1.8} aria-hidden="true" />
  if (platform === 'instagram') return <Instagram size={13} strokeWidth={1.8} aria-hidden="true" />
  return <Globe size={13} strokeWidth={1.8} aria-hidden="true" />
}

function getInitials(name) {
  const words = String(name || '').trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return '?'
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase()
  return `${words[0][0]}${words[1][0]}`.toUpperCase()
}

function matchRank(name, query) {
  const lower = name.toLowerCase()
  const q = query.toLowerCase()
  if (!q) return 99
  if (lower.startsWith(q)) return 0
  const words = lower.split(/\s+/)
  if (words.some((w) => w.startsWith(q))) return 1
  if (lower.includes(q)) return 2
  return -1
}

function HighlightMatch({ text, query }) {
  const q = query.trim()
  if (!q) return text
  const idx = text.toLowerCase().indexOf(q.toLowerCase())
  if (idx === -1) return text
  return (
    <>
      {text.slice(0, idx)}
      <mark className="o-comm-highlight">{text.slice(idx, idx + q.length)}</mark>
      {text.slice(idx + q.length)}
    </>
  )
}

function CommunityCard({ community }) {
  const hasLink = Boolean(community.website)
  const platform = detectPlatform(community.website)
  const tagLabel = community.audience_type === 'student'
    ? 'Student'
    : community.audience_type === 'professional'
      ? 'Professionals'
      : null

  const cardInner = (
    <>
      <div className="o-comm-card-stage" aria-hidden={!community.logo_url}>
        {community.logo_url ? (
          <img
            src={community.logo_url}
            alt={`${community.name} logo`}
            width={200}
            height={200}
            loading="lazy"
            decoding="async"
            className="o-comm-card-logo"
          />
        ) : (
          <span className="o-comm-logo-initials">{getInitials(community.name)}</span>
        )}
      </div>

      <div className="o-comm-card-top">
        <div className="o-comm-card-badges">
          {tagLabel && <span className="o-comm-type-chip">{tagLabel}</span>}
          {community.event_count > 0 && (
            <span className="o-comm-event-count">{community.event_count}</span>
          )}
        </div>
        {hasLink && (
          <span className="o-comm-platform-icon" aria-hidden="true">
            <PlatformIcon platform={platform} />
          </span>
        )}
      </div>

      <div className="o-comm-card-bottom">
        <h2 className="o-comm-card-name">{community.name}</h2>
      </div>
    </>
  )

  if (hasLink) {
    return (
      <a
        className="o-comm-card is-linked"
        href={community.website}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`${community.name} (opens in a new tab)`}
      >
        {cardInner}
      </a>
    )
  }

  return <div className="o-comm-card">{cardInner}</div>
}

export function CommunitiesPage() {
  useSeo({
    title: 'Communities — The Orbit',
    description: 'Explore Hyderabad tech, design, and builder communities.',
  })

  const [searchParams, setSearchParams] = useSearchParams()
  const typeParam = searchParams.get('type')
  const activeType = typeParam === 'student' || typeParam === 'professional' ? typeParam : 'all'

  const [communities, setCommunities] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [inputValue, setInputValue] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [dropdownOpen, setDropdownOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)

  const listboxId = useId()
  const searchWrapRef = useRef(null)

  const [retryCount, setRetryCount] = useState(0)
  const retryLoad = useCallback(() => setRetryCount((c) => c + 1), [])

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError('')
    api.getCommunities(controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return
        const list = Array.isArray(res) ? res : res?.communities || []
        setCommunities(list)
        setError('')
      })
      .catch((err) => {
        if (controller.signal.aborted || err?.name === 'AbortError') return
        setError(err.message || 'Could not load communities.')
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [retryCount])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(inputValue.trim())
    }, 120)
    return () => window.clearTimeout(timer)
  }, [inputValue])

  useEffect(() => {
    const onPointerDown = (event) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(event.target)) {
        setDropdownOpen(false)
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [])

  const counts = useMemo(() => {
    let student = 0
    let professional = 0
    for (const c of communities) {
      if (c.audience_type === 'student') student += 1
      else if (c.audience_type === 'professional') professional += 1
    }
    return { all: communities.length, student, professional }
  }, [communities])

  const suggestions = useMemo(() => {
    const q = debouncedQuery
    if (!q) return []
    return communities
      .map((c) => ({ community: c, rank: matchRank(c.name, q) }))
      .filter((item) => item.rank >= 0)
      .sort((a, b) => a.rank - b.rank || a.community.name.localeCompare(b.community.name))
      .slice(0, 6)
      .map((item) => item.community)
  }, [communities, debouncedQuery])

  const filteredCommunities = useMemo(() => {
    const q = inputValue.trim().toLowerCase()
    return communities.filter((c) => {
      if (activeType !== 'all' && c.audience_type !== activeType) return false
      if (q && !c.name.toLowerCase().includes(q)) return false
      return true
    })
  }, [communities, activeType, inputValue])

  const setTypeFilter = (nextType) => {
    const next = new URLSearchParams(searchParams)
    if (nextType === 'all') next.delete('type')
    else next.set('type', nextType)
    setSearchParams(next, { replace: true })
  }

  const selectSuggestion = (community) => {
    setInputValue(community.name)
    setDebouncedQuery(community.name)
    setDropdownOpen(false)
    setActiveIndex(-1)
  }

  const handleKeyDown = (event) => {
    if (!dropdownOpen || suggestions.length === 0) {
      if (event.key === 'Escape') {
        setDropdownOpen(false)
      }
      return
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIndex((prev) => (prev + 1) % suggestions.length)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1))
    } else if (event.key === 'Enter' && activeIndex >= 0) {
      event.preventDefault()
      selectSuggestion(suggestions[activeIndex])
    } else if (event.key === 'Escape') {
      event.preventDefault()
      setDropdownOpen(false)
      setActiveIndex(-1)
    }
  }

  return (
    <main id="main" className="o-page o-communities-page">
      <div className="o-wrap">
        <header className="o-comm-header">
          <p className="orb-eyebrow is-accent">ECOSYSTEM</p>
          <h1 className="o-comm-title">Hyderabad Tech Communities</h1>
          <p className="o-comm-subtitle">
            {loading ? 'Loading communities…' : `${communities.length} communities`}
          </p>
        </header>

        <div className="o-comm-controls">
          <div className="o-comm-search-wrap" ref={searchWrapRef}>
            <div className="o-comm-search-box">
              <Search size={16} className="o-comm-search-icon" aria-hidden="true" />
              <input
                type="text"
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={dropdownOpen && suggestions.length > 0}
                aria-controls={listboxId}
                aria-activedescendant={activeIndex >= 0 ? `${listboxId}-opt-${activeIndex}` : undefined}
                placeholder="Search communities…"
                value={inputValue}
                onChange={(event) => {
                  setInputValue(event.target.value)
                  setDropdownOpen(true)
                  setActiveIndex(-1)
                }}
                onFocus={() => {
                  if (inputValue.trim()) setDropdownOpen(true)
                }}
                onKeyDown={handleKeyDown}
              />
              {inputValue && (
                <button
                  type="button"
                  className="o-comm-clear-btn"
                  aria-label="Clear search"
                  onClick={() => {
                    setInputValue('')
                    setDebouncedQuery('')
                    setDropdownOpen(false)
                    setActiveIndex(-1)
                  }}
                >
                  <X size={15} aria-hidden="true" />
                </button>
              )}
            </div>

            {dropdownOpen && suggestions.length > 0 && (
              <ul id={listboxId} role="listbox" className="o-comm-suggestions">
                {suggestions.map((item, idx) => (
                  <li
                    key={item.id}
                    id={`${listboxId}-opt-${idx}`}
                    role="option"
                    aria-selected={idx === activeIndex}
                    className={`o-comm-suggestion-row${idx === activeIndex ? ' is-active' : ''}`}
                    onPointerDown={(event) => {
                      event.preventDefault()
                      selectSuggestion(item)
                    }}
                  >
                    {item.logo_url ? (
                      <img src={item.logo_url} alt="" width={28} height={28} loading="lazy" />
                    ) : (
                      <span className="o-comm-suggestion-initials">{getInitials(item.name)}</span>
                    )}
                    <span className="o-comm-suggestion-name">
                      <HighlightMatch text={item.name} query={debouncedQuery} />
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="o-comm-filter-chips" role="group" aria-label="Filter by audience">
            {TYPE_FILTERS.map((f) => (
              <button
                key={f.key}
                type="button"
                className={`o-comm-chip${activeType === f.key ? ' is-active' : ''}`}
                aria-pressed={activeType === f.key}
                onClick={() => setTypeFilter(f.key)}
              >
                {f.label} ({counts[f.key]})
              </button>
            ))}
          </div>
        </div>

        {error ? (
          <div className="o-comm-empty o-comm-error" role="alert">
            <p>{error}</p>
            <button type="button" className="orb-retry-btn" onClick={retryLoad}>
              Try again
            </button>
          </div>
        ) : loading ? (
          <div className="o-comm-grid" aria-hidden="true">
            {Array.from({ length: 8 }).map((_, idx) => (
              <div key={idx} className="o-comm-card-skel" />
            ))}
          </div>
        ) : filteredCommunities.length === 0 ? (
          <p className="o-comm-empty">No communities found</p>
        ) : (
          <div className="o-comm-grid">
            {filteredCommunities.map((community) => (
              <CommunityCard key={community.id} community={community} />
            ))}
          </div>
        )}
      </div>
    </main>
  )
}
