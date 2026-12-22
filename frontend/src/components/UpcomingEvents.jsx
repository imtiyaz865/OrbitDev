import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, ArrowUpRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { EventCard, EventCardSkeleton } from './EventCard.jsx'
import { api } from '../services/api.js'
import { formatEventTimeInIndia } from '../utils/times.js'
import { localDateString, shiftWeekend } from '../utils/weekends.js'

const UPCOMING_WEEKENDS = 5
const MAX_EVENTS = 8

export function UpcomingEvents({
  weekend,
  initialEvents = [],
  initialLoading = false,
  initialError = '',
  onRetry = null,
}) {
  const rowRef = useRef(null)
  const [extraBuckets, setExtraBuckets] = useState({ key: '', events: [], loading: true })
  const [canPrev, setCanPrev] = useState(false)
  const [canNext, setCanNext] = useState(true)

  const currentKey = localDateString(weekend.start)

  useEffect(() => {
    const controller = new AbortController()
    setExtraBuckets({ key: currentKey, events: [], loading: true })

    const futureOffsets = Array.from({ length: UPCOMING_WEEKENDS - 1 }, (_, i) => i + 1)
    Promise.allSettled(
      futureOffsets.map(async (offset) => {
        const target = shiftWeekend(weekend, offset)
        const start = localDateString(target.start)
        const end = localDateString(target.end)
        const result = await api.getWeekendEvents(start, end, controller.signal)
        return Array.isArray(result) ? result : result?.events || []
      }),
    ).then((results) => {
      if (controller.signal.aborted) return
      const merged = results
        .filter((r) => r.status === 'fulfilled')
        .flatMap((r) => r.value)
      setExtraBuckets({ key: currentKey, events: merged, loading: false })
    })

    return () => controller.abort()
  }, [currentKey]) // eslint-disable-line react-hooks/exhaustive-deps

  const events = useMemo(() => {
    const all = [
      ...(initialError ? [] : initialEvents),
      ...(extraBuckets.key === currentKey ? extraBuckets.events : []),
    ]
    const seen = new Set()
    const unique = []
    for (const ev of all) {
      if (!ev?.id || seen.has(ev.id)) continue
      seen.add(ev.id)
      unique.push(ev)
    }
    return unique.slice(0, MAX_EVENTS)
  }, [currentKey, initialEvents, initialError, extraBuckets])

  const updateScrollButtons = () => {
    const el = rowRef.current
    if (!el) return
    setCanPrev(el.scrollLeft > 4)
    setCanNext(el.scrollLeft + el.clientWidth < el.scrollWidth - 4)
  }

  useEffect(() => {
    updateScrollButtons()
  }, [events.length, initialLoading])

  const scrollByCard = (dir) => {
    const el = rowRef.current
    if (!el) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    el.scrollBy({ left: dir * 304, behavior: reduced ? 'auto' : 'smooth' })
  }

  const isLoading = initialLoading && events.length === 0

  return (
    <section
      className="orb-band orb-upcoming-section"
      id="weekend-list"
      aria-labelledby="weekend-title"
    >
      <div className="o-wrap">
        <header className="orb-editorial-head is-split orb-upcoming-head">
          <div>
            <p className="orb-eyebrow is-accent">UPCOMING EVENTS</p>
            <h2 id="weekend-title" className="orb-editorial-h2">
              Happening in <em>Hyderabad.</em>
            </h2>
            <p className="orb-editorial-sub" style={{ marginTop: 12 }}>
              The next meetups, workshops, and hackathons across the city.
            </p>
          </div>

          <div className="orb-upcoming-head-actions">
            <div className="orb-upcoming-arrows">
              <button
                type="button"
                className="orb-upcoming-arrow-btn"
                aria-label="Scroll left"
                disabled={!canPrev}
                onClick={() => scrollByCard(-1)}
              >
                <ArrowLeft size={16} />
              </button>
              <button
                type="button"
                className="orb-upcoming-arrow-btn"
                aria-label="Scroll right"
                disabled={!canNext}
                onClick={() => scrollByCard(1)}
              >
                <ArrowRight size={16} />
              </button>
            </div>
            <Link className="orb-cat-guide-link" to="/events">
              View all events
            </Link>
          </div>
        </header>

        <div
          ref={rowRef}
          className="orb-upcoming-row"
          onScroll={updateScrollButtons}
        >
          {isLoading ? (
            Array.from({ length: 4 }).map((_, idx) => (
              <div key={idx} className="orb-upcoming-item">
                <EventCardSkeleton />
              </div>
            ))
          ) : initialError && events.length === 0 ? (
            <div className="orb-upcoming-error" role="alert">
              <strong>Events couldn’t be loaded right now.</strong>
              <span>{initialError}</span>
              {typeof onRetry === 'function' && (
                <button type="button" className="orb-retry-btn" onClick={onRetry}>
                  Try again
                </button>
              )}
            </div>
          ) : events.length === 0 ? (
            <Link className="orb-upcoming-item orb-upcoming-viewall" to="/events">
              <span className="orb-upcoming-viewall-icon">
                <ArrowUpRight size={22} />
              </span>
              <strong>No upcoming events yet</strong>
              <span>View all events</span>
            </Link>
          ) : (
            <>
              {events.map((ev, idx) => (
                <div key={ev.id} className="orb-upcoming-item">
                  <EventCard event={ev} index={idx} />
                </div>
              ))}

              <Link className="orb-upcoming-item orb-upcoming-viewall" to="/events">
                <span className="orb-upcoming-viewall-icon">
                  <ArrowUpRight size={22} />
                </span>
                <span>View all events</span>
              </Link>
            </>
          )}
        </div>

        <ul className="uc-mlist">
          {events.slice(0, 4).map((ev) => {
            const imgUrl = ev.image_url_400 || ev.banner_url || ''
            const community = ev.organizer_name || ev.community_name || ''
            const time = formatEventTimeInIndia(ev).replace(/^0/, '')
            return (
              <li key={ev.id}>
                <Link className="uc-mrow" to={`/events/${encodeURIComponent(ev.slug || ev.id)}`}>
                  <img
                    className="uc-mimg"
                    src={imgUrl}
                    alt={ev.name}
                    width={80}
                    height={88}
                    loading="eager"
                    decoding="async"
                  />
                  <div>
                    <span className="uc-mtitle">{ev.name}</span>
                    <span className="uc-mmeta">{[community, time].filter(Boolean).join(' · ')}</span>
                  </div>
                </Link>
              </li>
            )
          })}
        </ul>

        <Link className="uc-mall" to="/events">
          View all events →
        </Link>
      </div>
    </section>
  )
}
