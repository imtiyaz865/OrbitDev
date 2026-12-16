import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowRight,
  Code2,
  Globe,
  Mic,
  Sparkles,
  Terminal,
  Users,
  Wrench,
  X,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { normalizeEventType } from '../utils/eventType.js'
import { eventDateInIndia, formatEventTimeInIndia, formatIndiaDate } from '../utils/times.js'
import { useOffscreenPause } from '../hooks/useOffscreenPause.js'
import { gsap, runWithMotion, useGSAP } from '../utils/gsap.js'

const FORMAT_PLANETS = [
  {
    id: 'meetup',
    type: 'Meetup',
    label: 'Meetups',
    Icon: Users,
    color: '#55D6DF',
    glow: 'rgba(85, 214, 223, 0.55)',
    desktopRing: 0,
    desktopAngle: 315,
    mobileRing: 0,
    mobileAngle: 0,
  },
  {
    id: 'workshop',
    type: 'Workshop',
    label: 'Workshops',
    Icon: Wrench,
    color: '#91E9DF',
    glow: 'rgba(145, 233, 223, 0.55)',
    desktopRing: 0,
    desktopAngle: 135,
    mobileRing: 0,
    mobileAngle: 120,
  },
  {
    id: 'hackathon',
    type: 'Hackathon',
    label: 'Hackathons',
    Icon: Terminal,
    color: '#60A5FA',
    glow: 'rgba(96, 165, 250, 0.58)',
    desktopRing: 1,
    desktopAngle: 25,
    mobileRing: 0,
    mobileAngle: 240,
  },
  {
    id: 'tech-talk',
    type: 'Tech Talk',
    label: 'Tech Talks',
    Icon: Sparkles,
    color: '#45BBD0',
    glow: 'rgba(69, 187, 208, 0.55)',
    desktopRing: 1,
    desktopAngle: 155,
    mobileRing: 1,
    mobileAngle: 35,
  },
  {
    id: 'conference',
    type: 'Conference',
    label: 'Conferences',
    Icon: Mic,
    color: '#A4AFCA',
    glow: 'rgba(164, 175, 202, 0.55)',
    desktopRing: 1,
    desktopAngle: 270,
    mobileRing: 1,
    mobileAngle: 125,
  },
  {
    id: 'networking',
    type: 'Networking',
    label: 'Networking',
    Icon: Globe,
    color: '#55D6DF',
    glow: 'rgba(85, 214, 223, 0.55)',
    desktopRing: 2,
    desktopAngle: 78,
    mobileRing: 1,
    mobileAngle: 215,
  },
  {
    id: 'buildathon',
    type: 'Buildathon',
    label: 'Buildathons',
    Icon: Code2,
    color: '#38BDF8',
    glow: 'rgba(56, 189, 248, 0.55)',
    desktopRing: 2,
    desktopAngle: 228,
    mobileRing: 1,
    mobileAngle: 305,
  },
]

const DESKTOP_RINGS = [
  { id: 0, radius: 132, duration: 38, direction: 'ccw' },
  { id: 1, radius: 214, duration: 54, direction: 'cw' },
  { id: 2, radius: 294, duration: 70, direction: 'ccw' },
]

const MOBILE_RINGS = [
  { id: 0, radius: 74, duration: 44, direction: 'ccw' },
  { id: 1, radius: 120, duration: 64, direction: 'cw' },
]

const AMBIENT_PARTICLES = [
  { id: 'p1', cx: 290, cy: 230, r: 1.8, color: '#91E9DF', delay: '0s' },
  { id: 'p2', cx: 360, cy: 265, r: 1.4, color: '#55D6DF', delay: '-1.5s' },
  { id: 'p3', cx: 255, cy: 365, r: 1.6, color: '#60A5FA', delay: '-3.1s' },
  { id: 'p4', cx: 375, cy: 375, r: 1.2, color: '#F5F7FA', delay: '-4.2s' },
  { id: 'p5', cx: 320, cy: 212, r: 1.3, color: '#91E9DF', delay: '-2.4s' },
  { id: 'p6', cx: 245, cy: 300, r: 1.5, color: '#55D6DF', delay: '-5.0s' },
]

