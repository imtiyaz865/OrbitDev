import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { api } from '../services/api.js'
import { FIXED_CATEGORIES, categoryImageUrl, eventCategoryName, eventCategorySlug } from '../utils/eventCategory.js'
import { localDateString, shiftWeekend } from '../utils/weekends.js'
import { gsap, ScrollTrigger, runWithMotion, useGSAP } from '../utils/gsap.js'

const UPCOMING_WEEKENDS = 5



export function EventCategories({
  weekend,
  initialEvents = [],
  initialLoading = false,
  initialError = '',
}) {
  const sectionRef = useRef(null)
  const animatedCardsRef = useRef(false)

  const [failedSlugs, setFailedSlugs] = useState(() => new Set())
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

    const statsBySlug = new Map()
    for (const bucket of allBuckets) {
      for (const ev of bucket.events) {
        const slug = eventCategorySlug(eventCategoryName(ev))
        if (!slug) continue
        const existing = statsBySlug.get(slug)
        if (!existing) {
          statsBySlug.set(slug, { count: 1 })
        } else {
          existing.count += 1
        }
      }
    }

    return FIXED_CATEGORIES.map((cat) => {
      const stats = statsBySlug.get(cat.slug)
      const imgUrl = failedSlugs.has(cat.slug) ? '' : categoryImageUrl(cat.slug)
      return {
        ...cat,
        count: stats?.count || 0,
        imageUrl: imgUrl,
        href: `/events?category=${encodeURIComponent(cat.slug)}`,
      }
    })
  }, [currentKey, initialEvents, initialError, extraWeekends, failedSlugs])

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
    if (!bucketsReady || animatedCardsRef.current) return undefined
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
  }, { dependencies: [bucketsReady], scope: sectionRef })

  return (
    <section
      ref={sectionRef}
      className="orb-band orb-band-events"
      id="weekend-list"
      aria-labelledby="weekend-title"
    >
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

        <ul className="orb-cat-grid">
          {categories.map((cat, index) => (
            <li key={cat.slug} className="orb-cat-cell">
              <Link className="orb-cat-card" to={cat.href}>
                {cat.imageUrl ? (
                  <img
                    src={cat.imageUrl}
                    alt=""
                    width={400}
                    height={400}
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    onError={() => setFailedSlugs((prev) => new Set(prev).add(cat.slug))}
                    className="orb-cat-card-bg"
                  />
                ) : (
                  <div className="orb-cat-card-fallback" aria-hidden="true">
                    <svg viewBox="0 0 200 200" focusable="false">
                      <circle cx="155" cy="45" r="76" className="orb-cat-fallback-ring" />
                      <circle cx="155" cy="45" r="48" className="orb-cat-fallback-ring is-dashed" />
                    </svg>
                  </div>
                )}
                <div className="orb-cat-card-scrim" aria-hidden="true" />

                <div className="orb-cat-card-top">
                  <span className="orb-cat-index">{String(index + 1).padStart(2, '0')}</span>
                  {cat.count > 0 ? (
                    <span className="orb-cat-count">{cat.count} upcoming</span>
                  ) : (
                    <span className="orb-cat-count is-muted">Soon</span>
                  )}
                </div>

                <div className="orb-cat-card-bottom">
                  <h3 className="orb-cat-card-title">{cat.name}</h3>
                  <span className="orb-cat-arrow-btn" aria-hidden="true">
                    <ArrowUpRight className="orb-cat-arrow-icon" size={14} strokeWidth={1.75} />
                  </span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
