import { useEffect, useMemo, useRef, useState } from 'react'
import { localDateString } from '../utils/weekends.js'
import { eventDateInIndia, eventTimeInIndia, formatIndiaDate } from '../utils/times.js'
import { EventCard } from './EventCard.jsx'
import { resolveEventBannerSources } from './EventBanner.jsx'

const DAY_PAGE_SIZE = 12
const PRIORITY_LOAD_COUNT = 4
const STAGGER_ANIM_COUNT = 8
const CARD_PRELOAD_SIZES = '(min-width:1280px) 25vw, (min-width:1024px) 33vw, (min-width:640px) 50vw, 100vw'

function eventIndiaDate(event) {
  return eventDateInIndia(event) || event.start_date || event.start_at?.slice(0, 10) || ''
}

function eventSortTime(event) {
  return eventTimeInIndia(event) || '99:99'
}

export function WeekendEvents({ events, weekend, viewMode = 'grid', filterKey = 'all' }) {
  const weekendKey = localDateString(weekend.start)
  const [dayLimits, setDayLimits] = useState({})

  useEffect(() => {
    setDayLimits({})
  }, [weekendKey, filterKey])

  const days = useMemo(() => [
    { date: localDateString(weekend.start), label: 'Saturday' },
    { date: localDateString(weekend.end), label: 'Sunday' },
  ], [weekend.start, weekend.end])

  const sorted = useMemo(() => [...events].sort((a, b) => (
    eventIndiaDate(a).localeCompare(eventIndiaDate(b))
    || eventSortTime(a).localeCompare(eventSortTime(b))
    || String(a.name || '').localeCompare(String(b.name || ''))
  )), [events])

  const dayGroups = useMemo(() => {
    let runningIndex = 0
    return days.map((day) => {
      const all = sorted.filter((event) => eventIndiaDate(event) === day.date)
      const currentLimit = dayLimits[day.date] ?? DAY_PAGE_SIZE
      const effectiveLimit = Math.min(all.length, currentLimit)
      const visible = all.slice(0, effectiveLimit)
      const remaining = Math.max(0, all.length - visible.length)
      const startIndex = runningIndex
      runningIndex += visible.length
      return {
        ...day,
        all,
        visible,
        startIndex,
        hasMore: remaining > 0,
        remaining,
      }
    })
  }, [days, sorted, dayLimits])

  const firstRowEvents = useMemo(() => {
    const flat = []
    for (const group of dayGroups) {
      flat.push(...group.visible)
      if (flat.length >= PRIORITY_LOAD_COUNT) break
    }
    return flat.slice(0, PRIORITY_LOAD_COUNT)
  }, [dayGroups])

  const sentinelRefs = useRef({})
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return undefined
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue
          const date = entry.target.getAttribute('data-day-sentinel')
          if (!date) continue
          setDayLimits((prev) => ({
            ...prev,
            [date]: (prev[date] ?? DAY_PAGE_SIZE) + DAY_PAGE_SIZE,
          }))
        }
      },
      { rootMargin: '200px 0px' },
    )
    for (const el of Object.values(sentinelRefs.current)) {
      if (el) observer.observe(el)
    }
    return () => observer.disconnect()
  }, [dayGroups])

  // Preload the first row's posters using <link rel="preload" as="image">.
  useEffect(() => {
    if (typeof document === 'undefined') return undefined
    const links = []
    for (const event of firstRowEvents) {
      const sources = resolveEventBannerSources(event)
      if (!sources.src) continue
      const link = document.createElement('link')
      link.rel = 'preload'
      link.as = 'image'
      link.setAttribute('fetchpriority', 'high')
      link.referrerPolicy = 'no-referrer'
      if (sources.srcSet) {
        link.imageSrcset = sources.srcSet
        link.imageSizes = CARD_PRELOAD_SIZES
      } else {
        link.href = sources.src
      }
      document.head.appendChild(link)
      links.push(link)
    }
    return () => {
      for (const link of links) link.remove()
    }
  }, [firstRowEvents])

  return (
    <div className="o-days">
      {dayGroups.map((day) => (
        <section className="o-day" key={day.date} aria-labelledby={`day-${day.date}`}>
          <header className="o-day-head">
            <h3 id={`day-${day.date}`}>
              {day.label}
              <span>{formatIndiaDate(day.date, { day: 'numeric', month: 'short' }).toUpperCase()}</span>
            </h3>
            <span className="o-day-line" aria-hidden="true" />
            <span className="o-day-count">
              {day.all.length} {day.all.length === 1 ? 'event' : 'events'}
            </span>
          </header>

          {day.all.length === 0 ? (
            <p className="o-day-empty">No events listed for {day.label} yet.</p>
          ) : (
            <div className="o-day-body">
              <div className={`o-grid${viewMode === 'list' ? ' is-list-view' : ''}`}>
                {day.visible.map((event, index) => {
                  const globalIndex = day.startIndex + index
                  return (
                    <EventCard
                      event={event}
                      key={event.id || event.slug}
                      priority={globalIndex < PRIORITY_LOAD_COUNT}
                      staggerIndex={globalIndex < STAGGER_ANIM_COUNT ? globalIndex : -1}
                      listView={viewMode === 'list'}
                    />
                  )
                })}
              </div>
              {day.hasMore && (
                <div
                  ref={(el) => { sentinelRefs.current[day.date] = el }}
                  data-day-sentinel={day.date}
                  className="o-days-loadmore"
                >
                  <button
                    type="button"
                    className="o-button o-button-subtle"
                    onClick={() => setDayLimits((prev) => ({
                      ...prev,
                      [day.date]: (prev[day.date] ?? DAY_PAGE_SIZE) + DAY_PAGE_SIZE,
                    }))}
                  >
                    Show more ({day.remaining} remaining)
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      ))}
    </div>
  )
}
