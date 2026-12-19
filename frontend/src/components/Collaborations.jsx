import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { validExternalUrl } from '../data/communityLinks.js'
import {
  COLLABORATIONS_FALLBACK_URL,
  collaborations,
  formatCollaborationDate,
  sortCollaborations,
} from '../data/collaborations.js'
import { api } from '../services/api.js'
import { useOffscreenPause } from '../hooks/useOffscreenPause.js'
import { communityInitials } from '../utils/communityLogo.js'
import { gsap, runWithMotion, useGSAP } from '../utils/gsap.js'

const IMAGE_DIMENSIONS = {
  'devfest-hyderabad-2026': { width: 800, height: 450 },
  'aws-student-community-days-2026': { width: 800, height: 1018 },
  'tech-horizon-2': { width: 800, height: 795 },
  'ai-product-builder-workshop': { width: 800, height: 1066 },
  'agentic-hour': { width: 800, height: 1128 },
  'elastic-user-group-workshop': { width: 800, height: 800 },
  'hyderabad-pgdays-2026': { width: 800, height: 1066 },
}

/**
 * Renders the collaboration poster in a dark-navy container with
 * `object-fit: contain` so poster typography is never cropped, falling back
 * to a dark gradient with orbit rings and partner initials if missing or broken.
 */
export function CollaborationBanner({ item }) {
  const imageSrc = item.image || item.banner || null
  const [failed, setFailed] = useState(!imageSrc)
  const partnerName = item.partners?.[0] || 'Community Partner'
  const altText = `${item.title} — ${partnerName}`
  const initials = communityInitials(partnerName)
  const dims = IMAGE_DIMENSIONS[item.id] || { width: 800, height: 600 }

  useEffect(() => {
    setFailed(!imageSrc)
  }, [imageSrc])

  const showFallback = failed || !imageSrc

  return (
    <div className={`o-collab-media${showFallback ? ' is-placeholder' : ''}`}>
      {showFallback ? (
        <div className="o-collab-fallback" aria-hidden="true">
          <div className="o-collab-orbit-art">
            <svg viewBox="0 0 220 220" focusable="false">
              <circle cx="156" cy="56" r="102" className="o-collab-ring" />
              <circle cx="156" cy="56" r="68" className="o-collab-ring is-dashed" />
              <circle cx="156" cy="56" r="34" className="o-collab-ring" />
              <circle cx="98" cy="92" r="4.5" className="o-collab-planet" />
              <circle cx="192" cy="114" r="3" className="o-collab-planet is-soft" />
            </svg>
          </div>
          <span className="o-collab-initials">{initials}</span>
        </div>
      ) : (
        <img
          src={imageSrc}
          alt={altText}
          width={dims.width}
          height={dims.height}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      )}
    </div>
  )
}

export function CollaborationCard({ item, isDuplicate = false }) {
  const announcement = validExternalUrl(item.announcementUrl)
  const href = announcement || COLLABORATIONS_FALLBACK_URL
  const date = formatCollaborationDate(item)
  const partnerName = item.partners?.[0] || 'Community Partner'

  return (
    <a
      className="o-collab-card"
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-hidden={isDuplicate ? 'true' : undefined}
      tabIndex={isDuplicate ? -1 : undefined}
    >
      <CollaborationBanner item={item} />

      <div className="o-collab-body">
        <p className="o-collab-partner">{partnerName}</p>
        <h3 className="o-collab-title">{item.title}</h3>

        <div className="o-collab-foot">
          <span className="o-collab-date">{date || 'Date TBC'}</span>
          <span className="o-collab-post-cue">
            <span>View post</span>
            <ArrowUpRight className="o-collab-arrow" size={14} strokeWidth={1.8} aria-hidden="true" />
          </span>
        </div>
      </div>
    </a>
  )
}

function buildHalfTrackItems(items) {
  const repeatCount = items.length < 6 ? Math.max(1, Math.ceil(6 / items.length)) : 1
  const entries = []
  for (let repeat = 0; repeat < repeatCount; repeat += 1) {
    for (const item of items) {
      entries.push({
        item,
        key: `${item.id}-r${repeat}`,
        isClone: repeat > 0,
      })
    }
  }
  return entries
}

