import { useCallback, useEffect, useState } from 'react'
import { Check, Copy, Eye, EyeOff, KeyRound, LoaderCircle, RefreshCw, ShieldAlert, UserCheck, UserX } from 'lucide-react'
import { toast } from 'react-toastify'
import { AdminMobileListRow } from './AdminMobilePrimitives.jsx'
import { adminApi } from '../../services/adminApi.js'

function PasswordField({ label, value, onChange, show, onToggleShow, disabled, placeholder = '' }) {
  return (
    <label className="admin-field">
      <span>{label}</span>
      <div className="organiser-pw-input-wrap">
        <input
          type={show ? 'text' : 'password'}
          required
          minLength={12}
          maxLength={64}
          disabled={disabled}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          autoComplete="new-password"
        />
        <button
          type="button"
          className="organiser-pw-toggle"
          onClick={onToggleShow}
          aria-label={show ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
          aria-pressed={show}
        >
          {show ? <EyeOff size={15} /> : <Eye size={15} />}
        </button>
      </div>
    </label>
  )
}

export function OrganiserAccessSection() {
  const [communities, setCommunities] = useState([])
  const [accounts, setAccounts] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [communityId, setCommunityId] = useState('')
  const [username, setUsername] = useState('')
  const [createMode, setCreateMode] = useState('generate') // 'generate' | 'custom'
  const [createPassword, setCreatePassword] = useState('')
  const [createConfirm, setCreateConfirm] = useState('')
  const [showCreatePw, setShowCreatePw] = useState(false)
  const [creating, setCreating] = useState(false)

  const [resetTarget, setResetTarget] = useState(null)
  const [resetMode, setResetMode] = useState('generate') // 'generate' | 'custom'
  const [resetPassword, setResetPassword] = useState('')
  const [resetConfirm, setResetConfirm] = useState('')
  const [showResetPw, setShowResetPw] = useState(false)
  const [busyId, setBusyId] = useState(null)
  const [mobileMenuId, setMobileMenuId] = useState(null)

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

  async function handleCreate(e) {
    e.preventDefault()
    if (!communityId || !username.trim()) return

    if (createMode === 'custom') {
      if (createPassword.length < 12 || createPassword.length > 64) {
        setError('Password must be between 12 and 64 characters.')
        return
      }
      if (createPassword !== createConfirm) {
        setError('Password and confirm password do not match.')
        return
      }
    }

    setCreating(true)
    setError('')
    try {
      const payload = createMode === 'custom'
        ? { community_id: communityId, username: username.trim(), password: createPassword }
        : { community_id: communityId, username: username.trim() }

      const res = await adminApi.createOrganiser(payload)
      const data = res?.data || res
      if (data.generated_password) {
        setOneTimeCredential({
          username: data.account.username,
          password: data.generated_password,
          action: 'created',
        })
        setCopied(false)
      } else {
        setOneTimeCredential(null)
      }
      setUsername('')
      setCreatePassword('')
      setCreateConfirm('')
      toast.success(`Created organiser account "${data.account.username}".`)
      await loadData()
    } catch (err) {
      setError(err.message || 'Could not create organiser account.')
    } finally {
      setCreating(false)
    }
  }

  function openResetPanel(acc) {
    setResetTarget(acc)
    setResetMode('generate')
    setResetPassword('')
    setResetConfirm('')
    setShowResetPw(false)
    setError('')
  }

  async function handleConfirmReset(e) {
    e.preventDefault()
    if (!resetTarget) return

    if (resetMode === 'custom') {
      if (resetPassword.length < 12 || resetPassword.length > 64) {
        setError('Password must be between 12 and 64 characters.')
        return
      }
      if (resetPassword !== resetConfirm) {
        setError('Password and confirm password do not match.')
        return
      }
    }

    setBusyId(resetTarget.id)
    setError('')
    try {
      const payload = resetMode === 'custom' ? { password: resetPassword } : undefined
      const res = await adminApi.resetOrganiserPassword(resetTarget.id, payload)
      const data = res?.data || res
      if (data.generated_password) {
        setOneTimeCredential({
          username: data.account.username,
          password: data.generated_password,
          action: 'reset',
        })
        setCopied(false)
      } else {
        setOneTimeCredential(null)
      }
      setResetTarget(null)
      setResetPassword('')
      setResetConfirm('')
      toast.success(`Password reset for "${data.account.username}". Existing sessions ended.`)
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
            Create community organiser accounts. Generated passwords are shown once; custom passwords are never displayed again.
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

      <form className="organiser-create-panel" onSubmit={handleCreate}>
        <div className="organiser-create-form" style={{ gridTemplateColumns: '1fr 1fr' }}>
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
              placeholder="e.g. reacthyderabad"
            />
          </label>
        </div>

        <div className="organiser-password-block">
          <span className="organiser-field-label">Password</span>
          <div className="organiser-mode-row">
            <div className="organiser-segmented" role="radiogroup" aria-label="Password">
              <button
                type="button"
                role="radio"
                aria-checked={createMode === 'generate'}
                className={`organiser-segmented-btn${createMode === 'generate' ? ' is-active' : ''}`}
                onClick={() => setCreateMode('generate')}
              >
                Generate
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={createMode === 'custom'}
                className={`organiser-segmented-btn${createMode === 'custom' ? ' is-active' : ''}`}
                onClick={() => setCreateMode('custom')}
              >
                Set my own
              </button>
            </div>
            {createMode === 'custom' && (
              <span className="admin-muted" style={{ fontSize: 12 }}>
                12–64 characters; spaces and passphrases allowed; cannot include username or community name.
              </span>
            )}
          </div>

          {createMode === 'custom' && (
            <div className="organiser-pw-grid">
              <PasswordField
                label="Password"
                value={createPassword}
                onChange={(e) => setCreatePassword(e.target.value)}
                show={showCreatePw}
                onToggleShow={() => setShowCreatePw((s) => !s)}
                disabled={creating}
                placeholder="At least 12 characters"
              />
              <PasswordField
                label="Confirm password"
                value={createConfirm}
                onChange={(e) => setCreateConfirm(e.target.value)}
                show={showCreatePw}
                onToggleShow={() => setShowCreatePw((s) => !s)}
                disabled={creating}
                placeholder="Re-enter password"
              />
            </div>
          )}
        </div>

        <div className="organiser-create-actions">
          <button
            type="submit"
            className="admin-primary-button"
            disabled={creating || !communityId || username.trim().length < 3}
          >
            {creating ? <LoaderCircle className="spin" size={14} /> : <KeyRound size={14} />}
            {creating ? 'Creating…' : 'Create account'}
          </button>
        </div>
      </form>

      {loading ? (
        <p className="admin-muted">Loading organiser accounts…</p>
      ) : accounts.length === 0 ? (
        <p className="admin-muted">No organiser accounts created yet.</p>
      ) : (
        <div className="organiser-account-list venue-desktop-only">
          {accounts.map((acc) => {
            const isBusy = busyId === acc.id
            const isResettingThis = resetTarget?.id === acc.id
            return (
              <article key={acc.id} className="organiser-account-row-wrap">
                <div className="organiser-account-row">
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
                      onClick={() => (isResettingThis ? setResetTarget(null) : openResetPanel(acc))}
                    >
                      <RefreshCw size={13} /> {isResettingThis ? 'Cancel reset' : 'Reset password'}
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
                </div>

                {isResettingThis && (
                  <form className="organiser-reset-panel" onSubmit={handleConfirmReset}>
                    <div className="organiser-mode-row">
                      <div className="organiser-segmented" role="radiogroup" aria-label={`Reset password mode for ${acc.username}`}>
                        <button
                          type="button"
                          role="radio"
                          aria-checked={resetMode === 'generate'}
                          className={`organiser-segmented-btn${resetMode === 'generate' ? ' is-active' : ''}`}
                          onClick={() => setResetMode('generate')}
                        >
                          Generate
                        </button>
                        <button
                          type="button"
                          role="radio"
                          aria-checked={resetMode === 'custom'}
                          className={`organiser-segmented-btn${resetMode === 'custom' ? ' is-active' : ''}`}
                          onClick={() => setResetMode('custom')}
                        >
                          Set my own
                        </button>
                      </div>
                      <span className="admin-muted" style={{ fontSize: 12 }}>
                        All active sessions for {acc.username} will end immediately.
                      </span>
                    </div>

                    {resetMode === 'custom' && (
                      <div className="organiser-pw-grid">
                        <PasswordField
                          label="New password"
                          value={resetPassword}
                          onChange={(e) => setResetPassword(e.target.value)}
                          show={showResetPw}
                          onToggleShow={() => setShowResetPw((s) => !s)}
                          disabled={isBusy}
                          placeholder="At least 12 characters"
                        />
                        <PasswordField
                          label="Confirm new password"
                          value={resetConfirm}
                          onChange={(e) => setResetConfirm(e.target.value)}
                          show={showResetPw}
                          onToggleShow={() => setShowResetPw((s) => !s)}
                          disabled={isBusy}
                          placeholder="Re-enter new password"
                        />
                      </div>
                    )}

                    <div className="organiser-reset-actions">
                      <button type="button" className="admin-secondary-button" disabled={isBusy} onClick={() => setResetTarget(null)}>
                        Cancel
                      </button>
                      <button type="submit" className="admin-primary-button" disabled={isBusy}>
                        {isBusy && <LoaderCircle className="spin" size={14} />}
                        {isBusy ? 'Resetting…' : 'Confirm reset'}
                      </button>
                    </div>
                  </form>
                )}
              </article>
            )
          })}
        </div>
      )}

      {!loading && accounts.length > 0 && (
        <div className="admin-mobile-list admin-mobile-only">
          {accounts.map((acc) => {
            const isBusy = busyId === acc.id
            const isResettingThis = resetTarget?.id === acc.id
            return (
              <AdminMobileListRow
                key={acc.id}
                title={acc.username}
                subtitle={`${acc.community_name} · ${acc.is_active ? 'Active' : 'Disabled'}`}
                actionLabel={`Actions for ${acc.username}`}
                menuOpen={mobileMenuId === acc.id}
                onToggleMenu={() => setMobileMenuId(mobileMenuId === acc.id ? null : acc.id)}
                menuItems={[
                  {
                    label: isResettingThis ? 'Cancel reset' : 'Reset password',
                    icon: <RefreshCw size={14} />,
                    disabled: isBusy,
                    onClick: () => {
                      setMobileMenuId(null)
                      if (isResettingThis) setResetTarget(null)
                      else openResetPanel(acc)
                    },
                  },
                  {
                    label: acc.is_active ? 'Disable' : 'Enable',
                    icon: acc.is_active ? <UserX size={14} /> : <UserCheck size={14} />,
                    danger: acc.is_active,
                    disabled: isBusy,
                    onClick: () => {
                      setMobileMenuId(null)
                      handleToggleStatus(acc)
                    },
                  },
                ]}
              >
                {isResettingThis && (
                  <form className="organiser-reset-panel" onSubmit={handleResetSubmit}>
                    <div className="organiser-mode-row">
                      <div className="organiser-segmented" role="radiogroup" aria-label="Reset password mode">
                        <button
                          type="button"
                          role="radio"
                          aria-checked={resetMode === 'generate'}
                          className={`organiser-segmented-btn${resetMode === 'generate' ? ' is-active' : ''}`}
                          onClick={() => setResetMode('generate')}
                        >
                          Generate
                        </button>
                        <button
                          type="button"
                          role="radio"
                          aria-checked={resetMode === 'custom'}
                          className={`organiser-segmented-btn${resetMode === 'custom' ? ' is-active' : ''}`}
                          onClick={() => setResetMode('custom')}
                        >
                          Set my own
                        </button>
                      </div>
                    </div>
                    {resetMode === 'custom' && (
                      <PasswordField
                        label="New password (12–64 chars)"
                        value={resetPassword}
                        onChange={(e) => setResetPassword(e.target.value)}
                        show={showResetPw}
                        onToggleShow={() => setShowResetPw((s) => !s)}
                        disabled={isBusy}
                        placeholder="At least 12 characters"
                      />
                    )}
                    <div className="organiser-reset-actions">
                      <button
                        type="submit"
                        className="admin-primary-button"
                        disabled={isBusy}
                      >
                        {isBusy ? 'Updating…' : 'Confirm reset'}
                      </button>
                      <button
                        type="button"
                        className="admin-secondary-button"
                        disabled={isBusy}
                        onClick={() => setResetTarget(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                )}
              </AdminMobileListRow>
            )
          })}
        </div>
      )}
    </section>
  )
}
