import { useCallback, useEffect, useState } from 'react'
import { Check, Copy, KeyRound, LoaderCircle, RefreshCw, ShieldAlert, UserCheck, UserX } from 'lucide-react'
import { toast } from 'react-toastify'
import { adminApi } from '../../services/adminApi.js'

export function OrganiserAccessSection() {
  const [communities, setCommunities] = useState([])
  const [accounts, setAccounts] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [communityId, setCommunityId] = useState('')
  const [username, setUsername] = useState('')
  const [creating, setCreating] = useState(false)
  const [busyId, setBusyId] = useState(null)

  // Shown once after generate or reset-password
  const [oneTimeCredential, setOneTimeCredential] = useState(null)
  const [copied, setCopied] = useState(false)

  const loadData = useCallback(async (signal) => {
    setLoading(true)
    try {
      const [commRes, orgRes] = await Promise.all([
        adminApi.getCommunities({}, { signal }),
        adminApi.getOrganisers(signal),
      ])
      if (signal?.aborted) return
      const commList = commRes?.communities || commRes?.data || []
      setCommunities(commList)
      setAccounts(Array.isArray(orgRes) ? orgRes : orgRes?.data || [])
      if (!communityId && commList.length > 0) {
        const reactHyd = commList.find((c) => c.slug === 'react-hyderabad' || /react\s+hyderabad/i.test(c.name))
        setCommunityId((reactHyd || commList[0]).id)
      }
      setError('')
    } catch (err) {
      if (!signal?.aborted) setError(err.message || 'Could not load organiser accounts.')
    } finally {
      if (!signal?.aborted) setLoading(false)
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const controller = new AbortController()
    loadData(controller.signal)
    return () => controller.abort()
  }, [loadData])

  async function handleGenerate(e) {
    e.preventDefault()
    if (!communityId || !username.trim()) return
    setCreating(true)
    setError('')
    try {
      const res = await adminApi.createOrganiser({
        community_id: communityId,
        username: username.trim(),
      })
      const payload = res?.data || res
      setOneTimeCredential({
        username: payload.account.username,
        password: payload.generated_password,
        action: 'created',
      })
      setCopied(false)
      setUsername('')
      toast.success(`Created organiser account "${payload.account.username}".`)
      await loadData()
    } catch (err) {
      setError(err.message || 'Could not create organiser account.')
    } finally {
      setCreating(false)
    }
  }

  async function handleResetPassword(acc) {
    if (!window.confirm(`Reset password for "${acc.username}"? All existing sessions for this account will end immediately.`)) return
    setBusyId(acc.id)
    setError('')
    try {
      const res = await adminApi.resetOrganiserPassword(acc.id)
      const payload = res?.data || res
      setOneTimeCredential({
        username: payload.account.username,
        password: payload.generated_password,
        action: 'reset',
      })
      setCopied(false)
      toast.success(`Password reset for "${acc.username}".`)
      await loadData()
    } catch (err) {
      setError(err.message || 'Could not reset password.')
    } finally {
      setBusyId(null)
    }
  }

  async function handleToggleStatus(acc) {
    const nextActive = !acc.is_active
    const verb = nextActive ? 'Enable' : 'Disable'
    if (!nextActive && !window.confirm(`Disable "${acc.username}"? Active sessions will end immediately.`)) return
    setBusyId(acc.id)
    setError('')
    try {
      await adminApi.setOrganiserStatus(acc.id, nextActive)
      toast.success(`${verb}d "${acc.username}".`)
      await loadData()
    } catch (err) {
      setError(err.message || `Could not ${verb.toLowerCase()} account.`)
    } finally {
      setBusyId(null)
    }
  }

  async function copyPassword() {
    if (!oneTimeCredential?.password) return
    try {
      await navigator.clipboard.writeText(oneTimeCredential.password)
      setCopied(true)
      toast.success('Password copied to clipboard.')
    } catch {
      toast.error('Copy failed. Select and copy the password manually.')
    }
  }

  return (
    <section className="settings-section organiser-access-section" aria-labelledby="organiser-access-heading">
      <div className="organiser-access-header">
        <div>
          <h2 id="organiser-access-heading">Organiser Access</h2>
          <p>
            Create read-only community organiser accounts. Passwords are generated on the server, shown once, and cannot be changed by organisers.
          </p>
        </div>
      </div>

      {error && <div className="admin-alert" role="alert">{error}</div>}

      {oneTimeCredential && (
        <div className="organiser-onetime-box" role="status">
          <div className="organiser-onetime-copy">
            <strong>
              <ShieldAlert size={15} /> Save this password now — it will never be shown again
            </strong>
            <span>
              Username: <code>{oneTimeCredential.username}</code>
            </span>
            <div className="organiser-onetime-password-row">
              <code className="organiser-onetime-password">{oneTimeCredential.password}</code>
              <button type="button" className="admin-primary-button" onClick={copyPassword}>
                {copied ? <Check size={14} /> : <Copy size={14} />}
                {copied ? 'Copied' : 'Copy'}
              </button>
              <button
                type="button"
                className="admin-secondary-button"
                onClick={() => setOneTimeCredential(null)}
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}

      <form className="organiser-create-form" onSubmit={handleGenerate}>
        <label className="admin-field">
          <span>Community</span>
          <select
            required
            disabled={creating || loading}
            value={communityId}
            onChange={(e) => setCommunityId(e.target.value)}
          >
            <option value="">Select community…</option>
            {communities.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </label>
        <label className="admin-field">
          <span>Username</span>
          <input
            type="text"
            required
            minLength={3}
            maxLength={64}
            pattern="[a-zA-Z0-9._-]+"
            disabled={creating}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="e.g. react-hyderabad"
          />
        </label>
        <button
          type="submit"
          className="admin-primary-button"
          disabled={creating || !communityId || username.trim().length < 3}
        >
          {creating ? <LoaderCircle className="spin" size={14} /> : <KeyRound size={14} />}
          {creating ? 'Generating…' : 'Generate'}
        </button>
      </form>

      {loading ? (
        <p className="admin-muted">Loading organiser accounts…</p>
      ) : accounts.length === 0 ? (
        <p className="admin-muted">No organiser accounts created yet.</p>
      ) : (
        <div className="organiser-account-list">
          {accounts.map((acc) => {
            const isBusy = busyId === acc.id
            return (
              <article key={acc.id} className="organiser-account-row">
                <div className="organiser-account-info">
                  <div className="organiser-account-title">
                    <strong>{acc.username}</strong>
                    <span className="venue-meta-chip">{acc.community_name}</span>
                    <span className={`integration-status${acc.is_active ? ' is-ready' : ''}`}>
                      {acc.is_active ? 'Active' : 'Disabled'}
                    </span>
                  </div>
                  <small>
                    Last login: {acc.last_login_at ? new Date(acc.last_login_at).toLocaleString() : 'Never'}
                  </small>
                </div>
                <div className="organiser-account-actions">
                  <button
                    type="button"
                    className="admin-secondary-button"
                    disabled={isBusy}
                    onClick={() => handleResetPassword(acc)}
                  >
                    <RefreshCw size={13} /> Reset password
                  </button>
                  <button
                    type="button"
                    className="admin-secondary-button"
                    disabled={isBusy}
                    onClick={() => handleToggleStatus(acc)}
                  >
                    {acc.is_active ? <UserX size={13} /> : <UserCheck size={13} />}
                    {acc.is_active ? 'Disable' : 'Enable'}
                  </button>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </section>
  )
}
