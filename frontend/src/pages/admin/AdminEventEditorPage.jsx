import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, ArrowLeft, ArrowUpRight, History, Image as ImageIcon, Plus, RefreshCw, Trash2, Upload } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { TimeField } from '../../components/TimeField.jsx'
import { CommunitySelect } from '../../components/admin/CommunitySelect.jsx'
import { VenueSelect } from '../../components/admin/VenueSelect.jsx'
import { adminApi } from '../../services/adminApi.js'
import { EventSponsorsField } from '../../components/admin/EventSponsorsField.jsx'
import { runSingleSubmission } from '../../utils/singleSubmission.js'
import { classifyEventType, eventTypeOptions } from '../../utils/eventType.js'
import { registrationStatusOptions, registrationStatusSelectValue } from '../../utils/registrationStatus.js'
import { toast } from 'react-toastify'
import { isDuplicateError, showDuplicateToast } from './duplicateToast.jsx'
import { FieldOrigin } from './FieldOrigin.jsx'
import { FieldLock } from './FieldLock.jsx'

const TYPE_SIGNAL_KEYS = new Set(['name', 'description', 'agenda_items', 'attendance_mode'])
const LOCKABLE_FIELDS = new Set([
  'venue_name', 'address', 'city', 'attendance_mode', 'online_details',
  'registration_status', 'registration_url', 'start_date', 'start_time',
  'end_date', 'end_time', 'name', 'description', 'organizer_name',
  'banner_url', 'registration_fee_type', 'registration_amount',
])
// Existing database values; the select keeps any other stored value as an extra option.
const VERIFICATION_OPTIONS = [['needs_review', 'Needs review'], ['verified', 'Verified'], ['unverified', 'Unverified']]
import { AdminImportPage } from './AdminImportPage.jsx'
import { Status } from './AdminDashboardPage.jsx'
import { isoToZonedInput, zonedDateTimeToIso } from '../../utils/weekends.js'
import { eventDateTimeInIndia, INDIA_TIME_ZONE } from '../../utils/times.js'

const listFields = {
  speakers: [
    { key: 'name', label: 'Name' },
    { key: 'role', label: 'Role' },
    { key: 'organization', label: 'Organization' },
    { key: 'image_url', label: 'Image URL' },
    { key: 'biography', label: 'Biography', multiline: true },
  ],
  sponsors: [
    { key: 'name', label: 'Name' },
    { key: 'website', label: 'Website' },
    { key: 'logo_url', label: 'Logo URL' },
  ],
  agenda_items: [
    { key: 'title', label: 'Title' },
    { key: 'start_time', label: 'Start time', type: 'time' },
    { key: 'end_time', label: 'End time', type: 'time' },
    { key: 'speaker_name', label: 'Speaker' },
    { key: 'description', label: 'Description', multiline: true },
  ],
}

const listDefaults = {
  speakers: { name: '', role: '', organization: '', image_url: '', biography: '' },
  sponsors: { name: '', website: '', logo_url: '' },
  agenda_items: { title: '', start_time: '', end_time: '', speaker_name: '', description: '' },
}

function StructuredEntries({ type, entries, onChange }) {
  const fields = listFields[type]
  const label = type === 'agenda_items' ? 'agenda item' : type.slice(0, -1)
  function applyServerImageUpdate(updatedRecord) {
    const imageFields = [
      'banner_url',
      'original_banner_url',
      'image_url_400',
      'image_url_800',
      'image_url_1200',
      'image_blur',
      'image_color',
      'image_width',
      'image_height',
      'updated_at',
    ]
    const patch = Object.fromEntries(imageFields.map((key) => [key, updatedRecord[key] ?? null]))
    setBannerFailed(false)
    setEvent((current) => (current ? { ...current, ...patch } : current))
    setSavedEvent((current) => (current ? { ...current, ...patch } : current))
  }

  function refetchBanner() {
    const candidateUrl = (event.banner_url || event.original_banner_url || '').trim()
    if (!candidateUrl) {
      setError('Enter a banner URL or original banner URL before re-fetching.')
      return
    }
    return runAction('refetch_banner', async () => {
      const updated = await adminApi.refetchEventBanner(id, candidateUrl)
      applyServerImageUpdate(updated)
      toast.success('Banner re-fetched and optimized (400w/800w/1200w WebP).')
    })
  }

  function uploadBannerFile(changeEvent) {
    const file = changeEvent.target.files?.[0]
    changeEvent.target.value = ''
    if (!file) return
    if (file.size > 5 * 1024 * 1024) {
      setError('Banner image must be 5 MB or smaller.')
      return
    }
    return runAction('upload_banner', async () => {
      const updated = await adminApi.uploadEventBanner(id, file)
      applyServerImageUpdate(updated)
      toast.success('Banner uploaded and optimized (400w/800w/1200w WebP).')
    })
  }

  return (
    <details className="editor-disclosure editor-list-disclosure">
      <summary>{type === 'agenda_items' ? 'Agenda' : `${type[0].toUpperCase()}${type.slice(1)}`}<span>{entries.length || 'Optional'}</span></summary>
      <div className="editor-disclosure-content">
        {entries.map((entry, index) => (
          <article className="editor-list-entry" key={entry.id || `${type}-${index}`}>
            <div className="editor-list-entry-heading"><strong>{fields[0].label} {index + 1}</strong><button className="editor-remove-button" type="button" onClick={() => onChange(entries.filter((_item, current) => current !== index))} aria-label={`Remove ${label} ${index + 1}`}><Trash2 size={15} />Remove</button></div>
            <div className="editor-field-grid">
              {fields.map(({ key, label: fieldLabel, type: inputType, multiline }) => (
                <label className={`admin-field${multiline ? ' field-full' : ''}`} key={key}>{fieldLabel}
                  {multiline
                    ? <textarea rows="3" value={entry[key] || ''} onChange={(event) => onChange(entries.map((item, current) => current === index ? { ...item, [key]: event.target.value } : item))} />
                    : inputType === 'time'
                      ? <TimeField value={entry[key]} onChange={(value) => onChange(entries.map((item, current) => current === index ? { ...item, [key]: value } : item))} />
                      : <input type={inputType || (key.endsWith('_url') || key === 'website' ? 'url' : 'text')} value={entry[key] || ''} onChange={(event) => onChange(entries.map((item, current) => current === index ? { ...item, [key]: event.target.value } : item))} />}
                </label>
              ))}
            </div>
          </article>
        ))}
        <button className="editor-add-button" type="button" onClick={() => onChange([...entries, { ...listDefaults[type] }])}><Plus size={15} />Add {label}</button>
      </div>
    </details>
  )
}

