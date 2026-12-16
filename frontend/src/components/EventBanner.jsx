import { useEffect, useMemo, useState } from 'react'
import { EventArtwork } from './OrbitRings.jsx'
import { responsiveImageSrcSet, safeImageUrl, sizedImageUrl } from '../utils/imageUrl.js'

const DEFAULT_CARD_SIZES = '(min-width:1024px) 25vw, (min-width:640px) 50vw, 100vw'

export function resolveEventBannerSources(event) {
  if (!event) {
    return { src: null, backdropSrc: null, srcSet: undefined, blur: null, color: null, width: 1600, height: 900 }
  }

  const w400 = safeImageUrl(event.image_url_400)
  const w800 = safeImageUrl(event.image_url_800)
  const w1200 = safeImageUrl(event.image_url_1200)
  const legacy = safeImageUrl(event.banner_url)

  let srcSet
  let fallbackSrc
  let backdropSrc
  if (w400 || w800 || w1200) {
    srcSet = [
      w400 ? `${w400} 400w` : null,
      w800 ? `${w800} 800w` : null,
      w1200 ? `${w1200} 1200w` : null,
    ].filter(Boolean).join(', ') || undefined
    fallbackSrc = w400 || w800 || w1200
    backdropSrc = w400 || w800 || w1200
  } else if (legacy) {
    srcSet = responsiveImageSrcSet(legacy)
    const smallestLegacy = sizedImageUrl(legacy, 400) || legacy
    fallbackSrc = smallestLegacy
    backdropSrc = smallestLegacy
  } else {
    fallbackSrc = null
    backdropSrc = null
  }

  const blur = typeof event.image_blur === 'string' && event.image_blur.startsWith('data:image/')
    ? event.image_blur
    : null
  const color = typeof event.image_color === 'string' && /^#[0-9a-f]{6}$/i.test(event.image_color)
    ? event.image_color
    : null
  const width = Number.isFinite(Number(event.image_width)) && Number(event.image_width) > 0
    ? Number(event.image_width)
    : 1600
  const height = Number.isFinite(Number(event.image_height)) && Number(event.image_height) > 0
    ? Number(event.image_height)
    : 900

  return { src: fallbackSrc, backdropSrc, srcSet, blur, color, width, height }
}

/**
 * Single-image event poster/banner:
 * - Visible by default (`opacity: 1`); never hidden behind JS `onLoad`
 * - Uses 400w/800w/1200w WebP srcSet + width/height
 * - Eager + fetchpriority="high" for priority cards; eager for first 8 cards; lazy for others
 * - Dominant color / inline blur placeholder frame background (single <img>, zero double layers)
 * - Falls back to EventArtwork (gradient + orbit rings + community initials) on error
 */
export function EventBanner({
  event,
  alt = '',
  sizes = DEFAULT_CARD_SIZES,
  priority = false,
  adaptive = false,
  frameRatio = 16 / 10,
  objectPosition,
  eventTime = '',
  className = '',
  fallback,
}) {
  const sources = useMemo(() => resolveEventBannerSources(event), [event])
  const communityName = event?.community?.name || event?.organizer_name || ''

  const [failed, setFailed] = useState(false)
  const [contain, setContain] = useState(false)
  const [loadedSrc, setLoadedSrc] = useState('')

  useEffect(() => {
    setFailed(false)
    setContain(false)
    setLoadedSrc('')
  }, [sources.src, sources.srcSet])

  const fallbackNode = fallback ?? (
    <EventArtwork communityName={communityName} color={sources.color} eventTime={eventTime} />
  )

  if (!sources.src || failed) {
    return fallbackNode
  }

  function handleLoad(loadEvent) {
    const { naturalWidth, naturalHeight, currentSrc } = loadEvent.currentTarget
    if (!adaptive) return
    const ratio = naturalHeight ? naturalWidth / naturalHeight : frameRatio
    setContain(ratio < frameRatio * 0.8)
    setLoadedSrc(currentSrc || sources.backdropSrc || '')
  }

  function handleError(errorEvent) {
    const failedUrl = errorEvent.currentTarget?.currentSrc || errorEvent.currentTarget?.src || sources.src
    if (import.meta.env.DEV) {
      console.warn('[EventBanner] Failed to load poster image:', failedUrl, {
        event: event?.slug || event?.id || 'unknown',
      })
    }
    setFailed(true)
  }

  const frameStyle = {}
  if (sources.color) frameStyle.backgroundColor = sources.color
  if (sources.blur) {
    frameStyle.backgroundImage = `url(${JSON.stringify(sources.blur)})`
    frameStyle.backgroundSize = 'cover'
    frameStyle.backgroundPosition = 'center'
  }

  const backdropUrl = loadedSrc || sources.backdropSrc
  const loadingMode = priority ? 'eager' : 'lazy'
  const imgClasses = [
    'o-banner-img',
    className,
    contain ? 'is-contained' : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div
      className="o-banner-frame"
      style={Object.keys(frameStyle).length ? frameStyle : undefined}
    >
      {adaptive && contain && backdropUrl && (
        <span
          className="o-img-backdrop"
          style={{ backgroundImage: `url(${JSON.stringify(backdropUrl)})` }}
          aria-hidden="true"
        />
      )}
      <img
        key={sources.src}
        className={imgClasses}
        src={sources.src}
        srcSet={sources.srcSet}
        sizes={sources.srcSet ? sizes : undefined}
        width={sources.width}
        height={sources.height}
        alt={alt}
        loading={loadingMode}
        decoding="async"
        fetchpriority={priority ? 'high' : undefined}
        referrerPolicy="no-referrer"
        style={objectPosition && !contain ? { objectPosition } : undefined}
        onLoad={handleLoad}
        onError={handleError}
      />
    </div>
  )
}
