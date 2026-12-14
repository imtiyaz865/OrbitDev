import { useRef, useState } from 'react'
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
          height="600"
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
  const sectionRef = useRef(null)

  useGSAP(
    () => {
      return runWithMotion(({ motion }) => {
        if (!motion) return
        const root = sectionRef.current
        if (!root) return

        // Part 1 — Our Story & Statistics
        gsap.from('.orb-story-copy > *', {
          y: 16,
          opacity: 0,
          duration: 0.56,
          stagger: 0.08,
          clearProps: 'transform,opacity',
          scrollTrigger: { trigger: '.orb-story', start: 'top 86%', once: true },
        })

        gsap.from('.orb-story-stat', {
          y: 20,
          opacity: 0,
          duration: 0.56,
          stagger: 0.09,
          clearProps: 'transform,opacity',
          scrollTrigger: { trigger: '.orb-story-stats', start: 'top 85%', once: true },
        })

        root.querySelectorAll('.orb-story-stat-num[data-count]').forEach((node) => {
          const target = Number(node.getAttribute('data-count'))
          const suffix = node.getAttribute('data-suffix') || ''
          if (!Number.isFinite(target) || target <= 0) return

          const state = { val: 0 }
          gsap.to(state, {
            val: target,
            duration: 1.15,
            ease: 'power2.out',
            scrollTrigger: { trigger: node, start: 'top 90%', once: true },
            onUpdate: () => {
              node.textContent = `${Math.round(state.val)}${suffix}`
            },
          })
        })

        // Part 2 — What We Do
        gsap.from('.orb-pillars-head > *', {
          y: 16,
          opacity: 0,
          duration: 0.55,
          stagger: 0.08,
          clearProps: 'transform,opacity',
          scrollTrigger: { trigger: '.orb-pillars', start: 'top 86%', once: true },
        })

        gsap.from('.orb-pillar', {
          y: 18,
          opacity: 0,
          duration: 0.56,
          stagger: 0.09,
          clearProps: 'transform,opacity',
          scrollTrigger: { trigger: '.orb-pillars-grid', start: 'top 86%', once: true },
        })

        // Part 3 — Team Behind The Orbit
        gsap.from('.orb-team-head > *', {
          y: 16,
          opacity: 0,
          duration: 0.55,
          stagger: 0.08,
          clearProps: 'transform,opacity',
          scrollTrigger: { trigger: '.orb-team', start: 'top 86%', once: true },
        })

        gsap.from('.orb-team-card', {
          y: 20,
          opacity: 0,
          duration: 0.58,
          stagger: 0.1,
          clearProps: 'transform,opacity',
          scrollTrigger: { trigger: '.orb-team-grid', start: 'top 86%', once: true },
        })
      })
    },
    { scope: sectionRef },
  )

  return (
    <section
      ref={sectionRef}
      className="orb-section orb-about"
      id="about"
      aria-labelledby="about-story-title"
    >
      <div className="o-wrap orb-about-stack">
        {/* Part 1: Our Story + Asymmetric Statistics */}
        <div className="orb-story">
          <div className="orb-story-copy">
            <p className="orb-eyebrow">
              <span className="orb-eyebrow-dot" aria-hidden="true" />
              Our Story
            </p>
            <h2 id="about-story-title" className="orb-about-h2">
              Bringing Hyderabad&apos;s <em>tech community</em> closer.
            </h2>
            <p className="orb-about-lead">
              The Orbit is a community initiative connecting developers, founders, students and
              tech enthusiasts through events, collaborations and shared experiences.
            </p>
            <p className="orb-about-body">
              We believe great opportunities begin when the right people come together.
            </p>
            <p className="orb-about-founding">
              <span className="orb-about-founding-dot" aria-hidden="true" />
              <span>Building since Aug 2026</span>
            </p>
          </div>

          <div className="orb-story-stats" aria-label="Community impact metrics">
            {STORY_METRICS.map((metric) => (
              <div
                key={metric.id}
                className={`orb-story-stat${metric.featured ? ' is-featured' : ''}`}
              >
                <div className="orb-story-stat-head">
                  <span
                    className="orb-story-stat-num"
                    data-count={metric.value}
                    data-suffix={metric.suffix}
                  >
                    {metric.value}
                    {metric.suffix}
                  </span>
                  <span
                    className="orb-stat-dot"
                    style={{ background: metric.accent }}
                    aria-hidden="true"
                  />
                </div>
                <div className="orb-story-stat-meta">
                  <p className="orb-story-stat-label">{metric.label}</p>
                  <p className="orb-story-stat-detail">{metric.detail}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Part 2: What We Do */}
        <div className="orb-pillars" aria-labelledby="about-what-title">
          <div className="orb-pillars-head">
            <div>
              <p className="orb-eyebrow">
                <span className="orb-eyebrow-dot" aria-hidden="true" />
                What We Do
              </p>
              <h2 id="about-what-title" className="orb-about-h2 is-compact">
                More than events. A community <em>in motion.</em>
              </h2>
            </div>
            <p className="orb-pillars-desc">
              Creating opportunities to discover, connect and collaborate across Hyderabad&apos;s
              growing tech ecosystem.
            </p>
          </div>

          <div className="orb-pillars-grid">
            {WHAT_WE_DO.map((item) => (
              <article key={item.num} className="orb-pillar">
                <div className="orb-pillar-top">
                  <span className="orb-pillar-num">{item.num}</span>
                  <span className="orb-pillar-rule" aria-hidden="true" />
                  <h3 className="orb-pillar-title">{item.title}</h3>
                </div>
                <p className="orb-pillar-copy">{item.description}</p>
              </article>
            ))}
          </div>
        </div>

        {/* Part 3: Team Behind The Orbit */}
        <div className="orb-team" aria-labelledby="about-team-title">
          <div className="orb-team-head">
            <div>
              <p className="orb-eyebrow">
                <span className="orb-eyebrow-dot" aria-hidden="true" />
                Team Behind The Orbit
              </p>
              <h2 id="about-team-title" className="orb-about-h2 is-compact">
                Communities don&apos;t build themselves. <em>People do.</em>
              </h2>
            </div>
            <p className="orb-team-desc">
              Meet the people working behind the scenes to bring Hyderabad&apos;s tech community
              together, create meaningful experiences and make The Orbit what it is today.
            </p>
          </div>

          <div className="orb-team-grid">
            {TEAM_MEMBERS.map((member) => (
              <article key={member.id} className="orb-team-card">
                <TeamPortrait member={member} />
                <div className="orb-team-info">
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
      </div>
    </section>
  )
}
