import { lazy, Suspense, useRef } from 'react'
import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { UpcomingEvents } from '../components/UpcomingEvents.jsx'
import { useOffscreenPause } from '../hooks/useOffscreenPause.js'
import { useWeekendEvents } from '../hooks/useWeekendEvents.js'
import { usePageTransition } from '../hooks/PageTransitionContext.jsx'
import { siteJsonLd, useSeo } from '../seo/useSeo.js'
import { getNextWeekend } from '../utils/weekends.js'
import { gsap, ScrollTrigger, runWithMotion, useGSAP } from '../utils/gsap.js'

const OrbitDiscovery = lazy(() => import('../components/OrbitDiscovery.jsx').then((m) => ({ default: m.OrbitDiscovery })))
const WhoItsForPanels = lazy(() => import('../components/WhoItsForPanels.jsx').then((m) => ({ default: m.WhoItsForPanels })))
const AboutSection = lazy(() => import('../components/AboutSection.jsx'))
const TeamSection = lazy(() => import('../components/AboutSection.jsx').then((m) => ({ default: m.TeamSection })))
const CollaborationsSection = lazy(() => import('../components/Collaborations.jsx').then((m) => ({ default: m.CollaborationsSection })))
const ChooseOrbitCta = lazy(() => import('../components/ChooseOrbitCta.jsx').then((m) => ({ default: m.ChooseOrbitCta })))

function SectionSkeleton({ minHeight }) {
  return <div className="orb-section-skeleton" style={{ minHeight }} aria-hidden="true" />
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
  const { events, loading, error, retry } = useWeekendEvents(weekend)

  const pageRef = useRef(null)
  const heroRef = useRef(null)
  const marqueeRef = useRef(null)
  const { skipInitialPageMotion } = usePageTransition()
  const enteredViaTransitionRef = useRef(skipInitialPageMotion)
  useOffscreenPause(heroRef)
  useOffscreenPause(marqueeRef)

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

      {/* A. Event Categories — Editorial Index */}
      <UpcomingEvents
        weekend={weekend}
        initialEvents={events}
        initialLoading={loading}
        initialError={error}
        onRetry={retry}
      />

      {/* B. Interactive Orbit Experience */}
      <Suspense fallback={<SectionSkeleton minHeight={520} />}>
        <OrbitDiscovery events={events} loading={loading} />
      </Suspense>

      {/* D. Who It's For — 4 Tall Expanding Panels */}
      <Suspense fallback={<SectionSkeleton minHeight={640} />}>
        <WhoItsForPanels />
      </Suspense>

      {/* E. About + Giant Stats & F. What We Do (01 / 02 / 03) */}
      <Suspense fallback={<SectionSkeleton minHeight={720} />}>
        <AboutSection />
      </Suspense>

      {/* G. Collaborations Bento Grid */}
      <Suspense fallback={<SectionSkeleton minHeight={520} />}>
        <CollaborationsSection />
      </Suspense>

      {/* H. Team Behind The Orbit */}
      <Suspense fallback={<SectionSkeleton minHeight={480} />}>
        <TeamSection />
      </Suspense>

      {/* I. Final CTA — Choose Your Orbit */}
      <Suspense fallback={<SectionSkeleton minHeight={420} />}>
        <ChooseOrbitCta events={events} loading={loading} error={error} />
      </Suspense>
    </div>
  )
}
