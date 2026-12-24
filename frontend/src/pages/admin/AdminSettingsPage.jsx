import { useCallback, useEffect, useState } from 'react'
import { Download, LoaderCircle, Mail, Moon, RefreshCw, Sun } from 'lucide-react'
import { useTheme } from '../../hooks/ThemeContext.jsx'
import { OrganiserAccessSection } from '../../components/admin/OrganiserAccessSection.jsx'
import { adminApi } from '../../services/adminApi.js'

export function AdminSettingsPage() {
  const { theme, setTheme } = useTheme()
  const [integrations, setIntegrations] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState('')
  const [snapshotUpdatedAt, setSnapshotUpdatedAt] = useState('')

  const loadSettings = useCallback(() => {
    setError('')
    return adminApi.getIntegrationSettings()
      .then((result) => setIntegrations(result))
      .catch((err) => setError(err.message))
  }, [])

  useEffect(() => {
    let active = true
    adminApi.getIntegrationSettings()
      .then((result) => { if (active) setIntegrations(result) })
      .catch((err) => { if (active) setError(err.message) })
    async function rebuildPublicData() {
    setBusy('snapshot')
    setError('')
    setNotice('')
    try {
      const meta = await adminApi.rebuildSnapshot()
      if (meta?.updated_at) setSnapshotUpdatedAt(meta.updated_at)
      setNotice(`Public snapshot rebuilt (${meta?.counts?.events ?? 0} events, ${meta?.counts?.communities ?? 0} communities).`)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy('')
    }
  }

  return () => { active = false }
  }, [])

  async function exportEvents() {
    setBusy('export')
    setError('')
    setNotice('')
    try {
      const { blob, filename } = await adminApi.exportEvents()
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = filename
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      setNotice('Workbook downloaded.')
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy('')
    }
  }

  async function sendReport() {
    setBusy('email')
    setError('')
    setNotice('')
    try {
      const result = await adminApi.emailEventReport()
      setNotice(`Report emailed successfully · ${result.counts.total} events included.`)
      const refreshed = await adminApi.getIntegrationSettings()
      setIntegrations(refreshed)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy('')
    }
  }

  async function rebuildPublicData() {
    setBusy('snapshot')
    setError('')
    setNotice('')
    try {
      const meta = await adminApi.rebuildSnapshot()
      if (meta?.updated_at) setSnapshotUpdatedAt(meta.updated_at)
      setNotice(`Public snapshot rebuilt (${meta?.counts?.events ?? 0} events, ${meta?.counts?.communities ?? 0} communities).`)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="admin-page admin-settings-page">
      <div className="admin-page-heading">
        <div><h1>Settings</h1></div>
        <section className="settings-section settings-report-section" aria-labelledby="snapshot-heading">
        <div>
          <h2 id="snapshot-heading">Public CDN snapshot</h2>
          <p>{snapshotUpdatedAt ? `Last rebuilt: ${new Date(snapshotUpdatedAt).toLocaleString()}` : 'Rebuild public events, communities, and collaborations JSON.'}</p>
        </div>
        <button className="admin-secondary-button" type="button" onClick={rebuildPublicData} disabled={Boolean(busy)}>
          {busy === 'snapshot' ? <LoaderCircle className="spin" size={15} /> : <RefreshCw size={15} />}
          {busy === 'snapshot' ? 'Rebuilding…' : 'Rebuild public data'}
        </button>
      </section>
    </div>
      <section className="settings-section" aria-labelledby="appearance-heading">
        <div><h2 id="appearance-heading">Appearance</h2><p>Saved on this device.</p></div>
        <div className="theme-options" role="group" aria-label="Color theme">
          <button className={theme === 'light' ? 'is-selected' : ''} onClick={() => setTheme('light')} aria-pressed={theme === 'light'}><Sun size={16} />Light</button>
          <button className={theme === 'dark' ? 'is-selected' : ''} onClick={() => setTheme('dark')} aria-pressed={theme === 'dark'}><Moon size={16} />Dark</button>
          <section className="settings-section settings-report-section" aria-labelledby="snapshot-heading">
        <div>
          <h2 id="snapshot-heading">Public CDN snapshot</h2>
          <p>{snapshotUpdatedAt ? `Last rebuilt: ${new Date(snapshotUpdatedAt).toLocaleString()}` : 'Rebuild public events, communities, and collaborations JSON.'}</p>
        </div>
        <button className="admin-secondary-button" type="button" onClick={rebuildPublicData} disabled={Boolean(busy)}>
          {busy === 'snapshot' ? <LoaderCircle className="spin" size={15} /> : <RefreshCw size={15} />}
          {busy === 'snapshot' ? 'Rebuilding…' : 'Rebuild public data'}
        </button>
      </section>
    </div>
      </section>
      {error && (
        <div className="admin-alert" role="alert">
          <span>{error}</span>
          <button type="button" className="admin-inline-retry" onClick={loadSettings}>Try again</button>
          <section className="settings-section settings-report-section" aria-labelledby="snapshot-heading">
        <div>
          <h2 id="snapshot-heading">Public CDN snapshot</h2>
          <p>{snapshotUpdatedAt ? `Last rebuilt: ${new Date(snapshotUpdatedAt).toLocaleString()}` : 'Rebuild public events, communities, and collaborations JSON.'}</p>
        </div>
        <button className="admin-secondary-button" type="button" onClick={rebuildPublicData} disabled={Boolean(busy)}>
          {busy === 'snapshot' ? <LoaderCircle className="spin" size={15} /> : <RefreshCw size={15} />}
          {busy === 'snapshot' ? 'Rebuilding…' : 'Rebuild public data'}
        </button>
      </section>
    </div>
      )}
      {notice && <div className="admin-success-message" role="status">{notice}</div>}
      <section className="settings-section settings-report-section" aria-labelledby="data-heading">
        <div><h2 id="data-heading">Event data</h2><p>Export the complete event archive, including drafts and recently deleted records.</p></div>
        <button className="admin-primary-button" type="button" onClick={exportEvents} disabled={Boolean(busy)}>
          {busy === 'export' ? <LoaderCircle className="spin" size={15} /> : <Download size={15} />}
          {busy === 'export' ? 'Preparing workbook…' : 'Export Data'}
        </button>
      </section>
      <section className="settings-section settings-report-section" aria-labelledby="report-heading">
        <div>
          <h2 id="report-heading">Monthly email report</h2>
          {integrations ? <>
            <p>{integrations.email_configured ? `Sending to ${integrations.report_recipient}` : 'SMTP email is not configured on the backend.'}</p>
            <p>{integrations.latest_report
              ? `Latest: ${integrations.latest_report.report_period} · ${integrations.latest_report.status}${integrations.latest_report.attempt_count ? ` · ${integrations.latest_report.attempt_count} attempt(s)` : ''}`
              : `Next scheduled report: ${integrations.next_report_period || 'Awaiting database migration'}`}</p>
          </> : <p>Checking report configuration…</p>}
          <section className="settings-section settings-report-section" aria-labelledby="snapshot-heading">
        <div>
          <h2 id="snapshot-heading">Public CDN snapshot</h2>
          <p>{snapshotUpdatedAt ? `Last rebuilt: ${new Date(snapshotUpdatedAt).toLocaleString()}` : 'Rebuild public events, communities, and collaborations JSON.'}</p>
        </div>
        <button className="admin-secondary-button" type="button" onClick={rebuildPublicData} disabled={Boolean(busy)}>
          {busy === 'snapshot' ? <LoaderCircle className="spin" size={15} /> : <RefreshCw size={15} />}
          {busy === 'snapshot' ? 'Rebuilding…' : 'Rebuild public data'}
        </button>
      </section>
    </div>
        <button className="admin-secondary-button" type="button" onClick={sendReport} disabled={Boolean(busy) || !integrations?.email_configured}>
          {busy === 'email' ? <LoaderCircle className="spin" size={15} /> : <Mail size={15} />}
          {busy === 'email' ? 'Sending report…' : 'Email report now'}
        </button>
      </section>
      <section className="settings-section settings-report-section" aria-labelledby="gemini-heading">
        <div>
          <h2 id="gemini-heading">Event research</h2>
          <p>{integrations?.gemini_configured
            ? `${integrations.gemini_model}${integrations.search_grounding_enabled ? ' · Google Search grounding enabled' : ' · Search grounding disabled'}`
            : 'Gemini is not configured; URL imports use public page metadata only.'}</p>
          <section className="settings-section settings-report-section" aria-labelledby="snapshot-heading">
        <div>
          <h2 id="snapshot-heading">Public CDN snapshot</h2>
          <p>{snapshotUpdatedAt ? `Last rebuilt: ${new Date(snapshotUpdatedAt).toLocaleString()}` : 'Rebuild public events, communities, and collaborations JSON.'}</p>
        </div>
        <button className="admin-secondary-button" type="button" onClick={rebuildPublicData} disabled={Boolean(busy)}>
          {busy === 'snapshot' ? <LoaderCircle className="spin" size={15} /> : <RefreshCw size={15} />}
          {busy === 'snapshot' ? 'Rebuilding…' : 'Rebuild public data'}
        </button>
      </section>
    </div>
        <span className={`integration-status${integrations?.gemini_configured ? ' is-ready' : ''}`}>{integrations?.gemini_configured ? 'Configured' : 'Not configured'}</span>
      </section>
      <section className="settings-section settings-report-section" aria-labelledby="firecrawl-heading">
        <div>
          <h2 id="firecrawl-heading">Firecrawl extraction &amp; auto-refresh</h2>
          <p>{integrations?.firecrawl_configured
            ? `Primary URL extractor active${integrations.firecrawl_usage_today ? ` · Today: ${integrations.firecrawl_usage_today.calls_count} call(s) (${integrations.firecrawl_usage_today.success_count} ok, ${integrations.firecrawl_usage_today.failure_count} failed)` : ' · No calls logged today'}`
            : 'FIRECRAWL_API_KEY is not set; URL imports fall back to HTML + Gemini extraction.'}</p>
          <section className="settings-section settings-report-section" aria-labelledby="snapshot-heading">
        <div>
          <h2 id="snapshot-heading">Public CDN snapshot</h2>
          <p>{snapshotUpdatedAt ? `Last rebuilt: ${new Date(snapshotUpdatedAt).toLocaleString()}` : 'Rebuild public events, communities, and collaborations JSON.'}</p>
        </div>
        <button className="admin-secondary-button" type="button" onClick={rebuildPublicData} disabled={Boolean(busy)}>
          {busy === 'snapshot' ? <LoaderCircle className="spin" size={15} /> : <RefreshCw size={15} />}
          {busy === 'snapshot' ? 'Rebuilding…' : 'Rebuild public data'}
        </button>
      </section>
    </div>
        <span className={`integration-status${integrations?.firecrawl_configured ? ' is-ready' : ''}`}>{integrations?.firecrawl_configured ? 'Configured' : 'Fallback only'}</span>
      </section>
      <section className="settings-section settings-report-section" aria-labelledby="snapshot-heading">
        <div>
          <h2 id="snapshot-heading">Public CDN snapshot</h2>
          <p>{snapshotUpdatedAt ? `Last rebuilt: ${new Date(snapshotUpdatedAt).toLocaleString()}` : 'Rebuild public events, communities, and collaborations JSON.'}</p>
        </div>
        <button className="admin-secondary-button" type="button" onClick={rebuildPublicData} disabled={Boolean(busy)}>
          {busy === 'snapshot' ? <LoaderCircle className="spin" size={15} /> : <RefreshCw size={15} />}
          {busy === 'snapshot' ? 'Rebuilding…' : 'Rebuild public data'}
        </button>
      </section>
      <OrganiserAccessSection />
    </div>
  )
}
