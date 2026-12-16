import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useLocation, useNavigate, useNavigationType } from 'react-router-dom'
import { ScrollTrigger } from '../utils/gsap.js'
import {
  getDestinationLabel,
  isTransitionExcluded,
  normalizePathname,
  preloadPublicRoute,
} from '../utils/routePreload.js'
import { CurtainOverlay } from '../components/CurtainOverlay.jsx'
import '../styles/page-transition.css'

const MAX_READY_WAIT_MS = 1500
const REVEAL_OVERLAP_MS = 120

// Durations tuned so overlapped reveal feels continuous (~1.0s desktop, ~0.8s mobile, 600ms POP, 200ms reduced).
const DURATIONS = {
  standard: { coverMs: 600, holdMs: 280, revealMs: 600 },
  mobile: { coverMs: 420, holdMs: 220, revealMs: 420 },
  pop: { coverMs: 200, holdMs: 120, revealMs: 280 },
  reduced: { coverMs: 100, holdMs: 0, revealMs: 100 },
}

const DEFAULT_CONTEXT = {
  phase: 'idle',
  mode: 'standard',
  isTransitionActive: false,
  transitionStage: 'idle',
  headerResetKey: 0,
  skipInitialPageMotion: false,
  navigate: () => {},
  setRouteSuspending: () => {},
  getSavedScrollPosition: () => 0,
  wasTriggeredByTransition: () => false,
  withUnlockedScroll: (fn) => fn(),
}

const PageTransitionContext = createContext(DEFAULT_CONTEXT)

function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function isMobileViewport() {
  return typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches
}

function getTransitionMode({ isPop = false } = {}) {
  if (prefersReducedMotion()) return 'reduced'
  if (isPop) return 'pop'
  if (isMobileViewport()) return 'mobile'
  return 'standard'
}

function focusNewPageTarget() {
  if (typeof document === 'undefined') return
  const main = document.getElementById('main')
  if (!main) return
  const heading = main.querySelector('h1')
  const target = heading || main
  let addedTabIndex = false
  if (target !== main && !target.hasAttribute('tabindex')) {
    target.setAttribute('tabindex', '-1')
    addedTabIndex = true
  }
  target.focus({ preventScroll: true })
  if (addedTabIndex) {
    target.addEventListener(
      'blur',
      () => {
        target.removeAttribute('tabindex')
      },
      { once: true },
    )
  }
}

