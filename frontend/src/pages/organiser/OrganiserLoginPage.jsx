import { useEffect, useState } from 'react'
import { Eye, EyeOff, LoaderCircle } from 'lucide-react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useSeo } from '../../seo/useSeo.js'
import { organiserApi } from '../../services/organiserApi.js'
import '../../styles/organiser.css'

export function OrganiserLoginPage() {
  useSeo({ title: 'Organiser sign in', robots: 'noindex, nofollow' })
  const navigate = useNavigate()
  const location = useLocation()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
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
    <main className="org-login-shell">
      <section className="org-login-card" aria-labelledby="org-login-title">
        <div className="org-login-head">
          <h1 id="org-login-title">Organiser sign in</h1>
          <p>Sign in with the credentials provided for your community.</p>
        </div>

        {error && <div className="org-alert" role="alert">{error}</div>}

        <form className="org-login-form" onSubmit={handleSubmit}>
          <label className="org-field">
            <span>Username</span>
            <input
              type="text"
              className="org-input"
              autoComplete="username"
              required
              disabled={submitting}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Enter username"
            />
          </label>
          <label className="org-field">
            <span>Password</span>
            <div className="org-password-wrap">
              <input
                type={showPassword ? 'text' : 'password'}
                className="org-input"
                autoComplete="current-password"
                required
                disabled={submitting}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button
                type="button"
                className="org-password-toggle"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </label>
          <button type="submit" className="org-btn org-btn-primary" disabled={submitting}>
            {submitting && <LoaderCircle className="org-spin" size={15} />}
            {submitting ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
      </section>
    </main>
  )
}
