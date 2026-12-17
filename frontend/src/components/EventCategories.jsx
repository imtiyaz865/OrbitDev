import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { api } from '../services/api.js'
import { eventCategoryName, eventCategorySlug } from '../utils/eventCategory.js'
import { localDateString, shiftWeekend } from '../utils/weekends.js'
import { gsap, ScrollTrigger, runWithMotion, useGSAP } from '../utils/gsap.js'

const UPCOMING_WEEKENDS = 5

const CATEGORY_META = {
  meetup: {
    subtitle: 'Local developer gatherings & talks',
    tone: 'meetup',
  },
  'tech-event': {
    subtitle: 'Community sessions across the city',
    tone: 'tech',
  },
  workshop: {
    subtitle: 'Hands-on labs & guided building',
    tone: 'workshop',
  },
  networking: {
    subtitle: 'Founder mixers & peer circles',
    tone: 'networking',
  },
  conference: {
    subtitle: 'Full-day tracks & keynote stages',
    tone: 'conference',
  },
  hackathon: {
    subtitle: 'Timed sprints & team builds',
    tone: 'tech',
  },
  buildathon: {
    subtitle: 'Weekend product shipping sessions',
    tone: 'workshop',
  },
  webinar: {
    subtitle: 'Live online sessions & demos',
    tone: 'networking',
  },
  'tech-talk': {
    subtitle: 'Deep dives & speaker panels',
    tone: 'meetup',
  },
  competition: {
    subtitle: 'Challenges & coding contests',
    tone: 'conference',
  },
}

function CategoryVisual({ slug }) {
  switch (slug) {
    case 'meetup':
      return (
        <svg viewBox="0 0 64 28" focusable="false">
          <circle cx="18" cy="14" r="9" className="orb-cat-art-stroke" />
          <circle cx="30" cy="14" r="9" className="orb-cat-art-stroke is-soft" />
          <circle cx="42" cy="14" r="6" className="orb-cat-art-stroke is-dashed" />
          <circle cx="18" cy="14" r="2.2" className="orb-cat-art-dot" />
          <circle cx="30" cy="14" r="2" className="orb-cat-art-dot is-soft" />
        </svg>
      )
    case 'tech-event':
      return (
        <svg viewBox="0 0 64 28" focusable="false">
          <line x1="6" y1="8" x2="58" y2="8" className="orb-cat-art-stroke is-soft" />
          <line x1="6" y1="20" x2="58" y2="20" className="orb-cat-art-stroke is-soft" />
          <rect x="20" y="5" width="18" height="18" rx="3" className="orb-cat-art-stroke" />
          <path d="M26 14h6M29 11v6" className="orb-cat-art-stroke" />
          <circle cx="48" cy="8" r="2" className="orb-cat-art-dot" />
        </svg>
      )
    case 'workshop':
      return (
        <svg viewBox="0 0 64 28" focusable="false">
          <rect x="10" y="5" width="24" height="14" rx="2.5" className="orb-cat-art-stroke is-soft" />
          <rect x="22" y="9" width="26" height="14" rx="2.5" className="orb-cat-art-stroke" />
          <line x1="28" y1="15" x2="42" y2="15" className="orb-cat-art-stroke is-soft" />
          <circle cx="44" cy="19" r="2" className="orb-cat-art-dot" />
        </svg>
      )
    case 'networking':
      return (
        <svg viewBox="0 0 64 28" focusable="false">
          <line x1="12" y1="18" x2="28" y2="10" className="orb-cat-art-stroke is-soft" />
          <line x1="28" y1="10" x2="46" y2="18" className="orb-cat-art-stroke is-soft" />
          <line x1="28" y1="10" x2="36" y2="22" className="orb-cat-art-stroke is-dashed" />
          <circle cx="28" cy="10" r="5" className="orb-cat-art-stroke" />
          <circle cx="28" cy="10" r="2" className="orb-cat-art-dot" />
          <circle cx="12" cy="18" r="2" className="orb-cat-art-dot is-soft" />
          <circle cx="46" cy="18" r="2" className="orb-cat-art-dot is-soft" />
        </svg>
      )
    case 'conference':
    default:
      return (
        <svg viewBox="0 0 64 28" focusable="false">
          <path d="M10 23a22 22 0 0 1 44 0" className="orb-cat-art-stroke is-soft" />
          <path d="M18 23a14 14 0 0 1 28 0" className="orb-cat-art-stroke" />
          <path d="M25 23a7 7 0 0 1 14 0" className="orb-cat-art-stroke is-dashed" />
          <circle cx="32" cy="23" r="2.2" className="orb-cat-art-dot" />
        </svg>
      )
  }
}

