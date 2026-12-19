import { Children, useEffect, useRef, useState } from 'react'

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3)
}

export function StackedCards({ children, className = '' }) {
  const items = Children.toArray(children)
  const n = items.length
  const trackRef = useRef(null)
  const stageRef = useRef(null)
  const cardRefs = useRef([])
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 639px)').matches : false,
  )
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(prefers-reduced-motion: reduce)').matches : false,
  )

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 639px)')
    const rm = window.matchMedia('(prefers-reduced-motion: reduce)')
    const sync = () => {
      setIsMobile(mq.matches)
      setReducedMotion(rm.matches)
    }
    sync()
    mq.addEventListener('change', sync)
    rm.addEventListener('change', sync)
    return () => {
      mq.removeEventListener('change', sync)
      rm.removeEventListener('change', sync)
    }
  }, [])

  useEffect(() => {
    if (!isMobile || reducedMotion || n <= 1) return undefined
    const track = trackRef.current
    const stage = stageRef.current
    if (!track || !stage) return undefined

    let stageHeight = 260
    let rafId = 0
    let lastPinState = ''

    const measure = () => {
      let maxH = 0
      for (let i = 0; i < n; i += 1) {
        const el = cardRefs.current[i]
        if (el) maxH = Math.max(maxH, el.offsetHeight)
      }
      stageHeight = maxH + (n - 1) * 14
      stage.style.height = `${stageHeight}px`
    }

    const ro = new ResizeObserver(measure)
    cardRefs.current.slice(0, n).forEach((el) => el && ro.observe(el))
    measure()

    const update = () => {
      rafId = 0
      const rect = track.getBoundingClientRect()
      const headerVar = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-h')) || 72
      const topOffset = headerVar + 12
      const scrollable = Math.max(1, rect.height - stageHeight)
      const p = Math.max(0, Math.min(1, (-rect.top + topOffset) / scrollable))

      let pinState = 'before'
      if (rect.top > topOffset) {
        stage.style.position = 'absolute'
        stage.style.top = '0px'
        stage.style.bottom = 'auto'
        stage.style.left = '0px'
        stage.style.width = '100%'
        pinState = 'before'
      } else if (rect.bottom >= stageHeight + topOffset) {
        stage.style.position = 'fixed'
        stage.style.top = `${topOffset}px`
        stage.style.bottom = 'auto'
        stage.style.left = `${rect.left}px`
        stage.style.width = `${rect.width}px`
        pinState = 'pinned'
      } else {
        stage.style.position = 'absolute'
        stage.style.top = 'auto'
        stage.style.bottom = '0px'
        stage.style.left = '0px'
        stage.style.width = '100%'
        pinState = 'after'
      }

      if (import.meta.env.DEV && pinState !== lastPinState) {
        lastPinState = pinState
        console.debug('StackedCards pinState:', pinState)
      }

      const seg = 1 / (n - 1)
      for (let i = 0; i < n; i += 1) {
        const el = cardRefs.current[i]
        if (!el) continue

        let ty = 0
        if (i >= 1) {
          const localT = Math.max(0, Math.min(1, (p - (i - 1) * seg) / seg))
          const eased = easeOutCubic(localT)
          ty = (1 - eased) * (stageHeight * 1.1) + i * 14 * localT
        }

        let covered = 0
        if (i < n - 1) {
          covered = Math.max(0, Math.min(1, (p - i * seg) / seg))
        }
        const scale = 1 - 0.04 * covered
        const opacity = 1 - 0.35 * covered

        el.style.zIndex = String(i + 1)
        el.style.transform = `translate3d(0, ${ty.toFixed(1)}px, 0) scale(${scale.toFixed(3)})`
        el.style.opacity = opacity.toFixed(3)
      }
    }

    const onScroll = () => {
      if (!rafId) rafId = requestAnimationFrame(update)
    }

    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll, { passive: true })
    update()

    return () => {
      ro.disconnect()
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
      if (rafId) cancelAnimationFrame(rafId)
    }
  }, [isMobile, reducedMotion, n])

  if (!isMobile || reducedMotion) {
    return <div className={`sc-fallback ${className}`}>{children}</div>
  }

  return (
    <div
      ref={trackRef}
      className={`sc-track ${className}`}
      style={{ '--n': n, height: `calc(${n} * 70vh + 100vh)` }}
    >
      <div ref={stageRef} className="sc-stage">
        {items.map((child, idx) => (
          <div
            key={child.key ?? idx}
            ref={(el) => { cardRefs.current[idx] = el }}
            className="sc-card"
            data-i={idx}
          >
            {child}
          </div>
        ))}
      </div>
    </div>
  )
}
