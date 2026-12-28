import { useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { ArrowUpRight, Building2, CalendarRange, KeyRound, LayoutDashboard, LogOut, MapPin, Moon, Settings, Sun, Ticket, Users, X } from 'lucide-react'
import { resolveApiBaseUrl } from '../../config/csp.js'
import { getSupabaseClient } from '../../services/supabase.js'
import { useTheme } from '../../hooks/ThemeContext.jsx'
import { ToastContainer } from 'react-toastify'
import 'react-toastify/dist/ReactToastify.css'
import '../../styles/admin.css'
import { useSeo } from '../../seo/useSeo.js'
import { gsap, runWithMotion, useGSAP } from '../../utils/gsap.js'

export function AdminLayout() {
  useSeo({ title: 'Admin · The Orbit', robots: 'noindex, nofollow' })
  const appRef = useRef(null)
  const navigate = useNavigate()
  const location = useLocation()
  const { theme, toggleTheme } = useTheme()
  const [session, setSession] = useState(undefined)
  const [mobileOpen, setMobileOpen] = useState(false)
  const mobileMenuRef = useRef(null)

  useEffect(() => {
    let subscription
    try {
      const supabase = getSupabaseClient()
      supabase.auth.getSession().then(({ data }) => setSession(data.session))
      const result = supabase.auth.onAuthStateChange((_event, currentSession) => setSession(currentSession))
      subscription = result.data.subscription
    } catch {
      setSession(null)
    }
    return () => subscription?.unsubscribe()
  }, [])

  useEffect(() => setMobileOpen(false), [location.pathname])

  useEffect(() => {
    const onExpired = () => {
      const next = `${location.pathname}${location.search}`
      navigate(`/admin/login?next=${encodeURIComponent(next)}`, { replace: true })
    }
    window.addEventListener('orbit:admin-session-expired', onExpired)
    return () => window.removeEventListener('orbit:admin-session-expired', onExpired)
  }, [location.pathname, location.search, navigate])

  useEffect(() => {
    if (!mobileOpen) return
    const closeOnEscape = (event) => {
      if (event.key !== 'Escape') return
      setMobileOpen(false)
      mobileMenuRef.current?.focus()
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [mobileOpen])

  function closeMobileNav() {
    setMobileOpen(false)
    mobileMenuRef.current?.focus()
  }

  useGSAP(() => {
    if (!session) return undefined
    return runWithMotion(({ motion }) => {
      if (!motion) return
      gsap.from('.admin-content', {
        y: 12,
        autoAlpha: 0,
        duration: 0.36,
        ease: 'power2.out',
        clearProps: 'transform,opacity,visibility',
      })
    })
  }, { dependencies: [location.pathname, Boolean(session)], revertOnUpdate: true, scope: appRef })

  if (session === undefined) return <div className="admin-loading">Opening workspace…</div>
  if (!session) return <NavigateToLogin navigate={navigate} next={`${location.pathname}${location.search}`} />

  async function signOut() {
    try {
      const apiBase = resolveApiBaseUrl(import.meta.env.VITE_API_BASE_URL)
      if (session?.access_token) {
        await fetch(`${apiBase}/auth/logout`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${session.access_token}` },
        }).catch(() => {})
      }
    } finally {
      await getSupabaseClient().auth.signOut()
      navigate('/admin/login', { replace: true })
    }
  }

  return (
    <div ref={appRef} className="admin-app">
      {mobileOpen && <button className="admin-mobile-scrim" onClick={closeMobileNav} aria-label="Close navigation"><X size={18} /></button>}
      <aside id="admin-navigation" className={`admin-sidebar${mobileOpen ? ' admin-sidebar-open' : ''}`}>
        <NavLink to="/" className="admin-brand" aria-label="The Orbit public website"><span className="admin-mark" aria-hidden="true"><img className="admin-mark-light" src="/brand/orbit-mark-light.png" alt="" /><img className="admin-mark-dark" src="/brand/orbit-mark-dark.png" alt="" /></span><span>The Orbit</span><span className="admin-brand-tag">OPS</span></NavLink>
        <div className="admin-nav-label">WORKSPACE</div>
        <nav className="admin-nav">
          <NavLink to="/admin" end onClick={closeMobileNav}><LayoutDashboard size={16} />Overview</NavLink>
          <NavLink to="/admin/events" onClick={closeMobileNav}><Ticket size={16} />Events</NavLink>
          <NavLink to="/admin/communities" onClick={closeMobileNav}><Users size={16} />Communities</NavLink>
          <NavLink to="/admin/organisers" onClick={closeMobileNav}><KeyRound size={16} />Organisers</NavLink>
          <NavLink to="/admin/venues" onClick={closeMobileNav}><MapPin size={16} />Venues</NavLink>
          <NavLink to="/admin/sponsors" onClick={closeMobileNav}><Building2 size={16} />Sponsors</NavLink>
          <NavLink to="/admin/collaborations" onClick={closeMobileNav}><Users size={16} />Collaborations</NavLink>
          <NavLink to="/admin/weekly-update" onClick={closeMobileNav}><CalendarRange size={16} />Weekly update</NavLink>
          <NavLink to="/admin/settings" onClick={closeMobileNav}><Settings size={16} />Settings</NavLink>
        </nav>
        <div className="admin-sidebar-bottom">
          <a className="admin-sidebar-action" href="/" target="_blank" rel="noreferrer"><ArrowUpRight size={15} />Public website</a>
          <details className="admin-account-menu">
            <summary><span className="admin-avatar">{session.user.email?.slice(0, 1).toUpperCase()}</span><span className="admin-account-copy"><strong>Administrator</strong><small>{session.user.email}</small></span><span className="admin-account-caret">···</span></summary>
            <div className="admin-account-popover">
              <button className="admin-sidebar-action" onClick={toggleTheme}>{theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}{theme === 'light' ? 'Dark appearance' : 'Light appearance'}</button>
              <button className="admin-sidebar-action" onClick={signOut}><LogOut size={15} />Sign out</button>
            </div>
          </details>
        </div>
      </aside>
      <div className="admin-main">
        <header className="admin-topbar">
          <button ref={mobileMenuRef} className="admin-mobile-menu" onClick={() => setMobileOpen((open) => !open)} aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'} aria-controls="admin-navigation" aria-expanded={mobileOpen}><span /><span /></button>
          <span className="admin-breadcrumb">{location.pathname.includes('/weekly-update') ? 'WEEKLY UPDATE' : location.pathname.includes('/collaborations') ? 'COLLABORATIONS' : location.pathname.includes('/sponsors') ? 'SPONSORS' : location.pathname.includes('/venues') ? 'VENUES' : location.pathname.includes('/organisers') ? 'ORGANISERS' : location.pathname.includes('/communities') ? 'COMMUNITIES' : location.pathname.includes('/events') ? 'EVENTS' : location.pathname.includes('/settings') ? 'SETTINGS' : 'OVERVIEW'}</span>
          <a className="admin-topbar-public" href="/" target="_blank" rel="noreferrer">View public site <ArrowUpRight size={14} /></a>
        </header>
        <div className="admin-content"><Outlet /></div>
      </div>
      <ToastContainer position="top-right" theme={theme === 'dark' ? 'dark' : 'light'} newestOnTop limit={4} pauseOnFocusLoss={false} />
    </div>
  )
}

function NavigateToLogin({ navigate, next }) {
  useEffect(() => {
    const target = next && next !== '/admin/login'
      ? `/admin/login?next=${encodeURIComponent(next)}`
      : '/admin/login'
    navigate(target, { replace: true })
  }, [navigate, next])
  return <div className="admin-loading">Redirecting to sign in…</div>
}
