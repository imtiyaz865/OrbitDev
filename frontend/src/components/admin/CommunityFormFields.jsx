import { useRef, useState } from 'react'
import { LoaderCircle, Trash2, Upload } from 'lucide-react'
import { CommunityAvatar } from '../CommunityAvatar.jsx'
import { adminApi } from '../../services/adminApi.js'
import { compressLogoToWebp, slugifyCommunityName } from '../../utils/communityLogo.js'

export function CommunityFormFields({
  values,
  onChange,
  disabled = false,
  autoFocusName = false,
  compact = false,
  hideSlugHint = false,
}) {
  const fileInputRef = useRef(null)
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState('')

  async function handleLogoFile(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setUploadError('')
    setUploading(true)
    try {
      const compressed = await compressLogoToWebp(file, { maxDimension: 400 })
      const uploaded = await adminApi.uploadCommunityLogo({
        dataUrl: compressed.dataUrl,
        nameHint: values.name || file.name,
      })
      onChange({ ...values, logo_url: uploaded.logo_url })
    } catch (err) {
      setUploadError(err.message || 'Could not upload logo.')
    } finally {
      setUploading(false)
    }
  }

  const previewSlug = slugifyCommunityName(values.name || '')

  return (
    <div className={`community-form-fields${compact ? ' is-compact' : ''}`}>
      <div className="community-form-grid">
        <label className="admin-field">
          <span className="admin-field-label">Name <span className="required-mark">*</span></span>
          <input
            autoFocus={autoFocusName}
            type="text"
            maxLength={160}
            required
            disabled={disabled}
            value={values.name}
            onChange={(event) => onChange({ ...values, name: event.target.value })}
            placeholder="e.g. React Hyderabad"
          />
          {!hideSlugHint && values.name?.trim() && (
            <small className="community-slug-hint">Public slug: /communities/{previewSlug}</small>
          )}
        </label>

        <label className="admin-field">
          Website / social link
          <input
            type="url"
            maxLength={2048}
            disabled={disabled}
            value={values.website}
            onChange={(event) => onChange({ ...values, website: event.target.value })}
            placeholder="https://linkedin.com/company/... or website"
          />
        </label>

        <label className="admin-field">
          Type
          <select
            disabled={disabled}
            value={values.audience_type || ''}
            onChange={(event) => onChange({ ...values, audience_type: event.target.value || null })}
          >
            <option value="">Not set</option>
            <option value="student">Student community</option>
            <option value="professional">Working professionals</option>
          </select>
        </label>
      </div>

      <div className="community-logo-row">
        <CommunityAvatar name={values.name || 'Community'} logoUrl={values.logo_url} size={52} />
        <div className="community-logo-controls">
          <label className="admin-field">
            Logo URL (or upload image below)
            <input
              type="url"
              maxLength={2048}
              disabled={disabled || uploading}
              value={values.logo_url}
              onChange={(event) => {
                setUploadError('')
                onChange({ ...values, logo_url: event.target.value })
              }}
              placeholder="https://… (optional, initials used if empty)"
            />
          </label>
          <div className="community-logo-actions">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={handleLogoFile}
              disabled={disabled || uploading}
            />
            <button
              type="button"
              className="admin-secondary-button community-upload-button"
              disabled={disabled || uploading}
              onClick={() => fileInputRef.current?.click()}
            >
              {uploading ? <LoaderCircle className="spin" size={14} /> : <Upload size={14} />}
              {uploading ? 'Compressing & uploading…' : 'Upload logo (WebP ≤ 400px)'}
            </button>
            {values.logo_url && (
              <button
                type="button"
                className="editor-remove-button"
                disabled={disabled || uploading}
                onClick={() => onChange({ ...values, logo_url: '' })}
              >
                <Trash2 size={13} /> Clear logo
              </button>
            )}
          </div>
          {uploadError && <p className="community-field-error" role="alert">{uploadError}</p>}
        </div>
      </div>
    </div>
  )
}
