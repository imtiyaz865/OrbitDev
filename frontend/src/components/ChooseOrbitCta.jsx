import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, CalendarPlus, Compass, Users } from 'lucide-react'
import { Link } from 'react-router-dom'
import { INDIA_TIME_ZONE, parseTimeInput } from '../utils/times.js'
import { zonedDateTimeToIso } from '../utils/weekends.js'

const ORBIT_PATHS = [
  {
    id: 'attending',
    label: "I'm attending",
    to: '/attending',
    Icon: Compass,
    primary: true,
  },
  {
    id: 'hosting',
    label: "I'm hosting",
    to: '/hosting',
    Icon: CalendarPlus,
    primary: false,
  },
  {
    id: 'collaborating',
    label: "I'm collaborating",
    to: '/collaborate',
    Icon: Users,
    primary: false,
  },
]

function resolveEventStartMs(event) {
  if (!event || typeof event !== 'object') return null
  if (event.start_at) {
    const parsed = Date.parse(event.start_at)
    if (Number.isFinite(parsed)) return parsed
  }
  if (event.start_date && /^\d{4}-\d{2}-\d{2}$/.test(event.start_date)) {
    const time = parseTimeInput(String(event.start_time ?? '')) || '09:00'
    try {
      const iso = zonedDateTimeToIso(event.start_date, time, event.timezone || INDIA_TIME_ZONE)
      const parsed = iso ? Date.parse(iso) : NaN
      if (Number.isFinite(parsed)) return parsed
    } catch {
      return null
    }
  }
  return null
}

function formatCountdown(diffMs) {
  if (!Number.isFinite(diffMs) || diffMs <= 0) return null
  const totalMinutes = Math.max(1, Math.floor(diffMs / 60000))
  const totalHours = Math.floor(totalMinutes / 60)
  const days = Math.floor(totalHours / 24)
  const hours = totalHours % 24
  const minutes = totalMinutes % 60
  if (days > 0) return `Next event in ${days}d ${hours}h`
  if (totalHours > 0) return `Next event in ${totalHours}h ${minutes}m`
  return `Next event in ${totalMinutes}m`
}

export function ChooseOrbitCta({ events = [], loading = false, error = '' }) {
  const [activeOrbit, setActiveOrbit] = useState(null)
  const [nowMs, setNowMs] = useState(() => Date.now())
  const primaryRef = useRef(null)

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now())
    }, 60000)
    return () => window.clearInterval(timer)
  }, [])

  const countdownLabel = useMemo(() => {
    if (loading || error || !Array.isArray(events) || events.length === 0) return null
    let earliestMs = Infinity
    for (const event of events) {
      const startMs = resolveEventStartMs(event)
      if (startMs && startMs > nowMs && startMs < earliestMs) {
        earliestMs = startMs
      }
    }
    if (!Number.isFinite(earliestMs)) return null
    return formatCountdown(earliestMs - nowMs)
  }, [events, loading, error, nowMs])

  const handlePrimaryPointerMove = (event) => {
    const el = primaryRef.current
    if (!el || event.pointerType !== 'mouse') return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const rect = el.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    const relX = (event.clientX - rect.left) / rect.width - 0.5
    const relY = (event.clientY - rect.top) / rect.height - 0.5
    const magX = Math.max(-7, Math.min(7, relX * 14))
    const magY = Math.max(-6, Math.min(6, relY * 12))
    el.style.setProperty('--mag-x', `${magX.toFixed(1)}px`)
    el.style.setProperty('--mag-y', `${magY.toFixed(1)}px`)
  }

  const handlePrimaryPointerLeave = () => {
    setActiveOrbit((current) => (current === 'attending' ? null : current))
    const el = primaryRef.current
    if (!el) return
    el.style.setProperty('--mag-x', '0px')
    el.style.setProperty('--mag-y', '0px')
  }

  return (
    <section
      id="pick-your-orbit"
      className="orb-bottom-cta"
      data-orbit={activeOrbit || ''}
      aria-labelledby="bottom-cta-title"
    >
      <div className="orb-bottom-glow" aria-hidden="true" />
      <div className="orb-bottom-rings" aria-hidden="true">
        <div className="orb-bottom-ring is-outer">
          <span className="orb-bottom-planet is-cyan" />
        </div>
        <div className="orb-bottom-ring is-inner">
          <span className="orb-bottom-planet is-aqua" />
        </div>
      </div>

      <div className="o-wrap orb-bottom-cta-inner">
        <header className="orb-bottom-head">
          {countdownLabel && (
            <p className="orb-bottom-countdown" aria-live="polite">
              <span className="orb-bottom-countdown-dot" aria-hidden="true" />
              <span>{countdownLabel}</span>
            </p>
          )}
          <h2 id="bottom-cta-title" className="orb-bottom-h2">
            Pick your <em>orbit.</em>
          </h2>
          <p className="orb-bottom-sub">
            Join the next meetup, host your own room, or partner with Hyderabad’s builders.
          </p>
        </header>

        <nav className="orb-orbit-paths" aria-label="Choose how you participate">
          {ORBIT_PATHS.map(({ id, label, to, Icon, primary }) => (
            <Link
              key={id}
              ref={primary ? primaryRef : undefined}
              to={to}
              state={{ from: '/', hash: '#pick-your-orbit' }}
              className={`orb-orbit-path${primary ? ' is-primary' : ''}${activeOrbit === id ? ' is-active' : ''}`}
              onMouseEnter={() => setActiveOrbit(id)}
              onMouseLeave={primary ? handlePrimaryPointerLeave : () => setActiveOrbit((current) => (current === id ? null : current))}
              onFocus={() => setActiveOrbit(id)}
              onBlur={() => setActiveOrbit((current) => (current === id ? null : current))}
              onPointerMove={primary ? handlePrimaryPointerMove : undefined}
            >
              <span className="orb-orbit-icon" aria-hidden="true">
                <Icon size={18} strokeWidth={1.6} />
              </span>
              <span className="orb-orbit-row">
                <span className="orb-orbit-label">{label}</span>
                <ArrowRight className="orb-orbit-arrow" size={18} strokeWidth={1.7} aria-hidden="true" />
              </span>
            </Link>
          ))}
        </nav>
      </div>
    </section>
  )
}