function normalizeEventTimezone(event) {
  const start = eventDateTimeInIndia(event, 'start')
  const end = eventDateTimeInIndia(event, 'end')
  return {
    ...event,
    start_date: start?.date || event.start_date || '',
    start_time: start?.time || event.start_time || '',
    end_date: end?.date || event.end_date || '',
    end_time: end?.time || event.end_time || '',
    timezone: INDIA_TIME_ZONE,
  }
}

// Bookkeeping fields the form rewrites on every keystroke; they do not count as user edits.
const untrackedKeys = new Set(['missing_fields', 'field_provenance', 'extraction_metadata', 'updated_at', 'last_checked_at', 'last_changed_at', 'refresh_fail_count'])

function formatSyncTimestamp(value) {
  if (!value) return 'Never'
  try {
    return new Date(value).toLocaleString()
  } catch {
    return value
  }
}

function editableSnapshot(event) {
  if (!event) return ''
  return JSON.stringify(Object.keys(event).sort().filter((key) => !untrackedKeys.has(key)).map((key) => [key, event[key] ?? null]))
}

const leaveMessage = 'You have unsaved changes to this event. Leave without saving?'

/**
 * Warns before leaving with unsaved edits: page reloads/closes (beforeunload) and
 * in-app link clicks (sidebar, back link). The app uses <BrowserRouter>, so React
 * Router's useBlocker is unavailable; browser Back/Forward is not intercepted.
 */
