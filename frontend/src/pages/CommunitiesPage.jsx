import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowUpRight,
  Calendar,
  Globe,
  Instagram,
  Linkedin,
  MessageCircle,
  Search,
  Sparkles,
  Users,
  X,
  Youtube,
} from 'lucide-react'
import { CommunityAvatar } from '../components/CommunityAvatar.jsx'
import { usePageTransition } from '../hooks/PageTransitionContext.jsx'
import { api } from '../services/api.js'
import { useSeo } from '../seo/useSeo.js'
import { validateHttpUrl } from '../utils/communityLogo.js'
import { gsap, runWithMotion, useGSAP } from '../utils/gsap.js'

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')
const SKELETON_ITEMS = Array.from({ length: 8 }, (_, index) => index)

function detectPlatform(url) {
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/^(?:www|m|mobile)\./, '')
    if (host.includes('linkedin.com')) return { label: 'LinkedIn', Icon: Linkedin }
    if (host.includes('instagram.com')) return { label: 'Instagram', Icon: Instagram }
    if (host.includes('whatsapp.com')) return { label: 'WhatsApp', Icon: MessageCircle }
    if (host.includes('youtube.com') || host === 'youtu.be') return { label: 'YouTube', Icon: Youtube }
    if (host === 'x.com' || host.includes('twitter.com')) return { label: 'X', Icon: Globe }
    if (host.includes('meetup.com')) return { label: 'Meetup', Icon: Users }
    if (host === 'lu.ma' || host.includes('luma.com')) return { label: 'Luma', Icon: Sparkles }
    return { label: 'Website', Icon: Globe }
  } catch {
    return { label: 'Website', Icon: Globe }
  }
}

function startingLetter(name) {
  const first = String(name || '').trim().charAt(0).toUpperCase()
  return /^[A-Z]$/.test(first) ? first : '#'
}

function CommunityCard({ community, anchorId }) {
  const link = validateHttpUrl(community.website).url
  const platform = link ? detectPlatform(link) : null
  const PlatformIcon = platform?.Icon || Globe
  const eventCount = Number(community.event_count) || 0

  const inner = (
    <>
      <div className="o-community-card-top">
        <CommunityAvatar
          name={community.name}
          logoUrl={community.logo_url}
          className="o-community-avatar"
          size={48}
        />
        {link && (
          <span className="o-community-arrow" aria-hidden="true">
            <ArrowUpRight size={16} strokeWidth={1.75} />
          </span>
        )}
      </div>

      <h2 className="o-community-name">{community.name}</h2>

      <div className="o-community-footer">
        {platform ? (
          <span className="o-community-platform">
            <PlatformIcon size={13} strokeWidth={1.75} aria-hidden="true" />
            <span>{platform.label}</span>
          </span>
        ) : (
          <span className="o-community-platform is-muted">Hyderabad</span>
        )}
        {eventCount > 0 && (
          <span className="o-community-events" title={`${eventCount} ${eventCount === 1 ? 'event' : 'events'} hosted`}>
            <Calendar size={12} strokeWidth={1.75} aria-hidden="true" />
            <span>{eventCount}</span>
          </span>
        )}
      </div>
    </>
  )

  return (
    <li className="o-community-item" id={anchorId || undefined}>
      {link ? (
        <a
          className="o-community-card is-linked"
          href={link}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`${community.name} on ${platform.label} (opens in a new tab)`}
        >
          {inner}
        </a>
      ) : (
        <article className="o-community-card is-unlinked" aria-label={community.name}>
          {inner}
        </article>
      )}
    </li>
  )
}

