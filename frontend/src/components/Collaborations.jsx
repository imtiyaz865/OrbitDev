import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { validExternalUrl } from '../data/communityLinks.js'
import {
  COLLABORATIONS_FALLBACK_URL,
  collaborations,
  formatCollaborationDate,
  sortCollaborations,
} from '../data/collaborations.js'
import { gsap, ScrollTrigger, runWithMotion, useGSAP } from '../utils/gsap.js'

/**
 * Renders the collaboration tile image when provided via `item.image`, or a
 * clean dark gradient + concentric orbit-ring art background until an image
 * link is dropped into collaborations.js.
 */
export function CollaborationBanner({ item }) {
  const imageSrc = item.image || item.banner || null
  const [failed, setFailed] = useState(!imageSrc)
  const partnerName = item.partners?.[0]
  const altText = partnerName ? `${item.title} — ${partnerName}` : item.title

  useEffect(() => {
    setFailed(!imageSrc)
  }, [imageSrc])

  return (
    <div className={`o-collab-media${failed ? ' is-placeholder' : ''}`}>
      <div className="o-collab-orbit-art" aria-hidden="true">
        <svg viewBox="0 0 220 220" focusable="false">
          <circle cx="156" cy="56" r="102" className="o-collab-ring" />
          <circle cx="156" cy="56" r="68" className="o-collab-ring is-dashed" />
          <circle cx="156" cy="56" r="34" className="o-collab-ring" />
          <circle cx="98" cy="92" r="4.5" className="o-collab-planet" />
          <circle cx="192" cy="114" r="3" className="o-collab-planet is-soft" />
        </svg>
      </div>
      {!failed && imageSrc && (
        <img
          src={imageSrc}
          alt={altText}
          loading="lazy"
          referrerPolicy="no-referrer"
          decoding="async"
          onError={() => setFailed(true)}
        />
      )}
    </div>
  )
}

export function CollaborationCard({ item, featured = false }) {
  const announcement = validExternalUrl(item.announcementUrl)
  const href = announcement || COLLABORATIONS_FALLBACK_URL
  const date = item.dateLabel || formatCollaborationDate(item)
  const titleId = `collab-${item.id}`
  const partnerName = item.partners?.[0] || 'Community Partner'

  return (
    <article
      className={`o-collab${featured ? ' is-featured' : ''}${item.groupedEvents ? ' is-grouped' : ''}`}
      aria-labelledby={titleId}
    >
      <div className="o-collab-link">
        <CollaborationBanner item={item} />
        <div className="o-collab-scrim" aria-hidden="true" />
        <div className="o-collab-body">
          <div className="o-collab-top">
            <span className="o-collab-partner-pill">{partnerName}</span>
            <span className="o-collab-date">{date || 'Date TBC'}</span>
          </div>

          <div className="o-collab-bottom">
            <div className="o-collab-title-row">
              <h3 id={titleId} className="o-collab-title">{item.title}</h3>
              <a
                className="o-collab-post-link"
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`View post for ${item.title}`}
              >
                <span>View post</span>
                <ArrowUpRight className="o-collab-arrow" size={15} strokeWidth={1.7} aria-hidden="true" />
              </a>
            </div>

            {item.groupedEvents && (
              <ul className="o-collab-events" aria-label={`${item.title} collaborations`}>
                {item.groupedEvents.map((event) => (
                  <li key={event.id} className="o-collab-event-row">
                    {event.announcementUrl ? (
                      <a
                        className="o-collab-event-link"
                        href={event.announcementUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <span className="o-collab-event-name">{event.title}</span>
                        <span className="o-collab-event-date">{event.date}</span>
                      </a>
                    ) : (
                      <>
                        <span className="o-collab-event-name">{event.title}</span>
                        <span className="o-collab-event-date">{event.date}</span>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </article>
  )
}

function groupCollaborations(items) {
  const sorted = sortCollaborations(items)
  const reactItems = sorted.filter((item) => !item.featured && item.partners?.[0] === 'React Hyderabad')
  if (reactItems.length <= 1) return sorted

  let insertedReactGroup = false
  const grouped = []
  for (const item of sorted) {
    if (!item.featured && item.partners?.[0] === 'React Hyderabad') {
      if (!insertedReactGroup) {
        insertedReactGroup = true
        grouped.push({
          id: 'react-hyderabad',
          title: 'React Hyderabad',
          partners: ['React Hyderabad'],
          dateLabel: '4 Collaborations',
          image: reactItems.find((entry) => entry.image)?.image || null,
          announcementUrl: reactItems.find((entry) => validExternalUrl(entry.announcementUrl))?.announcementUrl || null,
          groupedEvents: reactItems.map((entry) => ({
            id: entry.id,
            title: entry.title,
            date: formatCollaborationDate(entry) || 'Date TBC',
            announcementUrl: validExternalUrl(entry.announcementUrl),
          })),
        })
      }
      continue
    }
    grouped.push(item)
  }
  return grouped
}

export function CollaborationsSection({ items = collaborations }) {
  const sectionRef = useRef(null)
  const sorted = groupCollaborations(items)

  useGSAP(() => {
    if (sorted.length === 0) return undefined
    return runWithMotion(({ motion }) => {
      if (!motion) return

      gsap.from('.o-collab-head > *', {
        y: 20,
        opacity: 0,
        duration: 0.65,
        stagger: 0.09,
        clearProps: 'transform,opacity',
        scrollTrigger: {
          trigger: '.o-collab-head',
          start: 'top 88%',
          once: true,
        },
      })

      ScrollTrigger.batch('.o-collab-bento > li', {
        start: 'top 88%',
        once: true,
        onEnter: (batch) => {
          gsap.from(batch, {
            y: 22,
            opacity: 0,
            duration: 0.58,
            stagger: 0.08,
            ease: 'power3.out',
            clearProps: 'transform,opacity',
          })
        },
      })
    })
  }, { dependencies: [sorted.length], scope: sectionRef })

  if (sorted.length === 0) return null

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
            Partnering with Hyderabad’s active developer and student communities.
          </p>
        </header>

        <ul className="o-collab-bento">
          {sorted.map((item) => (
            <li
              key={item.id}
              className={
                item.featured
                  ? 'is-featured'
                  : item.groupedEvents
                    ? 'is-grouped'
                    : undefined
              }
            >
              <CollaborationCard item={item} featured={Boolean(item.featured)} />
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
