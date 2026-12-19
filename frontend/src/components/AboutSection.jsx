import { useEffect, useRef, useState } from 'react'
import { useMobileStickyStack } from '../hooks/useMobileStickyStack.js'
import { Linkedin } from 'lucide-react'
import {
  STORY_METRICS,
  TEAM_MEMBERS,
  WHAT_WE_DO,
} from '../data/team.js'
import { gsap, runWithMotion, useGSAP } from '../utils/gsap.js'

const reportedMissingPhotos = new Set()

function reportMissingTeamPhoto(member) {
  if (!import.meta.env.DEV || reportedMissingPhotos.has(member.id)) return
  reportedMissingPhotos.add(member.id)
  console.warn(
    `[team] Missing portrait for "${member.name}". Expected file: public${member.photo}`,
  )
}

function TeamPortrait({ member }) {
  const [failed, setFailed] = useState(!member.photo)

  const whatRef = useRef(null)
  const pillarRefs = useRef([])
  useMobileStickyStack(whatRef, pillarRefs)

  useGSAP(() => {
    return runWithMotion(({ motion }) => {
      if (!motion || !whatRef.current) return undefined
      const items = [...whatRef.current.querySelectorAll('.orb-pillar-row')]
      const bodies = items.map((el) => el.querySelector('.orb-pillar-desc')).filter(Boolean)
      if (bodies.length <= 1) return undefined

      gsap.set(bodies.slice(1), { height: 0, opacity: 0, overflow: 'hidden' })
      gsap.set(bodies[0], { height: 'auto', opacity: 1, overflow: 'hidden' })

      const tl = gsap.timeline({
        scrollTrigger: {
          trigger: whatRef.current,
          start: 'top 14%',
          end: () => `+=${items.length * 260}`,
          pin: true,
          scrub: 1,
          anticipatePin: 1,
          invalidateOnRefresh: true,
        },
      })

      for (let i = 0; i < bodies.length - 1; i += 1) {
        tl.to(bodies[i], { height: 0, opacity: 0, duration: 0.5, ease: 'power2.inOut' })
          .to(bodies[i + 1], { height: 'auto', opacity: 1, duration: 0.5, ease: 'power2.inOut' }, '<0.15')
      }

      return () => {
        tl.scrollTrigger?.kill()
        tl.kill()
      }
    })
  }, { scope: whatRef })

  return (
    <div className="orb-team-media">
      <div className="orb-team-fallback" aria-hidden="true">
        <svg viewBox="0 0 120 120" focusable="false" className="orb-team-rings">
          <circle cx="60" cy="60" r="46" />
          <circle cx="60" cy="60" r="30" className="is-dashed" />
          <circle cx="92.5" cy="27.5" r="2.8" className="is-dot" />
        </svg>
        <span className="orb-team-initials">{member.initials}</span>
      </div>
      {!failed && (
        <img
          src={member.photo}
          alt={member.name}
          width="600"
          height="750"
          loading="lazy"
          decoding="async"
          onError={() => {
            reportMissingTeamPhoto(member)
            setFailed(true)
          }}
        />
      )}
    </div>
  )
}

