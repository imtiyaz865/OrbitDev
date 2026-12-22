import { useEffect, useMemo, useRef, useState } from 'react'
import { FIXED_CATEGORIES, categoryImageUrl } from '../utils/eventCategory.js'

const COUNT_DESKTOP = 22
const COUNT_MOBILE = 14

function fibonacciSpherePoints(count) {
  const points = []
  const goldenAngle = Math.PI * (3 - Math.sqrt(5))
  for (let i = 0; i < count; i += 1) {
    const y = 1 - (2 * (i + 0.5)) / count
    const radiusAtY = Math.sqrt(Math.max(0, 1 - y * y))
    const theta = goldenAngle * i
    points.push({
      x: Math.cos(theta) * radiusAtY,
      y,
      z: Math.sin(theta) * radiusAtY,
    })
  }
  return points
}

function buildCategoryBubbles(count, points) {
  const list = Array.from({ length: count }, (_, i) => FIXED_CATEGORIES[i % FIXED_CATEGORIES.length])
  let seed = 42
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296
    return seed / 4294967296
  }
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1))
    ;[list[i], list[j]] = [list[j], list[i]]
  }
  for (let i = 0; i < count; i += 1) {
    let nearest = -1
    let minDist = Infinity
    for (let j = 0; j < count; j += 1) {
      if (i === j) continue
      const d = Math.hypot(points[i].x - points[j].x, points[i].y - points[j].y, points[i].z - points[j].z)
      if (d < minDist) {
        minDist = d
        nearest = j
      }
    }
    if (nearest >= 0 && list[i].slug === list[nearest].slug) {
      const swapIdx = (i + 3) % count
      ;[list[i], list[swapIdx]] = [list[swapIdx], list[i]]
    }
  }
  return list.map((cat, idx) => ({
    key: `${cat.slug}-${idx}`,
    name: cat.name,
    slug: cat.slug,
    imageUrl: categoryImageUrl(cat.slug),
  }))
}

function axisAngleToMatrix(ax, ay, az, angle) {
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  const t = 1 - c
  return [
    t * ax * ax + c, t * ax * ay - s * az, t * ax * az + s * ay,
    t * ax * ay + s * az, t * ay * ay + c, t * ay * az - s * ax,
    t * ax * az - s * ay, t * ay * az + s * ax, t * az * az + c,
  ]
}

function multiplyMatrices(a, b) {
  return [
    a[0] * b[0] + a[1] * b[3] + a[2] * b[6],
    a[0] * b[1] + a[1] * b[4] + a[2] * b[7],
    a[0] * b[2] + a[1] * b[5] + a[2] * b[8],
    a[3] * b[0] + a[4] * b[3] + a[5] * b[6],
    a[3] * b[1] + a[4] * b[4] + a[5] * b[7],
    a[3] * b[2] + a[4] * b[5] + a[5] * b[8],
    a[6] * b[0] + a[7] * b[3] + a[8] * b[6],
    a[6] * b[1] + a[7] * b[4] + a[8] * b[7],
    a[6] * b[2] + a[7] * b[5] + a[8] * b[8],
  ]
}

function renormalizeMatrix(m) {
  if (m.some((v) => !Number.isFinite(v))) return [1, 0, 0, 0, 1, 0, 0, 0, 1]
  const r0Len = Math.hypot(m[0], m[1], m[2]) || 1
  const r0 = [m[0] / r0Len, m[1] / r0Len, m[2] / r0Len]
  const dot = r0[0] * m[3] + r0[1] * m[4] + r0[2] * m[5]
  const r1Raw = [m[3] - dot * r0[0], m[4] - dot * r0[1], m[5] - dot * r0[2]]
  const r1Len = Math.hypot(r1Raw[0], r1Raw[1], r1Raw[2]) || 1
  const r1 = [r1Raw[0] / r1Len, r1Raw[1] / r1Len, r1Raw[2] / r1Len]
  const r2 = [
    r0[1] * r1[2] - r0[2] * r1[1],
    r0[2] * r1[0] - r0[0] * r1[2],
    r0[0] * r1[1] - r0[1] * r1[0],
  ]
  return [...r0, ...r1, ...r2]
}