function formatShortWhen(event) {
  const dateKey = eventDateInIndia(event)
  const date = dateKey ? formatIndiaDate(dateKey, { weekday: 'short', day: 'numeric', month: 'short' }) : ''
  const time = formatEventTimeInIndia(event).replace(/^0/, '')
  const place = event.venue || event.area || event.city || 'Hyderabad'
  return [date, time, place].filter(Boolean).join(' · ')
}

export function OrbitDiscovery({ events = [], loading = false }) {
  const sectionRef = useRef(null)
  const stageRef = useRef(null)
  useOffscreenPause(sectionRef)

  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 639px)').matches : false,
  )
  const [hoveredId, setHoveredId] = useState(null)
  const [selectedId, setSelectedId] = useState(null)

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 639px)')
    const sync = () => setIsMobile(mq.matches)
    sync()
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [])

  // Desktop-only 60fps pointer parallax via CSS custom properties (no React re-renders)
  useEffect(() => {
    const stage = stageRef.current
    if (!stage) return undefined
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches
    if (reduced || !finePointer) return undefined

    let tx = 0
    let ty = 0
    let px = 0
    let py = 0
    let raf = 0

    const tick = () => {
      px += (tx - px) * 0.08
      py += (ty - py) * 0.08
      stage.style.setProperty('--px', px.toFixed(4))
      stage.style.setProperty('--py', py.toFixed(4))
      if (Math.abs(tx - px) > 0.001 || Math.abs(ty - py) > 0.001) {
        raf = requestAnimationFrame(tick)
      } else {
        raf = 0
      }
    }

    const wake = () => {
      if (!raf) raf = requestAnimationFrame(tick)
    }

    const onMove = (event) => {
      const rect = stage.getBoundingClientRect()
      if (!rect.width || !rect.height) return
      tx = ((event.clientX - rect.left) / rect.width) * 2 - 1
      ty = ((event.clientY - rect.top) / rect.height) * 2 - 1
      wake()
    }

    const onLeave = () => {
      tx = 0
      ty = 0
      wake()
    }

    stage.addEventListener('pointermove', onMove, { passive: true })
    stage.addEventListener('pointerleave', onLeave)
    return () => {
      cancelAnimationFrame(raf)
      stage.removeEventListener('pointermove', onMove)
      stage.removeEventListener('pointerleave', onLeave)
    }
  }, [])

  // Scroll-driven entrance: draw SVG rings (stroke-dashoffset) + stagger planets in
  useGSAP(
    () => {
      return runWithMotion(({ motion }) => {
        if (!motion) return

        gsap.from('#discovery-hub .orb-editorial-head > *', {
          y: 16,
          opacity: 0,
          duration: 0.55,
          stagger: 0.06,
          clearProps: 'transform,opacity',
          scrollTrigger: { trigger: '#discovery-hub', start: 'top 84%', once: true },
        })

        const rings = gsap.utils.toArray('.orb-cosmos-svg-ring')
        rings.forEach((circle) => {
          const r = Number(circle.getAttribute('r')) || 200
          const len = 2 * Math.PI * r
          gsap.set(circle, { strokeDasharray: len, strokeDashoffset: len })
        })

        const tl = gsap.timeline({
          scrollTrigger: { trigger: '.orb-cosmos-stage', start: 'top 80%', once: true },
        })

        tl.from('.orb-sun-core', {
          scale: 0.72,
          opacity: 0,
          duration: 0.65,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
        })
          .to(
            rings,
            {
              strokeDashoffset: 0,
              duration: 1.05,
              stagger: 0.14,
              ease: 'power2.out',
              clearProps: 'strokeDasharray,strokeDashoffset',
            },
            '-=0.45',
          )
          .from(
            '.orb-planet-btn',
            {
              scale: 0.4,
              opacity: 0,
              duration: 0.5,
              stagger: 0.07,
              ease: 'back.out(1.6)',
              clearProps: 'transform,opacity',
            },
            '-=0.65',
          )
      })
    },
    { scope: sectionRef },
  )

  // Group real weekend events by normalized event format
  const eventsByType = useMemo(() => {
    const grouped = new Map()
    for (const item of events) {
      const normalized = normalizeEventType(item.event_type) || item.event_type || 'Other'
      if (!grouped.has(normalized)) grouped.set(normalized, [])
      grouped.get(normalized).push(item)
    }
    return grouped
  }, [events])

  const rings = isMobile ? MOBILE_RINGS : DESKTOP_RINGS
  const activeId = hoveredId || selectedId
  const activeFormat = FORMAT_PLANETS.find((item) => item.id === activeId) || null
  const selectedFormat = FORMAT_PLANETS.find((item) => item.id === selectedId) || null

  const activeEvents = activeFormat ? eventsByType.get(activeFormat.type) || [] : []
  const selectedEvents = selectedFormat ? (eventsByType.get(selectedFormat.type) || []).slice(0, 2) : []

  const hoveredPlanet = FORMAT_PLANETS.find((item) => item.id === hoveredId) || null
  const pausedRingId = hoveredPlanet
    ? (isMobile ? hoveredPlanet.mobileRing : hoveredPlanet.desktopRing)
    : selectedFormat
      ? (isMobile ? selectedFormat.mobileRing : selectedFormat.desktopRing)
      : null

  const stageSize = isMobile ? 320 : 660
  const centerCoord = stageSize / 2

  return (
    <section
      ref={sectionRef}
      className="orb-band orb-band-cosmos"
      id="discovery-hub"
      aria-labelledby="discovery-title"
    >
      <div className="o-wrap">
        <div className="orb-editorial-head is-centered">
          <p className="orb-eyebrow is-accent">Event Ecosystem</p>
          <h2 id="discovery-title" className="orb-editorial-h2">
            Every Format in <em>One Orbit.</em>
          </h2>
          <p className="orb-editorial-sub">
            Pick a format, see Hyderabad orbit around it.
          </p>
        </div>

        <div className="orb-cosmos-layout">
          <div
            ref={stageRef}
            className={`orb-cosmos-stage${selectedFormat ? ' is-zoomed' : ''}`}
          >
            {/* Parallax SVG Rings + Sun Particles */}
            <svg
              className="orb-cosmos-svg"
              viewBox={`0 0 ${stageSize} ${stageSize}`}
              aria-hidden="true"
            >
              <g className="orb-cosmos-rings-layer">
                {rings.map((ring) => (
                  <circle
                    key={ring.id}
                    cx={centerCoord}
                    cy={centerCoord}
                    r={ring.radius}
                    className={`orb-cosmos-svg-ring is-ring-${ring.id}`}
                  />
                ))}
              </g>
              {!isMobile && (
                <g className="orb-cosmos-particles-layer">
                  {AMBIENT_PARTICLES.map((particle) => (
                    <circle
                      key={particle.id}
                      cx={particle.cx}
                      cy={particle.cy}
                      r={particle.r}
                      fill={particle.color}
                      className="orb-cosmos-particle"
                      style={{ animationDelay: particle.delay }}
                    />
                  ))}
                </g>
              )}
            </svg>

            {/* Center Sun Orb (morphs on hover / selection) */}
            <div
              className={`orb-sun-core${activeFormat ? ' is-morphed' : ''}`}
              style={
                activeFormat
                  ? { '--sun-accent': activeFormat.color, '--sun-glow': activeFormat.glow }
                  : undefined
              }
            >
              <span className="orb-sun-halo" aria-hidden="true" />
              {activeFormat ? (
                <div className="orb-sun-content" key={activeFormat.id}>
                  <span className="orb-sun-eyebrow">Format</span>
                  <span className="orb-sun-title">{activeFormat.label}</span>
                  <span className="orb-sun-count">
                    {loading
                      ? 'Loading…'
                      : activeEvents.length === 1
                        ? '1 upcoming'
                        : `${activeEvents.length} upcoming`}
                  </span>
                  <Link to="/events" className="orb-sun-link">
                    View events <ArrowRight size={12} strokeWidth={2} aria-hidden="true" />
                  </Link>
                </div>
              ) : (
                <Link to="/events" className="orb-sun-content is-idle">
                  <span className="orb-sun-title is-events">Events</span>
                  <span className="orb-sun-count">Explore formats</span>
                </Link>
              )}
            </div>

            {/* Rotating Orbit Rings + Planets */}
            <div className="orb-cosmos-orbits">
              {rings.map((ring) => {
                const ringPlanets = FORMAT_PLANETS.filter((planet) =>
                  (isMobile ? planet.mobileRing : planet.desktopRing) === ring.id,
                )
                const isPaused = pausedRingId === ring.id

                return (
                  <div
                    key={ring.id}
                    className={`orb-cosmos-ring-spin is-${ring.direction}${isPaused ? ' is-paused' : ''}`}
                    style={{
                      '--orbit-r': `${ring.radius}px`,
                      '--orbit-dur': `${ring.duration}s`,
                    }}
                  >
                    {ringPlanets.map((planet) => {
                      const angle = isMobile ? planet.mobileAngle : planet.desktopAngle
                      const isPlanetActive = activeId === planet.id
                      const isSelected = selectedId === planet.id
                      const Icon = planet.Icon

                      return (
                        <div
                          key={planet.id}
                          className="orb-planet-arm"
                          style={{
                            '--angle': `${angle}deg`,
                            '--planet-color': planet.color,
                            '--planet-glow': planet.glow,
                          }}
                        >
                          {/* Glowing radial beam connecting planet center to sun center */}
                          <span
                            className={`orb-planet-beam${isPlanetActive ? ' is-active' : ''}`}
                            aria-hidden="true"
                          />

                          <div
                            className="orb-planet-anchor"
                            style={{ '--angle': `${angle}deg` }}
                          >
                            <div className={`orb-planet-counter is-${ring.direction}`}>
                              <button
                                type="button"
                                className={`orb-planet-btn${isPlanetActive ? ' is-active' : ''}${isSelected ? ' is-selected' : ''}`}
                                onMouseEnter={() => {
                                  if (!isMobile) setHoveredId(planet.id)
                                }}
                                onMouseLeave={() => {
                                  if (!isMobile) setHoveredId((curr) => (curr === planet.id ? null : curr))
                                }}
                                onFocus={() => setHoveredId(planet.id)}
                                onBlur={() => setHoveredId((curr) => (curr === planet.id ? null : curr))}
                                onClick={() => setSelectedId((curr) => (curr === planet.id ? null : planet.id))}
                                aria-pressed={isSelected}
                                aria-label={`${planet.label}: ${(eventsByType.get(planet.type) || []).length} upcoming events`}
                              >
                                <span className="orb-planet-sphere">
                                  <Icon size={isMobile ? 13 : 15} strokeWidth={1.9} aria-hidden="true" />
                                </span>
                                <span className="orb-planet-label">{planet.label}</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )
              })}
            </div>
          </div>

          {/* Click/Tap Selected Format Panel */}
          {selectedFormat && (
            <aside
              className="orb-cosmos-panel"
              aria-live="polite"
              aria-label={`${selectedFormat.label} upcoming events`}
            >
              <div className="orb-cosmos-panel-head">
                <div className="orb-cosmos-panel-title-wrap">
                  <span
                    className="orb-cosmos-panel-dot"
                    style={{ background: selectedFormat.color, boxShadow: `0 0 12px ${selectedFormat.glow}` }}
                    aria-hidden="true"
                  />
                  <div>
                    <p className="orb-cosmos-panel-kicker">Selected format</p>
                    <h3 className="orb-cosmos-panel-title">{selectedFormat.label}</h3>
                  </div>
                </div>
                <button
                  type="button"
                  className="orb-cosmos-panel-close"
                  onClick={() => setSelectedId(null)}
                  aria-label="Close format events"
                >
                  <X size={15} strokeWidth={1.8} aria-hidden="true" />
                </button>
              </div>

              {loading ? (
                <p className="orb-cosmos-panel-empty">Loading weekend schedule…</p>
              ) : selectedEvents.length > 0 ? (
                <ul className="orb-cosmos-panel-list">
                  {selectedEvents.map((event) => (
                    <li key={event.id || event.slug}>
                      <Link to={`/events/${event.slug}`} className="orb-cosmos-event-link">
                        <div className="orb-cosmos-event-main">
                          <span className="orb-cosmos-event-name">{event.name || 'Untitled event'}</span>
                          <span className="orb-cosmos-event-meta">{formatShortWhen(event)}</span>
                        </div>
                        <ArrowRight size={14} strokeWidth={1.7} aria-hidden="true" />
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="orb-cosmos-panel-empty">Coming soon</p>
              )}

              <Link className="o-link orb-cosmos-panel-cta" to="/events">
                View all events <ArrowRight size={14} strokeWidth={1.7} aria-hidden="true" />
              </Link>
            </aside>
          )}
        </div>
      </div>
    </section>
  )
}
