import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useLocation } from 'react-router-dom'
import { ArrowUpRight } from 'lucide-react'
import { Logo } from './Logo.jsx'
import { communityLinks, validExternalUrl } from '../data/communityLinks.js'
import { updatesLink } from '../data/navigation.js'
import { useScrollDirection } from '../hooks/useScrollDirection.js'
import { usePageTransition } from '../hooks/PageTransitionContext.jsx'
import { gsap, runWithMotion, useGSAP } from '../utils/gsap.js'

const HEADER_LINKS = [
  { to: '/', label: 'Home' },
  { to: '/#about', label: 'About', hash: '#about' },
  { to: '/events', label: 'Events' },
  { to: '/communities', label: 'Communities' },
  { to: '/community', label: 'Join Orbit' },
  { to: '/#collaborations', label: 'Collaborations', hash: '#collaborations' },
]

function isHeaderLinkActive(pathname, hash, item) {
  if (item.hash) return pathname === '/' && hash === item.hash
  if (item.to === '/') return pathname === '/' && hash !== '#about' && hash !== '#collaborations'
  return pathname === item.to || pathname.startsWith(`${item.to}/`)
}

export function UpdatesCta({ className, onNavigate, label = 'Get Updates', showIcon = true }) {
  const link = updatesLink()
  const content = (
    <>
      <span>{label}</span>
      {showIcon && <ArrowUpRight size={15} strokeWidth={1.6} aria-hidden="true" />}
    </>
  )
  return link.external
    ? (
      <a
        className={className}
        href={link.href}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`${label} on WhatsApp (opens in a new tab)`}
      >
        {content}
      </a>
    )
    : <Link className={className} to={link.href} onClick={onNavigate}>{content}</Link>
}

