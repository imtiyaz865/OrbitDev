import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { EventBanner } from '../components/EventBanner.jsx'
import { collaborations, formatCollaborationDate, sortCollaborations } from '../data/collaborations.js'
import { useOffscreenPause } from '../hooks/useOffscreenPause.js'
import { useWeekendEvents } from '../hooks/useWeekendEvents.js'
import { usePageTransition } from '../hooks/PageTransitionContext.jsx'
import { siteJsonLd, useSeo } from '../seo/useSeo.js'
import { eventDateInIndia, formatEventTimeInIndia, formatIndiaDate } from '../utils/times.js'
import { formatWeekendRange, getNextWeekend, localDateString, shiftWeekend } from '../utils/weekends.js'
import { gsap, ScrollTrigger, runWithMotion, useGSAP } from '../utils/gsap.js'

const OrbitDiscovery = lazy(() => import('../components/OrbitDiscovery.jsx').then((m) => ({ default: m.OrbitDiscovery })))
const WhoItsForPanels = lazy(() => import('../components/WhoItsForPanels.jsx').then((m) => ({ default: m.WhoItsForPanels })))
const AboutSection = lazy(() => import('../components/AboutSection.jsx'))
const TeamSection = lazy(() => import('../components/AboutSection.jsx').then((m) => ({ default: m.TeamSection })))
const CollaborationsSection = lazy(() => import('../components/Collaborations.jsx').then((m) => ({ default: m.CollaborationsSection })))
const ChooseOrbitCta = lazy(() => import('../components/ChooseOrbitCta.jsx').then((m) => ({ default: m.ChooseOrbitCta })))

function formatPosterDayMonth(dateString) {
  if (!dateString) return 'THIS WKND'
  return formatIndiaDate(dateString, { day: 'numeric', month: 'short' }).toUpperCase()
}

function formatPosterWeekend(weekend) {
  const start = localDateString(weekend.start)
  const end = localDateString(weekend.end)
  const startDay = formatIndiaDate(start, { day: 'numeric' })
  const endParts = formatIndiaDate(end, { day: 'numeric', month: 'short' }).toUpperCase()
  return startDay && endParts ? `${startDay}–${endParts}` : formatWeekendRange(weekend).toUpperCase()
}

function formatPosterMeta(event) {
  const dateKey = eventDateInIndia(event)
  const day = dateKey ? formatIndiaDate(dateKey, { weekday: 'short' }) : ''
  const time = formatEventTimeInIndia(event).replace(/^0/, '')
  const place = event.venue || event.area || event.city || 'Hyderabad'
  return [day, time, place].filter(Boolean).join(' · ')
}

function PosterOrbitArt({ variant = 0 }) {
  const accents = ['#55D6DF', '#2563EB', '#91E9DF', '#45BBD0']
  const dotColor = accents[variant % accents.length]
  return (
    <div className={`orb-poster-art is-v${variant % 4}`} aria-hidden="true">
      <svg viewBox="0 0 240 240" focusable="false">
        <circle cx="176" cy="54" r="98" className="orb-poster-ring" />
        <circle cx="176" cy="54" r="64" className="orb-poster-ring is-dashed" />
        <circle cx="176" cy="54" r="32" className="orb-poster-ring" />
        <circle cx="118" cy="86" r="4" fill={dotColor} />
        <circle cx="204" cy="112" r="2.5" fill="#F5F7FA" fillOpacity="0.65" />
      </svg>
    </div>
  )
}

const GALAXY_COLORS = ['#F5F7FA', '#F5F7FA', '#F5F7FA', '#E2ECFF', '#A4AFCA', '#91E9DF']

