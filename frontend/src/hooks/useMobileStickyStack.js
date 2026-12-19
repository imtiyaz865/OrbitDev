import { useEffect } from 'react'

export function useMobileStickyStack(sectionRef, cardRefs) {
  useEffect(() => {
    const section = sectionRef.current
    if (!section || typeof window === 'undefined') return undefined

    const mq = window.matchMedia('(max-width: 639px)')
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    if (!mq.matches || reduced.matches) return undefined

    let inView = false
    let rafId = 0

    const update = () => {
      rafId = 0
      const cards = cardRefs.current.filter(Boolean)
      for (let i = 0; i < cards.length; i += 1) {
        const card = cards[i]
        const next = cards[i + 1]
        if (!next) {
          card.style.setProperty('--p', '0')
          continue
        }
        const rect = card.getBoundingClientRect()
        const nextRect = next.getBoundingClientRect()
        const height = Math.max(1, rect.height)
        const overlap = Math.max(0, Math.min(1, (rect.bottom - nextRect.top) / height))
        card.style.setProperty('--p', overlap.toFixed(3))
      }
    }

    const onScroll = () => {
      if (!inView || rafId) return
      rafId = requestAnimationFrame(update)
    }

    const io = new IntersectionObserver(
      ([entry]) => {
        inView = entry.isIntersecting
        if (inView && !rafId) rafId = requestAnimationFrame(update)
      },
      { threshold: 0 },
    )
    io.observe(section)

    window.addEventListener('scroll', onScroll, { passive: true })
    update()
    if (import.meta.env.DEV && cardRefs.current[0]) {
      console.debug('sticky position:', getComputedStyle(cardRefs.current[0]).position)
    }

    return () => {
      io.disconnect()
      window.removeEventListener('scroll', onScroll)
      if (rafId) cancelAnimationFrame(rafId)
    }
  }, [sectionRef, cardRefs])
}
