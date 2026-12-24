import { useCallback, useEffect, useState } from 'react'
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
} from 'lucide-react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useTheme } from '../../hooks/ThemeContext.jsx'
import { useSeo } from '../../seo/useSeo.js'
import { organiserApi } from '../../services/organiserApi.js'
import '../../styles/organiser.css'

const NAV_ITEMS = [
  { to: '/organiser/dashboard', label: 'Dashboard', shortLabel: 'Home', icon: LayoutDashboard },
  { to: '/organiser/venues', label: 'Venues', shortLabel: 'Venues', icon: MapPin },
  { to: '/organiser/events', label: 'Upcoming events', shortLabel: 'Events', icon: CalendarDays },
  { to: '/organiser/sponsors', label: 'Past sponsors', shortLabel: 'Sponsors', icon: Building2 },
]

export function OrganiserLayout() {
  useSeo({ title: 'Organiser · The Orbit', robots: 'noindex, nofollow' })
  const navigate = useNavigate()
  const location = useLocation()
  const { theme, toggleTheme } = useTheme()
  const [organiser, setOrganiser] = useState(undefined)
  const [loadError, setLoadError] = useState('')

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

  useEffect(() => {
    const onExpired = () => {
      const next = `${location.pathname}${location.search}`
      navigate(`/organiser/login?next=${encodeURIComponent(next)}`, { replace: true })
    }
    window.addEventListener('orbit:organiser-session-expired', onExpired)
    return () => window.removeEventListener('orbit:organiser-session-expired', onExpired)
  }, [location.pathname, location.search, navigate])

  async function signOut() {
    try {
      await organiserApi.logout()
    } catch {
      // ignore network error on sign out
    } finally {
      navigate('/organiser/login', { replace: true })
    }
  }

  if (organiser === undefined) {
    return (
      <div className="org-state-screen" role="status">
        <div className="org-state-box">
          <p>Connecting to workspace… (free-tier backend may take a few seconds to wake)</p>
        </div>
      </div>
    )
  }

  if (organiser === null) {
    const next = `${location.pathname}${location.search}`
    navigate(`/organiser/login?next=${encodeURIComponent(next)}`, { replace: true })
    return (
      <div className="org-state-screen" role="status">
        <div className="org-state-box"><p>Redirecting to sign in…</p></div>
      </div>
    )
  }

  if (organiser === false) {
    return (
      <div className="org-state-screen" role="alert">
        <div className="org-state-box">
          <p>{loadError}</p>
          <button type="button" className="org-btn org-btn-primary" onClick={() => checkSession()}>
            <RefreshCw size={14} /> Retry
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="org-shell">
      <aside className="org-sidebar" aria-label="Organiser navigation">
        <NavLink to="/" className="org-brand" aria-label="The Orbit public website">
          <span className="org-mark" aria-hidden="true">
            <img className="org-mark-light" src="/brand/orbit-mark-light.png" alt="" />
            <img className="org-mark-dark" src="/brand/orbit-mark-dark.png" alt="" />
          </span>
          <span>The Orbit</span>
          <span className="org-role-tag">ORGANISER</span>
        </NavLink>

        <div className="org-community-label" title={organiser.community_name || 'Community'}>
          {organiser.community_name || 'Community'}
        </div>

        <nav className="org-nav">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to}>
              <Icon size={16} aria-hidden="true" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="org-sidebar-footer">
          <a className="org-footer-link" href="/" target="_blank" rel="noreferrer">
            <ArrowUpRight size={15} aria-hidden="true" />
            <span>Public website</span>
          </a>
          <div className="org-account-card">
            <div className="org-account-meta">
              <strong>{organiser.username}</strong>
              <small>Read-only</small>
            </div>
            <div className="org-account-btns">
              <button
                type="button"
                className="org-icon-btn"
                onClick={toggleTheme}
                aria-label={theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'}
                title={theme === 'light' ? 'Dark theme' : 'Light theme'}
              >
                {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
              </button>
              <button
                type="button"
                className="org-icon-btn"
                onClick={signOut}
                aria-label="Sign out"
                title="Sign out"
              >
                <LogOut size={15} />
              </button>
            </div>
          </div>
        </div>
      </aside>

      <div className="org-main">
        <header className="org-mobile-topbar">
          <div className="org-mobile-topbar-left">
            <span className="org-mark" aria-hidden="true">
              <img className="org-mark-light" src="/brand/orbit-mark-light.png" alt="" />
              <img className="org-mark-dark" src="/brand/orbit-mark-dark.png" alt="" />
            </span>
            <span className="org-mobile-community">{organiser.community_name || 'The Orbit'}</span>
          </div>
          <div className="org-mobile-topbar-right">
            <button
              type="button"
              className="org-icon-btn"
              onClick={toggleTheme}
              aria-label={theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'}
            >
              {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
            </button>
            <button
              type="button"
              className="org-icon-btn"
              onClick={signOut}
              aria-label="Sign out"
            >
              <LogOut size={16} />
            </button>
          </div>
        </header>

        <main className="org-content">
          <Outlet context={{ organiser }} />
        </main>

        <nav className="org-mobile-bottomnav" aria-label="Mobile navigation">
          {NAV_ITEMS.map(({ to, shortLabel, icon: Icon }) => (
            <NavLink key={to} to={to}>
              <Icon size={17} aria-hidden="true" />
              <span>{shortLabel}</span>
            </NavLink>
          ))}
        </nav>
      </div>
    </div>
  )
}