function createSeededRandom(seed) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function buildGalaxyStars(seed = 73) {
  const next = createSeededRandom(seed)
  const stars = []

  // Ambient deep-sky stars across the dark upper & outer hero sky
  for (let i = 0; i < 110; i += 1) {
    const x = next() * 1440
    const y = Math.pow(next(), 1.15) * 740
    const r = 0.45 + Math.pow(next(), 2.2) * 1.15
    const opacity = 0.18 + next() * 0.5
    const color = GALAXY_COLORS[Math.floor(next() * GALAXY_COLORS.length)]
    stars.push({
      id: `s-${i}`,
      x: Number(x.toFixed(1)),
      y: Number(y.toFixed(1)),
      r: Number(r.toFixed(2)),
      opacity: Number(opacity.toFixed(2)),
      color,
      halo: false,
      twinkle: i % 5 === 0,
      delay: Number((next() * 6).toFixed(2)),
      duration: Number((5.5 + next() * 4.5).toFixed(2)),
    })
  }

  // Soft diagonal galactic dust band sweeping across the midnight sky
  for (let i = 0; i < 68; i += 1) {
    const t = next()
    const x = t * 1440
    const bandCenterY = 470 - t * 310
    const spread = ((next() + next() + next()) / 3 - 0.5) * 300
    const y = Math.max(12, Math.min(720, bandCenterY + spread))
    const r = 0.4 + Math.pow(next(), 2) * 0.95
    const opacity = 0.22 + next() * 0.46
    const color = GALAXY_COLORS[Math.floor(next() * GALAXY_COLORS.length)]
    stars.push({
      id: `g-${i}`,
      x: Number(x.toFixed(1)),
      y: Number(y.toFixed(1)),
      r: Number(r.toFixed(2)),
      opacity: Number(opacity.toFixed(2)),
      color,
      halo: false,
      twinkle: i % 6 === 0,
      delay: Number((next() * 6).toFixed(2)),
      duration: Number((6 + next() * 4).toFixed(2)),
    })
  }

  // A few crisp brighter anchor stars (kept small and subtle)
  for (let i = 0; i < 10; i += 1) {
    const x = 60 + next() * 1320
    const y = 30 + next() * 520
    const r = 1.2 + next() * 0.45
    const opacity = 0.65 + next() * 0.25
    const color = i % 3 === 0 ? '#91E9DF' : '#F5F7FA'
    stars.push({
      id: `a-${i}`,
      x: Number(x.toFixed(1)),
      y: Number(y.toFixed(1)),
      r: Number(r.toFixed(2)),
      opacity: Number(opacity.toFixed(2)),
      color,
      halo: i < 5,
      twinkle: i % 2 === 0,
      delay: Number((next() * 5).toFixed(2)),
      duration: Number((6.5 + next() * 3.5).toFixed(2)),
    })
  }

  return stars
}

const HERO_GALAXY_STARS = buildGalaxyStars(73)

function HeroGalaxyStars() {
  return (
    <div className="orb-hero-stars" aria-hidden="true">
      <svg
        className="orb-hero-stars-svg"
        viewBox="0 0 1440 820"
        preserveAspectRatio="xMidYMid slice"
        focusable="false"
      >
        {HERO_GALAXY_STARS.map((star) => (
          <g key={star.id}>
            {star.halo && (
              <circle
                cx={star.x}
                cy={star.y}
                r={(star.r * 2.8).toFixed(2)}
                fill={star.color}
                fillOpacity={(star.opacity * 0.16).toFixed(2)}
              />
            )}
            <circle
              cx={star.x}
              cy={star.y}
              r={star.r}
              fill={star.color}
              fillOpacity={star.opacity}
              className={star.twinkle ? 'orb-hero-star is-twinkle' : 'orb-hero-star'}
              style={
                star.twinkle
                  ? {
                      animationDelay: `${star.delay}s`,
                      animationDuration: `${star.duration}s`,
                    }
                  : undefined
              }
            />
          </g>
        ))}
      </svg>
    </div>
  )
}

function HeroFloatingBadges() {
  return (
    <div className="orb-hero-badges" aria-hidden="true">
      <div className="orb-hero-badge is-tl">
        <div className="orb-hero-badge-inner">
          <span className="orb-hero-badge-dot" />
          <span>Hackathon</span>
        </div>
      </div>

      <div className="orb-hero-badge is-bl">
        <div className="orb-hero-badge-inner">
          <span className="orb-hero-badge-dot" />
          <span>Meetup</span>
        </div>
      </div>

      <div className="orb-hero-badge is-tr">
        <div className="orb-hero-badge-inner">
          <span className="orb-hero-badge-dot" />
          <span>Conference</span>
        </div>
      </div>

      <div className="orb-hero-badge is-br">
        <div className="orb-hero-badge-inner">
          <span className="orb-hero-badge-dot" />
          <span>Workshop</span>
        </div>
      </div>
    </div>
  )
}

