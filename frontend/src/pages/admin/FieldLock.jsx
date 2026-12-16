import { Lock, Unlock } from 'lucide-react'

/**
 * Small lock badge shown on fields that were manually edited by an admin so
 * auto-refresh will not overwrite them, with a one-click Unlock control.
 */
export function FieldLock({ field, lockedFields, onUnlock, disabled = false }) {
  const isLocked = Array.isArray(lockedFields) && lockedFields.includes(field)
  if (!isLocked) return null
  return (
    <span
      className="field-lock-badge"
      title="Manually edited — protected from auto-refresh updates"
    >
      <Lock size={11} aria-hidden="true" />
      <span>Locked</span>
      <button
        type="button"
        className="field-unlock-button"
        disabled={disabled}
        onClick={(clickEvent) => {
          clickEvent.preventDefault()
          clickEvent.stopPropagation()
          onUnlock(field)
        }}
        aria-label={`Unlock ${field.replaceAll('_', ' ')} for auto-updates`}
      >
        <Unlock size={10} aria-hidden="true" />
        Unlock
      </button>
    </span>
  )
}