export function EventCategories({
  weekend,
  initialEvents = [],
  initialLoading = false,
  initialError = '',
}) {
  const sectionRef = useRef(null)
  const animatedCardsRef = useRef(false)

  const currentKey = localDateString(weekend.start)
  const [extraWeekends, setExtraWeekends] = useState({ key: '', buckets: [], loading: true })

  useEffect(() => {
    const controller = new AbortController()
    setExtraWeekends({ key: currentKey, buckets: [], loading: true })

    const futureOffsets = Array.from({ length: UPCOMING_WEEKENDS - 1 }, (_, i) => i + 1)
    Promise.allSettled(
      futureOffsets.map(async (offset) => {
        const target = shiftWeekend(weekend, offset)
        const start = localDateString(target.start)
        const end = localDateString(target.end)
        const result = await api.getWeekendEvents(start, end, controller.signal)
        const list = Array.isArray(result) ? result : result?.events || []
        return { start, events: list }
      }),
    ).then((results) => {
      if (controller.signal.aborted) return
      const buckets = results
        .filter((item) => item.status === 'fulfilled')
        .map((item) => item.value)
      setExtraWeekends({ key: currentKey, buckets, loading: false })
    })

    return () => controller.abort()
  }, [currentKey]) // eslint-disable-line react-hooks/exhaustive-deps

  const bucketsReady = !initialLoading && (!extraWeekends.loading || extraWeekends.key !== currentKey)

  const categories = useMemo(() => {
    const allBuckets = [
      { start: currentKey, events: initialError ? [] : initialEvents },
      ...(extraWeekends.key === currentKey ? extraWeekends.buckets : []),
    ]

    const map = new Map()
    for (const bucket of allBuckets) {
      for (const ev of bucket.events) {
        const name = eventCategoryName(ev)
        const existing = map.get(name)
        if (!existing) {
          map.set(name, {
            name,
            slug: eventCategorySlug(name),
            count: 1,
            firstWeekend: bucket.start,
          })
        } else {
          existing.count += 1
        }
      }
    }

    return [...map.values()]
      .sort((a, b) => (b.count - a.count) || a.name.localeCompare(b.name))
      .map((entry) => {
        const meta = CATEGORY_META[entry.slug] || {
          subtitle: 'Curated Hyderabad tech sessions',
          tone: 'meetup',
        }
        return {
          ...entry,
          subtitle: meta.subtitle,
          tone: meta.tone,
          href: entry.firstWeekend === currentKey
            ? `/events?category=${encodeURIComponent(entry.slug)}`
            : `/events?weekend=${encodeURIComponent(entry.firstWeekend)}&category=${encodeURIComponent(entry.slug)}`,
        }
      })
  }, [currentKey, initialEvents, initialError, extraWeekends])

  useGSAP(() => {
    return runWithMotion(({ motion }) => {
      if (!motion) return

      gsap.from('#weekend-list .orb-cat-head > *', {
        y: 16,
        opacity: 0,
        duration: 0.55,
        stagger: 0.06,
        clearProps: 'transform,opacity',
        scrollTrigger: { trigger: '#weekend-list', start: 'top 86%', once: true },
      })
    })
  }, { scope: sectionRef })

  useGSAP(() => {
    if (categories.length === 0 || animatedCardsRef.current) return undefined
    animatedCardsRef.current = true
    return runWithMotion(({ motion }) => {
      if (!motion) return

      gsap.from('.orb-cat-card', {
        y: 14,
        opacity: 0,
        duration: 0.45,
        stagger: 0.05,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
        scrollTrigger: {
          trigger: '.orb-cat-grid',
          start: 'top 88%',
          once: true,
        },
      })
      ScrollTrigger.refresh()
    })
  }, { dependencies: [categories.length], scope: sectionRef })

  const isLoading = initialLoading || (categories.length === 0 && !bucketsReady)

  return (
    <section
      ref={sectionRef}
      className="orb-band orb-band-events"
      id="weekend-list"
      aria-labelledby="weekend-title"
    >
      <div className="orb-cat-bg-orbit" aria-hidden="true">
        <svg viewBox="0 0 920 420" focusable="false">
          <circle cx="760" cy="80" r="240" className="orb-cat-bg-ring" />
          <circle cx="760" cy="80" r="150" className="orb-cat-bg-ring is-dashed" />
        </svg>
      </div>

      <div className="o-wrap orb-cat-wrap">
        <header className="orb-editorial-head is-split orb-cat-head">
          <div>
            <p className="orb-eyebrow is-accent">EXPLORE BY FORMAT</p>
            <h2 id="weekend-title" className="orb-editorial-h2">
              Find your kind of <em>event.</em>
            </h2>
            <p className="orb-editorial-sub">
              Meetups to hackathons, all happening in Hyderabad.
            </p>
          </div>

          <Link className="orb-cat-guide-link" to="/events">
            Full weekend guide
          </Link>
        </header>

        {isLoading ? (
          <div className="orb-cat-grid" aria-hidden="true">
            {[0, 1, 2, 3, 4].map((idx) => (
              <div key={idx} className="orb-cat-card-skel">
                <span className="orb-cat-skel-pill" />
                <span className="orb-cat-skel-title" />
                <span className="orb-cat-skel-sub" />
              </div>
            ))}
          </div>
        ) : categories.length > 0 ? (
          <ul className="orb-cat-grid">
            {categories.map((cat, index) => (
              <li key={cat.name} className="orb-cat-cell">
                <Link
                  className={`orb-cat-card is-tone-${cat.tone}`}
                  to={cat.href}
                >
                  <div className="orb-cat-card-top">
                    <span className="orb-cat-index">{String(index + 1).padStart(2, '0')}</span>
                    {cat.count > 0 ? (
                      <span className="orb-cat-count">{cat.count} upcoming</span>
                    ) : (
                      <span className="orb-cat-count is-muted">Coming soon</span>
                    )}
                  </div>

                  <div className="orb-cat-card-art" aria-hidden="true">
                    <CategoryVisual slug={cat.slug} />
                  </div>

                  <div className="orb-cat-card-bottom">
                    <div className="orb-cat-card-copy">
                      <h3 className="orb-cat-card-title">{cat.name}</h3>
                      <p className="orb-cat-card-sub">{cat.subtitle}</p>
                    </div>

                    <span className="orb-cat-arrow-btn" aria-hidden="true">
                      <ArrowUpRight className="orb-cat-arrow-icon" size={14} strokeWidth={1.75} />
                    </span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <div className="orb-cat-empty">
            <p className="orb-cat-empty-text">
              Upcoming categories appear here as new weekend schedules publish.
            </p>
            <Link className="orb-cat-guide-link" to="/events">
              Browse the weekend guide
            </Link>
          </div>
        )}
      </div>
    </section>
  )
}
