import { useEffect, useId, useRef, useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'

/**
 * Shared accessible dark dropdown for admin toolbars.
 * - 40px high, single-line label, closes on Escape and outside click.
 * - Supports ArrowUp / ArrowDown / Home / End / Enter / Space keyboard navigation.
 */
export function AdminDropdown({
  labelPrefix = '',
  value,
  options = [],
  onChange,
  ariaLabel,
  align = 'left',
  className = '',
}) {
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const rootRef = useRef(null)
  const triggerRef = useRef(null)
  const listboxId = useId()

  const selectedIndex = Math.max(0, options.findIndex((opt) => opt.value === value))
  const selectedOption = options[selectedIndex] || options[0]

  useEffect(() => {
    if (!open) return undefined
    function handleOutside(event) {
      if (rootRef.current && !rootRef.current.contains(event.target)) {
        setOpen(false)
      }
    }
    function handleKey(event) {
      if (event.key === 'Escape') {
        event.preventDefault()
        setOpen(false)
        triggerRef.current?.focus()
      }
    }
    document.addEventListener('mousedown', handleOutside)
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      document.removeEventListener('keydown', handleKey)
    }
  }, [open])

  function openMenu() {
    setActiveIndex(selectedIndex)
    setOpen(true)
  }

  function handleTriggerKeyDown(event) {
    if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      if (!open) openMenu()
      else if (activeIndex >= 0 && options[activeIndex]) {
        onChange(options[activeIndex].value)
        setOpen(false)
      }
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      if (!open) openMenu()
      else setActiveIndex((prev) => (prev <= 0 ? options.length - 1 : prev - 1))
    }
  }

  function handleMenuKeyDown(event) {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIndex((prev) => (prev >= options.length - 1 ? 0 : prev + 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex((prev) => (prev <= 0 ? options.length - 1 : prev - 1))
    } else if (event.key === 'Home') {
      event.preventDefault()
      setActiveIndex(0)
    } else if (event.key === 'End') {
      event.preventDefault()
      setActiveIndex(options.length - 1)
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      if (activeIndex >= 0 && options[activeIndex]) {
        onChange(options[activeIndex].value)
        setOpen(false)
        triggerRef.current?.focus()
      }
    } else if (event.key === 'Tab') {
      setOpen(false)
    }
  }

  return (
    <div className={`admin-dropdown${open ? ' is-open' : ''}${className ? ` ${className}` : ''}`} ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className="admin-dropdown-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-label={ariaLabel || `${labelPrefix ? `${labelPrefix} ` : ''}${selectedOption?.label || ''}`}
        onClick={() => (open ? setOpen(false) : openMenu())}
        onKeyDown={handleTriggerKeyDown}
      >
        {labelPrefix && <span className="admin-dropdown-prefix">{labelPrefix}:</span>}
        <span className="admin-dropdown-value">{selectedOption?.label || ''}</span>
        <ChevronDown size={15} className="admin-dropdown-chevron" aria-hidden="true" />
      </button>
      {open && (
        <ul
          id={listboxId}
          role="listbox"
          tabIndex={-1}
          className={`admin-dropdown-menu${align === 'right' ? ' is-right' : ''}`}
          aria-label={ariaLabel || labelPrefix || 'Options'}
          onKeyDown={handleMenuKeyDown}
          ref={(el) => { if (el && document.activeElement === triggerRef.current) el.focus() }}
        >
          {options.map((option, idx) => {
            const isSelected = option.value === value
            const isActive = idx === activeIndex
            return (
              <li
                key={option.value}
                role="option"
                aria-selected={isSelected}
                className={`admin-dropdown-option${isSelected ? ' is-selected' : ''}${isActive ? ' is-active' : ''}`}
                onMouseEnter={() => setActiveIndex(idx)}
                onMouseDown={(e) => {
                  e.preventDefault()
                  onChange(option.value)
                  setOpen(false)
                  triggerRef.current?.focus()
                }}
              >
                <span>{option.label}</span>
                {isSelected && <Check size={14} aria-hidden="true" />}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
