import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowUpRight,
  Building2,
  CalendarDays,
  LayoutDashboard,
  LogOut,
  MapPin,
  Moon,
  RefreshCw,
  Sun,
  X,
} from 'lucide-react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { ToastContainer } from 'react-toastify'
import 'react-toastify/dist/ReactToastify.css'
import { useTheme } from '../../hooks/ThemeContext.jsx'
import { useSeo } from '../../seo/useSeo.js'
import { organiserApi } from '../../services/organiserApi.js'
import '../../styles/admin.css'

export function OrganiserLayout() {
  useSeo({ title: 'Organiser · The Orbit', robots: 'noindex, nofollow' })
  const navigate = useNavigate()
  const location = useLocation()
  const { theme, toggleTheme } = useTheme()
  const [organiser, setOrganiser] = useState(undefined)
  const [loadError, setLoadError] = useState('')
  const [mobileOpen, setMobileOpen] = useState(false)
  const mobileMenuRef = useRef(null)

  const checkSession = useCallback(async (signal) => {
    setOrganiser(undefined)
    setLoadError('')
    try {
      const res = await organiserApi.me(signal)
      if (!signal?.aborted) {
        setOrganiser(res?.data || null)
      }
    } catch (err) {
      if (signal?.aborted) return
      if (err.status === 401) {
        setOrganiser(null)
      } else {
        setLoadError(err.message || 'Server is waking up or unreachable. Please try again.')
        setOrganiser(false)
      }
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    checkSession(controller.signal)
    return () => controller.abort()
  }, [checkSession])

  useEffect(() => setMobileOpen(false), [location.pathname])

  useEffect(() => {
    const onExpired = () => {
      const next = `${location.pathname}${location.search}`
      navigate(`/organiser/login?next=${encodeURIComponent(next)}`, { replace: true })
    }
    window.addEventListener('orbit:organiser-session-expired', onExpired)
    return () => window.removeEventListener('orbit:organiser-session-expired', onExpired)
  }, [location.pathname, location.search, navigate])

  function closeMobileNav() {
    setMobileOpen(false)
    mobileMenuRef.current?.focus()
  }

  async function signOut() {
    try {
      await organiserApi.logout()
    } catch {
      // ignore
    } finally {
      navigate('/organiser/login', { replace: true })
    }
  }

  if (organiser === undefined) {
    return (
      <div className="admin-loading">
        Connecting to workspace… (free-tier backend may take a few seconds to wake)
      </div>
    )
  }

  if (organiser === null) {
    const next = `${location.pathname}${location.search}`
    navigate(`/organiser/login?next=${encodeURIComponent(next)}`, { replace: true })
    return <div className="admin-loading">Redirecting to sign in…</div>
  }

  if (organiser === false) {
    return (
      <div className="admin-loading" style={{ flexDirection: 'column', gap: 12 }}>
        <p>{loadError}</p>
        <button type="button" className="admin-primary-button" onClick={() => checkSession()}>
          <RefreshCw size={14} /> Retry
        </button>
      </div>
    )
  }

  return (
    <div className="admin-app">
      {mobileOpen && (
        <button className="admin-mobile-scrim" onClick={closeMobileNav} aria-label="Close navigation">
          <X size={18} />
        </button>
      )}
      <aside id="organiser-navigation" className={`admin-sidebar${mobileOpen ? ' admin-sidebar-open' : ''}`}>
        <NavLink to="/" className="admin-brand" aria-label="The Orbit public website">
          <span className="admin-mark" aria-hidden="true">
            <img className="admin-mark-light" src="/brand/orbit-mark-light.png" alt="" />
            <img className="admin-mark-dark" src="/brand/orbit-mark-dark.png" alt="" />
          </span>
          <span>The Orbit</span>
          <span className="admin-brand-tag">ORG</span>
        </NavLink>
        <div className="admin-nav-label">{organiser.community_name || 'COMMUNITY'}</div>
        <nav className="admin-nav">
          <NavLink to="/organiser/dashboard" onClick={closeMobileNav}><LayoutDashboard size={16} />Dashboard</NavLink>
          <NavLink to="/organiser/venues" onClick={closeMobileNav}><MapPin size={16} />Venues</NavLink>
          <NavLink to="/organiser/events" onClick={closeMobileNav}><CalendarDays size={16} />Upcoming events</NavLink>
          <NavLink to="/organiser/sponsors" onClick={closeMobileNav}><Building2 size={16} />Past sponsors</NavLink>
        </nav>
        <div className="admin-sidebar-bottom">
          <a className="admin-sidebar-action" href="/" target="_blank" rel="noreferrer">
            <ArrowUpRight size={15} />Public website
          </a>
          <details className="admin-account-menu">
            <summary>
              <span className="admin-avatar">{organiser.username?.slice(0, 1).toUpperCase()}</span>
              <span className="admin-account-copy">
                <strong>{organiser.username}</strong>
                <small>{organiser.community_name || 'Read-only'}</small>
              </span>
              <span className="admin-account-caret">···</span>
            </summary>
            <div className="admin-account-popover">
              <button className="admin-sidebar-action" onClick={toggleTheme}>
                {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
                {theme === 'light' ? 'Dark appearance' : 'Light appearance'}
              </button>
              <button className="admin-sidebar-action" onClick={signOut}>
                <LogOut size={15} />Sign out
              </button>
            </div>
          </details>
        </div>
      </aside>
      <div className="admin-main">
        <header className="admin-topbar">
          <button
            ref={mobileMenuRef}
            className="admin-mobile-menu"
            onClick={() => setMobileOpen((open) => !open)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-controls="organiser-navigation"
            aria-expanded={mobileOpen}
          >
            <span /><span />
          </button>
          <span className="admin-breadcrumb">
            {location.pathname.includes('/venues')
              ? 'VENUES'
              : location.pathname.includes('/events')
                ? 'UPCOMING EVENTS'
                : location.pathname.includes('/sponsors')
                  ? 'PAST SPONSORS'
                  : 'DASHBOARD'}
          </span>
          <a className="admin-topbar-public" href="/" target="_blank" rel="noreferrer">
            View public site <ArrowUpRight size={14} />
          </a>
        </header>
        <div className="admin-content">
          <Outlet context={{ organiser }} />
        </div>
      </div>
      <ToastContainer position="top-right" theme={theme === 'dark' ? 'dark' : 'light'} newestOnTop limit={4} pauseOnFocusLoss={false} />
    </div>
  )
}
