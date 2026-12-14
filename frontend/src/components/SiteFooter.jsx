import { useRef } from 'react'
import { ArrowUp, ArrowUpRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Logo } from './Logo.jsx'
import { UpdatesCta } from './SiteHeader.jsx'
import { communityLinks, validExternalUrl } from '../data/communityLinks.js'
import { primaryNavigation } from '../data/navigation.js'
import { gsap, runWithMotion, useGSAP } from '../utils/gsap.js'

function scrollToTop(event) {
  event.preventDefault()
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' })
}

export function SiteFooter() {
  const footerRef = useRef(null)
  const socials = communityLinks
    .map((link) => ({ ...link, href: validExternalUrl(link.url) }))
    .filter((link) => link.href)

  useGSAP(() => {
    return runWithMotion(({ motion }) => {
      if (!motion) return

      gsap.from('.o-footer-top-row > *', {
        y: 22,
        autoAlpha: 0,
        duration: 0.65,
        stagger: 0.1,
        clearProps: 'transform,opacity,visibility',
        scrollTrigger: {
          trigger: '.o-footer-top-row',
          start: 'top 92%',
          once: true,
        },
      })

      gsap.from('.o-footer-col', {
        y: 18,
        autoAlpha: 0,
        duration: 0.55,
        stagger: 0.07,
        clearProps: 'transform,opacity,visibility',
        scrollTrigger: {
          trigger: '.o-footer-columns',
          start: 'top 92%',
          once: true,
        },
      })

      gsap.from('.o-footer-meta', {
        y: 12,
        autoAlpha: 0,
        duration: 0.5,
        clearProps: 'transform,opacity,visibility',
        scrollTrigger: {
          trigger: '.o-footer-meta',
          start: 'top 98%',
          once: true,
        },
      })
    })
  }, { scope: footerRef })

  return (
    <footer ref={footerRef} className="o-footer">
      <div className="o-wrap">
        <div className="o-footer-top-row">
          <div className="o-footer-brand">
            <Link to="/" aria-label="The Orbit, home">
              <Logo tone="light" />
            </Link>
            <p>
              Hyderabad’s weekend-first guide to tech events, meetups, workshops, hackathons, and
              active builder communities.
            </p>
          </div>

          <div className="o-footer-subscribe">
            <p className="o-footer-subscribe-title">Weekly Updates</p>
            <div className="o-footer-subscribe-bar">
              <span>Weekend event picks across Hyderabad</span>
              <UpdatesCta className="o-footer-subscribe-btn" label="Get Updates" />
            </div>
            <p className="o-footer-subscribe-note">
              Sent before Saturday morning · Direct organiser links, zero noise.
            </p>
          </div>
        </div>

        <div className="o-footer-columns">
          <nav className="o-footer-col" aria-label="Explore">
            <p className="o-label">Explore</p>
            {primaryNavigation.map((item) => (
              <Link key={item.to} to={item.to}>{item.label}</Link>
            ))}
            <Link to="/#about">About</Link>
            <Link to="/#collaborations">Collaborations</Link>
          </nav>

          <nav className="o-footer-col" aria-label="Categories">
            <p className="o-label">Event Formats</p>
            <Link to="/events">Meetups</Link>
            <Link to="/events">Hackathons</Link>
            <Link to="/events">Workshops</Link>
            <Link to="/events">Conferences</Link>
          </nav>

          <nav className="o-footer-col" aria-label="Community">
            <p className="o-label">Community</p>
            <Link to="/community#channels">Update Channels</Link>
            <Link to="/#collaborations">Partner Events</Link>
            <Link to="/admin/login">Organiser Login</Link>
          </nav>

          <div className="o-footer-col">
            <p className="o-label">Connect</p>
            {socials.length > 0
              ? socials.map(({ name, href }) => (
                <a
                  key={name}
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`${name} (opens in a new tab)`}
                >
                  {name} <ArrowUpRight size={13} strokeWidth={1.6} aria-hidden="true" />
                </a>
              ))
              : <span className="o-muted">Channels opening soon</span>}
          </div>
        </div>

        <div className="o-footer-meta">
          <div className="o-footer-meta-links">
            <Link to="/events">Weekend Guide</Link>
            <Link to="/community">Community</Link>
            <a href="#top" className="o-footer-top" onClick={scrollToTop}>
              Back to top <ArrowUp size={13} strokeWidth={1.6} aria-hidden="true" />
            </a>
          </div>
          <span>© {new Date().getFullYear()} The Orbit · Hyderabad, India</span>
        </div>
      </div>
    </footer>
  )
}
