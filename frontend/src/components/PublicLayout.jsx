import { Suspense, useEffect, useRef, useState } from 'react'
import { Outlet, useLocation, useNavigationType } from 'react-router-dom'
import { SiteHeader } from './SiteHeader.jsx'
import { SiteFooter } from './SiteFooter.jsx'
import { usePageTransition } from '../hooks/PageTransitionContext.jsx'
import { onServerWakeChange } from '../services/api.js'
import { ScrollTrigger } from '../utils/gsap.js'
import '../styles/site.css'

const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

function OutletSuspenseFallback() {
  const { setRouteSuspending } = usePageTransition()
  useEffect(() => {
    setRouteSuspending(true)
    return () => setRouteSuspending(false)
  }, [setRouteSuspending])
  return <div className="route-loading" role="status">Loading</div>
}

/**
 * Native scrolling throughout (no wheel hijacking). New routes start at the
 * top instantly while covered; back/forward restores scroll position; in-page
 * anchors glide smoothly unless reduced motion is set or transitioning across routes.
 */
function useScrollOnNavigate() {
  const location = useLocation()
  const navigationType = useNavigationType()
  const { getSavedScrollPosition, wasTriggeredByTransition, withUnlockedScroll } = usePageTransition()
  const prevPathnameRef = useRef(location.pathname)

  useEffect(() => {
    if ('scrollRestoration' in window.history) {
      window.history.scrollRestoration = 'manual'
    }
    let raf = 0
    const onScroll = () => {
      if (raf) return
      raf = requestAnimationFrame(() => {
        raf = 0
        try {
          sessionStorage.setItem(`orbit:scroll:${location.key}`, String(window.scrollY))
        } catch {
          // Ignore storage quota errors
        }
      })
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      if (raf) cancelAnimationFrame(raf)
      window.removeEventListener('scroll', onScroll)
    }
  }, [location.key])

  useEffect(() => {
    const pathnameChanged = prevPathnameRef.current !== location.pathname
    prevPathnameRef.current = location.pathname

    if (navigationType === 'POP' && !location.hash) {
      const savedTop = getSavedScrollPosition(location.key)
      withUnlockedScroll(() => {
        window.scrollTo({ top: savedTop, left: 0, behavior: 'instant' })
      })
      const id = requestAnimationFrame(() => {
        withUnlockedScroll(() => {
          window.scrollTo({ top: savedTop, left: 0, behavior: 'instant' })
        })
      })
      return () => cancelAnimationFrame(id)
    }

    if (!location.hash) {
      if (pathnameChanged) {
        withUnlockedScroll(() => {
          window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
        })
      }
      return undefined
    }

    const root = document.documentElement
    const prevScrollBehavior = root.style.scrollBehavior
    root.style.scrollBehavior = 'auto'
    const deadline = performance.now() + 600
    let rafId = 0
    let lastTop = null
    let stableFrames = 0
    const tryHashScroll = () => {
      const target = document.getElementById(decodeURIComponent(location.hash.slice(1)))
      if (target) {
        const header = document.querySelector('.o-header, header')
        const headerHeight = header ? header.getBoundingClientRect().height : 72
        const top = Math.max(0, target.getBoundingClientRect().top + window.scrollY - headerHeight - 16)
        withUnlockedScroll(() => {
          window.scrollTo({ top, left: 0, behavior: 'instant' })
        })
        if (lastTop !== null && Math.abs(top - lastTop) < 1) {
          stableFrames += 1
        } else {
          stableFrames = 0
        }
        lastTop = top
        if (stableFrames >= 2) {
          root.style.scrollBehavior = prevScrollBehavior
          return
        }
      }
      if (performance.now() < deadline) {
        rafId = requestAnimationFrame(tryHashScroll)
      } else {
        root.style.scrollBehavior = prevScrollBehavior
      }
    }
    rafId = requestAnimationFrame(tryHashScroll)
    return () => {
      cancelAnimationFrame(rafId)
      root.style.scrollBehavior = prevScrollBehavior
    }
  }, [
    location.pathname,
    location.hash,
    location.key,
    navigationType,
    getSavedScrollPosition,
    wasTriggeredByTransition,
    withUnlockedScroll,
  ])
}

/** Mark the shared document so public anchor behavior can honor reduced motion. */
function usePublicDocumentClass() {
  useEffect(() => {
    const root = document.documentElement
    root.classList.add('o-public')
    return () => root.classList.remove('o-public')
  }, [])
}

export function PublicLayout() {
  useScrollOnNavigate()
  usePublicDocumentClass()
  const { pathname } = useLocation()
  const { transitionStage } = usePageTransition()
  const [serverWaking, setServerWaking] = useState(false)

  useEffect(() => onServerWakeChange(setServerWaking), [])

  useEffect(() => {
    const id = requestAnimationFrame(() => ScrollTrigger.refresh())
    return () => cancelAnimationFrame(id)
  }, [pathname])

  return (
    <div className="site" id="top">
      <a className="o-skip" href="#main">Skip to content</a>
      <SiteHeader />
      {serverWaking && (
        <div className="orb-wake-notice" role="status" aria-live="polite">
          <span className="orb-wake-dot" aria-hidden="true" />
          <span>Waking up the server…</span>
        </div>
      )}
      <main id="main" tabIndex={-1} data-transition-stage={transitionStage}>
        <Suspense fallback={<OutletSuspenseFallback />}>
          <Outlet />
        </Suspense>
      </main>
      <SiteFooter />
    </div>
  )
}