export function PageTransitionProvider({ children }) {
  const location = useLocation()
  const navigationType = useNavigationType()
  const routerNavigate = useNavigate()

  const [state, setState] = useState({
    phase: 'idle',
    mode: 'standard',
    label: 'The Orbit',
    destinationPath: '/',
    transitionId: 0,
  })
  const [transitionStage, setTransitionStage] = useState('idle')
  const [headerResetKey, setHeaderResetKey] = useState(0)
  const [announcement, setAnnouncement] = useState('')

  const phaseRef = useRef('idle')
  const runIdRef = useRef(0)
  const internalNavRef = useRef(false)
  const navigatedViaTransitionRef = useRef(false)
  const prevLocationRef = useRef({
    pathname: normalizePathname(location.pathname),
    key: location.key,
  })
  const locationKeyRef = useRef(location.key)
  const scrollPositionsRef = useRef(new Map())
  const suspendingRef = useRef(false)
  const suspenseResolversRef = useRef([])
  const timersRef = useRef(new Set())
  const scrollLockedRef = useRef(false)

  locationKeyRef.current = location.key

  const scheduleTimeout = useCallback((fn, delay) => {
    const id = window.setTimeout(() => {
      timersRef.current.delete(id)
      fn()
    }, delay)
    timersRef.current.add(id)
    return id
  }, [])

  const clearAllTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id)
    }
    timersRef.current.clear()
  }, [])

  const lockBodyScroll = useCallback(() => {
    if (typeof document === 'undefined' || scrollLockedRef.current) return
    const docEl = document.documentElement
    const scrollbarWidth = Math.max(0, window.innerWidth - docEl.clientWidth)
    docEl.style.setProperty('--curtain-scrollbar-gap', `${scrollbarWidth}px`)
    docEl.classList.add('o-curtain-locked')
    scrollLockedRef.current = true
  }, [])

  const unlockBodyScroll = useCallback(() => {
    if (typeof document === 'undefined' || !scrollLockedRef.current) return
    const docEl = document.documentElement
    docEl.classList.remove('o-curtain-locked')
    docEl.style.removeProperty('--curtain-scrollbar-gap')
    scrollLockedRef.current = false
  }, [])

  const withUnlockedScroll = useCallback((fn) => {
    if (typeof document === 'undefined' || !scrollLockedRef.current) {
      return fn()
    }
    const docEl = document.documentElement
    docEl.classList.remove('o-curtain-locked')
    try {
      return fn()
    } finally {
      docEl.classList.add('o-curtain-locked')
    }
  }, [])

  // Prevent wheel/touch scrolling while the curtain is active.
  useEffect(() => {
    if (state.phase === 'idle') return undefined
    const preventScroll = (event) => {
      event.preventDefault()
    }
    window.addEventListener('wheel', preventScroll, { passive: false })
    window.addEventListener('touchmove', preventScroll, { passive: false })
    return () => {
      window.removeEventListener('wheel', preventScroll)
      window.removeEventListener('touchmove', preventScroll)
    }
  }, [state.phase])

  // Track scroll position per location.key while idle so Back/Forward can restore cleanly.
  useEffect(() => {
    if (typeof window === 'undefined') return undefined
    const saveScroll = () => {
      if (phaseRef.current !== 'idle') return
      scrollPositionsRef.current.set(locationKeyRef.current, Math.max(0, window.scrollY || 0))
    }
    saveScroll()
    window.addEventListener('scroll', saveScroll, { passive: true })
    return () => window.removeEventListener('scroll', saveScroll)
  }, [location.key])

  useEffect(() => () => {
    clearAllTimers()
    unlockBodyScroll()
  }, [clearAllTimers, unlockBodyScroll])

  const setRouteSuspending = useCallback((suspending) => {
    suspendingRef.current = suspending
    if (!suspending && suspenseResolversRef.current.length > 0) {
      const resolvers = suspenseResolversRef.current.splice(0)
      resolvers.forEach((resolve) => resolve())
    }
  }, [])

  const waitForSuspenseReady = useCallback(() => {
    if (!suspendingRef.current) return Promise.resolve()
    return new Promise((resolve) => {
      suspenseResolversRef.current.push(resolve)
    })
  }, [])

  const waitMs = useCallback(
    (ms) => new Promise((resolve) => scheduleTimeout(resolve, ms)),
    [scheduleTimeout],
  )

  const announceAndFocus = useCallback((destinationPath) => {
    const main = document.getElementById('main')
    const h1Text = main?.querySelector('h1')?.textContent?.trim()
    const fallbackLabel = getDestinationLabel(destinationPath)
    const label = h1Text && h1Text.length <= 80 ? h1Text : fallbackLabel
    setAnnouncement(`Navigated to ${label}`)
    window.requestAnimationFrame(() => {
      focusNewPageTarget()
      ScrollTrigger.refresh()
    })
  }, [])

  const runCurtainSequence = useCallback(
    async ({
      mode,
      destinationPath,
      isPop = false,
      onCoveredSwap,
    }) => {
      clearAllTimers()

      const runId = ++runIdRef.current
      const durations = DURATIONS[mode] || DURATIONS.standard
      const label = getDestinationLabel(destinationPath)

      phaseRef.current = 'covering'
      navigatedViaTransitionRef.current = true
      lockBodyScroll()

      if (typeof document !== 'undefined') {
        document.documentElement.style.setProperty('--page-cover-ms', `${durations.coverMs}ms`)
        document.documentElement.style.setProperty('--page-enter-ms', `${durations.revealMs}ms`)
      }

      // Parallax exit on current page (unless reduced motion or POP already swapped).
      if (mode === 'reduced') {
        setTransitionStage('idle')
      } else if (isPop) {
        setTransitionStage('covered')
      } else {
        setTransitionStage('covering')
      }

      setState((prev) => ({
        phase: 'covering',
        mode,
        label,
        destinationPath,
        transitionId: prev.transitionId + 1,
      }))

      // Preload lazy route chunk while the curtain rises.
      const preloadPromise = preloadPublicRoute(destinationPath)

      await waitMs(durations.coverMs)
      if (runId !== runIdRef.current) return

      phaseRef.current = 'covered'
      setTransitionStage(mode === 'reduced' ? 'idle' : 'covered')
      setHeaderResetKey((k) => k + 1)
      setState((prev) => ({
        ...prev,
        phase: 'covered',
      }))

      if (onCoveredSwap) {
        onCoveredSwap()
      }

      // Wait for destination label beat + chunk/Suspense readiness (max 1.5s) to prevent blank flashes.
      const readyPromise = Promise.all([
        preloadPromise,
        new Promise((resolve) => window.requestAnimationFrame(() => resolve())).then(() =>
          waitForSuspenseReady(),
        ),
      ])

      await Promise.all([
        waitMs(durations.holdMs),
        Promise.race([readyPromise, waitMs(MAX_READY_WAIT_MS)]),
      ])
      if (runId !== runIdRef.current) return

      // Reveal phase: panel continues up and out through top; overlap page entrance smoothly.
      phaseRef.current = 'revealing'
      setState((prev) => ({
        ...prev,
        phase: 'revealing',
      }))

      if (mode !== 'reduced') {
        const overlapDelay = Math.min(REVEAL_OVERLAP_MS, Math.floor(durations.revealMs * 0.25))
        if (overlapDelay > 0) {
          scheduleTimeout(() => {
            if (runId === runIdRef.current) {
              setTransitionStage('entering')
            }
          }, overlapDelay)
        } else {
          setTransitionStage('entering')
        }
      }

      await waitMs(durations.revealMs)
      if (runId !== runIdRef.current) return

      // Clear transform/opacity stage immediately once idle so sticky headers inside #main work normally.
      phaseRef.current = 'idle'
      setTransitionStage('idle')
      setState((prev) => ({
        ...prev,
        phase: 'idle',
      }))
      unlockBodyScroll()
      announceAndFocus(destinationPath)

      scheduleTimeout(() => {
        if (phaseRef.current === 'idle') {
          navigatedViaTransitionRef.current = false
        }
      }, 50)
    },
    [
      announceAndFocus,
      clearAllTimers,
      lockBodyScroll,
      scheduleTimeout,
      unlockBodyScroll,
      waitForSuspenseReady,
      waitMs,
    ],
  )

  const navigate = useCallback(
    (to, options = {}) => {
      if (typeof to === 'number') {
        routerNavigate(to)
        return
      }

      const resolvedUrl = new URL(
        typeof to === 'string' ? to : `${to.pathname || ''}${to.search || ''}${to.hash || ''}`,
        window.location.href,
      )
      const currentPath = normalizePathname(location.pathname)
      const targetPath = normalizePathname(resolvedUrl.pathname)

      if (
        options.skipTransition ||
        isTransitionExcluded(currentPath) ||
        isTransitionExcluded(targetPath)
      ) {
        routerNavigate(to, options)
        return
      }

      if (targetPath === currentPath) {
        if (resolvedUrl.hash || resolvedUrl.search !== location.search) {
          routerNavigate(to, options)
        }
        return
      }

      if (phaseRef.current !== 'idle') return

      scrollPositionsRef.current.set(location.key, Math.max(0, window.scrollY || 0))
      const mode = getTransitionMode({ isPop: false })

      runCurtainSequence({
        mode,
        destinationPath: targetPath,
        onCoveredSwap: () => {
          internalNavRef.current = true
          routerNavigate(to, { replace: options.replace, state: options.state })
        },
      })
    },
    [location.key, location.pathname, location.search, routerNavigate, runCurtainSequence],
  )

  // Capture-phase click interceptor for internal public links.
  useEffect(() => {
    const onDocumentClick = (event) => {
      if (event.defaultPrevented || event.button !== 0) return
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return

      const target = event.target instanceof Element ? event.target : null
      const anchor = target?.closest('a[href]')
      if (!anchor) return

      if (anchor.target && anchor.target.toLowerCase() !== '_self') return
      if (anchor.hasAttribute('download')) return
      if (anchor.dataset.noTransition === 'true') return
      if (anchor.closest('[data-drag-moved="true"]')) return

      const rawHref = anchor.getAttribute('href') || ''
      if (
        !rawHref ||
        rawHref.startsWith('#') ||
        /^(?:mailto|tel|javascript|sms):/i.test(rawHref)
      ) {
        return
      }

      let parsedUrl
      try {
        parsedUrl = new URL(anchor.href, window.location.href)
      } catch {
        return
      }

      if (!['http:', 'https:'].includes(parsedUrl.protocol)) return
      if (parsedUrl.origin !== window.location.origin) return

      const currentPath = normalizePathname(location.pathname)
      const targetPath = normalizePathname(parsedUrl.pathname)

      if (isTransitionExcluded(currentPath) || isTransitionExcluded(targetPath)) {
        return
      }

      // Same-route clicks: let same-page anchors and query-param tab links behave normally; ignore self-links.
      if (targetPath === currentPath) {
        if (parsedUrl.hash) return
        if (parsedUrl.search !== location.search) return
        event.preventDefault()
        return
      }

      if (phaseRef.current !== 'idle') {
        event.preventDefault()
        event.stopPropagation()
        return
      }

      event.preventDefault()
      navigate(`${parsedUrl.pathname}${parsedUrl.search}${parsedUrl.hash}`)
    }

    document.addEventListener('click', onDocumentClick, true)
    return () => document.removeEventListener('click', onDocumentClick, true)
  }, [location.pathname, location.search, navigate])

  // Browser Back/Forward (POP) uses the faster ~600ms version.
  useLayoutEffect(() => {
    const currentPath = normalizePathname(location.pathname)
    const prevPath = prevLocationRef.current.pathname

    if (prevLocationRef.current.key === location.key && prevPath === currentPath) {
      return
    }

    prevLocationRef.current = { pathname: currentPath, key: location.key }

    if (internalNavRef.current) {
      internalNavRef.current = false
      return
    }

    if (navigationType !== 'POP') return
    if (isTransitionExcluded(prevPath) || isTransitionExcluded(currentPath)) return
    if (prevPath === currentPath) return

    const mode = getTransitionMode({ isPop: true })
    runCurtainSequence({
      mode,
      destinationPath: currentPath,
      isPop: true,
    })
  }, [location.key, location.pathname, navigationType, runCurtainSequence])

  const getSavedScrollPosition = useCallback(
    (key) => scrollPositionsRef.current.get(key) ?? 0,
    [],
  )

  const wasTriggeredByTransition = useCallback(() => navigatedViaTransitionRef.current, [])

  const value = useMemo(
    () => ({
      phase: state.phase,
      mode: state.mode,
      isTransitionActive: state.phase !== 'idle',
      transitionStage,
      headerResetKey,
      skipInitialPageMotion: state.phase === 'covering' || state.phase === 'covered',
      navigate,
      setRouteSuspending,
      getSavedScrollPosition,
      wasTriggeredByTransition,
      withUnlockedScroll,
    }),
    [
      state.phase,
      state.mode,
      transitionStage,
      headerResetKey,
      navigate,
      setRouteSuspending,
      getSavedScrollPosition,
      wasTriggeredByTransition,
      withUnlockedScroll,
    ],
  )

  const currentIsExcluded = isTransitionExcluded(location.pathname)

  return (
    <PageTransitionContext.Provider value={value}>
      {children}
      {!currentIsExcluded && (
        <>
          <CurtainOverlay
            phase={state.phase}
            mode={state.mode}
            label={state.label}
            transitionId={state.transitionId}
            durations={DURATIONS[state.mode] || DURATIONS.standard}
          />
          <div
            className="o-curtain-sr-only"
            role="status"
            aria-live="polite"
            aria-atomic="true"
          >
            {announcement}
          </div>
        </>
      )}
    </PageTransitionContext.Provider>
  )
}

export function usePageTransition() {
  return useContext(PageTransitionContext)
}
