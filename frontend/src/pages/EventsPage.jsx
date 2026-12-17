import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, LayoutGrid, List } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { WeekendEvents } from '../components/WeekendEvents.jsx'
import { EventCardSkeleton } from '../components/EventCard.jsx'
import { EventArtwork, OrbitRings } from '../components/OrbitRings.jsx'
import { useWeekendEvents } from '../hooks/useWeekendEvents.js'
import { usePageTransition } from '../hooks/PageTransitionContext.jsx'
import { api } from '../services/api.js'
import { useSeo } from '../seo/useSeo.js'
import { formatIndiaDate } from '../utils/times.js'
import { eventCategoryName, findMatchingCategory } from '../utils/eventCategory.js'
import { formatWeekendRange, getNextWeekend, localDateString, shiftWeekend } from '../utils/weekends.js'
import { gsap, runWithMotion, useGSAP } from '../utils/gsap.js'

const UPCOMING_TABS = 5

function weekendFromParam(value, current) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return current
  const [year, month, day] = value.split('-').map(Number)
  const start = new Date(Date.UTC(year, month - 1, day, 12, 0, 0))
  if (
    Number.isNaN(start.getTime())
    || start.getUTCFullYear() !== year
    || start.getUTCMonth() !== month - 1
    || start.getUTCDate() !== day
    || start.getUTCDay() !== 6
    || localDateString(start) < localDateString(current.start)
  ) {
    return current
  }
  return { start, end: new Date(start.getTime() + 86_400_000) }
}

function weekendHref(weekend) {
  return `/events?weekend=${localDateString(weekend.start)}`
}

