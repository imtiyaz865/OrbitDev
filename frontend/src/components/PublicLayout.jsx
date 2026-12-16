import { Suspense, useEffect, useRef } from 'react'
import { Outlet, useLocation, useNavigationType } from 'react-router-dom'
import { SiteHeader } from './SiteHeader.jsx'
import { SiteFooter } from './SiteFooter.jsx'
import { usePageTransition } from '../hooks/PageTransitionContext.jsx'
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
    const pathnameChanged = prevPathnameRef.current !== location.pathname
    prevPathnameRef.current = location.pathname

    if (navigationType === 'POP') {
      if (!location.hash) {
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
    }

    if (!location.hash) {
      if (pathnameChanged) {
        withUnlockedScroll(() => {
          window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
        })
      }
      return undefined
    }

    const crossRouteTransition = wasTriggeredByTransition()
    const id = requestAnimationFrame(() => {
      const target = document.getElementById(decodeURIComponent(location.hash.slice(1)))
      if (!target) return
      withUnlockedScroll(() => {
        target.scrollIntoView({
          behavior: crossRouteTransition || prefersReducedMotion() ? 'auto' : 'smooth',
          block: 'start',
        })
      })
    })
    return () => cancelAnimationFrame(id)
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

  useEffect(() => {
    const id = requestAnimationFrame(() => ScrollTrigger.refresh())
    return () => cancelAnimationFrame(id)
  }, [pathname])

  return (
    <div className="site" id="top">
      <a className="o-skip" href="#main">Skip to content</a>
      <SiteHeader />
      <main id="main" tabIndex={-1} data-transition-stage={transitionStage}>
        <Suspense fallback={<OutletSuspenseFallback />}>
          <Outlet />
        </Suspense>
      </main>
      <SiteFooter />
    </div>
  )
}
