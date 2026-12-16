import { useEffect, useState } from 'react'
import { Calendar, MapPin } from 'lucide-react'
import { Link } from 'react-router-dom'
import { eventDateInIndia, formatEventTimeInIndia, formatIndiaDate } from '../utils/times.js'
import { eventTimingStatus } from '../utils/eventStatus.js'
import { normalizeRegistrationStatus } from '../utils/registrationStatus.js'
import { validateHttpUrl } from '../utils/communityLogo.js'
import { EventBanner } from './EventBanner.jsx'

const STATUS_PILL_META = {
  open: { label: 'Open', className: 'is-open' },
  waitlist: { label: 'Waitlist', className: 'is-waitlist' },
  closed: { label: 'Closed', className: 'is-closed' },
  sold_out: { label: 'Sold out', className: 'is-closed' },
}

const MISSING_VENUE_RE = /^(?:not[\s_-]?specified|n\/a|na|tbd|tba|none|unknown|null|undefined|-+|\/(?:null|email|undefined|none))$/i

function resolveVenueLabel(event) {
  const mode = event.attendance_mode?.trim().toLowerCase()
  if (mode === 'online') return 'Online'
  const venue = event.venue_name?.trim()
  if (venue && !MISSING_VENUE_RE.test(venue)) return venue
  const city = event.city?.trim()
  if (city && !MISSING_VENUE_RE.test(city)) return city
  if (mode === 'mixed') return 'Online'
  return ''
}

function CommunityLogoMark({ url }) {
  const [failed, setFailed] = useState(false)
  const safeUrl = validateHttpUrl(url).url

  useEffect(() => {
    setFailed(false)
  }, [safeUrl])

  if (!safeUrl || failed) return null

  return (
    <img
      className="o-card-community-logo"
      src={safeUrl}
      alt=""
      width={18}
      height={18}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  )
}

export function EventCard({
  event,
  priority = false,
  staggerIndex = -1,
  listView = false,
}) {
  const time = formatEventTimeInIndia(event).replace(/^0/, '')
  const dateStr = eventDateInIndia(event)
  const dateLabel = dateStr
    ? formatIndiaDate(dateStr, { day: 'numeric', month: 'short', year: 'numeric' })
    : ''
  const dateTimeText = [dateLabel, time].filter(Boolean).join(' · ')
  const communityName = event.community?.name?.trim() || event.organizer_name?.trim() || ''
  const communityLogo = event.community?.logo_url || event.organizer_logo_url || ''
  const categoryLabel = event.event_type?.trim() || 'Tech event'
  const name = event.name?.trim() || 'Untitled event'
  const venueText = resolveVenueLabel(event)
  const listSubline = [communityName, time].filter(Boolean).join(' · ')

  const timing = eventTimingStatus(event)
  const isEnded = timing?.key === 'ended'
  const regKey = isEnded ? null : normalizeRegistrationStatus(event.registration_status)
  const statusMeta = isEnded
    ? { label: 'Ended', className: 'is-ended' }
    : regKey && STATUS_PILL_META[regKey]
      ? STATUS_PILL_META[regKey]
      : null

  const cardStyle = staggerIndex >= 0 && staggerIndex < 8
    ? { '--card-delay': `${staggerIndex * 40}ms` }
    : undefined

  return (
    <Link
      to={`/events/${event.slug}`}
      className={`o-card${isEnded ? ' is-ended' : ''}${staggerIndex >= 0 && staggerIndex < 8 ? ' is-animated' : ''}`}
      style={cardStyle}
    >
      <div className="o-card-media">
        <EventBanner
          event={event}
          alt={event.banner_url || event.image_url_800 || event.image_url_400 ? `${name} banner` : ''}
          sizes={listView ? '72px' : '(min-width:1280px) 25vw, (min-width:1024px) 33vw, (min-width:640px) 50vw, 100vw'}
          priority={priority}
          frameRatio={16 / 10}
          eventTime={time}
        />

        {!listView && (
          <div className="o-card-overlays">
            <span className="o-card-cat-pill">{categoryLabel}</span>
            {statusMeta && (
              <span className={`o-card-status-pill ${statusMeta.className}`}>
                {statusMeta.label}
              </span>
            )}
          </div>
        )}
      </div>

      {listView ? (
        <div className="o-card-body">
          <h3 className="o-card-title">{name}</h3>
          {listSubline && <p className="o-card-list-sub">{listSubline}</p>}
        </div>
      ) : (
        <div className="o-card-body">
          {communityName && (
            <div className="o-card-community">
              <CommunityLogoMark url={communityLogo} />
              <span className="o-card-community-name">{communityName}</span>
            </div>
          )}

          <h3 className="o-card-title">{name}</h3>

          {(venueText || dateTimeText) && (
            <div className="o-card-meta">
              {venueText && (
                <span className="o-card-meta-venue">
                  <MapPin size={16} strokeWidth={1.6} aria-hidden="true" />
                  <span>{venueText}</span>
                </span>
              )}
              {dateTimeText && (
                <span className="o-card-meta-datetime">
                  <Calendar size={16} strokeWidth={1.6} aria-hidden="true" />
                  <span>{dateTimeText}</span>
                </span>
              )}
            </div>
          )}
        </div>
      )}
    </Link>
  )
}

export function EventCardSkeleton() {
  return (
    <div className="o-card is-skeleton" aria-hidden="true">
      <div className="o-card-media">
        <div className="o-card-skel-media o-shimmer" />
      </div>
      <div className="o-card-body">
        <span className="o-card-skel-line is-comm o-shimmer" />
        <div className="o-card-skel-title">
          <span className="o-card-skel-line is-t1 o-shimmer" />
          <span className="o-card-skel-line is-t2 o-shimmer" />
        </div>
        <div className="o-card-meta">
          <span className="o-card-skel-line is-meta-venue o-shimmer" />
          <span className="o-card-skel-line is-meta-time o-shimmer" />
        </div>
      </div>
    </div>
  )
}