export default function AboutSection() {
  const aboutRef = useRef(null)
  const pillarsRef = useRef(null)

  useGSAP(
    () => {
      return runWithMotion(({ motion }) => {
        if (!motion) return
        const root = aboutRef.current
        if (!root) return

        gsap.from('.orb-story-copy > *', {
          y: 18,
          opacity: 0,
          duration: 0.6,
          stagger: 0.08,
          clearProps: 'transform,opacity',
          scrollTrigger: { trigger: '.orb-story-copy', start: 'top 86%', once: true },
        })

        gsap.from('.orb-giant-stat', {
          y: 22,
          opacity: 0,
          duration: 0.6,
          stagger: 0.1,
          clearProps: 'transform,opacity',
          scrollTrigger: { trigger: '.orb-giant-stats', start: 'top 86%', once: true },
        })

        root.querySelectorAll('.orb-giant-stat-num[data-count]').forEach((node) => {
          const target = Number(node.getAttribute('data-count'))
          const suffix = node.getAttribute('data-suffix') || ''
          if (!Number.isFinite(target) || target <= 0) return

          const state = { val: 0 }
          gsap.to(state, {
            val: target,
            duration: 1.25,
            ease: 'power2.out',
            scrollTrigger: { trigger: node, start: 'top 90%', once: true },
            onUpdate: () => {
              node.textContent = `${Math.round(state.val)}${suffix}`
            },
          })
        })
      })
    },
    { scope: aboutRef },
  )

  useGSAP(
    () => {
      return runWithMotion(({ motion }) => {
        if (!motion) return

        gsap.from('.orb-pillars-head > *', {
          y: 18,
          opacity: 0,
          duration: 0.58,
          stagger: 0.08,
          clearProps: 'transform,opacity',
          scrollTrigger: { trigger: '.orb-pillars-head', start: 'top 86%', once: true },
        })

        gsap.utils.toArray('.orb-pillar-row').forEach((row, index) => {
          gsap.from(row, {
            y: 26,
            opacity: 0,
            duration: 0.62,
            delay: index * 0.06,
            clearProps: 'transform,opacity',
            scrollTrigger: { trigger: row, start: 'top 88%', once: true },
          })
        })
      })
    },
    { scope: pillarsRef },
  )

  // Mobile / no-hover: automatically fill each numeral when its row scrolls into view
  useEffect(() => {
    const root = pillarsRef.current
    if (!root || typeof IntersectionObserver === 'undefined') return undefined
    const noHover = window.matchMedia('(hover: none), (max-width: 959px)').matches
    if (!noHover) return undefined

    const rows = [...root.querySelectorAll('.orb-pillar-row')]
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-filled')
            observer.unobserve(entry.target)
          }
        }
      },
      { threshold: 0.45, rootMargin: '-8% 0px -12% 0px' },
    )

    rows.forEach((row) => observer.observe(row))
    return () => observer.disconnect()
  }, [])

  const whatRef = useRef(null)
  const pillarRefs = useRef([])
  useMobileStickyStack(whatRef, pillarRefs)

  useGSAP(() => {
    return runWithMotion(({ motion }) => {
      if (!motion || !whatRef.current) return undefined
      const items = [...whatRef.current.querySelectorAll('.orb-pillar-row')]
      const bodies = items.map((el) => el.querySelector('.orb-pillar-desc')).filter(Boolean)
      if (bodies.length <= 1) return undefined

      gsap.set(bodies.slice(1), { height: 0, opacity: 0, overflow: 'hidden' })
      gsap.set(bodies[0], { height: 'auto', opacity: 1, overflow: 'hidden' })

      const tl = gsap.timeline({
        scrollTrigger: {
          trigger: whatRef.current,
          start: 'top 14%',
          end: () => `+=${items.length * 260}`,
          pin: true,
          scrub: 1,
          anticipatePin: 1,
          invalidateOnRefresh: true,
        },
      })

      for (let i = 0; i < bodies.length - 1; i += 1) {
        tl.to(bodies[i], { height: 0, opacity: 0, duration: 0.5, ease: 'power2.inOut' })
          .to(bodies[i + 1], { height: 'auto', opacity: 1, duration: 0.5, ease: 'power2.inOut' }, '<0.15')
      }

      return () => {
        tl.scrollTrigger?.kill()
        tl.kill()
      }
    })
  }, { scope: whatRef })

  return (
    <>
      {/* E. About + Giant Stats */}
      <section
        ref={aboutRef}
        className="orb-band orb-band-about"
        id="about"
        aria-labelledby="about-story-title"
      >
        <div className="o-wrap">
          <div className="orb-story-copy">
            <p className="orb-eyebrow is-accent">Our Story</p>
            <h2 id="about-story-title" className="orb-editorial-h2">
              Bringing Hyderabad’s <em>tech community</em> closer.
            </h2>
            <p className="orb-editorial-sub orb-story-short">
              Connecting developers, founders, and students through curated events and
              collaborations since Aug 2026.
            </p>
          </div>

          <div className="orb-giant-stats" aria-label="Community impact metrics">
            {STORY_METRICS.map((metric, idx) => (
              <div key={metric.id} className="orb-giant-stat">
                <svg className="orb-giant-stat-ring" viewBox="0 0 180 180" aria-hidden="true">
                  <circle cx="90" cy="90" r="82" className="is-outer" />
                  <circle cx="90" cy="90" r="56" className="is-inner" />
                  <circle
                    cx={idx === 0 ? 150 : idx === 1 ? 34 : 132}
                    cy={idx === 0 ? 34 : idx === 1 ? 148 : 158}
                    r="3.2"
                    fill={metric.accent}
                  />
                </svg>
                <span
                  className="orb-giant-stat-num"
                  data-count={metric.value}
                  data-suffix={metric.suffix}
                >
                  {metric.value}
                  {metric.suffix}
                </span>
                <p className="orb-giant-stat-label">{metric.label}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* F. What We Do (01 / 02 / 03) */}
      <section
        ref={pillarsRef}
        className="orb-band orb-band-pillars"
        aria-labelledby="about-what-title"
      >
        <div className="o-wrap">
          <header className="orb-editorial-head orb-pillars-head">
            <p className="orb-eyebrow is-accent">What We Do</p>
            <h2 id="about-what-title" className="orb-editorial-h2">
              More Than Events. A Community <em>in Motion.</em>
            </h2>
            <p className="orb-editorial-sub">
              Three ways we keep Hyderabad’s builder ecosystem connected.
            </p>
          </header>

          <ol className="orb-pillar-list">
            {WHAT_WE_DO.map((item, idx) => (
              <li
                key={item.num}
                ref={(el) => { pillarRefs.current[idx] = el }}
                className="orb-pillar-row"
                style={{ '--i': idx }}
              >
                <div className="orb-pillar-row-inner">
                  <div className="orb-pillar-numeral-wrap" aria-hidden="true">
                    <span className="orb-pillar-numeral-glow" />
                    <span className="orb-pillar-numeral-outline">{item.num}</span>
                    <span className="orb-pillar-numeral-fill">{item.num}</span>
                  </div>
                  <div className="orb-pillar-content">
                    <h3 className="orb-pillar-heading">{item.title}</h3>
                    <p className="orb-pillar-line">{item.description}</p>
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>
    </>
  )
}

export function TeamSection() {
  const teamRef = useRef(null)

  useGSAP(
    () => {
      return runWithMotion(({ motion }) => {
        if (!motion) return

        gsap.from('.orb-team-head > *', {
          y: 18,
          opacity: 0,
          duration: 0.58,
          stagger: 0.08,
          clearProps: 'transform,opacity',
          scrollTrigger: { trigger: '.orb-team-head', start: 'top 86%', once: true },
        })

        gsap.from('.orb-team-card', {
          y: 22,
          opacity: 0,
          duration: 0.6,
          stagger: 0.1,
          clearProps: 'transform,opacity',
          scrollTrigger: { trigger: '.orb-team-grid', start: 'top 86%', once: true },
        })
      })
    },
    { scope: teamRef },
  )

  const whatRef = useRef(null)
  const pillarRefs = useRef([])
  useMobileStickyStack(whatRef, pillarRefs)

  useGSAP(() => {
    return runWithMotion(({ motion }) => {
      if (!motion || !whatRef.current) return undefined
      const items = [...whatRef.current.querySelectorAll('.orb-pillar-row')]
      const bodies = items.map((el) => el.querySelector('.orb-pillar-desc')).filter(Boolean)
      if (bodies.length <= 1) return undefined

      gsap.set(bodies.slice(1), { height: 0, opacity: 0, overflow: 'hidden' })
      gsap.set(bodies[0], { height: 'auto', opacity: 1, overflow: 'hidden' })

      const tl = gsap.timeline({
        scrollTrigger: {
          trigger: whatRef.current,
          start: 'top 14%',
          end: () => `+=${items.length * 260}`,
          pin: true,
          scrub: 1,
          anticipatePin: 1,
          invalidateOnRefresh: true,
        },
      })

      for (let i = 0; i < bodies.length - 1; i += 1) {
        tl.to(bodies[i], { height: 0, opacity: 0, duration: 0.5, ease: 'power2.inOut' })
          .to(bodies[i + 1], { height: 'auto', opacity: 1, duration: 0.5, ease: 'power2.inOut' }, '<0.15')
      }

      return () => {
        tl.scrollTrigger?.kill()
        tl.kill()
      }
    })
  }, { scope: whatRef })

  return (
    <section
      ref={teamRef}
      className="orb-band orb-band-team"
      id="team"
      aria-labelledby="about-team-title"
    >
      <div className="o-wrap">
        <header className="orb-editorial-head orb-team-head">
          <p className="orb-eyebrow is-accent">Team Behind The Orbit</p>
          <h2 id="about-team-title" className="orb-editorial-h2">
            Communities Don’t Build Themselves. <em>People Do.</em>
          </h2>
          <p className="orb-editorial-sub">
            The organisers and builders keeping Hyderabad’s weekend calendar alive.
          </p>
        </header>

        <div className="orb-team-grid">
          {TEAM_MEMBERS.map((member) => (
            <article key={member.id} className="orb-team-card">
              <TeamPortrait member={member} />
              <div className="orb-team-scrim" aria-hidden="true" />
              <div className="orb-team-overlay">
                <div className="orb-team-meta">
                  <h3 className="orb-team-name">{member.name}</h3>
                  <p className="orb-team-role">{member.role}</p>
                </div>
                {member.linkedin && (
                  <a
                    className="orb-team-link"
                    href={member.linkedin}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`${member.name} on LinkedIn`}
                  >
                    <Linkedin size={15} aria-hidden="true" />
                  </a>
                )}
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  )
}
