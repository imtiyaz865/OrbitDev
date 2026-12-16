import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ArrowUpRight } from 'lucide-react'
import { Logo } from './Logo.jsx'
import { communityLinks, validExternalUrl } from '../data/communityLinks.js'
import { isActivePath, primaryNavigation, updatesLink } from '../data/navigation.js'
import { useScrollDirection } from '../hooks/useScrollDirection.js'
import { usePageTransition } from '../hooks/PageTransitionContext.jsx'
import { gsap, runWithMotion, useGSAP } from '../utils/gsap.js'

const HEADER_LINKS = [
  { to: '/', label: 'Home' },
  { to: '/#about', label: 'About', hash: '#about' },
  { to: '/events', label: 'Events' },
  { to: '/communities', label: 'Community' },
  { to: '/#collaborations', label: 'Collaborations', hash: '#collaborations' },
]

function isHeaderLinkActive(pathname, hash, item) {
  if (item.hash) return pathname === '/' && hash === item.hash
  if (item.to === '/') return pathname === '/' && hash !== '#about' && hash !== '#collaborations'
  if (item.to === '/communities') return isActivePath(pathname, '/communities') || isActivePath(pathname, '/community')
  return isActivePath(pathname, item.to)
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
        autoAlpha: 0,
        duration: 0.36,
        stagger: 0.045,
        ease: 'power2.out',
        clearProps: 'transform,opacity,visibility',
      })
    })
  }, { dependencies: [menuOpen], scope: headerRef })

  useEffect(() => {
    const root = document.documentElement
    if (!menuOpen) return undefined
    root.classList.add('o-menu-open')
    panelRef.current?.querySelector('a')?.focus()
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        setMenuOpen(false)
        toggleRef.current?.focus()
        return
      }
      if (event.key !== 'Tab' || !panelRef.current) return
      const focusable = [...panelRef.current.querySelectorAll('a[href], button:not([disabled])')]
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
    const onResize = () => { if (window.innerWidth >= 960) setMenuOpen(false) }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('resize', onResize)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('resize', onResize)
      root.classList.remove('o-menu-open')
    }
  }, [menuOpen])

  const headerClass = [
    'o-header',
    isSolid && 'is-scrolled',
    isHidden && 'is-hidden',
    menuOpen && 'is-menu-open',
  ].filter(Boolean).join(' ')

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
        <Link to="/" className="o-header-logo" aria-label="The Orbit, home">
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

      <div
        id="o-mobile-menu"
        ref={panelRef}
        className="o-menu"
        role="dialog"
        aria-modal="true"
        aria-label="Site menu"
        hidden={!menuOpen}
      >
        <nav className="o-menu-nav" aria-label="Mobile">
          {HEADER_LINKS.map((item) => {
            const active = isHeaderLinkActive(pathname, hash, item)
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`o-menu-link${active ? ' is-active' : ''}`}
                aria-current={active ? 'page' : undefined}
                onClick={() => setMenuOpen(false)}
              >
                {item.label}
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
    </header>
    </>
  )
}
