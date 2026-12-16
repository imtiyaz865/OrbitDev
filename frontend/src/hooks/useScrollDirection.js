import { useEffect, useRef, useState } from 'react'

/**
 * Tracks scroll direction and scrolled state with a passive scroll listener and
 * requestAnimationFrame throttling. Uses refs for lastScrollY so scroll ticks
 * never trigger unnecessary re-renders.
 */
export function useScrollDirection({
  hideAfter = 80,
  topThreshold = 10,
  deltaThreshold = 6,
  disabled = false,
  resetKey = 0,
} = {}) {
  const [state, setState] = useState({ hidden: false, scrolled: false })
  const lastScrollY = useRef(0)
  const animationFrame = useRef(null)

  useEffect(() => {
    if (typeof window === 'undefined') return undefined
    lastScrollY.current = Math.max(0, window.scrollY || 0)
    setState({
      hidden: false,
      scrolled: lastScrollY.current > topThreshold,
    })

    const update = () => {
      animationFrame.current = null
      const currentY = Math.max(0, window.scrollY || 0)
      const delta = currentY - lastScrollY.current
      const scrolled = currentY > topThreshold

      setState((prev) => {
        let nextHidden = prev.hidden
        if (disabled || currentY <= hideAfter) {
          nextHidden = false
        } else if (delta > deltaThreshold) {
          nextHidden = true
        } else if (delta < -deltaThreshold) {
          nextHidden = false
        }

        if (prev.hidden === nextHidden && prev.scrolled === scrolled) return prev
        return { hidden: nextHidden, scrolled }
      })

      lastScrollY.current = currentY
    }

    const onScroll = () => {
      if (animationFrame.current !== null) return
      animationFrame.current = window.requestAnimationFrame(update)
    }

    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      if (animationFrame.current !== null) {
        window.cancelAnimationFrame(animationFrame.current)
        animationFrame.current = null
      }
    }
  }, [hideAfter, topThreshold, deltaThreshold, disabled, resetKey])

  return state
}