export function CommunitiesPage() {
  const pageRef = useRef(null)
  const { skipInitialPageMotion } = usePageTransition()
  const enteredViaTransitionRef = useRef(skipInitialPageMotion)
  const [communities, setCommunities] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')

  useSeo({
    title: 'Hyderabad’s Tech Communities · The Orbit',
    description: 'Explore Hyderabad’s active tech communities, developer user groups, AI collectives, and student chapters hosting meetups and workshops.',
    path: '/communities',
  })

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    api.getCommunities(controller.signal)
      .then((rows) => {
        if (!controller.signal.aborted) {
          const sorted = (Array.isArray(rows) ? rows : [])
            .slice()
            .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), undefined, { sensitivity: 'base' }))
          setCommunities(sorted)
          setError('')
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted && err.name !== 'AbortError') {
          setError(err.message || 'Could not load communities.')
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return communities
    return communities.filter((item) => item.name?.toLowerCase().includes(q))
  }, [communities, search])

  const letterAnchors = useMemo(() => {
    const map = new Map()
    for (const item of filtered) {
      const letter = startingLetter(item.name)
      if (!map.has(letter)) map.set(letter, item.id)
    }
    return map
  }, [filtered])

  const activeLetters = useMemo(() => new Set(letterAnchors.keys()), [letterAnchors])

  useGSAP(() => {
    if (enteredViaTransitionRef.current) return undefined
    return runWithMotion(({ motion }) => {
      if (!motion) return
      const heroTl = gsap.timeline({ defaults: { ease: 'power3.out' } })
      heroTl
        .from('.o-page-hero .o-label', { y: 12, autoAlpha: 0, duration: 0.42, clearProps: 'transform,opacity,visibility' })
        .from('.o-page-hero .o-h1', { y: 20, autoAlpha: 0, duration: 0.56, clearProps: 'transform,opacity,visibility' }, '-=0.24')
        .from('.o-page-hero .o-lead', { y: 14, autoAlpha: 0, duration: 0.48, clearProps: 'transform,opacity,visibility' }, '-=0.32')
    })
  }, { scope: pageRef })

  useGSAP(() => {
    if (loading || error || filtered.length === 0) return undefined
    return runWithMotion(({ motion }) => {
      if (!motion) return
      gsap.from('.o-community-item', {
        y: 16,
        autoAlpha: 0,
        duration: 0.44,
        stagger: { amount: 0.35, from: 'start' },
        ease: 'power2.out',
        clearProps: 'transform,opacity,visibility',
      })
    })
  }, { dependencies: [loading, error], scope: pageRef })

  function jumpToLetter(letter) {
    const targetId = `comm-letter-${letter === '#' ? 'num' : letter}`
    const target = document.getElementById(targetId)
    if (!target) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    target.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' })
  }

  return (
    <div ref={pageRef} className="tone-dark o-communities-page">
      <section className="tone-dark o-page-hero" aria-labelledby="communities-title">
        <div className="o-wrap">
          <div className="o-communities-eyebrow-row">
            <p className="o-label">COMMUNITIES</p>
            {!loading && !error && communities.length > 0 && (
              <span className="o-communities-count-badge" aria-label={`${communities.length} communities listed`}>
                {communities.length} {communities.length === 1 ? 'community' : 'communities'}
              </span>
            )}
          </div>
          <h1 id="communities-title" className="o-h1">
            Hyderabad’s <em>Tech Communities</em>
          </h1>
          <p className="o-lead">
            Developer groups, AI collectives, and builder chapters shaping the city’s tech scene.
          </p>
        </div>
      </section>

      <section className="tone-dark o-section o-communities-section" aria-label="Communities directory">
        <div className="o-wrap">
          <div className="o-communities-controls">
            <label className="o-communities-search">
              <Search size={16} aria-hidden="true" />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search communities by name…"
                aria-label="Search communities by name"
              />
              {search && (
                <button
                  type="button"
                  className="o-communities-search-clear"
                  onClick={() => setSearch('')}
                  aria-label="Clear search"
                >
                  <X size={14} />
                </button>
              )}
            </label>

            {!loading && !error && (
              <span className="o-communities-result-label" aria-live="polite">
                {search.trim()
                  ? `${filtered.length} of ${communities.length} communities`
                  : `${communities.length} communities · A–Z`}
              </span>
            )}
          </div>

          {!loading && !error && communities.length >= 12 && (
            <nav className="o-communities-az" aria-label="Jump to letter">
              {ALPHABET.map((letter) => {
                const available = activeLetters.has(letter)
                return (
                  <button
                    key={letter}
                    type="button"
                    disabled={!available}
                    className={`o-az-btn${available ? '' : ' is-disabled'}`}
                    onClick={() => jumpToLetter(letter)}
                    aria-label={`Jump to communities starting with ${letter}`}
                  >
                    {letter}
                  </button>
                )
              })}
            </nav>
          )}

          {loading && (
            <ul className="o-communities-grid" aria-label="Loading communities">
              {SKELETON_ITEMS.map((item) => (
                <li key={item} className="o-community-item" aria-hidden="true">
                  <div className="o-community-card is-skeleton">
                    <div className="o-community-card-top">
                      <span className="o-community-skel-avatar" />
                    </div>
                    <span className="o-community-skel-title" />
                    <span className="o-community-skel-meta" />
                  </div>
                </li>
              ))}
            </ul>
          )}

          {!loading && error && (
            <div className="o-communities-state" role="alert">
              <p>{error}</p>
            </div>
          )}

          {!loading && !error && filtered.length === 0 && (
            <div className="o-communities-state">
              <p>{search.trim() ? `No communities match “${search.trim()}”.` : 'No communities listed yet.'}</p>
              {search.trim() && (
                <button type="button" className="o-button o-button-light o-communities-reset" onClick={() => setSearch('')}>
                  Show all communities
                </button>
              )}
            </div>
          )}

          {!loading && !error && filtered.length > 0 && (
            <ul className="o-communities-grid">
              {filtered.map((community) => {
                const letter = startingLetter(community.name)
                const isFirstForLetter = letterAnchors.get(letter) === community.id
                const anchorId = isFirstForLetter ? `comm-letter-${letter === '#' ? 'num' : letter}` : undefined
                return <CommunityCard key={community.id} community={community} anchorId={anchorId} />
              })}
            </ul>
          )}
        </div>
      </section>
    </div>
  )
}
