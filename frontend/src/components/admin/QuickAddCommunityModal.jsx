import { useEffect, useState } from 'react'
import { LoaderCircle, X } from 'lucide-react'
import { toast } from 'react-toastify'
import { adminApi } from '../../services/adminApi.js'
import { validateHttpUrl } from '../../utils/communityLogo.js'
import { CommunityFormFields } from './CommunityFormFields.jsx'

export function QuickAddCommunityModal({ open, initialName = '', onClose, onCreated }) {
  const [values, setValues] = useState({ name: initialName, website: '', logo_url: '' })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open) return
    setValues({ name: initialName || '', website: '', logo_url: '' })
    setError('')
    setSaving(false)
  }, [open, initialName])

  useEffect(() => {
    if (!open) return undefined
    const onKeyDown = (event) => {
      if (event.key === 'Escape' && !saving) onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, saving, onClose])

  if (!open) return null

  async function handleSubmit(event) {
    event.preventDefault()
    event.stopPropagation()
    setError('')
    const trimmedName = values.name.trim()
    if (!trimmedName) {
      setError('Community name is required.')
      return
    }
    const websiteCheck = validateHttpUrl(values.website)
    if (!websiteCheck.valid) {
      setError(`Website / social link: ${websiteCheck.error}`)
      return
    }
    const logoCheck = validateHttpUrl(values.logo_url)
    if (!logoCheck.valid) {
      setError(`Logo URL: ${logoCheck.error}`)
      return
    }

    setSaving(true)
    try {
      const created = await adminApi.createCommunity({
        name: trimmedName,
        website: websiteCheck.url,
        logo_url: logoCheck.url,
      })
      toast.success(`Added community "${created.name}".`)
      onCreated?.(created)
      onClose?.()
    } catch (err) {
      setError(err.message || 'Could not create community.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      className="event-preview-overlay"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose()
      }}
    >
      <section className="event-preview-modal community-modal" role="dialog" aria-modal="true" aria-labelledby="quick-add-community-title">
        <div className="event-preview-top">
          <span className="admin-eyebrow">COMMUNITY</span>
          <button type="button" onClick={onClose} disabled={saving} aria-label="Close modal">
            <X size={16} />
          </button>
        </div>
        <h2 id="quick-add-community-title" className="community-modal-title">Add community</h2>
        <p className="community-modal-copy">
          Add a community once to link it across events and list it on the public Communities directory.
        </p>
        {error && <div className="admin-alert" role="alert">{error}</div>}
        <form onSubmit={handleSubmit}>
          <CommunityFormFields values={values} onChange={setValues} disabled={saving} autoFocusName />
          <div className="community-modal-actions">
            <button type="button" className="admin-secondary-button" onClick={onClose} disabled={saving}>
              Cancel
            </button>
            <button type="submit" className="admin-primary-button" disabled={saving || !values.name.trim()}>
              {saving && <LoaderCircle className="spin" size={15} />}
              {saving ? 'Saving…' : 'Save community'}
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}