function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function EventsPage() {
  const pageRef = useRef(null)
  const stickyBarRef = useRef(null)
  const tabsRef = useRef(null)
  const indicatorRef = useRef(null)
  const prevWeekendKeyRef = useRef(null)
  const lastScrolledWeekendRef = useRef(null)
  const appliedCategoryKeyRef = useRef(null)

  const { skipInitialPageMotion } = usePageTransition()
  const enteredViaTransitionRef = useRef(skipInitialPageMotion)

  const [searchParams] = useSearchParams()
  const current = getNextWeekend()
  const currentKey = localDateString(current.start)
  const weekendParam = searchParams.get('weekend')
  const categoryParam = searchParams.get('category')
  const weekend = useMemo(
    () => weekendFromParam(weekendParam, getNextWeekend()),
    // currentKey changes when the calendar rolls over to a new weekend.
    [weekendParam, currentKey],
  )
  const weekendKey = localDateString(weekend.start)
  const isCurrent = weekendKey === currentKey

  const { events, loading, error, retry } = useWeekendEvents(weekend)
  const tabs = useMemo(
    () => Array.from({ length: UPCOMING_TABS }, (_, index) => shiftWeekend(current, index)),
    [currentKey], // eslint-disable-line react-hooks/exhaustive-deps
  )
  const previous = shiftWeekend(weekend, -1)
  const next = shiftWeekend(weekend, 1)
  const range = formatWeekendRange(weekend)

  const [categoryFilter, setCategoryFilter] = useState('All')
  const [viewMode, setViewMode] = useState('grid')
  const [countsByWeekend, setCountsByWeekend] = useState({})
  const [crossfadeStage, setCrossfadeStage] = useState('idle') // 'idle' | 'out' | 'in'

  useSeo({
    title: isCurrent
      ? 'Tech events in Hyderabad this weekend · The Orbit'
      : `Tech events in Hyderabad, ${range} · The Orbit`,
    description: `Meetups, workshops, hackathons and talks in Hyderabad${isCurrent ? ' this weekend' : ''}, ${range}. Grouped by day with event times, venues and registration links.`,
    path: isCurrent ? '/events' : weekendHref(weekend),
  })

  // Keep active weekend count in sync and preload counts for the remaining tabs.
  useEffect(() => {
    if (loading || error) return
    setCountsByWeekend((prev) => (prev[weekendKey] === events.length ? prev : { ...prev, [weekendKey]: events.length }))
  }, [weekendKey, events.length, loading, error])

  useEffect(() => {
    const controller = new AbortController()
    const missingTabs = tabs.filter((tab) => localDateString(tab.start) !== weekendKey)
    Promise.allSettled(
      missingTabs.map(async (tab) => {
        const start = localDateString(tab.start)
        const end = localDateString(tab.end)
        const result = await api.getWeekendEvents(start, end, controller.signal)
        const list = Array.isArray(result) ? result : result?.events || []
        return [start, list.length]
      }),
    ).then((results) => {
      if (controller.signal.aborted) return
      const nextCounts = {}
      for (const item of results) {
        if (item.status === 'fulfilled') {
          const [key, count] = item.value
          nextCounts[key] = count
        }
      }
      if (Object.keys(nextCounts).length) {
        setCountsByWeekend((prev) => ({ ...prev, ...nextCounts }))
      }
    })
    return () => controller.abort()
  }, [tabs, weekendKey])

  // Reset category filter and trigger smooth 200ms out -> 300ms in crossfade on weekend switch.
  useEffect(() => {
    setCategoryFilter('All')
    if (prevWeekendKeyRef.current === null) {
      prevWeekendKeyRef.current = weekendKey
      return undefined
    }
    if (prevWeekendKeyRef.current === weekendKey) return undefined
    prevWeekendKeyRef.current = weekendKey

    if (prefersReducedMotion()) {
      setCrossfadeStage('idle')
      return undefined
    }

    setCrossfadeStage('out')
    const outTimer = window.setTimeout(() => {
      setCrossfadeStage('in')
    }, 200)
    const inTimer = window.setTimeout(() => {
      setCrossfadeStage('idle')
    }, 520)
    return () => {
      window.clearTimeout(outTimer)
      window.clearTimeout(inTimer)
    }
  }, [weekendKey])

  // Measure sticky weekend bar height so sticky day headings sit directly underneath it.
  useEffect(() => {
    const bar = stickyBarRef.current
    const root = pageRef.current
    if (!bar || !root) return undefined
    const syncHeight = () => {
      root.style.setProperty('--weekend-bar-h', `${Math.round(bar.getBoundingClientRect().height)}px`)
    }
    syncHeight()
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncHeight) : null
    observer?.observe(bar)
    window.addEventListener('resize', syncHeight)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', syncHeight)
    }
  }, [])

  // Position transform-based sliding teal underline & auto-center active weekend tab on mobile.
  useLayoutEffect(() => {
    const container = tabsRef.current
    const indicator = indicatorRef.current
    if (!container || !indicator) return undefined

    const updateIndicator = ({ scroll = false } = {}) => {
      const activeEl = container.querySelector('.o-weekend-tab.is-active')
      if (!activeEl) {
        indicator.style.opacity = '0'
        return
      }
      const x = activeEl.offsetLeft
      const width = activeEl.offsetWidth
      indicator.style.opacity = '1'
      indicator.style.transform = `translate3d(${x}px, 0, 0) scaleX(${Math.max(0.01, width / 100)})`

      if (scroll && container.scrollWidth > container.clientWidth + 4) {
        const targetLeft = x - (container.clientWidth - width) / 2
        container.scrollTo({
          left: Math.max(0, targetLeft),
          behavior: prefersReducedMotion() ? 'auto' : 'smooth',
        })
      }
    }

    const shouldScroll = lastScrolledWeekendRef.current !== weekendKey
    lastScrolledWeekendRef.current = weekendKey
    updateIndicator({ scroll: shouldScroll })
    const observer = typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(() => updateIndicator({ scroll: false }))
      : null
    observer?.observe(container)
    return () => observer?.disconnect()
  }, [weekendKey, countsByWeekend])

  // Dynamic category pills from current weekend's events.
  const categories = useMemo(() => {
    const set = new Set()
    for (const ev of events) {
      set.add(eventCategoryName(ev))
    }
    return ['All', ...[...set].sort((a, b) => a.localeCompare(b))]
  }, [events])

  // Activate the matching category pill when navigating with ?category=...
  useEffect(() => {
    if (loading || error) return
    const queryKey = `${weekendKey}::${categoryParam || ''}`
    if (appliedCategoryKeyRef.current === queryKey) return
    appliedCategoryKeyRef.current = queryKey
    if (!categoryParam) return
    const matched = findMatchingCategory(categoryParam, categories)
    if (matched) {
      setCategoryFilter(matched)
    }
  }, [loading, error, weekendKey, categoryParam, categories])

  const filteredEvents = useMemo(() => {
    if (categoryFilter === 'All') return events
    return events.filter((ev) => eventCategoryName(ev) === categoryFilter)
  }, [events, categoryFilter])

  // Find next weekend with events for the empty state CTA.
  const nextPopulatedWeekend = useMemo(() => {
    for (const tab of tabs) {
      const key = localDateString(tab.start)
      if (key > weekendKey && (countsByWeekend[key] || 0) > 0) {
        return tab
      }
    }
    return next
  }, [tabs, weekendKey, countsByWeekend, next])

  useGSAP(() => {
    if (enteredViaTransitionRef.current) return undefined
    return runWithMotion(({ motion }) => {
      if (!motion) return

      const tl = gsap.timeline({ defaults: { ease: 'power3.out' } })
      tl.from('.o-events-hero .o-label', { y: 12, autoAlpha: 0, duration: 0.42, clearProps: 'transform,opacity,visibility' })
        .from('.o-events-hero .o-h1', { y: 20, autoAlpha: 0, duration: 0.56, clearProps: 'transform,opacity,visibility' }, '-=0.22')
        .from('.o-events-hero .o-lead', { y: 14, autoAlpha: 0, duration: 0.48, clearProps: 'transform,opacity,visibility' }, '-=0.32')
    })
  }, { scope: pageRef })

  const countText = categoryFilter === 'All'
    ? `${events.length} ${events.length === 1 ? 'event' : 'events'}`
    : `${filteredEvents.length} of ${events.length} events`

  return (
    <div ref={pageRef} className="o-events-page">
      <section className="tone-dark o-page-hero o-events-hero" aria-labelledby="events-title">
        <OrbitRings className="o-events-hero-rings" />
        <div className="o-wrap">
          <p className="o-label">WEEKEND GUIDE</p>
          <h1 id="events-title" className="o-h1">Tech events in Hyderabad, weekend by weekend.</h1>
          <p className="o-lead">
            Curated meetups, workshops, hackathons and talks.
          </p>
        </div>
      </section>

      <div ref={stickyBarRef} className="o-weekend-sticky">
        <div className="o-wrap">
          <nav className="o-weekend-nav" aria-label="Choose a weekend">
            <div className="o-weekend-tabs-shell">
              <ul ref={tabsRef} className="o-weekend-tabs">
                <span ref={indicatorRef} className="o-weekend-indicator" aria-hidden="true" />
                {tabs.map((tab, index) => {
                  const key = localDateString(tab.start)
                  const active = key === weekendKey
                  const tabCount = countsByWeekend[key]
                  return (
                    <li key={key}>
                      <Link
                        to={weekendHref(tab)}
                        className={`o-weekend-tab${active ? ' is-active' : ''}`}
                        aria-current={active ? 'true' : undefined}
                      >
                        <span className="o-weekend-tab-kicker">
                          {index === 0 ? 'This weekend' : index === 1 ? 'Next weekend' : formatIndiaDate(key, { month: 'long' })}
                        </span>
                        <strong className="o-weekend-tab-range">
                          <span>{formatWeekendRange(tab)}</span>
                          {typeof tabCount === 'number' && (
                            <sup className="o-weekend-tab-count" aria-label={`${tabCount} events`}>
                              {tabCount}
                            </sup>
                          )}
                        </strong>
                      </Link>
                    </li>
                  )
                })}
              </ul>
            </div>

            <div className="o-weekend-step">
              {isCurrent ? (
                <span className="o-icon-button is-disabled" aria-hidden="true"><ArrowLeft size={16} /></span>
              ) : (
                <Link className="o-icon-button" to={weekendHref(previous)} aria-label={`Previous weekend, ${formatWeekendRange(previous)}`}>
                  <ArrowLeft size={16} aria-hidden="true" />
                </Link>
              )}
              <Link className="o-icon-button" to={weekendHref(next)} aria-label={`Next weekend, ${formatWeekendRange(next)}`}>
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </div>
          </nav>
        </div>
      </div>

      <section className="tone-dark o-section o-events-listing" aria-label={`Events for ${range}`}>
        <div className="o-wrap">
          {!error && !loading && events.length > 0 && (
            <div className="o-events-toolbar">
              <p className="o-events-count" aria-live="polite">{countText}</p>

              <div className="o-events-controls">
                <div className="o-events-filters" role="group" aria-label="Filter by category">
                  {categories.map((cat) => {
                    const active = categoryFilter === cat
                    return (
                      <button
                        key={cat}
                        type="button"
                        className={`o-filter-pill${active ? ' is-active' : ''}`}
                        aria-pressed={active}
                        onClick={() => setCategoryFilter(cat)}
                      >
                        {cat}
                      </button>
                    )
                  })}
                </div>

                <div className="o-view-toggle" role="group" aria-label="Layout view">
                  <button
                    type="button"
                    className={`o-view-btn${viewMode === 'grid' ? ' is-active' : ''}`}
                    aria-pressed={viewMode === 'grid'}
                    aria-label="Grid view"
                    onClick={() => setViewMode('grid')}
                  >
                    <LayoutGrid size={15} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className={`o-view-btn${viewMode === 'list' ? ' is-active' : ''}`}
                    aria-pressed={viewMode === 'list'}
                    aria-label="List view"
                    onClick={() => setViewMode('list')}
                  >
                    <List size={15} aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          )}

          <div className={`o-events-stage is-${crossfadeStage}`}>
            {error ? (
              <div className="o-state" role="alert">
                <p className="o-state-title">Events couldn’t be loaded.</p>
                <p>Check your connection and try again.</p>
                <button type="button" className="o-button o-button-dark" onClick={retry}>Try again</button>
              </div>
            ) : loading ? (
              <div className="o-days-loading" role="status" aria-label={`Loading events for ${range}`}>
                <div className="o-grid">
                  {Array.from({ length: 8 }, (_, index) => (
                    <EventCardSkeleton key={index} />
                  ))}
                </div>
              </div>
            ) : filteredEvents.length > 0 ? (
              <WeekendEvents
                events={filteredEvents}
                weekend={weekend}
                viewMode={viewMode}
                filterKey={categoryFilter}
              />
            ) : events.length > 0 ? (
              <div className="o-state o-state-orbit-wrap">
                <div className="o-state-orbit" aria-hidden="true">
                  <EventArtwork />
                </div>
                <p className="o-state-title">No {categoryFilter.toLowerCase()} events this weekend.</p>
                <p>Try another category or switch back to all events.</p>
                <button type="button" className="o-button o-button-light" onClick={() => setCategoryFilter('All')}>
                  Show all events
                </button>
              </div>
            ) : (
              <div className="o-state o-state-orbit-wrap">
                <div className="o-state-orbit" aria-hidden="true">
                  <EventArtwork />
                </div>
                <p className="o-state-title">No events yet for this weekend</p>
                <p>New events are added through the week. Check what’s coming up next.</p>
                <Link className="o-button o-button-light" to={weekendHref(nextPopulatedWeekend)}>
                  {formatWeekendRange(nextPopulatedWeekend)} <ArrowRight size={15} aria-hidden="true" />
                </Link>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  )
}