export function HomePage() {
  useSeo({ path: '/', jsonLd: siteJsonLd() })

  const weekend = getNextWeekend()
  const nextWeekend = shiftWeekend(weekend, 1)
  const nextWeekendSlug = localDateString(nextWeekend.start)

  const { events, loading, error } = useWeekendEvents(weekend)
  const railEvents = events.slice(0, 6)
  const fallbackCollabs = sortCollaborations(collaborations).slice(0, 3)
  const totalRailCards = loading
    ? 3
    : !error && railEvents.length > 0
      ? railEvents.length
      : 1 + fallbackCollabs.length

  const pageRef = useRef(null)
  const heroRef = useRef(null)
  const marqueeRef = useRef(null)
  const railRef = useRef(null)
  const { skipInitialPageMotion } = usePageTransition()
  const enteredViaTransitionRef = useRef(skipInitialPageMotion)
  useOffscreenPause(heroRef)
  useOffscreenPause(marqueeRef)
  const dragStateRef = useRef({ active: false, startX: 0, scrollLeft: 0, moved: false })
  const [activeSlide, setActiveSlide] = useState(1)

  useEffect(() => {
    setActiveSlide(1)
  }, [totalRailCards, loading])

  const handleRailScroll = () => {
    const rail = railRef.current
    if (!rail) return
    const firstCard = rail.querySelector('.orb-poster-card')
    if (!firstCard) return
    const step = firstCard.getBoundingClientRect().width + 16
    if (step <= 0) return
    const maxScroll = rail.scrollWidth - rail.clientWidth
    if (maxScroll > 0 && rail.scrollLeft >= maxScroll - 8) {
      setActiveSlide(totalRailCards)
      return
    }
    const index = Math.min(totalRailCards, Math.max(1, Math.round(rail.scrollLeft / step) + 1))
    setActiveSlide(index)
  }

  const scrollRailBy = (direction) => {
    const rail = railRef.current
    if (!rail) return
    const firstCard = rail.querySelector('.orb-poster-card')
    const step = firstCard ? firstCard.getBoundingClientRect().width + 16 : 296
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    rail.scrollBy({
      left: direction * step,
      behavior: reduced ? 'auto' : 'smooth',
    })
  }

  const handleRailPointerDown = (event) => {
    if (event.pointerType !== 'mouse' || event.button !== 0 || !railRef.current) return
    dragStateRef.current = {
      active: true,
      startX: event.clientX,
      scrollLeft: railRef.current.scrollLeft,
      moved: false,
    }
    railRef.current.classList.add('is-dragging')
  }

  const handleRailPointerMove = (event) => {
    const state = dragStateRef.current
    if (!state.active || !railRef.current) return
    const dx = event.clientX - state.startX
    if (Math.abs(dx) > 5) {
      state.moved = true
      railRef.current.dataset.dragMoved = 'true'
    }
    railRef.current.scrollLeft = state.scrollLeft - dx
  }

  const handleRailPointerEnd = () => {
    if (!dragStateRef.current.active) return
    dragStateRef.current.active = false
    railRef.current?.classList.remove('is-dragging')
    if (dragStateRef.current.moved && railRef.current) {
      const rail = railRef.current
      window.requestAnimationFrame(() => {
        delete rail.dataset.dragMoved
      })
    }
  }

  const handleRailClickCapture = (event) => {
    if (dragStateRef.current.moved) {
      event.preventDefault()
      event.stopPropagation()
      dragStateRef.current.moved = false
      if (railRef.current) delete railRef.current.dataset.dragMoved
    }
  }

  useGSAP(() => {
    return runWithMotion(({ motion, desktopMotion }) => {
      if (!motion) return undefined

      if (!enteredViaTransitionRef.current) {
        // 1. Hero entrance choreography (lightweight, GPU-composited)
        const heroTl = gsap.timeline({ defaults: { ease: 'power3.out' } })
        heroTl
          .from('.orb-hero-eyebrow', { y: 10, opacity: 0, duration: 0.45, clearProps: 'transform,opacity' })
          .from(
            '.orb-hero-line-inner',
            {
              yPercent: 105,
              duration: 0.78,
              stagger: 0.1,
              ease: 'power3.out',
              clearProps: 'transform',
            },
            '-=0.25',
          )
          .from('.orb-hero-lead', { y: 12, opacity: 0, duration: 0.55, clearProps: 'transform,opacity' }, '-=0.45')
          .from(
            '.orb-hero-cta > *',
            {
              opacity: 0,
              duration: 0.55,
              stagger: 0.08,
              ease: 'power2.out',
              clearProps: 'opacity',
            },
            '-=0.35',
          )

        // Floating badges glide in smoothly from outside the page on load
        const badgeOffsets = desktopMotion
          ? {
              '.orb-hero-badge.is-tl': { x: -260, y: -110 },
              '.orb-hero-badge.is-bl': { x: -280, y: 100 },
              '.orb-hero-badge.is-tr': { x: 260, y: -110 },
              '.orb-hero-badge.is-br': { x: 280, y: 110 },
            }
          : {
              '.orb-hero-badge.is-tl': { x: -36, y: 10 },
              '.orb-hero-badge.is-bl': { x: -36, y: 10 },
              '.orb-hero-badge.is-tr': { x: 36, y: 10 },
              '.orb-hero-badge.is-br': { x: 36, y: 10 },
            }

        Object.entries(badgeOffsets).forEach(([selector, offset], index) => {
          heroTl.from(
            selector,
            {
              x: offset.x,
              y: offset.y,
              opacity: 0,
              duration: 0.9,
              ease: 'power3.out',
              clearProps: 'transform,opacity',
            },
            0.1 + index * 0.06,
          )
        })
      }

      // 2. Ecosystem marquee entrance
      gsap.from('.orb-marquee', {
        opacity: 0,
        duration: 0.6,
        clearProps: 'opacity',
        scrollTrigger: { trigger: '.orb-marquee', start: 'top 92%', once: true },
      })

      // A. Weekend Discovery poster rail
      gsap.from('#weekend-list .orb-editorial-head > *', {
        y: 16,
        opacity: 0,
        duration: 0.55,
        stagger: 0.06,
        clearProps: 'transform,opacity',
        scrollTrigger: { trigger: '#weekend-list', start: 'top 86%', once: true },
      })
      gsap.from('.orb-poster-card', {
        y: 22,
        opacity: 0,
        duration: 0.58,
        stagger: 0.08,
        clearProps: 'transform,opacity',
        scrollTrigger: { trigger: '.orb-poster-rail', start: 'top 86%', once: true },
      })

      // D. Who It's For expanding panels
      gsap.from('#who-its-for .orb-editorial-head > *', {
        y: 16,
        opacity: 0,
        duration: 0.55,
        stagger: 0.06,
        clearProps: 'transform,opacity',
        scrollTrigger: { trigger: '#who-its-for', start: 'top 86%', once: true },
      })
      gsap.from('.orb-panel', {
        y: 22,
        opacity: 0,
        duration: 0.58,
        stagger: 0.08,
        clearProps: 'transform,opacity',
        scrollTrigger: { trigger: '.orb-panels', start: 'top 86%', once: true },
      })

      // I. Final CTA — Choose your orbit
      gsap.from('.orb-bottom-head, .orb-orbit-path', {
        y: 18,
        opacity: 0,
        duration: 0.56,
        stagger: 0.08,
        clearProps: 'transform,opacity',
        scrollTrigger: { trigger: '.orb-bottom-cta', start: 'top 88%', once: true },
      })
    })
  }, { scope: pageRef })

  // Refresh ScrollTrigger layout once weekend events resolve
  useGSAP(() => {
    if (loading) return undefined
    return runWithMotion(({ motion }) => {
      if (!motion) return
      ScrollTrigger.refresh()
    })
  }, { dependencies: [loading, events.length], scope: pageRef })

  const marqueeItems = ['Community', 'Developer', 'Student', 'Open Source']

  return (
    <div ref={pageRef}>
      {/* 1. Immersive Atmospheric Editorial Hero */}
      <section ref={heroRef} className="orb-hero" aria-labelledby="home-title">
        <div className="orb-hero-atmosphere" aria-hidden="true" />
        <HeroGalaxyStars />
        <div className="o-wrap">
          <div className="orb-hero-stage">
            <div className="orb-hero-inner">
              <p className="orb-hero-eyebrow">DISCOVER HYDERABAD</p>

              <h1 id="home-title" className="orb-hero-h1">
                <span className="orb-hero-line">
                  <span className="orb-hero-line-inner">Discover what’s</span>
                </span>
                <span className="orb-hero-line">
                  <span className="orb-hero-line-inner">
                    happening <span className="orb-hero-highlight">around your city</span>.
                  </span>
                </span>
              </h1>

              <p className="orb-hero-lead">
                Find tech meetups, hackathons, workshops and communities shaping Hyderabad’s tech
                ecosystem.
              </p>

              <div className="orb-hero-cta">
                <Link className="orb-hero-primary" to="/events">
                  <span>Explore Events</span>
                  <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
                </Link>
                <Link className="orb-hero-secondary" to="/community">
                  <span className="orb-hero-cta-full">Join The Community</span>
                  <span className="orb-hero-cta-short">Join Community</span>
                </Link>
              </div>
            </div>

            <HeroFloatingBadges />
          </div>
        </div>
      </section>

      {/* 2. Ecosystem Marquee */}
      <section ref={marqueeRef} className="orb-marquee" aria-label="The Orbit community pillars">
        <div className="orb-marquee-track">
          {[0, 1].map((copyIndex) => (
            <div
              key={copyIndex}
              className="orb-marquee-group"
              aria-hidden={copyIndex === 1 || undefined}
            >
              {[...marqueeItems, ...marqueeItems].map((label, itemIndex) => (
                <span key={`${copyIndex}-${itemIndex}`} className="orb-marquee-item">
                  <span>{label}</span>
                  <span className="orb-marquee-star" aria-hidden="true">✦</span>
                </span>
              ))}
            </div>
          ))}
        </div>
      </section>

      {/* A. Weekend Discovery — Poster Cards Snap Rail */}
      <section className="orb-band orb-band-events" id="weekend-list" aria-labelledby="weekend-title">
        <div className="o-wrap">
          <div className="orb-editorial-head is-split">
            <div>
              <p className="orb-eyebrow is-accent">Weekend Discovery · {formatWeekendRange(weekend)}</p>
              <h2 id="weekend-title" className="orb-editorial-h2">
                This Weekend in <em>Hyderabad.</em>
              </h2>
              <p className="orb-editorial-sub">
                Curated meetups, hackathons, and workshops across the city.
              </p>
            </div>

            <div className="orb-rail-controls">
              <div className="orb-rail-nav" aria-label="Events slider controls">
                <span className="orb-rail-counter" aria-live="polite">
                  {String(activeSlide).padStart(2, '0')} / {String(totalRailCards).padStart(2, '0')}
                </span>
                <button
                  type="button"
                  className="orb-rail-btn"
                  onClick={() => scrollRailBy(-1)}
                  disabled={activeSlide <= 1}
                  aria-label="Previous event"
                >
                  <ArrowLeft size={15} strokeWidth={1.75} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="orb-rail-btn"
                  onClick={() => scrollRailBy(1)}
                  disabled={activeSlide >= totalRailCards}
                  aria-label="Next event"
                >
                  <ArrowRight size={15} strokeWidth={1.75} aria-hidden="true" />
                </button>
              </div>

              <Link className="o-link" to="/events">
                Full weekend guide <ArrowRight size={15} strokeWidth={1.7} aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>

        <div
          ref={railRef}
          className="orb-poster-rail"
          onScroll={handleRailScroll}
          onPointerDown={handleRailPointerDown}
          onPointerMove={handleRailPointerMove}
          onPointerUp={handleRailPointerEnd}
          onPointerCancel={handleRailPointerEnd}
          onPointerLeave={handleRailPointerEnd}
          onClickCapture={handleRailClickCapture}
        >
          <div className="orb-poster-track">
            {loading ? (
              [0, 1, 2].map((idx) => (
                <div key={idx} className="orb-poster-card is-skeleton" aria-hidden="true">
                  <div className="orb-poster-media">
                    <PosterOrbitArt variant={idx} />
                  </div>
                  <div className="orb-poster-info">
                    <div className="orb-poster-meta-row">
                      <span className="orb-poster-date-pill">{formatPosterWeekend(weekend)}</span>
                      <span className="orb-poster-format">Loading</span>
                    </div>
                    <p className="orb-poster-title">Loading weekend events…</p>
                  </div>
                </div>
              ))
            ) : !error && railEvents.length > 0 ? (
              railEvents.map((event, idx) => {
                const dateLabel = formatPosterDayMonth(eventDateInIndia(event))
                const hoverSummary = formatPosterMeta(event)
                return (
                  <Link
                    key={event.id || event.slug}
                    to={`/events/${event.slug}`}
                    className="orb-poster-card"
                    title={hoverSummary}
                    draggable={false}
                  >
                    <div className="orb-poster-media">
                      {event.banner_url || event.image_url_400 ? (
                        <EventBanner
                          event={event}
                          alt={event.name ? `${event.name} poster` : ''}
                          sizes="(max-width: 767px) 82vw, 280px"
                          priority={idx < 4}
                          frameRatio={4 / 5}
                          fallback={<PosterOrbitArt variant={idx} />}
                        />
                      ) : (
                        <PosterOrbitArt variant={idx} />
                      )}
                    </div>
                    <div className="orb-poster-info">
                      <div className="orb-poster-meta-row">
                        <span className="orb-poster-date-pill">{dateLabel}</span>
                        <span className="orb-poster-format">{event.event_type || 'Event'}</span>
                      </div>
                      <h3 className="orb-poster-title">{event.name || 'Untitled event'}</h3>
                    </div>
                  </Link>
                )
              })
            ) : (
              <>
                <Link
                  to={`/events?weekend=${nextWeekendSlug}`}
                  className="orb-poster-card"
                  title="Saturday & Sunday · Hyderabad"
                  draggable={false}
                >
                  <div className="orb-poster-media">
                    <PosterOrbitArt variant={0} />
                  </div>
                  <div className="orb-poster-info">
                    <div className="orb-poster-meta-row">
                      <span className="orb-poster-date-pill">{formatPosterWeekend(nextWeekend)}</span>
                      <span className="orb-poster-format">Guide</span>
                    </div>
                    <h3 className="orb-poster-title">Upcoming Weekend Schedule</h3>
                  </div>
                </Link>
                {fallbackCollabs.map((collab, idx) => {
                  const dateText = formatCollaborationDate(collab)
                  const shortDate = collab.startDate
                    ? formatPosterDayMonth(collab.startDate)
                    : 'HYDERABAD'
                  return (
                    <a
                      key={collab.id}
                      href={collab.announcementUrl || 'https://www.linkedin.com/company/theorbitcommunity/posts/'}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="orb-poster-card"
                      title={[dateText || 'Hyderabad', collab.partners[0]].join(' · ')}
                      draggable={false}
                    >
                      <div className="orb-poster-media">
                        <PosterOrbitArt variant={idx + 1} />
                      </div>
                      <div className="orb-poster-info">
                        <div className="orb-poster-meta-row">
                          <span className="orb-poster-date-pill">{shortDate}</span>
                          <span className="orb-poster-format">Partner</span>
                        </div>
                        <h3 className="orb-poster-title">{collab.title}</h3>
                      </div>
                    </a>
                  )
                })}
              </>
            )}
          </div>
        </div>
      </section>

      <Suspense fallback={null}>
        {/* B. Interactive Orbit Experience */}
        <OrbitDiscovery events={events} loading={loading} />

        {/* D. Who It's For — 4 Tall Expanding Panels */}
        <WhoItsForPanels />

        {/* E. About + Giant Stats & F. What We Do (01 / 02 / 03) */}
        <AboutSection />

        {/* G. Collaborations Bento Grid */}
        <CollaborationsSection />

        {/* H. Team Behind The Orbit */}
        <TeamSection />

        {/* I. Final CTA — Choose Your Orbit */}
        <ChooseOrbitCta events={events} loading={loading} error={error} />
      </Suspense>
    </div>
  )
}