function MarqueeRow({ items, direction = 'left', rowLabel }) {
  const trackRef = useRef(null)
  const dragRef = useRef(null)
  const resumeTimerRef = useRef(null)
  const dragStateRef = useRef({
    active: false,
    locked: null,
    startX: 0,
    startY: 0,
    startOffset: 0,
    animX: 0,
    currentOffset: 0,
  })
  const [touchPaused, setTouchPaused] = useState(false)

  useEffect(() => () => {
    if (resumeTimerRef.current) window.clearTimeout(resumeTimerRef.current)
  }, [])

  const halfEntries = buildHalfTrackItems(items)

  const handleTouchStart = (event) => {
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return
    }
    const touch = event.touches?.[0]
    if (!touch) return

    if (resumeTimerRef.current) {
      window.clearTimeout(resumeTimerRef.current)
      resumeTimerRef.current = null
    }
    setTouchPaused(true)

    let animX = 0
    if (trackRef.current && typeof window !== 'undefined') {
      const matrix = window.getComputedStyle(trackRef.current).transform
      if (matrix && matrix !== 'none') {
        const parsed = new DOMMatrix(matrix)
        animX = parsed.m41 || 0
      }
    }

    dragStateRef.current = {
      active: true,
      locked: null,
      startX: touch.clientX,
      startY: touch.clientY,
      startOffset: dragStateRef.current.currentOffset,
      animX,
      currentOffset: dragStateRef.current.currentOffset,
    }
  }

  const handleTouchMove = (event) => {
    const state = dragStateRef.current
    if (!state.active) return
    const touch = event.touches?.[0]
    if (!touch) return

    const dx = touch.clientX - state.startX
    const dy = touch.clientY - state.startY

    if (state.locked === null) {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return
      state.locked = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'
    }

    if (state.locked !== 'x') return

    const halfWidth = trackRef.current ? trackRef.current.offsetWidth / 2 : 0
    let nextOffset = state.startOffset + dx

    if (halfWidth > 0) {
      let total = state.animX + nextOffset
      while (total > 0) {
        nextOffset -= halfWidth
        total -= halfWidth
      }
      while (total < -halfWidth) {
        nextOffset += halfWidth
        total += halfWidth
      }
    }

    state.currentOffset = nextOffset
    if (dragRef.current) {
      dragRef.current.style.transform = `translate3d(${nextOffset}px, 0, 0)`
    }
  }

  const handleTouchEnd = () => {
    dragStateRef.current.active = false
    dragStateRef.current.locked = null
    if (resumeTimerRef.current) window.clearTimeout(resumeTimerRef.current)
    resumeTimerRef.current = window.setTimeout(() => {
      setTouchPaused(false)
    }, 2000)
  }

  return (
    <div
      className={`o-collab-row is-${direction}${touchPaused ? ' is-touch-paused' : ''}`}
      role="region"
      aria-label={rowLabel}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
    >
      <div ref={dragRef} className="o-collab-drag">
        <div
          ref={trackRef}
          className="o-collab-track"
          style={{ '--collab-cards': halfEntries.length }}
        >
          {[0, 1].map((copyIndex) => {
            const isSecondHalf = copyIndex === 1
            return (
              <ul
                key={copyIndex}
                className={`o-collab-group${isSecondHalf ? ' is-clone' : ''}`}
                aria-hidden={isSecondHalf ? 'true' : undefined}
              >
                {halfEntries.map(({ item, key, isClone }) => {
                  const duplicate = isSecondHalf || isClone
                  return (
                    <li
                      key={`${copyIndex}-${key}`}
                      className={`o-collab-item${duplicate ? ' is-clone' : ''}`}
                      aria-hidden={duplicate ? 'true' : undefined}
                    >
                      <CollaborationCard item={item} isDuplicate={duplicate} />
                    </li>
                  )
                })}
              </ul>
            )
          })}
        </div>
      </div>
    </div>
  )
}

function normalizeApiCollaboration(row) {
  return {
    id: row.id,
    title: row.event_name || '',
    partners: row.community_name ? [row.community_name] : [],
    startDate: row.event_date || null,
    endDate: row.event_end_date || null,
    dateLabel: row.date_label || null,
    // Use image_url exactly as saved; never match a hardcoded path by name.
    image: row.image_url || null,
    banner: row.image_url || null,
    announcementUrl: row.post_url || null,
    sort_order: row.sort_order ?? null,
  }
}

export function CollaborationsSection({ items = collaborations }) {
  const [liveItems, setLiveItems] = useState(null)

  useEffect(() => {
    const controller = new AbortController()
    api.getCollaborations(controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return
        const rows = Array.isArray(res) ? res : Array.isArray(res?.collaborations) ? res.collaborations : []
        if (!rows.length) {
          console.warn('[collaborations] API returned no posts; using hardcoded fallback data.')
          setLiveItems(null)
          return
        }
        setLiveItems(rows.map(normalizeApiCollaboration))
      })
      .catch((err) => {
        if (controller.signal.aborted || err?.name === 'AbortError') return
        console.warn('[collaborations] Could not load API posts; using hardcoded fallback data.', err)
        setLiveItems(null)
      })
    return () => controller.abort()
  }, [])
  const sectionRef = useRef(null)
  useOffscreenPause(sectionRef)
  const sorted = sortCollaborations(liveItems?.length ? liveItems : items)

  useGSAP(() => {
    return runWithMotion(({ motion }) => {
      if (!motion) return undefined

      gsap.from('.o-collab-head > *', {
        y: 22,
        opacity: 0,
        duration: 0.7,
        stagger: 0.05,
        ease: 'power3.out',
        force3D: true,
        clearProps: 'transform,opacity',
        scrollTrigger: {
          trigger: '.o-collab-head',
          start: 'top 86%',
          once: true,
        },
      })
    })
  }, { scope: sectionRef })

  if (sorted.length === 0) return null

  const useTwoRows = sorted.length >= 6
  const rowOneItems = useTwoRows ? sorted.filter((_, idx) => idx % 2 === 0) : sorted
  const rowTwoItems = useTwoRows ? sorted.filter((_, idx) => idx % 2 === 1) : []

  return (
    <section
      ref={sectionRef}
      className="orb-band orb-band-collabs"
      id="collaborations"
      aria-labelledby="collaborations-title"
    >
      <div className="o-wrap">
        <header className="orb-editorial-head o-collab-head">
          <p className="orb-eyebrow is-accent">Collaborations</p>
          <h2 id="collaborations-title" className="orb-editorial-h2">
            Better Things Happen <em>Together.</em>
          </h2>
          <p className="orb-editorial-sub">
            Partnering with Hyderabad’s developer and student communities.
          </p>
        </header>
      </div>

      <div className="o-collab-marquee">
        <MarqueeRow
          items={rowOneItems}
          direction="left"
          rowLabel="Community collaborations"
        />
        {useTwoRows && (
          <MarqueeRow
            items={rowTwoItems}
            direction="right"
            rowLabel="More community collaborations"
          />
        )}
      </div>
    </section>
  )
}