export function SiteHeader() {
  const { pathname, hash } = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const [focusWithin, setFocusWithin] = useState(false)
  const headerRef = useRef(null)
  const progressRef = useRef(null)
  const toggleRef = useRef(null)
  const panelRef = useRef(null)
  const { headerResetKey } = usePageTransition()
  const { hidden, scrolled } = useScrollDirection({
    disabled: menuOpen || focusWithin,
    resetKey: headerResetKey,
  })
  const isHome = pathname === '/'
  const isSolid = !isHome || scrolled || menuOpen
  const isHidden = hidden && !menuOpen && !focusWithin

  useEffect(() => setMenuOpen(false), [pathname, hash])

  useEffect(() => {
    const root = document.documentElement
    root.classList.toggle('is-header-hidden', isHidden)
    return () => root.classList.remove('is-header-hidden')
  }, [isHidden])

  useGSAP(() => {
    return runWithMotion(({ motion }) => {
      if (!motion) return

      gsap.from('.o-header-logo, .o-nav-link, .o-menu-toggle', {
        y: -10,
        autoAlpha: 0,
        duration: 0.45,
        stagger: 0.04,
        ease: 'power2.out',
        clearProps: 'transform,opacity,visibility',
      })

      if (progressRef.current) {
        gsap.fromTo(
          progressRef.current,
          { scaleX: 0 },
          {
            scaleX: 1,
            ease: 'none',
            scrollTrigger: {
              trigger: document.documentElement,
              start: 'top top',
              end: 'bottom bottom',
              scrub: 0.15,
              invalidateOnRefresh: true,
            },
          },
        )
      }
    })
  }, { scope: headerRef })

  useGSAP(() => {
    if (!menuOpen || !panelRef.current) return undefined
    return runWithMotion(({ motion }) => {
      if (!motion) return
      gsap.from('.o-menu-link, .o-menu-foot', {
        y: 16,
        opacity: 0,
        duration: 0.34,
        stagger: 0.05,
        ease: 'power2.out',
        clearProps: 'transform,opacity',
      })
    })
  }, { dependencies: [menuOpen], scope: panelRef })

  useEffect(() => {
    const root = document.documentElement
    if (!menuOpen) return undefined
    root.classList.add('o-menu-open')
    const focusTimer = window.requestAnimationFrame(() => {
      panelRef.current?.querySelector('a')?.focus()
    })

    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setMenuOpen(false)
        window.requestAnimationFrame(() => toggleRef.current?.focus())
        return
      }
      if (event.key !== 'Tab' || !panelRef.current) return
      const panelFocusable = [...panelRef.current.querySelectorAll('a[href], button:not([disabled])')]
      const focusable = toggleRef.current ? [toggleRef.current, ...panelFocusable] : panelFocusable
      if (!focusable.length) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    const media = window.matchMedia('(min-width: 960px)')
    const onViewportChange = (event) => {
      if (event.matches) setMenuOpen(false)
    }

    window.addEventListener('keydown', onKeyDown)
    media.addEventListener('change', onViewportChange)
    return () => {
      window.cancelAnimationFrame(focusTimer)
      window.removeEventListener('keydown', onKeyDown)
      media.removeEventListener('change', onViewportChange)
      root.classList.remove('o-menu-open')
    }
  }, [menuOpen])

  const scrollToElementWithOffset = (targetId) => {
    const target = document.getElementById(targetId)
    if (!target) return false
    const headerHeight = headerRef.current?.offsetHeight || 72
    const top = Math.max(0, target.getBoundingClientRect().top + window.scrollY - headerHeight)
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    window.scrollTo({ top, behavior: reduced ? 'auto' : 'smooth' })
    return true
  }

  useEffect(() => {
    if (pathname !== '/' || !hash) return undefined
    const targetId = hash.slice(1)
    if (!targetId) return undefined
    if (scrollToElementWithOffset(targetId)) return undefined
    let attempts = 0
    const timer = window.setInterval(() => {
      attempts += 1
      if (scrollToElementWithOffset(targetId) || attempts >= 20) {
        window.clearInterval(timer)
      }
    }, 50)
    return () => window.clearInterval(timer)
  }, [pathname, hash])

  const handleNavClick = (event, item) => {
    setMenuOpen(false)
    document.documentElement.classList.remove('o-menu-open')

    if (item.isLogo) {
      document.documentElement.classList.remove('is-header-hidden')
      if (pathname === '/') {
        event.preventDefault()
        if (window.location.hash) {
          window.history.replaceState(null, '', '/')
        }
        const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
        window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' })
      }
      return
    }

    if (item.hash && pathname === '/') {
      event.preventDefault()
      const targetId = item.hash.slice(1)
      window.requestAnimationFrame(() => scrollToElementWithOffset(targetId))
    }
  }

  const headerClass = [
    'o-header',
    isSolid && 'is-scrolled',
    isHidden && 'is-hidden',
    menuOpen && 'is-menu-open',
  ].filter(Boolean).join(' ')

  const mobileMenu = (
    <div
      id="o-mobile-menu"
      ref={panelRef}
      className="o-menu"
      role="dialog"
      aria-modal="true"
      aria-label="Site menu"
      hidden={!menuOpen}
    >
      <div className="o-menu-orbit-bg" aria-hidden="true">
        <svg viewBox="0 0 420 640" focusable="false">
          <circle cx="360" cy="140" r="220" className="o-menu-orbit-ring" />
          <circle cx="360" cy="140" r="144" className="o-menu-orbit-ring is-dashed" />
        </svg>
      </div>

      <nav className="o-menu-nav" aria-label="Mobile">
        {HEADER_LINKS.map((item, idx) => {
          const active = isHeaderLinkActive(pathname, hash, item)
          return (
            <Link
              key={item.to}
              to={item.to}
              className={`o-menu-link${active ? ' is-active' : ''}`}
              aria-current={active ? 'page' : undefined}
              onClick={(event) => handleNavClick(event, item)}
            >
              <span className="o-menu-index" aria-hidden="true">
                {String(idx + 1).padStart(2, '0')}
              </span>
              <span className="o-menu-label">{item.label}</span>
            </Link>
          )
        })}
      </nav>

      <div className="o-menu-foot">
        <div className="o-menu-social">
          {communityLinks.map(({ name, url }) => {
            const href = validExternalUrl(url)
            return href ? <a key={name} href={href} target="_blank" rel="noopener noreferrer">{name}</a> : null
          })}
        </div>
      </div>
    </div>
  )

  return (
    <>
      <div ref={progressRef} className="o-scroll-progress" aria-hidden="true" />
      <header
        ref={headerRef}
        className={headerClass}
        onFocus={() => setFocusWithin(true)}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) {
            setFocusWithin(false)
          }
        }}
      >
        <div className="o-header-bar">
          <Link
            to="/"
            className="o-header-logo"
            aria-label="The Orbit home"
            onClick={(event) => handleNavClick(event, { to: '/', isLogo: true })}
          >
            <Logo tone="light" />
          </Link>

          <div className="o-header-right">
            <nav className="o-nav" aria-label="Main">
              {HEADER_LINKS.map((item) => {
                const active = isHeaderLinkActive(pathname, hash, item)
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    className={`o-nav-link${active ? ' is-active' : ''}`}
                    aria-current={active ? 'page' : undefined}
                    onClick={(event) => handleNavClick(event, item)}
                  >
                    {item.label}
                  </Link>
                )
              })}
            </nav>

            <button
              ref={toggleRef}
              type="button"
              className="o-menu-toggle"
              aria-expanded={menuOpen}
              aria-controls="o-mobile-menu"
              aria-label={menuOpen ? 'Close menu' : 'Open menu'}
              onClick={() => setMenuOpen((open) => !open)}
            >
              <span className="o-menu-toggle-icon" aria-hidden="true"><i /><i /></span>
            </button>
          </div>
        </div>
      </header>

      {typeof document !== 'undefined' ? createPortal(mobileMenu, document.body) : mobileMenu}
    </>
  )
}
