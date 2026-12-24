import { useEffect, useState } from 'react'
import { LoaderCircle, Lock } from 'lucide-react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useSeo } from '../../seo/useSeo.js'
import { organiserApi } from '../../services/organiserApi.js'
import '../../styles/admin.css'

export function OrganiserLoginPage() {
  useSeo({ title: 'Organiser Sign In · The Orbit', robots: 'noindex, nofollow' })
  const navigate = useNavigate()
  const location = useLocation()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  const nextPath = (() => {
    const raw = new URLSearchParams(location.search).get('next') || '/organiser/dashboard'
    return raw.startsWith('/organiser') && raw !== '/organiser/login' ? raw : '/organiser/dashboard'
  })()

  useEffect(() => {
    const controller = new AbortController()
    organiserApi.me(controller.signal)
      .then((res) => {
        if (!controller.signal.aborted && res?.data?.id) {
          navigate(nextPath, { replace: true })
        }
      })
      .catch(() => {})
    return () => controller.abort()
  }, [navigate, nextPath])

  async function handleSubmit(e) {
    e.preventDefault()
    if (!username.trim() || !password) {
      setError('Enter your username and password.')
      return
    }
    setError('')
    setSubmitting(true)
    try {
      await organiserApi.login({ username: username.trim(), password })
      navigate(nextPath, { replace: true })
    } catch (err) {
      setError(err.message || 'Invalid username or password.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="admin-login-page">
      <section className="admin-login-card">
        <div className="admin-login-head">
          <span className="admin-eyebrow">COMMUNITY ORGANISER</span>
          <h1>Sign in to The Orbit</h1>
          <p>Read-only workspace for community analytics, venues, upcoming events, and past sponsors.</p>
        </div>

        {error && <div className="admin-alert" role="alert">{error}</div>}

        <form className="admin-login-form" onSubmit={handleSubmit}>
          <label className="admin-field">
            <span>Username</span>
            <input
              type="text"
              autoComplete="username"
              required
              disabled={submitting}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="e.g. reacthyderabad"
            />
          </label>
          <label className="admin-field">
            <span>Password</span>
            <input
              type="password"
              autoComplete="current-password"
              required
              disabled={submitting}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          <button type="submit" className="admin-primary-button" disabled={submitting}>
            {submitting ? <LoaderCircle className="spin" size={15} /> : <Lock size={15} />}
            {submitting ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
      </section>
    </main>
  )
}