function useUnsavedChangesGuard(active) {
  useEffect(() => {
    if (!active) return undefined
    function onBeforeUnload(unloadEvent) {
      unloadEvent.preventDefault()
      unloadEvent.returnValue = ''
    }
    function onClick(clickEvent) {
      if (clickEvent.defaultPrevented || clickEvent.button !== 0 || clickEvent.metaKey || clickEvent.ctrlKey || clickEvent.shiftKey || clickEvent.altKey) return
      const anchor = clickEvent.target instanceof Element ? clickEvent.target.closest('a[href]') : null
      if (!anchor || anchor.target === '_blank' || anchor.hasAttribute('download')) return
      const destination = new URL(anchor.href, window.location.href)
      if (destination.origin !== window.location.origin) return
      if (destination.pathname === window.location.pathname && destination.search === window.location.search) return
      if (!window.confirm(leaveMessage)) {
        clickEvent.preventDefault()
        clickEvent.stopPropagation()
      }
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    document.addEventListener('click', onClick, true)
    function applyServerImageUpdate(updatedRecord) {
    const imageFields = [
      'banner_url',
      'original_banner_url',
      'image_url_400',
      'image_url_800',
      'image_url_1200',
      'image_blur',
      'image_color',
      'image_width',
      'image_height',
      'updated_at',
    ]
    const patch = Object.fromEntries(imageFields.map((key) => [key, updatedRecord[key] ?? null]))
    setBannerFailed(false)
    setEvent((current) => (current ? { ...current, ...patch } : current))
    setSavedEvent((current) => (current ? { ...current, ...patch } : current))
  }

  function refetchBanner() {
    const candidateUrl = (event.banner_url || event.original_banner_url || '').trim()
    if (!candidateUrl) {
      setError('Enter a banner URL or original banner URL before re-fetching.')
      return
    }
    return runAction('refetch_banner', async () => {
      const updated = await adminApi.refetchEventBanner(id, candidateUrl)
      applyServerImageUpdate(updated)
      toast.success('Banner re-fetched and optimized (400w/800w/1200w WebP).')
    })
  }

  function uploadBannerFile(changeEvent) {
    const file = changeEvent.target.files?.[0]
    changeEvent.target.value = ''
    if (!file) return
    if (file.size > 5 * 1024 * 1024) {
      setError('Banner image must be 5 MB or smaller.')
      return
    }
    return runAction('upload_banner', async () => {
      const updated = await adminApi.uploadEventBanner(id, file)
      applyServerImageUpdate(updated)
      toast.success('Banner uploaded and optimized (400w/800w/1200w WebP).')
    })
  }

  return () => {
      window.removeEventListener('beforeunload', onBeforeUnload)
      document.removeEventListener('click', onClick, true)
    }
  }, [active])
}

export function AdminEventEditorPage() {
  const { id } = useParams()
  const [event, setEvent] = useState(null)
  const [savedEvent, setSavedEvent] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const [bannerFailed, setBannerFailed] = useState(false)
  const [invalidTimes, setInvalidTimes] = useState({})
  const [communities, setCommunities] = useState([])
  const [communitiesLoading, setCommunitiesLoading] = useState(true)
  const [venues, setVenues] = useState([])
  const [venuesLoading, setVenuesLoading] = useState(true)
  const [changes, setChanges] = useState([])
  const [attendanceForm, setAttendanceForm] = useState({ actual_attendance: '', registrations_count: '' })
  const [savingAttendance, setSavingAttendance] = useState(false)
  const submissionLock = useRef(false)
  const bannerUploadInputRef = useRef(null)
  const isNew = id === 'new'

  useEffect(() => {
    const controller = new AbortController()
    adminApi.getCommunities({ page_size: 500 }, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setCommunities(data.communities || [])
      })
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) setCommunitiesLoading(false)
      })
    adminApi.getVenues({ sort: 'name', order: 'asc' }, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) setVenues(Array.isArray(res) ? res : res?.data || [])
      })
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) setVenuesLoading(false)
      })
    function applyServerImageUpdate(updatedRecord) {
    const imageFields = [
      'banner_url',
      'original_banner_url',
      'image_url_400',
      'image_url_800',
      'image_url_1200',
      'image_blur',
      'image_color',
      'image_width',
      'image_height',
      'updated_at',
    ]
    const patch = Object.fromEntries(imageFields.map((key) => [key, updatedRecord[key] ?? null]))
    setBannerFailed(false)
    setEvent((current) => (current ? { ...current, ...patch } : current))
    setSavedEvent((current) => (current ? { ...current, ...patch } : current))
  }

  function refetchBanner() {
    const candidateUrl = (event.banner_url || event.original_banner_url || '').trim()
    if (!candidateUrl) {
      setError('Enter a banner URL or original banner URL before re-fetching.')
      return
    }
    return runAction('refetch_banner', async () => {
      const updated = await adminApi.refetchEventBanner(id, candidateUrl)
      applyServerImageUpdate(updated)
      toast.success('Banner re-fetched and optimized (400w/800w/1200w WebP).')
    })
  }

  function uploadBannerFile(changeEvent) {
    const file = changeEvent.target.files?.[0]
    changeEvent.target.value = ''
    if (!file) return
    if (file.size > 5 * 1024 * 1024) {
      setError('Banner image must be 5 MB or smaller.')
      return
    }
    return runAction('upload_banner', async () => {
      const updated = await adminApi.uploadEventBanner(id, file)
      applyServerImageUpdate(updated)
      toast.success('Banner uploaded and optimized (400w/800w/1200w WebP).')
    })
  }

  return () => controller.abort()
  }, [])

  useEffect(() => {
    if (isNew) {
      setEvent(null)
      setSavedEvent(null)
      return
    }
    setInvalidTimes({})
    setBannerFailed(false)
    adminApi.getEvent(id).then((record) => {
      const normalized = normalizeEventTimezone(record)
      setSavedEvent(normalized)
      let restored = normalized
      try {
        const draftRaw = sessionStorage.getItem(`orbit:admin-event-draft:${id}`)
        if (draftRaw) {
          const parsedDraft = JSON.parse(draftRaw)
          if (parsedDraft && typeof parsedDraft === 'object') {
            restored = parsedDraft
            toast.info('Restored your unsaved edits.')
          }
        }
      } catch {
        // Ignore storage read errors
      }
      setEvent(restored)
    }).catch((err) => setError(err.message))
    adminApi.getEventChanges(id)
      .then((res) => setChanges(res.changes || []))
      .catch(() => setChanges([]))
  }, [id, isNew])

  const savedSnapshot = useMemo(() => editableSnapshot(savedEvent), [savedEvent])
  const currentSnapshot = useMemo(() => editableSnapshot(event), [event])
  const dirty = Boolean(event && savedEvent) && currentSnapshot !== savedSnapshot
  useUnsavedChangesGuard(dirty)

  useEffect(() => {
    if (isNew || !id || !event || !savedEvent) return
    const key = `orbit:admin-event-draft:${id}`
    try {
      if (dirty) sessionStorage.setItem(key, JSON.stringify(event))
      else sessionStorage.removeItem(key)
    } catch {
      // Ignore storage quota errors
    }
  }, [dirty, event, savedEvent, id, isNew])

  if (isNew) return <AdminImportPage manual />
  if (error && !event) return <div className="admin-page"><div className="admin-alert">{error}</div><Link to="/admin/events" className="admin-inline-link">Back to events</Link></div>
  if (!event) return <div className="admin-loading">Loading event record…</div>

  // Offered (never applied silently) for existing events that have no type yet.
  const suggestedType = event.event_type ? null : classifyEventType(event)

  function updateField(key, value) {
    if (key === 'banner_url') setBannerFailed(false)
    const missingFields = new Set(event.missing_fields || [])
    if (value == null || value === '') missingFields.add(key)
    else missingFields.delete(key)
    const currentManual = Array.isArray(event.manually_edited_fields) ? event.manually_edited_fields : []
    const nextManual = LOCKABLE_FIELDS.has(key) && !currentManual.includes(key)
      ? [...currentManual, key]
      : currentManual
    const next = {
      ...event,
      [key]: value,
      manually_edited_fields: nextManual,
      missing_fields: [...missingFields],
      extraction_metadata: value != null && value !== '' && event.extraction_metadata?.warnings
        ? { ...event.extraction_metadata, warnings: event.extraction_metadata.warnings.filter((warning) => warning.field !== key) }
        : event.extraction_metadata,
      field_provenance: {
        ...event.field_provenance,
        [key]: event.field_provenance?.[key] ? 'manually_edited' : 'manual',
      },
    }
    if (key === 'verification_status') next.last_verified_at = value === 'verified' ? new Date().toISOString() : null
    // Keep suggesting an event type from the title/description/agenda until the administrator sets one.
    if (TYPE_SIGNAL_KEYS.has(key) && (!event.event_type || event.field_provenance?.event_type === 'suggested')) {
      const suggested = classifyEventType(next)
      next.event_type = suggested || ''
      if (suggested) next.field_provenance.event_type = 'suggested'
      else delete next.field_provenance.event_type
    }
    setEvent(next)
  }
  async function persistChanges() {
    if (Object.values(invalidTimes).some(Boolean)) {
      throw new Error('Correct the highlighted time fields before saving.')
    }
    const updated = await adminApi.updateEvent(id, {
      ...event,
      community_id: event.community_id || null,
      timezone: INDIA_TIME_ZONE,
      source_url: event.source_url || null,
      tags: typeof event.tags === 'string' ? event.tags.split(',').map((tag) => tag.trim()).filter(Boolean) : event.tags,
      start_at: event.start_date && event.start_time && event.timezone
        ? zonedDateTimeToIso(event.start_date, event.start_time, event.timezone)
        : null,
      end_at: event.end_date && event.end_time && event.timezone
        ? zonedDateTimeToIso(event.end_date, event.end_time, event.timezone)
        : null,
      registration_deadline: event.registration_deadline
        ? /(?:Z|[+-]\d{2}:\d{2})$/i.test(event.registration_deadline)
          ? event.registration_deadline
          : event.timezone
            ? zonedDateTimeToIso(event.registration_deadline.slice(0, 10), event.registration_deadline.slice(11, 16), event.timezone)
            : null
        : null,
    })
    const normalized = normalizeEventTimezone(updated)
    try {
      sessionStorage.removeItem(`orbit:admin-event-draft:${id}`)
    } catch {
      // Ignore storage errors
    }
    setEvent(normalized)
    setSavedEvent(normalized)
    return normalized
  }
  // One action at a time: the ref lock stops a fast double click from sending twice
  // before the disabled state renders.
  function runAction(kind, task) {
    return runSingleSubmission(submissionLock, async () => {
      setBusy(kind); setError('')
      try { await task() } catch (err) { setError(err.message) } finally { setBusy('') }
    })
  }
  function save() {
    return runAction('save', async () => {
      await persistChanges()
      toast.success(event.status === 'published' ? 'Changes saved and live on the public site.' : 'Changes saved.')
    })
  }
  function togglePublish() {
    if (event.status === 'published') {
      return runAction('unpublish', async () => {
        const hadUnsavedEdits = dirty
        const updated = normalizeEventTimezone(await adminApi.unpublishEvent(id))
        // Only the publication status changed on the server; keep any unsaved edits in the form.
        setSavedEvent(updated)
        setEvent((current) => ({ ...current, status: updated.status, updated_at: updated.updated_at }))
        toast.success(hadUnsavedEdits
          ? 'Event unpublished. Your unsaved edits are still in the form; save to keep them.'
          : 'Event unpublished. It is no longer on the public site.')
      })
    }
    return publish()
  }
  // A matching live event blocks publishing until the administrator confirms it is a different event.
  function publish(allowDuplicate = false) {
    return runAction('publish', async () => {
      await persistChanges()
      let record
      try {
        record = await adminApi.publishEvent(id, { allowDuplicate })
      } catch (err) {
        if (!isDuplicateError(err)) throw err
        showDuplicateToast(err.duplicates, { onProceed: () => publish(true), proceedLabel: 'Not a duplicate — publish anyway' })
        return
      }
      const published = normalizeEventTimezone(record)
      setEvent(published)
      setSavedEvent(published)
      toast.success('Event published and live on the public site.')
    })
  }

  function unlockField(field) {
    return runAction('unlock', async () => {
      const updated = await adminApi.updateEvent(id, { unlock_fields: [field] })
      const nextLocked = Array.isArray(updated.manually_edited_fields)
        ? updated.manually_edited_fields
        : (event.manually_edited_fields || []).filter((item) => item !== field)
      setEvent((current) => (current ? { ...current, manually_edited_fields: nextLocked, updated_at: updated.updated_at } : current))
      setSavedEvent((current) => (current ? { ...current, manually_edited_fields: nextLocked, updated_at: updated.updated_at } : current))
      toast.success(`Unlocked "${field.replaceAll('_', ' ')}" for auto-updates.`)
    })
  }

  function toggleAutoUpdate() {
    const nextEnabled = event.auto_update_enabled === false
    return runAction('auto_update', async () => {
      const updated = await adminApi.updateEvent(id, { auto_update_enabled: nextEnabled })
      setEvent((current) => (current ? { ...current, auto_update_enabled: updated.auto_update_enabled, updated_at: updated.updated_at } : current))
      setSavedEvent((current) => (current ? { ...current, auto_update_enabled: updated.auto_update_enabled, updated_at: updated.updated_at } : current))
      toast.success(nextEnabled ? 'Auto-update enabled for this event.' : 'Auto-update paused for this event.')
    })
  }

  function refreshNow() {
    return runAction('refresh_now', async () => {
      const res = await adminApi.refreshEvent(id)
      if (res?.event) {
        const refreshed = normalizeEventTimezone(res.event)
        setSavedEvent(refreshed)
        if (dirty) {
          setEvent((current) => ({
            ...current,
            last_checked_at: refreshed.last_checked_at,
            last_changed_at: refreshed.last_changed_at,
            refresh_fail_count: refreshed.refresh_fail_count,
            needs_review: refreshed.needs_review,
            suggested_status: refreshed.suggested_status,
            review_reason: refreshed.review_reason,
          }))
        } else {
          setEvent(refreshed)
        }
      }
      const history = await adminApi.getEventChanges(id).catch(() => ({ changes: [] }))
      setChanges(history.changes || [])

      if (res?.outcome === 'updated') {
        toast.success(`Refreshed: updated ${res.changes.map((c) => c.field.replaceAll('_', ' ')).join(', ')}.`)
      } else if (res?.outcome === 'needs_review') {
        toast.warning(res.updates?.review_reason || 'Refreshed: event flagged for review.')
      } else if (res?.outcome === 'failed') {
        toast.error(`Refresh failed: ${res.error || 'Could not reach source URL.'}`)
      } else {
        toast.info('Refreshed: no changes detected on the source page.')
      }
    })
  }

  function dismissReviewFlag() {
    return runAction('dismiss_review', async () => {
      const updated = await adminApi.updateEvent(id, {
        needs_review: false,
        suggested_status: null,
        review_reason: null,
      })
      setEvent((current) => (current ? { ...current, needs_review: false, suggested_status: null, review_reason: null, updated_at: updated.updated_at } : current))
      setSavedEvent((current) => (current ? { ...current, needs_review: false, suggested_status: null, review_reason: null, updated_at: updated.updated_at } : current))
      toast.success('Review flag cleared.')
    })
  }

  function applySuggestedStatus() {
    const nextStatus = event.suggested_status === 'cancelled' || event.suggested_status === 'closed'
      ? 'closed'
      : event.suggested_status
    if (!nextStatus) return
    return runAction('apply_suggested', async () => {
      const updated = await adminApi.updateEvent(id, {
        registration_status: nextStatus,
        needs_review: false,
        suggested_status: null,
        review_reason: null,
      })
      const normalized = normalizeEventTimezone(updated)
      setEvent(normalized)
      setSavedEvent(normalized)
      toast.success(`Registration status set to "${nextStatus}" and review flag cleared.`)
    })
  }

  function applyServerImageUpdate(updatedRecord) {
    const imageFields = [
      'banner_url',
      'original_banner_url',
      'image_url_400',
      'image_url_800',
      'image_url_1200',
      'image_blur',
      'image_color',
      'image_width',
      'image_height',
      'updated_at',
    ]
    const patch = Object.fromEntries(imageFields.map((key) => [key, updatedRecord[key] ?? null]))
    setBannerFailed(false)
    setEvent((current) => (current ? { ...current, ...patch } : current))
    setSavedEvent((current) => (current ? { ...current, ...patch } : current))
  }

  function refetchBanner() {
    const candidateUrl = (event.banner_url || event.original_banner_url || '').trim()
    if (!candidateUrl) {
      setError('Enter a banner URL or original banner URL before re-fetching.')
      return
    }
    return runAction('refetch_banner', async () => {
      const updated = await adminApi.refetchEventBanner(id, candidateUrl)
      applyServerImageUpdate(updated)
      toast.success('Banner re-fetched and optimized (400w/800w/1200w WebP).')
    })
  }

  function uploadBannerFile(changeEvent) {
    const file = changeEvent.target.files?.[0]
    changeEvent.target.value = ''
    if (!file) return
    if (file.size > 5 * 1024 * 1024) {
      setError('Banner image must be 5 MB or smaller.')
      return
    }
    return runAction('upload_banner', async () => {
      const updated = await adminApi.uploadEventBanner(id, file)
      applyServerImageUpdate(updated)
      toast.success('Banner uploaded and optimized (400w/800w/1200w WebP).')
    })
  }

  return (
    <div className="admin-page admin-event-editor">
      <Link to="/admin/events" className="admin-back"><ArrowLeft size={14} /> All events</Link>
      <div className="admin-page-heading editor-page-heading"><div><span className="admin-eyebrow">EVENT</span><h1>{event.name || 'Edit event'}</h1></div><Status status={event.status} /></div>
      {error && <div className="admin-alert" role="alert">{error}</div>}
      {event.needs_review && (
        <div className="editor-review-banner" role="status">
          <div className="editor-review-copy">
            <strong><AlertTriangle size={15} aria-hidden="true" /> Needs review</strong>
            <p>{event.review_reason || 'This event was flagged for manual review during auto-refresh.'}</p>
            {event.suggested_status && (
              <span className="editor-suggested-status">Suggested status: <code>{event.suggested_status}</code></span>
            )}
          </div>
          <div className="editor-review-actions">
            {(event.suggested_status === 'cancelled' || event.suggested_status === 'closed') && (
              <button className="admin-secondary-button" type="button" onClick={applySuggestedStatus} disabled={Boolean(busy)}>
                {busy === 'apply_suggested' ? 'Applying…' : 'Set status to Closed'}
              </button>
            )}
            <button className="admin-secondary-button" type="button" onClick={dismissReviewFlag} disabled={Boolean(busy)}>
              {busy === 'dismiss_review' ? 'Clearing…' : 'Mark reviewed'}
            </button>
          </div>
        </div>
      )}
      <div className="editor-action-bar">
        <div>
          {dirty && <span className="form-data-state is-missing editor-unsaved">Unsaved changes</span>}
          {event.status === 'published' && <a className="admin-secondary-button" href={`/events/${event.slug}`} target="_blank" rel="noreferrer">View event <ArrowUpRight size={15} /></a>}
          <button className="admin-secondary-button" type="button" onClick={togglePublish} disabled={Boolean(busy)}>{busy === 'publish' ? 'Publishing…' : busy === 'unpublish' ? 'Unpublishing…' : event.status === 'published' ? 'Unpublish' : 'Publish'} <ArrowUpRight size={15} /></button>
          <button className="admin-primary-button" type="button" onClick={save} disabled={Boolean(busy)}>{busy === 'save' ? 'Saving…' : 'Save changes'}</button>
        </div>
      </div>
      <section className="editor-sync-panel" aria-label="Auto-refresh status and controls">
        <div className="editor-sync-meta">
          <div><span>Last checked</span><strong>{formatSyncTimestamp(event.last_checked_at)}</strong></div>
          <div><span>Last changed</span><strong>{formatSyncTimestamp(event.last_changed_at)}</strong></div>
        </div>
        <div className="editor-sync-controls">
          <label className="editor-auto-toggle">
            <input
              type="checkbox"
              checked={event.auto_update_enabled !== false}
              onChange={toggleAutoUpdate}
              disabled={Boolean(busy)}
            />
            <span>Auto-update this event</span>
          </label>
          <button
            className="admin-secondary-button"
            type="button"
            onClick={refreshNow}
            disabled={Boolean(busy) || !event.source_url?.trim()}
            title={event.source_url?.trim() ? 'Scrape source URL now via Firecrawl' : 'Add a source URL first'}
          >
            <RefreshCw size={14} className={busy === 'refresh_now' ? 'spin' : undefined} aria-hidden="true" />
            {busy === 'refresh_now' ? 'Refreshing…' : 'Refresh now'}
          </button>
        </div>
      </section>
      <form className="admin-edit-fields editor-form" onSubmit={(submitEvent) => submitEvent.preventDefault()}>
        <section className="editor-primary-fields" aria-label="Essential event details">
          <label className="admin-field editor-title-field"><span className="field-label-row">Event title<FieldLock field="name" lockedFields={event.manually_edited_fields} onUnlock={unlockField} disabled={Boolean(busy)} /></span><input autoFocus value={event.name || ''} onChange={(inputEvent) => updateField('name', inputEvent.target.value)} /></label>
          <div className="editor-field-grid editor-date-fields">
            <label className="admin-field"><span className="field-label-row">Start date<FieldLock field="start_date" lockedFields={event.manually_edited_fields} onUnlock={unlockField} disabled={Boolean(busy)} /></span>{(!event.start_date || event.missing_fields?.includes('start_date')) && <span className="form-data-state is-missing">Needs review</span>}<input type="date" value={event.start_date || ''} onChange={(inputEvent) => updateField('start_date', inputEvent.target.value)} /></label>
            <label className="admin-field"><span className="field-label-row">Start time<FieldLock field="start_time" lockedFields={event.manually_edited_fields} onUnlock={unlockField} disabled={Boolean(busy)} /></span>{(!event.start_time || event.missing_fields?.includes('start_time')) && <span className="form-data-state is-missing">Needs review</span>}<TimeField value={event.start_time} onChange={(value) => updateField('start_time', value)} onValidationChange={(invalid) => setInvalidTimes((current) => current.start_time === invalid ? current : { ...current, start_time: invalid })} resetKey={id} /></label>
            <label className="admin-field"><span className="field-label-row">End date<FieldLock field="end_date" lockedFields={event.manually_edited_fields} onUnlock={unlockField} disabled={Boolean(busy)} /></span>{(!event.end_date || event.missing_fields?.includes('end_date')) && <span className="form-data-state is-missing">Needs review</span>}<input type="date" value={event.end_date || ''} onChange={(inputEvent) => updateField('end_date', inputEvent.target.value)} /></label>
            <label className="admin-field"><span className="field-label-row">End time<FieldLock field="end_time" lockedFields={event.manually_edited_fields} onUnlock={unlockField} disabled={Boolean(busy)} /></span>{(!event.end_time || event.missing_fields?.includes('end_time')) && <span className="form-data-state is-missing">Needs review</span>}<TimeField value={event.end_time} onChange={(value) => updateField('end_time', value)} onValidationChange={(invalid) => setInvalidTimes((current) => current.end_time === invalid ? current : { ...current, end_time: invalid })} resetKey={id} /></label>
          </div>
          <div className="editor-field-grid">
            <label className="admin-field"><span className="field-label-row">Attendance<FieldLock field="attendance_mode" lockedFields={event.manually_edited_fields} onUnlock={unlockField} disabled={Boolean(busy)} /></span><select value={event.attendance_mode || ''} onChange={(inputEvent) => updateField('attendance_mode', inputEvent.target.value)}><option value="">Not specified</option><option value="offline">In person</option><option value="online">Online</option><option value="mixed">Hybrid</option></select></label>
            <div className="editor-field-full">
              <VenueSelect
                venues={venues}
                loading={venuesLoading}
                value={event.venue_id || null}
                venueName={event.venue_name || ''}
                address={event.address || ''}
                onSelectVenue={(venue) => {
                  if (venue) {
                    setEvent((current) => ({
                      ...current,
                      venue_id: venue.id,
                      venue_name: venue.name,
                      address: venue.address || current.address || null,
                      city: venue.city || current.city || 'Hyderabad',
                    }))
                  } else {
                    setEvent((current) => ({
                      ...current,
                      venue_id: null,
                      venue_name: '',
                    }))
                  }
                }}
                onCustomChange={(field, val) => updateField(field, val)}
                onVenueCreated={(created) => {
                  setVenues((current) => [...current, created].sort((a, b) => a.name.localeCompare(b.name)))
                }}
              />
            </div>
            <div className="editor-field-full">
              <CommunitySelect
                communities={communities}
                loading={communitiesLoading}
                value={event.community_id || null}
                fallbackName={event.organizer_name || ''}
                onSelectCommunity={(community) => {
                  if (community) {
                    setEvent((current) => ({
                      ...current,
                      community_id: community.id,
                      organizer_name: community.name,
                      organizer_website: current.organizer_website || community.website || null,
                      organizer_logo_url: current.organizer_logo_url || community.logo_url || null,
                    }))
                  } else {
                    updateField('community_id', null)
                  }
                }}
                onFallbackNameChange={(name) => updateField('organizer_name', name)}
                onCommunityCreated={(created) => {
                  setCommunities((current) => [...current, created].sort((a, b) => a.name.localeCompare(b.name)))
                }}
              />
            </div>
            <label className="admin-field editor-field-full"><span className="field-label-row">Description<FieldLock field="description" lockedFields={event.manually_edited_fields} onUnlock={unlockField} disabled={Boolean(busy)} /></span><textarea rows="6" value={event.description || ''} onChange={(inputEvent) => updateField('description', inputEvent.target.value)} /></label>
          </div>
          <div className="editor-banner-field">
            <div className="editor-banner-controls">
              <label className="admin-field"><span className="field-label-row">Banner image URL<FieldLock field="banner_url" lockedFields={event.manually_edited_fields} onUnlock={unlockField} disabled={Boolean(busy)} /></span><input type="url" value={event.banner_url || ''} onChange={(inputEvent) => updateField('banner_url', inputEvent.target.value)} /></label>
              <div className="editor-banner-actions">
                <button
                  className="admin-secondary-button"
                  type="button"
                  onClick={refetchBanner}
                  disabled={Boolean(busy) || (!event.banner_url && !event.original_banner_url)}
                >
                  <RefreshCw size={14} />
                  {busy === 'refetch_banner' ? 'Re-fetching…' : 'Re-fetch image'}
                </button>
                <button
                  className="admin-secondary-button"
                  type="button"
                  onClick={() => bannerUploadInputRef.current?.click()}
                  disabled={Boolean(busy)}
                >
                  <Upload size={14} />
                  {busy === 'upload_banner' ? 'Uploading…' : 'Upload banner'}
                </button>
                <input
                  ref={bannerUploadInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/avif,image/gif"
                  hidden
                  onChange={uploadBannerFile}
                />
              </div>
              <span className="form-provenance-note">Max 5 MB (JPEG, PNG, WebP, AVIF, GIF). Generates 400w, 800w &amp; 1200w WebP + blur placeholder.</span>
            </div>
            {event.banner_url && !bannerFailed
              ? <img key={event.banner_url} className="editor-banner-preview" src={event.image_url_800 || event.banner_url} referrerPolicy="no-referrer" alt={`${event.name || 'Event'} banner preview`} decoding="async" onError={() => setBannerFailed(true)} />
              : <div className="editor-banner-empty"><ImageIcon size={18} /><span>{bannerFailed ? 'Preview unavailable. Check the image URL or upload a banner.' : 'Banner preview'}</span></div>}
          </div>
        </section>

        <details className="editor-disclosure">
          <summary>Location & registration</summary>
          <div className="editor-disclosure-content editor-field-grid">
            <label className="admin-field"><span className="field-label-row">Address<FieldLock field="address" lockedFields={event.manually_edited_fields} onUnlock={unlockField} disabled={Boolean(busy)} /></span><input value={event.address || ''} onChange={(inputEvent) => updateField('address', inputEvent.target.value)} /></label>
            <label className="admin-field"><span className="field-label-row">City<FieldLock field="city" lockedFields={event.manually_edited_fields} onUnlock={unlockField} disabled={Boolean(busy)} /></span><input value={event.city || ''} onChange={(inputEvent) => updateField('city', inputEvent.target.value)} /></label>
            <label className="admin-field editor-field-full"><span className="field-label-row">Online details<FieldLock field="online_details" lockedFields={event.manually_edited_fields} onUnlock={unlockField} disabled={Boolean(busy)} /></span><textarea rows="3" value={event.online_details || ''} onChange={(inputEvent) => updateField('online_details', inputEvent.target.value)} /></label>
            <label className="admin-field editor-field-full"><span className="field-label-row">Registration URL<FieldLock field="registration_url" lockedFields={event.manually_edited_fields} onUnlock={unlockField} disabled={Boolean(busy)} /></span><input type="url" value={event.registration_url || ''} onChange={(inputEvent) => updateField('registration_url', inputEvent.target.value)} /></label>
            <label className="admin-field"><span className="field-label-row">Fee type<FieldLock field="registration_fee_type" lockedFields={event.manually_edited_fields} onUnlock={unlockField} disabled={Boolean(busy)} /></span>
              <select value={event.registration_fee_type || 'unknown'} onChange={(inputEvent) => updateField('registration_fee_type', inputEvent.target.value)}>
                <option value="unknown">Unknown</option>
                <option value="free">Free</option>
                <option value="paid">Paid</option>
                <option value="donation">Donation</option>
                {event.registration_fee_type && !['unknown', 'free', 'paid', 'donation'].includes(event.registration_fee_type) && (
                  <option value={event.registration_fee_type}>{event.registration_fee_type}</option>
                )}
              </select>
            </label>
            <label className="admin-field"><span className="field-label-row">Fee amount<FieldLock field="registration_amount" lockedFields={event.manually_edited_fields} onUnlock={unlockField} disabled={Boolean(busy)} /></span><input type="number" min="0" step="any" value={event.registration_amount ?? ''} onChange={(inputEvent) => updateField('registration_amount', inputEvent.target.value)} /></label>
            <label className="admin-field"><span className="field-label-row">Registration status<FieldLock field="registration_status" lockedFields={event.manually_edited_fields} onUnlock={unlockField} disabled={Boolean(busy)} /></span>
              <select value={registrationStatusSelectValue(event.registration_status)} onChange={(inputEvent) => updateField('registration_status', inputEvent.target.value)}>
                {registrationStatusOptions(event.registration_status).map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
              </select>
              <FieldOrigin field="registration_status" provenance={event.field_provenance?.registration_status} />
            </label>
            <label className="admin-field">Registration deadline<input type="datetime-local" value={isoToZonedInput(event.registration_deadline, INDIA_TIME_ZONE)} onChange={(inputEvent) => updateField('registration_deadline', inputEvent.target.value)} /></label>
          </div>
        </details>

        <details className="editor-disclosure">
          <summary>Attendance &amp; registrations (private)</summary>
          <div className="editor-disclosure-content editor-field-grid">
            <label className="admin-field">
              <span>Actual attendance <span className="admin-field-optional">(leave blank if not recorded)</span></span>
              <input
                type="number"
                min="0"
                step="1"
                disabled={isNew || savingAttendance}
                value={attendanceForm.actual_attendance}
                placeholder={event.actual_attendance != null ? String(event.actual_attendance) : 'Not recorded'}
                onChange={(e) => setAttendanceForm((prev) => ({ ...prev, actual_attendance: e.target.value }))}
              />
            </label>
            <label className="admin-field">
              <span>Registrations count <span className="admin-field-optional">(stored separately)</span></span>
              <input
                type="number"
                min="0"
                step="1"
                disabled={isNew || savingAttendance}
                value={attendanceForm.registrations_count}
                placeholder={event.registrations_count != null ? String(event.registrations_count) : 'Not recorded'}
                onChange={(e) => setAttendanceForm((prev) => ({ ...prev, registrations_count: e.target.value }))}
              />
            </label>
            <div className="editor-field-full" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <button
                type="button"
                className="admin-secondary-button"
                disabled={isNew || savingAttendance}
                onClick={async () => {
                  if (!event?.id || isNew) return
                  setSavingAttendance(true)
                  try {
                    const actualVal = attendanceForm.actual_attendance === '' ? null : Number(attendanceForm.actual_attendance)
                    const regVal = attendanceForm.registrations_count === '' ? null : Number(attendanceForm.registrations_count)
                    const saved = await adminApi.updateEventAttendance(event.id, {
                      actual_attendance: actualVal,
                      registrations_count: regVal,
                    })
                    setEvent((prev) => ({
                      ...prev,
                      actual_attendance: saved?.actual_attendance ?? null,
                      registrations_count: saved?.registrations_count ?? null,
                    }))
                    toast.success('Attendance saved.')
                  } catch (err) {
                    toast.error(err.message || 'Could not save attendance.')
                  } finally {
                    setSavingAttendance(false)
                  }
                }}
              >
                {savingAttendance ? 'Saving…' : 'Save attendance'}
              </button>
              <span className="admin-muted" style={{ fontSize: 12 }}>
                Current: {event.actual_attendance != null ? `${event.actual_attendance} attended` : 'Not recorded'}
                {event.registrations_count != null ? ` · ${event.registrations_count} registered` : ''}
              </span>
            </div>
          </div>
        </details>

        <StructuredEntries type="speakers" entries={event.speakers || []} onChange={(items) => updateField('speakers', items)} />
        <EventSponsorsField eventId={event.id} entries={event.sponsors || []} onChange={(items) => updateField('sponsors', items)} />
        <StructuredEntries type="agenda_items" entries={event.agenda_items || []} onChange={(items) => updateField('agenda_items', items)} />

        <details className="editor-disclosure">
          <summary>Additional metadata</summary>
          <div className="editor-disclosure-content editor-field-grid">
            <label className="admin-field">URL slug<input value={event.slug || ''} onChange={(inputEvent) => updateField('slug', inputEvent.target.value)} /></label>
            <label className="admin-field">Event type
              <select value={event.event_type || ''} onChange={(inputEvent) => updateField('event_type', inputEvent.target.value)}>
                <option value="">Choose a type…</option>
                {eventTypeOptions(event.event_type).map((type) => <option key={type} value={type}>{type}</option>)}
              </select>
              <FieldOrigin field="event_type" provenance={event.field_provenance?.event_type} />
              {!event.event_type && suggestedType && <button type="button" className="admin-inline-link editor-suggestion" onClick={() => updateField('event_type', suggestedType)}>Use suggested type: {suggestedType}</button>}
            </label>
            <label className="admin-field editor-field-full">Technology tags<input value={Array.isArray(event.tags) ? event.tags.join(', ') : event.tags || ''} onChange={(inputEvent) => updateField('tags', inputEvent.target.value.split(',').map((tag) => tag.trim()).filter(Boolean))} /></label>
            <label className="admin-field">Organizer website<input type="url" value={event.organizer_website || ''} onChange={(inputEvent) => updateField('organizer_website', inputEvent.target.value)} /></label>
            <label className="admin-field">Organizer logo URL<input type="url" value={event.organizer_logo_url || ''} onChange={(inputEvent) => updateField('organizer_logo_url', inputEvent.target.value)} /></label>
            <label className="admin-field">Original banner URL<input type="url" value={event.original_banner_url || ''} onChange={(inputEvent) => updateField('original_banner_url', inputEvent.target.value)} /></label>
            <label className="admin-field">Verification status
              <select value={event.verification_status || 'needs_review'} onChange={(inputEvent) => updateField('verification_status', inputEvent.target.value)}>
                {[...new Set([...VERIFICATION_OPTIONS.map(([value]) => value), event.verification_status].filter(Boolean))].map((value) => (
                  <option key={value} value={value}>{VERIFICATION_OPTIONS.find(([option]) => option === value)?.[1] || value}</option>
                ))}
              </select>
            </label>
          </div>
        </details>

        <details className="editor-disclosure">
          <summary>Source & extraction</summary>
          <div className="editor-disclosure-content editor-field-grid">
            <label className="admin-field editor-field-full">Source URL<input type="url" value={event.source_url || ''} onChange={(inputEvent) => updateField('source_url', inputEvent.target.value)} /></label>
            <label className="admin-field">Source platform<input value={event.source_platform || ''} onChange={(inputEvent) => updateField('source_platform', inputEvent.target.value)} /></label>
            <label className="admin-field">Source page title<input value={event.source_title || ''} onChange={(inputEvent) => updateField('source_title', inputEvent.target.value)} /></label>
            <label className="admin-field">Extraction status<input value={event.extraction_status || ''} onChange={(inputEvent) => updateField('extraction_status', inputEvent.target.value)} /></label>
            {event.extraction_metadata?.warnings?.length > 0 && <ul className="editor-warning-list editor-field-full">{event.extraction_metadata.warnings.map(({ field, message }) => <li key={field}><strong>{field.replaceAll('_', ' ')}</strong> {message}</li>)}</ul>}
          </div>
        </details>

        <details className="editor-disclosure editor-history-disclosure" open={changes.length > 0}>
          <summary><span className="editor-changes-summary-title"><History size={14} aria-hidden="true" /> Change history</span><span>{changes.length ? `${changes.length} recorded` : 'No changes yet'}</span></summary>
          {changes.length > 0 ? (
            <ul className="editor-change-history">
              {changes.map((item) => (
                <li key={item.id || `${item.field}-${item.created_at}`}>
                  <div className="editor-change-head">
                    <strong>{item.field.replaceAll('_', ' ')}</strong>
                    <span>{item.source || 'firecrawl'} · {formatSyncTimestamp(item.created_at)}</span>
                  </div>
                  <div className="editor-change-diff">
                    <span className="editor-change-old">{item.old_value ?? 'empty'}</span>
                    <span aria-hidden="true">→</span>
                    <span className="editor-change-new">{item.new_value ?? 'empty'}</span>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="editor-change-empty">No auto-refresh updates have been recorded for this event yet.</p>
          )}
        </details>

        <details className="editor-disclosure editor-history-disclosure">
          <summary>Record history</summary>
          <dl className="editor-history-list">
            <div><dt>Source</dt><dd>{event.source_platform || 'Manual entry'}</dd></div>
            <div><dt>Extracted</dt><dd>{event.extracted_at ? new Date(event.extracted_at).toLocaleString() : 'Not extracted'}</dd></div>
            <div><dt>Last checked</dt><dd>{formatSyncTimestamp(event.last_checked_at)}</dd></div>
            <div><dt>Last changed</dt><dd>{formatSyncTimestamp(event.last_changed_at)}</dd></div>
            <div><dt>Last verified</dt><dd>{event.last_verified_at ? new Date(event.last_verified_at).toLocaleString() : 'Not verified'}</dd></div>
            <div><dt>Updated</dt><dd>{event.updated_at ? new Date(event.updated_at).toLocaleString() : '—'}</dd></div>
            <div><dt>Missing fields</dt><dd>{event.missing_fields?.length ? event.missing_fields.join(', ') : 'None recorded'}</dd></div>
            <div><dt>Locked fields</dt><dd>{event.manually_edited_fields?.length ? event.manually_edited_fields.join(', ') : 'None'}</dd></div>
          </dl>
        </details>
      </form>
    </div>
  )
}
