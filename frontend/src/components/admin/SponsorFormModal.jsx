import { useEffect, useRef, useState } from 'react'
import { ImagePlus, LoaderCircle, Trash2, X } from 'lucide-react'
import { toast } from 'react-toastify'
import { adminApi } from '../../services/adminApi.js'

const ALLOWED_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp'])
const MAX_UPLOAD_INPUT_BYTES = 2 * 1024 * 1024

function isHttpUrl(value) {
  try {
    const parsed = new URL(value)
    return ['http:', 'https:'].includes(parsed.protocol) && !parsed.username && !parsed.password
  } catch {
    return false
  }
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(new Error('Could not read the selected file.'))
    reader.readAsDataURL(file)
  })
}

export function SponsorFormModal({ open, sponsor = null, onClose, onSaved }) {
  const isEdit = Boolean(sponsor?.id)
  const fileInputRef = useRef(null)
  const [name, setName] = useState('')
  const [website, setWebsite] = useState('')
  const [industry, setIndustry] = useState('')
  const [logoPath, setLogoPath] = useState('')
  const [uploadingLogo, setUploadingLogo] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open) return
    setName(sponsor?.name || '')
    setWebsite(sponsor?.website || '')
    setIndustry(sponsor?.industry || '')
    setLogoPath(sponsor?.logo_path || '')
    setUploadingLogo(false)
    setSaving(false)
    setError('')
  }, [open, sponsor])

  useEffect(() => {
    if (!open) return undefined
    const onKey = (e) => {
      if (e.key === 'Escape' && !saving && !uploadingLogo) onClose?.()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, saving, uploadingLogo, onClose])

  if (!open) return null

  async function handleFileChange(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!ALLOWED_MIME_TYPES.has(file.type)) {
      setError('Logo must be a PNG, JPEG, or WebP image (SVG is not allowed).')
      return
    }
    if (file.size > MAX_UPLOAD_INPUT_BYTES) {
      setError('Selected file is too large (max 2 MB before resizing).')
      return
    }
    setError('')
    setUploadingLogo(true)
    try {
      const dataUrl = await fileToDataUrl(file)
      const res = await adminApi.uploadSponsorLogo({
        dataUrl,
        nameHint: name.trim() || file.name.replace(/\.[^.]+$/, ''),
      })
      const nextUrl = res?.logo_path || res?.data?.logo_path || ''
      if (!nextUrl) {
        throw new Error('Logo upload succeeded but no URL was returned.')
      }
      setLogoPath(nextUrl)
      toast.success('Logo uploaded and resized to 256×256.')
    } catch (err) {
      setError(err.message || 'Could not upload logo.')
    } finally {
      setUploadingLogo(false)
    }
  }

  async function handleSubmit(e) {
    e.preventDefault()
    if (!name.trim()) {
      setError('Sponsor name is required.')
      return
    }
    const trimmedWebsite = website.trim()
    if (trimmedWebsite && !isHttpUrl(trimmedWebsite)) {
      setError('Website must start with http:// or https://.')
      return
    }

    setError('')
    setSaving(true)
    try {
      const payload = {
        name: name.trim(),
        website: trimmedWebsite || null,
        industry: industry.trim() || null,
        logo_path: logoPath.trim() || null,
      }
      const res = isEdit
        ? await adminApi.updateSponsor(sponsor.id, payload)
        : await adminApi.createSponsor(payload)
      const saved = res?.data || res
      toast.success(isEdit ? `Updated "${saved.name}".` : `Added sponsor "${saved.name}".`)
      onSaved?.(saved)
      onClose?.()
    } catch (err) {
      setError(err.message || 'Could not save sponsor.')
    } finally {
      setSaving(false)
    }
  }

  const busy = saving || uploadingLogo

  return (
    <div
      className="event-preview-overlay"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose?.()
      }}
    >
      <section className="event-preview-modal venue-modal" role="dialog" aria-modal="true" aria-labelledby="sponsor-modal-title">
        <header className="venue-modal-header">
          <div className="venue-modal-header-copy">
            <span className="admin-eyebrow">SPONSOR</span>
            <h2 id="sponsor-modal-title" className="venue-modal-title">
              {isEdit ? 'Edit sponsor' : 'Add sponsor'}
            </h2>
          </div>
          <button
            type="button"
            className="venue-modal-close"
            onClick={onClose}
            disabled={busy}
            aria-label="Close modal"
          >
            <X size={16} />
          </button>
        </header>

        <form className="venue-modal-form" onSubmit={handleSubmit}>
          <div className="venue-modal-body">
            {error && <div className="admin-alert" role="alert">{error}</div>}
            <label className="admin-field">
              <span>Sponsor name <span className="required-mark">*</span></span>
              <input
                autoFocus
                type="text"
                required
                disabled={busy}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Postman"
              />
            </label>
            <div className="venue-modal-grid">
              <label className="admin-field">
                <span>Industry</span>
                <input
                  type="text"
                  disabled={busy}
                  value={industry}
                  onChange={(e) => setIndustry(e.target.value)}
                  placeholder="e.g. Developer Tools"
                />
              </label>
              <label className="admin-field">
                <span>Website</span>
                <input
                  type="url"
                  disabled={busy}
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                  placeholder="https://example.com"
                />
              </label>
            </div>
            <div className="admin-field">
              <span>Logo <span className="admin-field-optional">(PNG, JPEG, WebP · resized to 256×256 · max 200 KB)</span></span>
              <div className="sponsor-logo-upload-row">
                {logoPath ? (
                  <img
                    src={logoPath}
                    alt={`${name || 'Sponsor'} logo`}
                    className="sponsor-logo-preview"
                    loading="lazy"
                  />
                ) : (
                  <div className="sponsor-logo-placeholder" aria-hidden="true">No logo</div>
                )}
                <div className="sponsor-logo-actions">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    hidden
                    onChange={handleFileChange}
                  />
                  <button
                    type="button"
                    className="admin-secondary-button"
                    disabled={busy}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    {uploadingLogo ? <LoaderCircle className="spin" size={14} /> : <ImagePlus size={14} />}
                    {uploadingLogo ? 'Uploading…' : logoPath ? 'Replace logo' : 'Upload logo'}
                  </button>
                  {logoPath && (
                    <button
                      type="button"
                      className="admin-secondary-button"
                      disabled={busy}
                      onClick={() => setLogoPath('')}
                    >
                      <Trash2 size={14} /> Remove
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
          <footer className="venue-modal-footer">
            <button type="button" className="admin-secondary-button" onClick={onClose} disabled={busy}>
              Cancel
            </button>
            <button type="submit" className="admin-primary-button" disabled={busy || !name.trim()}>
              {saving && <LoaderCircle className="spin" size={15} />}
              {saving ? 'Saving…' : 'Save sponsor'}
            </button>
          </footer>
        </form>
      </section>
    </div>
  )
}