export function OrbitDiscovery() {
  const sectionRef = useRef(null)
  const stageRef = useRef(null)
  const bubbleRefs = useRef([])
  const [failedSlugs, setFailedSlugs] = useState(() => new Set())
  const [viewport, setViewport] = useState(() => {
    if (typeof window === 'undefined') return 'desktop'
    if (window.innerWidth <= 639) return 'mobile'
    if (window.innerWidth <= 1023) return 'tablet'
    return 'desktop'
  })

  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth <= 639) setViewport('mobile')
      else if (window.innerWidth <= 1023) setViewport('tablet')
      else setViewport('desktop')
    }
    window.addEventListener('resize', onResize, { passive: true })
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const [stageWidth, setStageWidth] = useState(336)

  useEffect(() => {
    const stage = stageRef.current
    if (!stage || typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(([entry]) => {
      if (entry?.contentRect?.width) {
        setStageWidth(entry.contentRect.width)
      }
    })
    ro.observe(stage)
    return () => ro.disconnect()
  }, [])

  const isMobile = viewport === 'mobile'
  const bubbleSize = viewport === 'mobile' ? 62 : viewport === 'tablet' ? 70 : 92
  const radius = isMobile
    ? Math.max(80, (stageWidth - bubbleSize - 8) / 2)
    : viewport === 'tablet'
      ? 175
      : 235
  const sx = isMobile ? 1 : viewport === 'tablet' ? 1.35 : 1.55
  const sy = isMobile ? 1.3 : 1
  const stageHeight = isMobile
    ? Math.round(2 * radius * sy + bubbleSize * 1.2)
    : Math.round(2 * radius + bubbleSize * 1.4 + 48)
  const isLowPower = typeof navigator !== 'undefined' && (
    Boolean(navigator.connection?.saveData)
    || (typeof navigator.deviceMemory === 'number' && navigator.deviceMemory <= 2)
    || (typeof navigator.hardwareConcurrency === 'number' && navigator.hardwareConcurrency <= 2)
  )
  const rawCount = isMobile ? COUNT_MOBILE : COUNT_DESKTOP
  const count = isLowPower ? Math.max(8, Math.round(rawCount * 0.6)) : rawCount

  const points = useMemo(() => fibonacciSpherePoints(count), [count])
  const bubbles = useMemo(() => buildCategoryBubbles(count, points), [count, points])
  bubbleRefs.current.length = count

  useEffect(() => {
    const stage = stageRef.current
    const section = sectionRef.current
    if (!stage || !section || bubbles.length === 0) return undefined

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let rot = [1, 0, 0, 0, 1, 0, 0, 0, 1]
    let driftAxis = [0, 1, 0]
    let angularVel = 0
    let dragging = false
    let lastX = 0
    let lastY = 0
    let inView = true
    let tabVisible = !document.hidden
    let rafId = 0
    let lastTime = performance.now()

    const renderFrame = (now) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000)
      lastTime = now

      if (!dragging) {
        if (Math.abs(angularVel) > 0.0002) {
          const delta = axisAngleToMatrix(driftAxis[0], driftAxis[1], driftAxis[2], angularVel)
          rot = multiplyMatrices(delta, rot)
          angularVel *= 0.95
        } else if (!reducedMotion) {
          const t = now / 1000
          const ax = Math.cos(t * 0.13)
          const ay = Math.sin(t * 0.09)
          const az = Math.sin(t * 0.17)
          const len = Math.hypot(ax, ay, az) || 1
          const idleAngle = ((6 * Math.PI) / 180) * dt
          const delta = axisAngleToMatrix(ax / len, ay / len, az / len, idleAngle)
          rot = multiplyMatrices(delta, rot)
        }
      }

      rot = renormalizeMatrix(rot)

      for (let i = 0; i < points.length; i += 1) {
        const el = bubbleRefs.current[i]
        if (!el) continue
        const p = points[i]
        const x = rot[0] * p.x + rot[1] * p.y + rot[2] * p.z
        const y = rot[3] * p.x + rot[4] * p.y + rot[5] * p.z
        const z = rot[6] * p.x + rot[7] * p.y + rot[8] * p.z

        const depth = (z + 1) / 2
        const scale = isMobile ? 0.8 + depth * 0.3 : 0.88 + 0.22 * z
        const opacity = isMobile ? 0.55 + depth * 0.45 : 0.55 + depth * 0.45
        const px = x * radius * sx
        const py = y * radius * sy

        el.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0) scale(${scale.toFixed(3)})`
        el.style.opacity = opacity.toFixed(3)
        el.style.zIndex = String(Math.round(depth * 100))
      }

      if (inView && tabVisible && (!reducedMotion || dragging || Math.abs(angularVel) > 0.0002)) {
        rafId = requestAnimationFrame(renderFrame)
      } else {
        rafId = 0
      }
    }

    const startLoop = () => {
      if (!rafId && inView && tabVisible) {
        lastTime = performance.now()
        if (reducedMotion && !dragging && Math.abs(angularVel) <= 0.0002) {
          renderFrame(lastTime)
        } else {
          rafId = requestAnimationFrame(renderFrame)
        }
      }
    }

    const io = new IntersectionObserver(
      ([entry]) => {
        inView = entry.isIntersecting
        if (inView) startLoop()
      },
      { threshold: 0.05 },
    )
    io.observe(section)

    const onVisibility = () => {
      tabVisible = !document.hidden
      if (tabVisible) startLoop()
    }
    document.addEventListener('visibilitychange', onVisibility)

    const onPointerDown = (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return
      dragging = true
      lastX = e.clientX
      lastY = e.clientY
      angularVel = 0
      stage.setPointerCapture?.(e.pointerId)
    }

    const onPointerMove = (e) => {
      if (!dragging) return
      const dx = e.clientX - lastX
      const dy = e.clientY - lastY
      lastX = e.clientX
      lastY = e.clientY

      const dist = Math.hypot(dx, dy)
      if (dist < 0.2) return

      const ax = -dy / dist
      const ay = dx / dist
      const angle = dist * 0.006
      driftAxis = [ax, ay, 0]
      angularVel = angle
      rot = multiplyMatrices(axisAngleToMatrix(ax, ay, 0, angle), rot)
    }

    const onPointerUp = (e) => {
      if (!dragging) return
      dragging = false
      stage.releasePointerCapture?.(e.pointerId)
    }

    stage.addEventListener('pointerdown', onPointerDown)
    stage.addEventListener('pointermove', onPointerMove)
    stage.addEventListener('pointerup', onPointerUp)
    stage.addEventListener('pointercancel', onPointerUp)

    startLoop()

    return () => {
      cancelAnimationFrame(rafId)
      io.disconnect()
      document.removeEventListener('visibilitychange', onVisibility)
      stage.removeEventListener('pointerdown', onPointerDown)
      stage.removeEventListener('pointermove', onPointerMove)
      stage.removeEventListener('pointerup', onPointerUp)
      stage.removeEventListener('pointercancel', onPointerUp)
    }
  }, [bubbles.length, points, radius, sx, sy, isMobile])

  return (
    <section
      ref={sectionRef}
      className="orb-band orb-sphere-section"
      aria-labelledby="orbit-sphere-title"
    >
      <div className="orb-sphere-stars" aria-hidden="true" />
      <div className="o-wrap orb-sphere-inner">
        <header className="orb-editorial-head is-centered">
          <p className="orb-eyebrow is-accent">EVENT ECOSYSTEM</p>
          <h2 id="orbit-sphere-title" className="orb-editorial-h2">
            Every Format in <em>One Orbit.</em>
          </h2>
          <p className="orb-editorial-sub">
            Pick a format, see Hyderabad orbit around it.
          </p>
          <p className="orb-sphere-hint">
            {isMobile ? 'Swipe to explore' : 'Drag to explore'}
          </p>
          <p className="o-curtain-sr-only">
            Event categories: {FIXED_CATEGORIES.map((c) => c.name).join(', ')}.
          </p>
        </header>

        <div
          ref={stageRef}
          className="orb-sphere-stage"
          style={{ height: `${stageHeight}px` }}
        >
          {bubbles.map((cat, index) => {
            const showImg = cat.imageUrl && !failedSlugs.has(cat.slug)
            return (
              <div
                key={cat.key}
                ref={(el) => { bubbleRefs.current[index] = el }}
                aria-hidden="true"
                className="orb-sphere-bubble"
              >
                {showImg ? (
                  <img
                    src={cat.imageUrl}
                    alt=""
                    width={bubbleSize}
                    height={bubbleSize}
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    onError={() => setFailedSlugs((prev) => new Set(prev).add(cat.slug))}
                  />
                ) : (
                  <div className="orb-sphere-bubble-fallback" />
                )}
                <div className="orb-sphere-bubble-scrim" />
                <span className="orb-sphere-bubble-label">{cat.name}</span>
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
