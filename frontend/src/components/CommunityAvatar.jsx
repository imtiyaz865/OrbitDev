import { useEffect, useState } from 'react'
import { communityInitials, validateHttpUrl } from '../utils/communityLogo.js'

export function CommunityAvatar({ name, logoUrl, className = 'community-avatar', size = 40 }) {
  const [failed, setFailed] = useState(false)
  const safeUrl = validateHttpUrl(logoUrl).url

  useEffect(() => {
    setFailed(false)
  }, [safeUrl])

  const style = { width: size, height: size }

  if (!safeUrl || failed) {
    return (
      <span className={`${className} is-fallback`} style={style} aria-hidden="true">
        {communityInitials(name)}
      </span>
    )
  }

  return (
    <img
      className={className}
      style={style}
      width={size}
      height={size}
      src={safeUrl}
      alt=""
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  )
}
