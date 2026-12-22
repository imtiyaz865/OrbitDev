import { useEffect } from 'react'
import { ArrowLeft } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { publicRouteImporters } from '../utils/routePreload.js'

export function BackNavButton({ anchor = 'pick-your-orbit' }) {
  const navigate = useNavigate()

  useEffect(() => {
    const preload = () => {
      publicRouteImporters.HomePage?.()
    }
    if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
      const id = window.requestIdleCallback(preload)
      return () => window.cancelIdleCallback(id)
    }
    const timer = window.setTimeout(preload, 120)
    return () => window.clearTimeout(timer)
  }, [])

  function handleBack() {
    navigate({ pathname: '/', hash: `#${anchor}` })
  }

  return (
    <div className="orb-back-nav-row">
      <button type="button" className="orb-hosting-back-link orb-back-nav-btn" onClick={handleBack}>
        <ArrowLeft size={15} />
        <span>Back</span>
      </button>
    </div>
  )
}
