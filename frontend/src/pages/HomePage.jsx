import { useMemo, useRef, useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  Code2,
  Compass,
  Cpu,
  Globe,
  Mic,
  Palette,
  Sparkles,
  Terminal,
  Trophy,
  Users,
  Video,
  Wrench,
  Zap,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import AboutSection from '../components/AboutSection.jsx'
import { CollaborationsSection } from '../components/Collaborations.jsx'
import { EventImage } from '../components/EventImage.jsx'
import { EventArtwork } from '../components/OrbitRings.jsx'
import { UpdatesCta } from '../components/SiteHeader.jsx'
import { collaborations, formatCollaborationDate, sortCollaborations } from '../data/collaborations.js'
import { useWeekendEvents } from '../hooks/useWeekendEvents.js'
import { siteJsonLd, useSeo } from '../seo/useSeo.js'
import { PREDICTABLE_EVENT_TYPES } from '../utils/eventType.js'
import { registrationStatusInfo } from '../utils/registrationStatus.js'
import { eventDateInIndia, formatEventTimeInIndia, formatIndiaDate } from '../utils/times.js'
import { formatWeekendRange, getNextWeekend, localDateString, shiftWeekend } from '../utils/weekends.js'
import { gsap, ScrollTrigger, runWithMotion, useGSAP } from '../utils/gsap.js'

const ECOSYSTEM_ROLES = [
  {
    id: 'developers',
    label: 'Developers',
    sub: 'Engineers & builders',
    badge: 'Technical meetups',
    accent: '#55D6DF',
    quote:
      'Discover technical meetups, hands-on workshops, and AI builder nights across Hyderabad without digging through ten different ticketing pages.',
  },
  {
    id: 'organisers',
    label: 'Community Organisers',
    sub: 'Meetup & chapter leads',
    badge: 'Shared visibility',
    accent: '#91E9DF',
    quote:
      'Orbit puts every developer meetup, workshop, and hackathon into one shared weekend guide so local communities reach people ready to show up.',
  },
  {
    id: 'students',
    label: 'Students',
    sub: 'Campus & early career',
    badge: 'Workshops & hackathons',
    accent: '#45BBD0',
    quote:
      'Spot beginner-friendly workshops, student community days, and weekend hackathons with verified IST timings and direct registration links.',
  },
  {
    id: 'founders',
    label: 'Founders & Creators',
    sub: 'Product & creative teams',
    badge: 'Hyderabad ecosystem',
    accent: '#A4AFCA',
    quote:
      'Stay close to Hyderabad’s active builder circles, demo days, design gatherings, and product meetups happening every Saturday and Sunday.',
  },
]

const DISCOVERY_TILES = [
  { label: 'Meetups', Icon: Users, color: '#55D6DF' },
  { label: 'Hackathons', Icon: Terminal, color: '#2563EB' },
  { label: 'Workshops', Icon: Wrench, color: '#91E9DF' },
  { label: 'Conferences', Icon: Mic, color: '#A4AFCA' },
  { label: 'Tech Talks', Icon: Sparkles, color: '#55D6DF' },
  { label: 'Networking', Icon: Globe, color: '#45BBD0' },
  { label: 'Buildathons', Icon: Code2, color: '#2563EB' },
  { label: 'Creative Circles', Icon: Palette, color: '#91E9DF' },
  { label: 'Competitions', Icon: Trophy, color: '#A4AFCA' },
  { label: 'Webinars', Icon: Video, color: '#45BBD0' },
  { label: 'AI Builders', Icon: Cpu, color: '#55D6DF' },
  { label: 'Demo Nights', Icon: Zap, color: '#91E9DF' },
]

const FORMAT_COLOR_MAP = {
  Meetup: '#55D6DF',
  Workshop: '#91E9DF',
  Hackathon: '#2563EB',
  Conference: '#A4AFCA',
  'Tech Talk': '#45BBD0',
}

const GUIDE_FEATURES = [
  {
    id: 'weekend',
    title: 'Weekend Schedule',
    body: 'Every confirmed meetup, workshop, and hackathon happening this Saturday and Sunday in Hyderabad, sorted cleanly by start time.',
    previewTitle: 'This Weekend in Hyderabad',
    previewBadge: 'Live guide',
  },
  {
    id: 'categories',
    title: 'Category & Format Discovery',
    body: 'Explore meetups, hackathons, workshops, conferences, buildathons, and tech talks side by side to pick the format you want.',
    previewTitle: 'Event Categories on Orbit',
    previewBadge: `${PREDICTABLE_EVENT_TYPES.length} formats`,
  },
  {
    id: 'ist',
    title: 'Verified IST Timings',
    body: 'All event dates and times are normalised to Asia/Kolkata (IST) so you never misread an external calendar or UTC offset.',
    previewTitle: 'Hyderabad Local Time (IST)',
    previewBadge: 'Asia/Kolkata',
  },
  {
    id: 'collaborations',
    title: 'Community Collaborations',
    body: 'Follow active Hyderabad developer and builder communities partnering with The Orbit across conferences, workshops, and meetups.',
    previewTitle: 'Active City Collaborations',
    previewBadge: `${collaborations.length} listed`,
  },
  {
    id: 'direct',
    title: 'Direct Organiser Registration',
    body: 'Review venue, attendance mode, fee clarity, and registration status upfront, then jump straight to the organiser’s RSVP page.',
    previewTitle: 'Zero-Friction Registration',
    previewBadge: 'Direct link',
  },
]

function formatShortEventDate(event) {
  const dateKey = eventDateInIndia(event)
  const date = dateKey ? formatIndiaDate(dateKey, { weekday: 'short', day: 'numeric', month: 'short' }) : ''
  const time = formatEventTimeInIndia(event).replace(/^0/, '')
  return [date, time || 'Time TBC'].filter(Boolean).join(' · ')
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

function RoleVisual({ role, active }) {
  const Icon = role.id === 'developers'
    ? Terminal
    : role.id === 'organisers'
      ? Users
      : role.id === 'students'
        ? Code2
        : Zap

  return (
    <div className="orb-role-visual" aria-hidden="true">
      <svg viewBox="0 0 120 128" width="100%" height="124" fill="none">
        <circle
          cx="60"
          cy="44"
          r="20"
          fill="#080A18"
          stroke={active ? role.accent : 'rgba(255,255,255,0.18)'}
          strokeWidth="1.4"
        />
        <circle cx="60" cy="42" r="9" fill={active ? role.accent : '#F5F7FA'} />
        <path
          d="M26 126C26 98 41.2 80 60 80C78.8 80 94 98 94 126"
          fill="#080A18"
          stroke={active ? role.accent : 'rgba(255,255,255,0.14)'}
          strokeWidth="1.4"
        />
      </svg>
      <span
        style={{
          position: 'absolute',
          top: 12,
          right: 12,
          width: 28,
          height: 28,
          borderRadius: 8,
          display: 'grid',
          placeItems: 'center',
          background: '#080A18',
          color: active ? role.accent : '#A4AFCA',
          border: `1px solid ${active ? role.accent : 'rgba(255,255,255,0.10)'}`,
        }}
      >
        <Icon size={14} strokeWidth={1.7} />
      </span>
    </div>
  )
}

export function HomePage() {
  useSeo({ path: '/', jsonLd: siteJsonLd() })

  const weekend = getNextWeekend()
  const nextWeekend = shiftWeekend(weekend, 1)
  const nextWeekendSlug = localDateString(nextWeekend.start)

  const { events, loading, error } = useWeekendEvents(weekend)
  const previewEvents = events.slice(0, 3)
  const featuredCollab = sortCollaborations(collaborations)[0]

  const pageRef = useRef(null)
  const roleMountRef = useRef(false)
  const guideMountRef = useRef(false)

  const [activeRole, setActiveRole] = useState('organisers')
  const [activeGuide, setActiveGuide] = useState('weekend')

  const currentGuide = GUIDE_FEATURES.find((item) => item.id === activeGuide) || GUIDE_FEATURES[0]

  useGSAP(() => {
    return runWithMotion(({ motion, desktopMotion }) => {
      if (!motion) return undefined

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

      // 2. Ecosystem marquee entrance
      gsap.from('.orb-marquee', {
        opacity: 0,
        duration: 0.6,
        clearProps: 'opacity',
        scrollTrigger: { trigger: '.orb-marquee', start: 'top 92%', once: true },
      })

      // 3. About section animates inside AboutSection component

      // 4. Connector & Bento showcase
      gsap.fromTo(
        '.orb-connector-line',
        { scaleY: 0, transformOrigin: 'top center' },
        {
          scaleY: 1,
          ease: 'none',
          scrollTrigger: {
            trigger: '.orb-connector',
            start: 'top 90%',
            end: 'bottom 68%',
            scrub: 0.25,
          },
        },
      )
      gsap.from('.orb-connector-dot', {
        scale: 0,
        opacity: 0,
        duration: 0.35,
        ease: 'back.out(1.8)',
        clearProps: 'transform,opacity',
        scrollTrigger: { trigger: '.orb-connector', start: 'top 76%', once: true },
      })
      gsap.from('.orb-showcase-frame', {
        y: 18,
        opacity: 0,
        duration: 0.58,
        clearProps: 'transform,opacity',
        scrollTrigger: { trigger: '.orb-showcase-frame', start: 'top 88%', once: true },
      })
      gsap.from('#weekend-list .orb-center-head > *', {
        y: 14,
        opacity: 0,
        duration: 0.5,
        stagger: 0.06,
        clearProps: 'transform,opacity',
        scrollTrigger: { trigger: '#weekend-list .orb-center-head', start: 'top 88%', once: true },
      })
      gsap.from('.orb-bento-card', {
        y: 20,
        opacity: 0,
        duration: 0.55,
        stagger: 0.08,
        clearProps: 'transform,opacity',
        scrollTrigger: { trigger: '.orb-bento', start: 'top 86%', once: true },
      })

      // 5. Ecosystem orbital hub
      gsap.from('.orb-arc-tile', {
        y: '+=24',
        opacity: 0,
        duration: 0.55,
        stagger: { amount: 0.25, from: 'center' },
        ease: 'power3.out',
        clearProps: 'transform,opacity',
        scrollTrigger: { trigger: '.orb-arc-ring', start: 'top 86%', once: true },
      })
      gsap.from('.orb-arc-wrap .orb-center-head > *', {
        y: 16,
        opacity: 0,
        duration: 0.55,
        stagger: 0.07,
        clearProps: 'transform,opacity',
        scrollTrigger: { trigger: '.orb-arc-wrap .orb-center-head', start: 'top 88%', once: true },
      })

      // 6. Community roles
      gsap.from('.orb-section-surface .orb-center-head > *', {
        y: 14,
        opacity: 0,
        duration: 0.5,
        stagger: 0.06,
        clearProps: 'transform,opacity',
        scrollTrigger: { trigger: '.orb-section-surface .orb-center-head', start: 'top 88%', once: true },
      })
      gsap.from('.orb-role-wrap', {
        y: 20,
        opacity: 0,
        duration: 0.55,
        stagger: 0.07,
        clearProps: 'transform,opacity',
        scrollTrigger: { trigger: '.orb-roles', start: 'top 86%', once: true },
      })

      // 7. Discovery ecosystem split
      gsap.from('.orb-cloud-copy > *', {
        y: 16,
        opacity: 0,
        duration: 0.52,
        stagger: 0.06,
        clearProps: 'transform,opacity',
        scrollTrigger: { trigger: '.orb-cloud-split', start: 'top 86%', once: true },
      })
      gsap.from('.orb-cloud-tile', {
        y: 14,
        opacity: 0,
        duration: 0.45,
        stagger: { amount: 0.28, from: 'start' },
        clearProps: 'transform,opacity',
        scrollTrigger: { trigger: '.orb-cloud-grid', start: 'top 86%', once: true },
      })

      // 8. Feature details accordion + preview panel
      gsap.from('[aria-labelledby="tools-title"] .orb-center-head > *', {
        y: 14,
        opacity: 0,
        duration: 0.5,
        stagger: 0.06,
        clearProps: 'transform,opacity',
        scrollTrigger: { trigger: '[aria-labelledby="tools-title"] .orb-center-head', start: 'top 88%', once: true },
      })
      gsap.from('.orb-acc-item', {
        x: -12,
        opacity: 0,
        duration: 0.45,
        stagger: 0.05,
        clearProps: 'transform,opacity',
        scrollTrigger: { trigger: '.orb-tools-split', start: 'top 86%', once: true },
      })
      gsap.from('.orb-preview-panel', {
        y: 16,
        opacity: 0,
        duration: 0.55,
        clearProps: 'transform,opacity',
        scrollTrigger: { trigger: '.orb-tools-split', start: 'top 86%', once: true },
      })

      // 9. Bottom CTA
      gsap.from('.orb-bottom-cta-inner > *', {
        y: 16,
        opacity: 0,
        duration: 0.52,
        stagger: 0.07,
        clearProps: 'transform,opacity',
        scrollTrigger: { trigger: '.orb-bottom-cta', start: 'top 88%', once: true },
      })
    })
  }, { scope: pageRef })

  // Dynamic event-driven animations (bars, mini event rows, counters, and ScrollTrigger layout refresh)
  useGSAP(() => {
    if (loading) return undefined
    return runWithMotion(({ motion }) => {
      if (!motion) return

      ScrollTrigger.refresh()

      gsap.from('.orb-bars .orb-bar', {
        scaleY: 0,
        transformOrigin: 'bottom center',
        duration: 0.7,
        stagger: 0.07,
        ease: 'power3.out',
        clearProps: 'transform',
        scrollTrigger: { trigger: '.orb-bars', start: 'top 90%', once: true },
      })

      gsap.from('.orb-bento .orb-mini-item', {
        x: -12,
        autoAlpha: 0,
        duration: 0.45,
        stagger: 0.07,
        clearProps: 'transform,opacity,visibility',
        scrollTrigger: { trigger: '.orb-bento', start: 'top 88%', once: true },
      })
    })
  }, { dependencies: [loading, events.length], scope: pageRef })

  // Role switch animation
  useGSAP(() => {
    if (!roleMountRef.current) {
      roleMountRef.current = true
      return undefined
    }
    return runWithMotion(({ motion }) => {
      if (!motion) return
      gsap.from('.orb-role-card.is-active .orb-role-body', {
        y: 10,
        autoAlpha: 0,
        duration: 0.34,
        ease: 'power2.out',
        clearProps: 'transform,opacity,visibility',
      })
    })
  }, { dependencies: [activeRole], scope: pageRef })

  // Guide accordion & preview switch animation
  useGSAP(() => {
    if (!guideMountRef.current) {
      guideMountRef.current = true
      return undefined
    }
    return runWithMotion(({ motion }) => {
      if (!motion) return
      gsap.from('.orb-acc-item.is-open .orb-acc-body', {
        y: -6,
        autoAlpha: 0,
        duration: 0.28,
        ease: 'power2.out',
        clearProps: 'transform,opacity,visibility',
      })
      gsap.from('.orb-preview-head, .orb-preview-rows > *', {
        y: 10,
        autoAlpha: 0,
        duration: 0.34,
        stagger: 0.05,
        ease: 'power2.out',
        clearProps: 'transform,opacity,visibility',
      })
    })
  }, { dependencies: [activeGuide], scope: pageRef })

  const formatBars = useMemo(() => {
    const core = ['Meetup', 'Workshop', 'Hackathon', 'Conference', 'Tech Talk']
    if (events.length === 0) {
      return [
        { label: 'Meetups', height: 84, color: FORMAT_COLOR_MAP.Meetup },
        { label: 'Workshops', height: 68, color: FORMAT_COLOR_MAP.Workshop },
        { label: 'Hackathons', height: 60, color: FORMAT_COLOR_MAP.Hackathon },
        { label: 'Conferences', height: 52, color: FORMAT_COLOR_MAP.Conference },
        { label: 'Talks', height: 74, color: FORMAT_COLOR_MAP['Tech Talk'] },
      ]
    }
    const counts = new Map(core.map((type) => [type, 0]))
    for (const event of events) {
      const type = event.event_type || 'Meetup'
      if (counts.has(type)) counts.set(type, counts.get(type) + 1)
    }
    const maxCount = Math.max(1, ...counts.values())
    return core.map((type) => {
      const count = counts.get(type) || 0
      const height = count === 0 ? 22 : Math.round(36 + (count / maxCount) * 58)
      return {
        label: type === 'Tech Talk' ? 'Talks' : `${type}s`,
        height,
        color: FORMAT_COLOR_MAP[type],
      }
    })
  }, [events])

  const marqueeItems = ['Community', 'Developer', 'Student', 'Open Source']

  const detailEvent = previewEvents[0] || null
  const detailReg = detailEvent ? registrationStatusInfo(detailEvent.registration_status) : null

  return (
    <div ref={pageRef}>
      {/* 1. Immersive Atmospheric Editorial Hero */}
      <section className="orb-hero" aria-labelledby="home-title">
        <div className="orb-hero-atmosphere" aria-hidden="true" />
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
                  Explore Events
                  <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
                </Link>
                <Link className="orb-hero-secondary" to="/community">
                  Join The Community
                </Link>
              </div>
            </div>

            <HeroFloatingBadges />
          </div>
        </div>
      </section>

      {/* 2. Ecosystem Marquee */}
      <section className="orb-marquee" aria-label="The Orbit community pillars">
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

      {/* 3. About — Story, What We Do, Milestones & Team */}
      <AboutSection />

      {/* 4. Feature Showcase — Large Rounded Atmospheric Container */}
      <section className="orb-section" id="weekend-list" aria-labelledby="weekend-title">
        <div className="o-wrap">
          <div className="orb-connector" aria-hidden="true">
            <span className="orb-connector-line" />
            <span className="orb-connector-dot" />
          </div>

          <div className="orb-showcase-frame">
            <div className="orb-center-head">
              <p className="orb-eyebrow is-accent">Weekend Discovery · {formatWeekendRange(weekend)}</p>
              <h2 id="weekend-title" className="orb-h2">
                Discover Hyderabad’s Events, Built For Showing Up
              </h2>
              <p className="orb-sub">
                Browse upcoming weekend events, compare formats across categories, find hackathons
                and meetups, and check verified details before you RSVP.
              </p>
            </div>

            <div className="orb-bento">
              {/* Left Tall Visual Card: Discover Upcoming Events */}
              <div className="orb-bento-card">
                <div className="orb-mini-list">
                  {loading ? (
                    <div className="orb-mini-item">
                      <span className="orb-mini-item-title">Loading this weekend’s events…</span>
                    </div>
                  ) : !error && previewEvents.length > 0 ? (
                    previewEvents.map((event) => (
                      <Link
                        key={event.id || event.slug}
                        to={`/events/${event.slug}`}
                        className="orb-mini-item"
                      >
                        <div className="orb-mini-item-main">
                          <div className="orb-mini-thumb">
                            <EventImage
                              src={event.banner_url}
                              width={160}
                              fallback={<EventArtwork />}
                            />
                          </div>
                          <div style={{ minWidth: 0 }}>
                            <p className="orb-mini-item-title">{event.name || 'Untitled event'}</p>
                            <p className="orb-mini-item-meta">{formatShortEventDate(event)}</p>
                          </div>
                        </div>
                        <span className="orb-mini-badge">{event.event_type || 'Event'}</span>
                      </Link>
                    ))
                  ) : (
                    <>
                      <Link to={`/events?weekend=${nextWeekendSlug}`} className="orb-mini-item">
                        <div style={{ minWidth: 0 }}>
                          <p className="orb-mini-item-title">Upcoming weekend · {formatWeekendRange(nextWeekend)}</p>
                          <p className="orb-mini-item-meta">
                            Saturday &amp; Sunday · Hyderabad (IST)
                          </p>
                        </div>
                        <span className="orb-mini-badge">View guide</span>
                      </Link>
                      {sortCollaborations(collaborations).slice(0, 3).map((collab) => (
                        <a
                          key={collab.id}
                          href={collab.announcementUrl || 'https://www.linkedin.com/company/theorbitcommunity/posts/'}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="orb-mini-item"
                        >
                          <div style={{ minWidth: 0 }}>
                            <p className="orb-mini-item-title">{collab.title}</p>
                            <p className="orb-mini-item-meta">
                              {formatCollaborationDate(collab) || 'Hyderabad'} · {collab.partners[0]}
                            </p>
                          </div>
                          <span className="orb-mini-badge">Partner</span>
                        </a>
                      ))}
                    </>
                  )}
                </div>

                <div>
                  <h3 className="orb-bento-title">Discover Upcoming Events</h3>
                  <p className="orb-bento-desc">
                    Every confirmed meetup, workshop, and hackathon for {formatWeekendRange(weekend)}.{' '}
                    <Link className="o-link" to="/events">
                      Open weekend guide <ArrowRight size={14} strokeWidth={1.7} aria-hidden="true" />
                    </Link>
                  </p>
                </div>
              </div>

              {/* Right Column: Split Category Card + 2 Supporting Cards */}
              <div className="orb-bento-col">
                <div className="orb-bento-card is-split">
                  <div>
                    <h3 className="orb-bento-title">Explore Different Categories</h3>
                    <p className="orb-bento-desc">
                      Filter across meetups, workshops, hackathons, conferences, and tech talks to
                      match how you want to spend your weekend.
                    </p>
                  </div>
                  <div className="orb-bars" aria-hidden="true">
                    {formatBars.map((bar) => (
                      <div key={bar.label} className="orb-bar-col">
                        <div
                          className="orb-bar"
                          style={{ height: `${bar.height}%`, background: bar.color }}
                        />
                        <span className="orb-bar-label">{bar.label}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="orb-bento-sub">
                  <div className="orb-bento-card">
                    <div>
                      <h3 className="orb-bento-title">Explore Event Details</h3>
                      <p className="orb-bento-desc">
                        Check exact IST timings, organisers, and registration availability before you go.
                      </p>
                    </div>
                    <div className="orb-detail-mini-card">
                      {detailEvent ? (
                        <>
                          <div className="orb-detail-mini-head">
                            <span className="orb-detail-mini-chip">
                              {detailReg ? detailReg.label : detailEvent.event_type || 'Event'}
                            </span>
                            <span className="orb-mini-item-meta">IST</span>
                          </div>
                          <p className="orb-mini-item-title">{detailEvent.name}</p>
                          <p className="orb-mini-item-meta">{formatShortEventDate(detailEvent)}</p>
                        </>
                      ) : (
                        <>
                          <div className="orb-detail-mini-head">
                            <span className="orb-detail-mini-chip">Official Partner</span>
                            <span className="orb-mini-item-meta">
                              {formatCollaborationDate(featuredCollab) || 'Hyderabad'}
                            </span>
                          </div>
                          <p className="orb-mini-item-title">{featuredCollab.title}</p>
                          <p className="orb-mini-item-meta">{featuredCollab.partners.join(', ')}</p>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="orb-bento-card is-accent-dark">
                    <div>
                      <h3 className="orb-bento-title">Discover Communities</h3>
                      <p className="orb-bento-desc">
                        Find hackathons, meetups, and active builder circles shaping Hyderabad’s tech scene.
                      </p>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12 }}>
                      <Link className="o-link" to="/community">
                        Explore communities <ArrowUpRight size={15} strokeWidth={1.7} aria-hidden="true" />
                      </Link>
                      <svg width="64" height="52" viewBox="0 0 64 52" fill="none" aria-hidden="true">
                        <circle cx="38" cy="28" r="20" stroke="rgba(255,255,255,0.16)" strokeWidth="1.2" strokeDasharray="3 3" />
                        <circle cx="38" cy="28" r="9" fill="#0D1530" stroke="#55D6DF" strokeWidth="1.4" />
                        <circle cx="52" cy="14" r="4" fill="#55D6DF" />
                        <circle cx="20" cy="36" r="3" fill="#2563EB" />
                      </svg>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 5. Orbit Community / Ecosystem Orbital Hub */}
      <section className="orb-section" aria-labelledby="arc-title">
        <div className="o-wrap orb-arc-wrap">
          <div className="orb-arc-ring" aria-hidden="true">
            <div className="orb-arc-glow" />
            <div className="orb-arc-inner-ring" />
            <div className="orb-arc-icons">
              <span className="orb-arc-tile"><Terminal size={18} strokeWidth={1.7} /></span>
              <span className="orb-arc-tile"><Wrench size={18} strokeWidth={1.7} /></span>
              <span className="orb-arc-tile"><Code2 size={18} strokeWidth={1.7} /></span>
              <span className="orb-arc-tile"><Compass size={22} strokeWidth={1.9} /></span>
              <span className="orb-arc-tile"><Users size={18} strokeWidth={1.7} /></span>
              <span className="orb-arc-tile"><Mic size={18} strokeWidth={1.7} /></span>
              <span className="orb-arc-tile"><Sparkles size={18} strokeWidth={1.7} /></span>
            </div>
          </div>

          <div className="orb-center-head" style={{ marginBottom: 0 }}>
            <h2 id="arc-title" className="orb-h2">
              Connecting People, Communities &amp; Weekend Experiences
            </h2>
            <p className="orb-sub">
              Every meetup, hackathon, and workshop in Hyderabad brings builders into the same orbit.
            </p>
            <div style={{ marginTop: 8 }}>
              <Link className="o-button o-button-light" to="/community">
                Explore the community <ArrowRight size={16} strokeWidth={1.8} aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* 6. Community Roles / Horizontal Portrait Composition */}
      <section className="orb-section orb-section-surface" aria-labelledby="roles-title">
        <div className="o-wrap">
          <div className="orb-center-head">
            <p className="orb-eyebrow is-accent">Built for Hyderabad</p>
            <h2 id="roles-title" className="orb-h2">
              Built To Power The Entire Community
            </h2>
          </div>

          <div className="orb-roles">
            {ECOSYSTEM_ROLES.map((role) => {
              const isActive = activeRole === role.id
              return (
                <div key={role.id} className={`orb-role-wrap${isActive ? ' is-active' : ''}`}>
                  <button
                    type="button"
                    className={`orb-role-card${isActive ? ' is-active' : ''}`}
                    onClick={() => setActiveRole(role.id)}
                    aria-pressed={isActive}
                  >
                    <RoleVisual role={role} active={isActive} />
                    {isActive && (
                      <div className="orb-role-body">
                        <p className="orb-role-quote">{role.quote}</p>
                        <span className="orb-role-badge" style={{ background: role.accent }}>
                          {role.badge}
                        </span>
                      </div>
                    )}
                  </button>
                  <div className="orb-role-foot">
                    <p className="orb-role-name">{role.label}</p>
                    <p className="orb-role-sub">{role.sub}</p>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </section>

      {/* 7. Discovery Ecosystem Editorial Split */}
      <section className="orb-cloud" aria-labelledby="cloud-title">
        <div className="o-wrap">
          <div className="orb-cloud-split">
            <div className="orb-cloud-copy">
              <p className="orb-eyebrow is-accent">Event Ecosystem</p>
              <h2 id="cloud-title" className="orb-h2">
                One Discovery Hub Across Every Format
              </h2>
              <p className="orb-sub">
                Meetups, hackathons, workshops, conferences, tech events, and creative communities
                across Hyderabad — indexed cleanly by format and weekend.
              </p>
              <Link className="o-button o-button-light" to="/events">
                Browse all events <ArrowUpRight size={16} strokeWidth={1.7} aria-hidden="true" />
              </Link>
            </div>

            <div className="orb-cloud-grid" aria-hidden="true">
              {DISCOVERY_TILES.map(({ label, Icon, color }) => (
                <div key={label} className="orb-cloud-tile">
                  <Icon size={17} strokeWidth={1.8} style={{ color }} />
                  <span>{label}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 8. Feature Details Split Section */}
      <section className="orb-section" aria-labelledby="tools-title">
        <div className="o-wrap">
          <div className="orb-center-head">
            <p className="orb-eyebrow is-accent">Event discovery</p>
            <h2 id="tools-title" className="orb-h2">
              Every Detail You Need To Show Up
            </h2>
          </div>

          <div className="orb-tools-split">
            <div className="orb-acc-list">
              {GUIDE_FEATURES.map((item) => {
                const isOpen = activeGuide === item.id
                return (
                  <div key={item.id} className={`orb-acc-item${isOpen ? ' is-open' : ''}`}>
                    <button
                      type="button"
                      className="orb-acc-btn"
                      aria-expanded={isOpen}
                      onClick={() => setActiveGuide(item.id)}
                    >
                      <span>{item.title}</span>
                      <ChevronDown
                        size={16}
                        strokeWidth={1.8}
                        style={{
                          transform: isOpen ? 'rotate(180deg)' : 'none',
                          transition: 'transform 180ms ease',
                        }}
                        aria-hidden="true"
                      />
                    </button>
                    {isOpen && <p className="orb-acc-body">{item.body}</p>}
                  </div>
                )
              })}
            </div>

            <div className="orb-preview-panel">
              <div className="orb-preview-inner">
                <div className="orb-preview-head">
                  <p className="orb-preview-title">{currentGuide.previewTitle}</p>
                  <span className="orb-mini-badge">{currentGuide.previewBadge}</span>
                </div>

                <div className="orb-preview-rows">
                  {activeGuide === 'weekend' && previewEvents.length > 0 ? (
                    previewEvents.map((event) => (
                      <Link
                        key={event.id || event.slug}
                        to={`/events/${event.slug}`}
                        className="orb-mini-item"
                      >
                        <div className="orb-mini-item-main">
                          <div className="orb-mini-thumb">
                            <EventImage
                              src={event.banner_url}
                              width={160}
                              fallback={<EventArtwork />}
                            />
                          </div>
                          <div style={{ minWidth: 0 }}>
                            <p className="orb-mini-item-title">{event.name || 'Untitled event'}</p>
                            <p className="orb-mini-item-meta">{formatShortEventDate(event)}</p>
                          </div>
                        </div>
                        <ArrowUpRight size={15} strokeWidth={1.7} aria-hidden="true" />
                      </Link>
                    ))
                  ) : activeGuide === 'categories' ? (
                    PREDICTABLE_EVENT_TYPES.slice(0, 4).map((type) => (
                      <Link key={type} to="/events" className="orb-mini-item">
                        <div>
                          <p className="orb-mini-item-title">{type}</p>
                          <p className="orb-mini-item-meta">Hyderabad weekend schedule</p>
                        </div>
                        <span className="orb-mini-badge">Explore</span>
                      </Link>
                    ))
                  ) : activeGuide === 'collaborations' ? (
                    sortCollaborations(collaborations).slice(0, 3).map((item) => (
                      <a
                        key={item.id}
                        href={item.announcementUrl || 'https://www.linkedin.com/company/theorbitcommunity/posts/'}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="orb-mini-item"
                      >
                        <div>
                          <p className="orb-mini-item-title">{item.title}</p>
                          <p className="orb-mini-item-meta">
                            {formatCollaborationDate(item) || 'Hyderabad'} · {item.partners[0]}
                          </p>
                        </div>
                        <ArrowUpRight size={15} strokeWidth={1.7} aria-hidden="true" />
                      </a>
                    ))
                  ) : (
                    <>
                      <div className="orb-mini-item">
                        <div>
                          <p className="orb-mini-item-title">This weekend · {formatWeekendRange(weekend)}</p>
                          <p className="orb-mini-item-meta">Saturday &amp; Sunday · Asia/Kolkata (IST)</p>
                        </div>
                        <span className="orb-mini-badge">Active</span>
                      </div>
                      <div className="orb-mini-item">
                        <div>
                          <p className="orb-mini-item-title">Next weekend · {formatWeekendRange(nextWeekend)}</p>
                          <p className="orb-mini-item-meta">Upcoming Hyderabad schedule</p>
                        </div>
                        <Link className="orb-mini-badge" to={`/events?weekend=${nextWeekendSlug}`}>
                          Preview
                        </Link>
                      </div>
                      <div className="orb-mini-item">
                        <div>
                          <p className="orb-mini-item-title">Direct organiser registration</p>
                          <p className="orb-mini-item-meta">Verified status, venue, and fee clarity upfront</p>
                        </div>
                        <CheckCircle2 size={16} strokeWidth={1.9} style={{ color: '#55D6DF' }} aria-hidden="true" />
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Preserved Real Collaborations Section */}
      <CollaborationsSection />

      {/* 9. Final CTA Band (Solid Dark Surface, Zero Gradients) */}
      <section className="orb-bottom-cta" aria-labelledby="bottom-cta-title">
        <div className="o-wrap orb-bottom-cta-inner">
          <h2 id="bottom-cta-title" className="orb-h2">
            Explore Hyderabad’s Event Scene This Weekend
          </h2>
          <p className="orb-sub">
            Discover upcoming meetups, hackathons, workshops, and communities across the city — all in one Orbit.
          </p>
          <div style={{ marginTop: 6 }}>
            <Link className="o-button o-button-light" to="/events">
              Explore this weekend <ArrowRight size={16} strokeWidth={1.8} aria-hidden="true" />
            </Link>
          </div>
          <div className="orb-bottom-links">
            <UpdatesCta label="Get weekly updates" />
            <span aria-hidden="true">·</span>
            <Link to="/community">Join the community</Link>
          </div>
        </div>
      </section>
    </div>
  )
}
