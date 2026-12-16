import { useEffect } from 'react'

/**
 * Sets `data-offscreen="true"` on `ref.current` whenever the element is outside
 * the viewport so CSS can pause infinite keyframe animations off-screen.
 */
export function useOffscreenPause(ref) {
  useEffect(() => {
    const element = ref?.current
    if (!element || typeof IntersectionObserver === 'undefined') return undefined
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) element.removeAttribute('data-offscreen')
        else element.setAttribute('data-offscreen', 'true')
      },
      { rootMargin: '120px 0px' },
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [ref])
}
