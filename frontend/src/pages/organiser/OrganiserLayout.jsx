import { useCallback, useEffect, useState } from 'react'
import {
  Building2,
  CalendarDays,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  Moon,
  RefreshCw,
  Sun,
  X,
} from 'lucide-react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useTheme } from '../../hooks/ThemeContext.jsx'
import { useSeo } from '../../seo/useSeo.js'
import { organiserApi } from '../../services/organiserApi.js'
import { getInitials } from '../../utils/organiserFormat.js'
import '../../styles/organiser.css'

const NAV_ITEMS = [
  { to: '/organiser/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/organiser/venues', label: 'Venues', icon: MapPin },
  { to: '/organiser/events', label: 'Upcoming events', icon: CalendarDays },
  { to: '/organiser/sponsors', label: 'Past sponsors', icon: Building2 },
]

function CommunityMark({ name, logoUrl }) {
  const [failed, setFailed] = useState(false)
  if (logoUrl && !failed) {
    return (
      <img
        src={logoUrl}
        alt={`${name || 'Community'} logo`}
        className="org-community-logo"
        onError={() => setFailed(true)}
      />
    )
  }
  return (
    <span className="org-community-initials" aria-hidden="true">
      {getInitials(name)}
    </span>
  )
}

export function OrganiserLayout() {
  useSeo({ title: 'Organiser · Community Workspace', robots: 'noindex, nofollow' })
  const navigate = useNavigate()
  const location = useLocation()
  const { theme, toggleTheme } = useTheme()
  const [organiser, setOrganiser] = useState(undefined)
  const [loadError, setLoadError] = useState('')
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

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
    setMobileMenuOpen(false)
  }, [location.pathname])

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

  const communityName = organiser.community_name || 'Community'

  return (
    <div className="org-shell">
      <aside className="org-sidebar" aria-label="Organiser navigation">
        <div className="org-community-brand">
          <CommunityMark name={communityName} logoUrl={organiser.community_logo_url} />
          <span className="org-community-name" title={communityName}>{communityName}</span>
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
          <div className="org-account-card">
            <span className="org-account-name" title={organiser.username}>{organiser.username}</span>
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
          <div className="org-mobile-brand">
            <CommunityMark name={communityName} logoUrl={organiser.community_logo_url} />
            <span className="org-community-name">{communityName}</span>
          </div>
          <button
            type="button"
            className="org-icon-btn"
            aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={mobileMenuOpen}
            aria-controls="org-mobile-menu"
            onClick={() => setMobileMenuOpen((open) => !open)}
          >
            {mobileMenuOpen ? <X size={18} /> : <Menu size={18} />}
          </button>
        </header>

        {mobileMenuOpen && (
          <div id="org-mobile-menu" className="org-mobile-drawer">
            <nav className="org-nav" aria-label="Mobile navigation">
              {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
                <NavLink key={to} to={to}>
                  <Icon size={16} aria-hidden="true" />
                  <span>{label}</span>
                </NavLink>
              ))}
            </nav>
            <div className="org-account-card">
              <span className="org-account-name">{organiser.username}</span>
              <div className="org-account-btns">
                <button
                  type="button"
                  className="org-icon-btn"
                  onClick={toggleTheme}
                  aria-label={theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'}
                >
                  {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
                </button>
                <button
                  type="button"
                  className="org-icon-btn"
                  onClick={signOut}
                  aria-label="Sign out"
                >
                  <LogOut size={15} />
                </button>
              </div>
            </div>
          </div>
        )}

        <main className="org-content">
          <Outlet context={{ organiser }} />
        </main>
      </div>
    </div>
  )
}
