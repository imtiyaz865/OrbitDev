import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  Filter,
  GitMerge,
  Link2,
  LoaderCircle,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { toast } from 'react-toastify'
import { AdminDropdown } from '../../components/admin/AdminDropdown.jsx'
import { VenueDetailsModal } from '../../components/admin/VenueDetailsModal.jsx'
import { VenueFormModal } from '../../components/admin/VenueFormModal.jsx'
import { VenueMatchModal } from '../../components/admin/VenueMatchModal.jsx'
import {
  CAPACITY_RANGE_OPTIONS,
  COST_TYPE_OPTIONS,
  VENUE_TYPE_OPTIONS,
  getCostTypeLabel,
  getVenueTypeLabel,
} from '../../config/venueOptions.js'
import { adminApi } from '../../services/adminApi.js'

const DESKTOP_SORT_OPTIONS = [
  { value: 'name_asc', label: 'Name A–Z' },
  { value: 'name_desc', label: 'Name Z–A' },
  { value: 'events_desc', label: 'Most events' },
  { value: 'capacity_desc', label: 'Capacity high–low' },
  { value: 'created_desc', label: 'Recently added' },
]

const DESKTOP_CAPACITY_OPTIONS = CAPACITY_RANGE_OPTIONS.map((opt) => ({
  value: opt.value,
  label: opt.value === '' ? 'All' : opt.label,
}))

const DESKTOP_TYPE_OPTIONS = [
  { value: '', label: 'All' },
  ...VENUE_TYPE_OPTIONS.map((opt) => ({ value: opt.value, label: opt.label })),
]

const DESKTOP_COST_OPTIONS = [
  { value: '', label: 'All' },
  ...COST_TYPE_OPTIONS.map((opt) => ({ value: opt.value, label: opt.label })),
]

const VALID_PAGE_SIZES = [10, 20, 50]
const VALID_SORT_OPTIONS = new Set([
  'name_asc',
  'name_desc',
  'capacity_desc',
  'capacity_asc',
  'events_desc',
  'events_asc',
  'created_desc',
  'created_asc',
])

function parseSortOption(option) {
  const safe = VALID_SORT_OPTIONS.has(option) ? option : 'name_asc'
  const lastUnderscore = safe.lastIndexOf('_')
  return {
    sort: safe.slice(0, lastUnderscore),
    order: safe.slice(lastUnderscore + 1),
  }
}

function findCapacityRangeValue(minStr, maxStr) {
  const match = CAPACITY_RANGE_OPTIONS.find(
    (opt) => opt.value !== '' && opt.min === String(minStr || '') && opt.max === String(maxStr || ''),
  )
  return match ? match.value : ''
}

function isVenueMissingDetails(venue) {
  return venue.capacity === null
    || venue.capacity === undefined
    || !venue.venue_type
    || !venue.cost_type
}

function VenueQuickFillForm({ venue, onCancel, onSaved }) {
  const [capacity, setCapacity] = useState(venue.capacity != null ? String(venue.capacity) : '')
  const [venueType, setVenueType] = useState(venue.venue_type || '')
  const [costType, setCostType] = useState(venue.cost_type || '')
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')

  async function handleSave(e) {
    e.preventDefault()
    e.stopPropagation()
    let parsedCapacity = null
    if (capacity.trim() !== '') {
      const num = Number(capacity)
      if (!Number.isInteger(num) || num < 0) {
        setFormError('Capacity must be a whole non-negative number.')
        return
      }
      parsedCapacity = num
    }
    setFormError('')
    setSaving(true)
    try {
      const res = await adminApi.updateVenue(venue.id, {
        capacity: parsedCapacity,
        venue_type: venueType || null,
        cost_type: costType || null,
      })
      const updated = res?.data || res
      toast.success(`Updated details for "${venue.name}".`)
      onSaved?.(updated)
    } catch (err) {
      setFormError(err.message || 'Could not update venue.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="venue-quick-edit" onSubmit={handleSave} onClick={(e) => e.stopPropagation()}>
      {formError && <div className="admin-alert" role="alert">{formError}</div>}
      <div className="venue-quick-edit-grid">
        <label className="venue-quick-field">
          <span>Capacity</span>
          <input
            type="number"
            min={0}
            step={1}
            disabled={saving}
            value={capacity}
            onChange={(e) => setCapacity(e.target.value)}
            placeholder="Not specified"
          />
        </label>
        <label className="venue-quick-field">
          <span>Venue type</span>
          <select disabled={saving} value={venueType} onChange={(e) => setVenueType(e.target.value)}>
            <option value="">Not specified</option>
            {VENUE_TYPE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </label>
        <label className="venue-quick-field">
          <span>Cost type</span>
          <select disabled={saving} value={costType} onChange={(e) => setCostType(e.target.value)}>
            <option value="">Not specified</option>
            {COST_TYPE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="venue-quick-edit-bottom">
        <div className="venue-quick-edit-actions">
          <button type="button" className="admin-secondary-button" onClick={onCancel} disabled={saving}>
            Cancel
          </button>
          <button type="submit" className="admin-primary-button" disabled={saving}>
            {saving ? <LoaderCircle className="spin" size={14} /> : <Check size={14} />}
            {saving ? 'Saving…' : 'Save details'}
          </button>
        </div>
      </div>
    </form>
  )
}

export function AdminVenuesPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [tab, setTab] = useState(() => (searchParams.get('tab') === 'unmatched' ? 'unmatched' : 'all'))
  const [venues, setVenues] = useState([])
  const [allVenues, setAllVenues] = useState([])
  const [unmatched, setUnmatched] = useState([])
  const [pagination, setPagination] = useState({ page: 1, page_size: 20, total: 0, total_pages: 1 })
  const [facets, setFacets] = useState({ incomplete_count: 0 })
  const [allCount, setAllCount] = useState(null)
  const [desktopMenuId, setDesktopMenuId] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const initialSearch = searchParams.get('search') || ''
  const [searchInput, setSearchInput] = useState(initialSearch)
  const [search, setSearch] = useState(initialSearch)
  const [capacityMin, setCapacityMin] = useState(() => searchParams.get('capacity_min') || '')
  const [capacityMax, setCapacityMax] = useState(() => searchParams.get('capacity_max') || '')
  const [venueType, setVenueType] = useState(() => searchParams.get('venue_type') || '')
  const [costType, setCostType] = useState(() => searchParams.get('cost_type') || '')
  const [incompleteOnly, setIncompleteOnly] = useState(() => searchParams.get('incomplete') === 'true')
  const [sortOption, setSortOption] = useState(() => (
    VALID_SORT_OPTIONS.has(searchParams.get('sort')) ? searchParams.get('sort') : 'name_asc'
  ))
  const [page, setPage] = useState(() => Math.max(1, Number(searchParams.get('page')) || 1))
  const [pageSize, setPageSize] = useState(() => (
    VALID_PAGE_SIZES.includes(Number(searchParams.get('size'))) ? Number(searchParams.get('size')) : 20
  ))

  const [quickEditId, setQuickEditId] = useState(null)
  const [detailsVenue, setDetailsVenue] = useState(null)
  const [eventsByVenue, setEventsByVenue] = useState({})
  const [loadingEventsId, setLoadingEventsId] = useState(null)

  const [modalState, setModalState] = useState({ open: false, venue: null, initialValues: null, linkAfterCreate: null })
  const [matchGroup, setMatchGroup] = useState(null)
  const [mergeSource, setMergeSource] = useState(null)
  const [mergeTargetId, setMergeTargetId] = useState('')
  const [merging, setMerging] = useState(false)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [draftSort, setDraftSort] = useState('name_asc')
  const [draftCapacityPreset, setDraftCapacityPreset] = useState('')
  const [draftVenueType, setDraftVenueType] = useState('')
  const [draftCostType, setDraftCostType] = useState('')
  const [draftIncompleteOnly, setDraftIncompleteOnly] = useState(false)
  const [mobileMenuId, setMobileMenuId] = useState(null)
  const [unmatchedMenuId, setUnmatchedMenuId] = useState(null)

  useEffect(() => {
    const next = searchInput.trim()
    if (next === search) return undefined
    const timer = window.setTimeout(() => {
      setSearch(next)
      setPage(1)
    }, 250)
    return () => window.clearTimeout(timer)
  }, [searchInput, search])

  useEffect(() => {
    const next = new URLSearchParams()
    if (tab !== 'all') next.set('tab', tab)
    if (search) next.set('search', search)
    if (capacityMin !== '') next.set('capacity_min', capacityMin)
    if (capacityMax !== '') next.set('capacity_max', capacityMax)
    if (venueType) next.set('venue_type', venueType)
    if (costType) next.set('cost_type', costType)
    if (incompleteOnly) next.set('incomplete', 'true')
    if (sortOption !== 'name_asc') next.set('sort', sortOption)
    if (page > 1) next.set('page', String(page))
    if (pageSize !== 20) next.set('size', String(pageSize))
    if (searchParams.get('edit')) next.set('edit', searchParams.get('edit'))
    setSearchParams(next, { replace: true })
  }, [
    tab,
    search,
    capacityMin,
    capacityMax,
    venueType,
    costType,
    incompleteOnly,
    sortOption,
    page,
    pageSize,
    setSearchParams,
  ]) // eslint-disable-line react-hooks/exhaustive-deps

  const hasActiveFilters = Boolean(
    search
    || capacityMin !== ''
    || capacityMax !== ''
    || venueType
    || costType
    || incompleteOnly,
  )

  const activeFilterCount = [
    capacityMin !== '' || capacityMax !== '',
    Boolean(venueType),
    Boolean(costType),
    incompleteOnly,
  ].filter(Boolean).length

  const loadAllVenues = useCallback(async (signal) => {
    try {
      const res = await adminApi.getVenues({ sort: 'name', order: 'asc' }, signal)
      if (signal?.aborted) return
      setAllVenues(Array.isArray(res) ? res : res?.data || [])
    } catch {
      // Non-fatal fallback for merge/match modals
    }
  }, [])

  const loadData = useCallback(async (signal) => {
    setLoading(true)
    try {
      const { sort, order } = parseSortOption(sortOption)
      const [venuesRes, unmatchedRes] = await Promise.all([
        adminApi.getVenues({
          sort,
          order,
          search,
          capacity_min: capacityMin,
          capacity_max: capacityMax,
          venue_type: venueType,
          cost_type: costType,
          incomplete: incompleteOnly ? 'true' : '',
          page,
          page_size: pageSize,
        }, signal),
        adminApi.getUnmatchedVenues(signal),
      ])
      if (signal?.aborted) return
      const vList = Array.isArray(venuesRes) ? venuesRes : venuesRes?.data || []
      const uList = Array.isArray(unmatchedRes) ? unmatchedRes : unmatchedRes?.data || []
      setVenues(vList)
      setUnmatched(uList)
      setPagination(venuesRes?.pagination || {
        page,
        page_size: pageSize,
        total: vList.length,
        total_pages: 1,
      })
      setFacets(venuesRes?.facets || { incomplete_count: 0 })
      const nextTotal = venuesRes?.pagination?.total ?? vList.length
      if (!search && capacityMin === '' && capacityMax === '' && !venueType && !costType && !incompleteOnly) {
        setAllCount(nextTotal)
      }
      setError('')

      const editParam = searchParams.get('edit')
      if (editParam) {
        const target = vList.find((v) => v.id === editParam)
        if (target) {
          setModalState({ open: true, venue: target, initialValues: null, linkAfterCreate: null })
          const next = new URLSearchParams(searchParams)
          next.delete('edit')
          setSearchParams(next, { replace: true })
        }
      }
    } catch (err) {
      if (signal?.aborted) return
      setError(err.message || 'Could not load venues.')
    } finally {
      if (!signal?.aborted) setLoading(false)
    }
  }, [
    sortOption,
    search,
    capacityMin,
    capacityMax,
    venueType,
    costType,
    incompleteOnly,
    page,
    pageSize,
  ]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!desktopMenuId && !unmatchedMenuId) return undefined
    function handleOutside(e) {
      if (!e.target.closest('.ev-row-menu-wrap') && !e.target.closest('.venue-mobile-menu-wrap')) {
        setDesktopMenuId(null)
        setUnmatchedMenuId(null)
      }
    }
    function handleKey(e) {
      if (e.key === 'Escape') {
        setDesktopMenuId(null)
        setUnmatchedMenuId(null)
      }
    }
    document.addEventListener('mousedown', handleOutside)
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      document.removeEventListener('keydown', handleKey)
    }
  }, [desktopMenuId, unmatchedMenuId])

  useEffect(() => {
    const controller = new AbortController()
    loadData(controller.signal)
    return () => controller.abort()
  }, [loadData])

  useEffect(() => {
    if (tab !== 'unmatched' && !mergeSource && !matchGroup) return undefined
    if (allVenues.length > 0) return undefined
    const controller = new AbortController()
    loadAllVenues(controller.signal)
    return () => controller.abort()
  }, [tab, mergeSource, matchGroup, allVenues.length, loadAllVenues])

  function clearFilters() {
    setSearchInput('')
    setSearch('')
    setCapacityMin('')
    setCapacityMax('')
    setVenueType('')
    setCostType('')
    setIncompleteOnly(false)
    setPage(1)
  }

  function handleCapacityPresetChange(presetValue) {
    const found = CAPACITY_RANGE_OPTIONS.find((opt) => opt.value === presetValue)
    setCapacityMin(found ? found.min : '')
    setCapacityMax(found ? found.max : '')
    setPage(1)
  }

  async function openVenueDetails(venue) {
    setDetailsVenue(venue)
    if (eventsByVenue[venue.id]) return
    setLoadingEventsId(venue.id)
    try {
      const res = await adminApi.getVenueEvents(venue.id)
      const list = Array.isArray(res) ? res : res?.data || []
      setEventsByVenue((prev) => ({ ...prev, [venue.id]: list }))
    } catch (err) {
      toast.error(err.message || 'Could not load venue events.')
    } finally {
      setLoadingEventsId(null)
    }
  }

  async function handleDelete(venue) {
    if (!window.confirm(`Delete venue "${venue.name}"? Linked events will keep their text but lose the venue link.`)) return
    try {
      await adminApi.deleteVenue(venue.id)
      toast.success(`Deleted "${venue.name}".`)
      setAllVenues([])
      await loadData()
    } catch (err) {
      toast.error(err.message || 'Could not delete venue.')
    }
  }

  async function handleLinkGroup(venueId, group, { confirmGrouped = true } = {}) {
    const variants = group.grouped_variants?.length > 1 ? group.grouped_variants : []
    if (confirmGrouped && variants.length > 1) {
      const ok = window.confirm(
        `Link ${group.count} event(s) from these ${variants.length} near-identical names to one venue?\n\n• ${variants.join('\n• ')}`,
      )
      if (!ok) return
    }
    try {
      await adminApi.linkVenue(venueId, {
        venue_names: group.raw_variants,
        event_ids: group.event_ids,
      })
      toast.success(`Linked ${group.count} event(s).`)
      setEventsByVenue({})
      setAllVenues([])
      await loadData()
    } catch (err) {
      toast.error(err.message || 'Could not link events.')
    }
  }

  function openCreateFromGroup(group) {
    setModalState({
      open: true,
      venue: null,
      initialValues: {
        name: group.venue_name,
        address: group.address || '',
        city: 'Hyderabad',
        aliases: (group.raw_variants || []).filter((v) => v !== group.venue_name),
      },
      linkAfterCreate: group,
    })
  }

  function handleUnmatchedPrimaryAction(group) {
    if (group.action_type === 'link' && group.suggestion?.id) {
      handleLinkGroup(group.suggestion.id, group)
      return
    }
    if (group.action_type === 'create') {
      openCreateFromGroup(group)
      return
    }
    setMatchGroup(group)
  }

  async function handleMarkTba(group) {
    try {
      await adminApi.markVenuesTba(group.event_ids)
      toast.success(`Marked ${group.count} event(s) as To be announced.`)
      await loadData()
    } catch (err) {
      toast.error(err.message || 'Could not mark events as TBA.')
    }
  }

  async function handleMergeConfirm(e) {
    e.preventDefault()
    if (!mergeSource || !mergeTargetId) return
    setMerging(true)
    try {
      await adminApi.mergeVenues({ source_ids: [mergeSource.id], target_id: mergeTargetId })
      toast.success(`Merged "${mergeSource.name}".`)
      setMergeSource(null)
      setMergeTargetId('')
      setEventsByVenue({})
      setAllVenues([])
      await loadData()
    } catch (err) {
      toast.error(err.message || 'Could not merge venues.')
    } finally {
      setMerging(false)
    }
  }

  const mergeTargets = useMemo(() => {
    const pool = allVenues.length > 0 ? allVenues : venues
    return pool.filter((v) => v.id !== mergeSource?.id)
  }, [allVenues, venues, mergeSource])

  const capacityPresetValue = findCapacityRangeValue(capacityMin, capacityMax)
  const totalVenues = pagination.total ?? venues.length
  const displayAllCount = allCount ?? totalVenues
  const activeDesktopTab = tab === 'unmatched' ? 'unmatched' : (incompleteOnly ? 'incomplete' : 'all')
  const showDesktopClear = Boolean(
    search
    || capacityMin !== ''
    || capacityMax !== ''
    || venueType
    || costType
    || incompleteOnly
    || sortOption !== 'name_asc',
  )

  function openFilterSheet() {
    setDraftSort(sortOption)
    setDraftCapacityPreset(capacityPresetValue)
    setDraftVenueType(venueType)
    setDraftCostType(costType)
    setDraftIncompleteOnly(incompleteOnly)
    setFiltersOpen(true)
  }

  function applyFilterSheet() {
    const found = CAPACITY_RANGE_OPTIONS.find((opt) => opt.value === draftCapacityPreset)
    setSortOption(draftSort)
    setCapacityMin(found ? found.min : '')
    setCapacityMax(found ? found.max : '')
    setVenueType(draftVenueType)
    setCostType(draftCostType)
    setIncompleteOnly(draftIncompleteOnly)
    setPage(1)
    setFiltersOpen(false)
  }

  function resetFilterSheet() {
    setDraftSort('name_asc')
    setDraftCapacityPreset('')
    setDraftVenueType('')
    setDraftCostType('')
    setDraftIncompleteOnly(false)
    setSortOption('name_asc')
    setCapacityMin('')
    setCapacityMax('')
    setVenueType('')
    setCostType('')
    setIncompleteOnly(false)
    setPage(1)
    setFiltersOpen(false)
  }
  const totalPages = pagination.total_pages ?? 1
  const currentPage = Math.min(page, totalPages)
  const startIndex = totalVenues === 0 ? 0 : (currentPage - 1) * pageSize

  function renderVenueMetaLine(v) {
    const missing = isVenueMissingDetails(v)
    return (
      <div className="venue-meta-row">
        <span className={v.capacity == null ? 'venue-not-specified' : undefined}>
          Capacity: {v.capacity != null ? v.capacity : 'Not specified'}
        </span>
        <span aria-hidden="true">·</span>
        <span className={!v.venue_type ? 'venue-not-specified' : undefined}>
          Type: {getVenueTypeLabel(v.venue_type)}
        </span>
        <span aria-hidden="true">·</span>
        <span className={!v.cost_type ? 'venue-not-specified' : undefined}>
          Cost: {getCostTypeLabel(v.cost_type)}
        </span>
        {missing && <span className="venue-incomplete-badge">Needs details</span>}
      </div>
    )
  }

  function formatMobileVenueMeta(v) {
    const parts = []
    if (v.venue_type) parts.push(getVenueTypeLabel(v.venue_type))
    if (v.capacity != null) parts.push(`${v.capacity} seats`)
    if (v.cost_type) parts.push(getCostTypeLabel(v.cost_type))
    const countText = `${v.event_count} ${v.event_count === 1 ? 'event' : 'events'}`
    return {
      hasDetails: parts.length > 0,
      detailsText: parts.length > 0 ? parts.join(' · ') : 'Details missing',
      countText,
    }
  }

  return (
    <div className="admin-page admin-venues-page ev-page vn-page">
      {/* Row 1: Heading + total count + Add venue */}
      <div className="admin-page-heading ev-heading">
        <div className="ev-heading-title">
          <h1>Venues</h1>
          <span className="ev-heading-count admin-desktop-only" aria-label={`${displayAllCount} total venues`}>
            {displayAllCount}
          </span>
        </div>
        <button
          type="button"
          className="admin-primary-button venue-add-btn ev-add-btn"
          aria-label="Add venue"
          onClick={() => setModalState({ open: true, venue: null, initialValues: null, linkAfterCreate: null })}
        >
          <Plus size={16} /><span className="venue-desktop-only">Add venue</span>
        </button>
      </div>

      {/* Desktop Row 2: Tabs with counts */}
      <div className="ev-tabs admin-desktop-only" role="tablist" aria-label="Venue tabs">
        <button
          type="button"
          role="tab"
          aria-selected={activeDesktopTab === 'all'}
          className={`ev-tab${activeDesktopTab === 'all' ? ' is-selected' : ''}`}
          onClick={() => {
            setTab('all')
            setIncompleteOnly(false)
            setPage(1)
          }}
        >
          <span>All</span>
          <span className="ev-tab-count">{displayAllCount}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeDesktopTab === 'unmatched'}
          className={`ev-tab${activeDesktopTab === 'unmatched' ? ' is-selected' : ''}`}
          onClick={() => setTab('unmatched')}
        >
          <span>Needs matching</span>
          <span className="ev-tab-count">{unmatched.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeDesktopTab === 'incomplete'}
          className={`ev-tab${activeDesktopTab === 'incomplete' ? ' is-selected' : ''}`}
          onClick={() => {
            setTab('all')
            setIncompleteOnly(true)
            setPage(1)
          }}
        >
          <span>Needs details</span>
          <span className="ev-tab-count">{facets.incomplete_count ?? 0}</span>
        </button>
      </div>

      {/* Desktop Row 3: Search, Capacity, Type, Cost, Clear filters, Sort */}
      {tab === 'all' && (
        <div className="ev-toolbar admin-desktop-only">
          <label className="admin-search ev-search">
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              placeholder="Search venues"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              aria-label="Search venues"
            />
          </label>
          <AdminDropdown
            labelPrefix="Capacity"
            value={capacityPresetValue}
            options={DESKTOP_CAPACITY_OPTIONS}
            onChange={(val) => handleCapacityPresetChange(val)}
            ariaLabel="Filter by capacity range"
          />
          <AdminDropdown
            labelPrefix="Type"
            value={venueType}
            options={DESKTOP_TYPE_OPTIONS}
            onChange={(val) => { setVenueType(val); setPage(1) }}
            ariaLabel="Filter by venue type"
          />
          <AdminDropdown
            labelPrefix="Cost"
            value={costType}
            options={DESKTOP_COST_OPTIONS}
            onChange={(val) => { setCostType(val); setPage(1) }}
            ariaLabel="Filter by cost type"
          />
          {showDesktopClear && (
            <button
              type="button"
              className="ev-clear-filters"
              onClick={() => {
                clearFilters()
                setSortOption('name_asc')
              }}
            >
              Clear filters
            </button>
          )}
          <div className="ev-sort-slot">
            <AdminDropdown
              labelPrefix="Sort"
              value={sortOption}
              options={DESKTOP_SORT_OPTIONS}
              onChange={(val) => { setSortOption(val); setPage(1) }}
              ariaLabel="Sort venues"
              align="right"
            />
          </div>
        </div>
      )}

      {/* Mobile controls (unchanged) */}
      <div className="event-library-controls admin-mobile-only">
        <div className="admin-filter-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'all'}
            className={`admin-filter-tab${tab === 'all' ? ' is-active' : ''}`}
            onClick={() => setTab('all')}
          >
            All ({displayAllCount})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'unmatched'}
            className={`admin-filter-tab${tab === 'unmatched' ? ' is-active' : ''}`}
            onClick={() => setTab('unmatched')}
          >
            Needs matching ({unmatched.length})
          </button>
        </div>

        {tab === 'all' && (
          <div className="venue-controls-right">
            <label className="admin-search">
              <Search size={16} />
              <input
                type="search"
                placeholder="Search venues"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
              />
            </label>
            <button
              type="button"
              className={`mobile-filters-toggle venue-mobile-filter-btn${filtersOpen ? ' is-open' : ''}`}
              aria-label="Filter and sort"
              onClick={openFilterSheet}
              aria-expanded={filtersOpen}
            >
              <SlidersHorizontal size={17} />
              {activeFilterCount > 0 && <span className="venue-filter-badge" aria-hidden="true">{activeFilterCount}</span>}
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="admin-alert" role="alert">
          <span>{error}</span>
          <button type="button" className="admin-inline-retry" onClick={() => loadData()}>Try again</button>
        </div>
      )}

      {loading ? (
        <div className="admin-skeleton-list" role="status" aria-label="Loading venues">
          {Array.from({ length: 5 }).map((_, idx) => <div key={idx} className="admin-skeleton-row" />)}
        </div>
      ) : tab === 'all' ? (
        venues.length === 0 ? (
          <div className="venue-empty-state">
            <p className="admin-muted">
              {hasActiveFilters ? 'No venues match the selected filters.' : 'No venues found.'}
            </p>
            {hasActiveFilters && (
              <button type="button" className="admin-secondary-button" onClick={clearFilters}>
                Clear filters
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="ev-table vn-table venue-desktop-only">
              <div className="vn-table-head" aria-hidden="true">
                <span>Venue</span>
                <span>Type</span>
                <span>Capacity</span>
                <span>Cost</span>
                <span className="vn-col-events">Events</span>
                <span className="ev-col-actions">Actions</span>
              </div>
              {venues.map((v) => {
                const isQuickEditing = quickEditId === v.id
                const missing = isVenueMissingDetails(v)
                return (
                  <div key={v.id} className="vn-table-row-wrap">
                    <div
                      className="vn-table-row is-clickable"
                      role="row"
                      tabIndex={0}
                      onClick={() => openVenueDetails(v)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && e.target === e.currentTarget) openVenueDetails(v)
                      }}
                    >
                      <div className="vn-cell-name">
                        <strong className="ev-row-title">{v.name}</strong>
                        {missing && (
                          <span
                            className="vn-missing-dot"
                            title="Missing venue details"
                            aria-label="Missing venue details"
                          />
                        )}
                      </div>
                      <div className="vn-cell-meta">{v.venue_type ? getVenueTypeLabel(v.venue_type) : '—'}</div>
                      <div className="vn-cell-meta vn-tabular">{v.capacity != null ? v.capacity : '—'}</div>
                      <div className="vn-cell-meta">{v.cost_type ? getCostTypeLabel(v.cost_type) : '—'}</div>
                      <div className="vn-cell-events vn-tabular">{v.event_count}</div>
                      <div className="ev-cell-actions" onClick={(e) => e.stopPropagation()}>
                        <div className="ev-row-menu-wrap">
                          <button
                            type="button"
                            className="ev-row-more-btn"
                            aria-label={`Actions for ${v.name}`}
                            aria-expanded={desktopMenuId === v.id}
                            aria-haspopup="menu"
                            onClick={() => setDesktopMenuId((curr) => (curr === v.id ? null : v.id))}
                          >
                            <MoreHorizontal size={17} />
                          </button>
                          {desktopMenuId === v.id && (
                            <div className="ev-row-menu" role="menu">
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setDesktopMenuId(null)
                                  openVenueDetails(v)
                                }}
                              >
                                <Eye size={14} /> View
                              </button>
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setDesktopMenuId(null)
                                  setModalState({ open: true, venue: v, initialValues: null, linkAfterCreate: null })
                                }}
                              >
                                <Pencil size={14} /> Edit
                              </button>
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setDesktopMenuId(null)
                                  setQuickEditId(isQuickEditing ? null : v.id)
                                }}
                              >
                                <SlidersHorizontal size={14} /> {isQuickEditing ? 'Close quick fill' : 'Quick fill'}
                              </button>
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setDesktopMenuId(null)
                                  setMergeSource(v)
                                  setMergeTargetId('')
                                }}
                              >
                                <GitMerge size={14} /> Merge
                              </button>
                              <button
                                type="button"
                                role="menuitem"
                                className="is-danger"
                                onClick={() => {
                                  setDesktopMenuId(null)
                                  handleDelete(v)
                                }}
                              >
                                <Trash2 size={14} /> Delete
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                    {isQuickEditing && (
                      <div className="vn-quick-fill-wrap">
                        <VenueQuickFillForm
                          venue={v}
                          onCancel={() => setQuickEditId(null)}
                          onSaved={async () => {
                            setQuickEditId(null)
                            setAllVenues([])
                            await loadData()
                          }}
                        />
                      </div>
                    )}
                  </div>
                )
              })}
            </div>

            <div className="venue-mobile-list">
              {venues.map((v) => {
                const isQuickEditing = quickEditId === v.id
                const isMenuOpen = mobileMenuId === v.id
                return (
                  <article key={v.id} className="venue-mobile-row">
                    <div
                      className="venue-mobile-row-main"
                      role="button"
                      tabIndex={0}
                      onClick={() => {
                        setMobileMenuId(null)
                        openVenueDetails(v)
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          setMobileMenuId(null)
                          openVenueDetails(v)
                        }
                      }}
                    >
                      <div className="venue-mobile-row-top">
                        <strong className="venue-mobile-row-name">{v.name}</strong>
                        <div className="venue-mobile-menu-wrap" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            className="venue-mobile-more-btn"
                            aria-label={`Actions for ${v.name}`}
                            aria-expanded={isMenuOpen}
                            onClick={() => setMobileMenuId(isMenuOpen ? null : v.id)}
                          >
                            <MoreHorizontal size={18} />
                          </button>
                          {isMenuOpen && (
                            <div className="venue-mobile-menu" role="menu">
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setMobileMenuId(null)
                                  openVenueDetails(v)
                                }}
                              >
                                <Eye size={14} /> View details
                              </button>
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setMobileMenuId(null)
                                  setModalState({ open: true, venue: v, initialValues: null, linkAfterCreate: null })
                                }}
                              >
                                <Pencil size={14} /> Edit
                              </button>
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setMobileMenuId(null)
                                  setQuickEditId(isQuickEditing ? null : v.id)
                                }}
                              >
                                <SlidersHorizontal size={14} /> {isQuickEditing ? 'Close quick fill' : 'Quick fill'}
                              </button>
                              <button
                                type="button"
                                role="menuitem"
                                className="is-danger"
                                onClick={() => {
                                  setMobileMenuId(null)
                                  handleDelete(v)
                                }}
                              >
                                <Trash2 size={14} /> Delete
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                    {isQuickEditing && (
                      <VenueQuickFillForm
                        venue={v}
                        onCancel={() => setQuickEditId(null)}
                        onSaved={async () => {
                          setQuickEditId(null)
                          setAllVenues([])
                          await loadData()
                        }}
                      />
                    )}
                  </article>
                )
              })}
            </div>

            <nav className="ev-pagination venue-desktop-only" aria-label="Venue pages">
              <button
                type="button"
                className="admin-secondary-button ev-btn-compact"
                disabled={currentPage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft size={14} /> Previous
              </button>
              <span className="ev-pagination-label">Page {currentPage} of {totalPages}</span>
              <button
                type="button"
                className="admin-secondary-button ev-btn-compact"
                disabled={currentPage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Next <ChevronRight size={14} />
              </button>
            </nav>

            <div className="venue-pagination venue-mobile-only">
              <div className="venue-pagination-controls">
                <button
                  type="button"
                  className="admin-secondary-button"
                  disabled={currentPage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft size={14} /> Previous
                </button>
                <span className="venue-pagination-page">{currentPage} of {totalPages}</span>
                <button
                  type="button"
                  className="admin-secondary-button"
                  disabled={currentPage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Next <ChevronRight size={14} />
                </button>
              </div>
            </div>
          </>
        )
      ) : unmatched.length === 0 ? (
        <p className="admin-muted">All venues are matched.</p>
      ) : (
        <>
          <div className="ev-table vn-unmatched-table venue-desktop-only">
            <div className="vn-unmatched-head" aria-hidden="true">
              <span>Venue &amp; Events</span>
              <span>Suggestion</span>
              <span className="vn-col-events">Events</span>
              <span className="ev-col-actions">Action</span>
            </div>
            {unmatched.map((group) => {
              const isMenuOpen = unmatchedMenuId === group.venue_name
              const primaryLabel = group.action_label || (group.suggestion?.name ? `Link to ${group.suggestion.name}` : 'Check manually')
              return (
                <div key={group.venue_name} className="vn-unmatched-row">
                  <div className="ev-row-copy">
                    <strong className="ev-row-title">{group.venue_name}</strong>
                    <span className="ev-row-sub">
                      {group.grouped_variants?.length > 1
                        ? `Grouped: ${group.grouped_variants.join(' / ')}`
                        : group.event_names.slice(0, 2).join(', ') + (group.event_names.length > 2 ? ` (+${group.event_names.length - 2} more)` : '')}
                    </span>
                  </div>
                  <div className="vn-cell-meta">
                    {group.suggestion ? `${group.suggestion.name} (${Math.round(group.suggestion.confidence * 100)}%)` : '—'}
                  </div>
                  <div className="vn-cell-events vn-tabular">{group.count}</div>
                  <div className="vn-unmatched-row-actions">
                    <button
                      type="button"
                      className="admin-primary-button ev-btn-compact"
                      onClick={() => handleUnmatchedPrimaryAction(group)}
                    >
                      {primaryLabel}
                    </button>
                    <div className="ev-row-menu-wrap">
                      <button
                        type="button"
                        className="ev-row-more-btn"
                        aria-label={`More actions for ${group.venue_name}`}
                        aria-expanded={isMenuOpen}
                        aria-haspopup="menu"
                        onClick={() => setUnmatchedMenuId(isMenuOpen ? null : group.venue_name)}
                      >
                        <MoreHorizontal size={17} />
                      </button>
                      {isMenuOpen && (
                        <div className="ev-row-menu" role="menu">
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setUnmatchedMenuId(null)
                              handleMarkTba(group)
                            }}
                          >
                            Mark TBA
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setUnmatchedMenuId(null)
                              setMatchGroup(group)
                            }}
                          >
                            Choose another venue
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>

          <div className="venue-unmatched-mobile-list venue-mobile-only">
            {unmatched.map((group) => {
              const firstEvent = group.event_names?.[0] || ''
              const extraCount = Math.max(0, (group.event_names?.length || 0) - 1)
              const isMenuOpen = unmatchedMenuId === group.venue_name
              const primaryLabel = group.action_label || (group.suggestion?.name ? `Link to ${group.suggestion.name}` : 'Check manually')
              return (
                <article key={group.venue_name} className="venue-unmatched-mobile-row">
                  <div className="venue-unmatched-mobile-top">
                    <strong className="venue-unmatched-mobile-name">{group.venue_name}</strong>
                    <span className="venue-unmatched-mobile-count">
                      {group.count} {group.count === 1 ? 'event' : 'events'}
                    </span>
                  </div>
                  {group.grouped_variants?.length > 1 && (
                    <p className="venue-unmatched-grouped">
                      Grouped: {group.grouped_variants.join(' / ')}
                    </p>
                  )}
                  {firstEvent && (
                    <p className="venue-unmatched-mobile-event">
                      {firstEvent}{extraCount > 0 ? ` +${extraCount} more` : ''}
                    </p>
                  )}
                  {group.suggestion && (
                    <p className="venue-unmatched-mobile-suggestion">
                      Suggested: {group.suggestion.name} · {Math.round(group.suggestion.confidence * 100)}%
                    </p>
                  )}
                  <div className="venue-unmatched-mobile-actions venue-unmatched-mobile-actions--single">
                    <button
                      type="button"
                      className="admin-primary-button"
                      onClick={() => handleUnmatchedPrimaryAction(group)}
                    >
                      {primaryLabel}
                    </button>
                    <div className="venue-mobile-menu-wrap">
                      <button
                        type="button"
                        className="venue-mobile-more-btn venue-unmatched-more-btn"
                        aria-label={`More actions for ${group.venue_name}`}
                        aria-expanded={isMenuOpen}
                        onClick={() => setUnmatchedMenuId(isMenuOpen ? null : group.venue_name)}
                      >
                        <MoreHorizontal size={18} />
                      </button>
                      {isMenuOpen && (
                        <div className="venue-mobile-menu" role="menu">
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setUnmatchedMenuId(null)
                              handleMarkTba(group)
                            }}
                          >
                            Mark TBA
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setUnmatchedMenuId(null)
                              setMatchGroup(group)
                            }}
                          >
                            Choose another venue
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </article>
              )
            })}
          </div>
        </>
      )}

      {filtersOpen && (
        <div
          className="venue-mobile-sheet-overlay"
          role="presentation"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setFiltersOpen(false)
          }}
        >
          <section className="venue-mobile-sheet" role="dialog" aria-modal="true" aria-labelledby="venue-sheet-title">
            <div className="venue-mobile-sheet-head">
              <h2 id="venue-sheet-title">Filter &amp; sort</h2>
              <button type="button" onClick={() => setFiltersOpen(false)} aria-label="Close">
                <X size={18} />
              </button>
            </div>
            <div className="venue-mobile-sheet-body">
              <label className="admin-field">
                Sort by
                <select
                  value={draftSort}
                  onChange={(e) => setDraftSort(e.target.value)}
                >
                  <option value="name_asc">Name: A to Z</option>
                  <option value="name_desc">Name: Z to A</option>
                  <option value="capacity_desc">Capacity: High to low</option>
                  <option value="capacity_asc">Capacity: Low to high</option>
                  <option value="events_desc">Most events</option>
                  <option value="events_asc">Least events</option>
                  <option value="created_desc">Recently added</option>
                  <option value="created_asc">Oldest added</option>
                </select>
              </label>
              <label className="admin-field">
                Capacity
                <select
                  value={draftCapacityPreset}
                  onChange={(e) => setDraftCapacityPreset(e.target.value)}
                >
                  {CAPACITY_RANGE_OPTIONS.map((opt) => (
                    <option key={opt.value || 'any'} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </label>
              <label className="admin-field">
                Venue type
                <select
                  value={draftVenueType}
                  onChange={(e) => setDraftVenueType(e.target.value)}
                >
                  <option value="">All venue types</option>
                  {VENUE_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </label>
              <label className="admin-field">
                Cost type
                <select
                  value={draftCostType}
                  onChange={(e) => setDraftCostType(e.target.value)}
                >
                  <option value="">All cost types</option>
                  {COST_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </label>
              {(facets.incomplete_count > 0 || draftIncompleteOnly) && (
                <button
                  type="button"
                  aria-pressed={draftIncompleteOnly}
                  className={`venue-amenity-pill${draftIncompleteOnly ? ' is-selected' : ''}`}
                  onClick={() => setDraftIncompleteOnly((prev) => !prev)}
                >
                  Needs details ({facets.incomplete_count ?? 0})
                </button>
              )}
            </div>
            <div className="venue-mobile-sheet-footer">
              <button
                type="button"
                className="admin-secondary-button"
                onClick={resetFilterSheet}
              >
                Reset
              </button>
              <button
                type="button"
                className="admin-primary-button"
                onClick={applyFilterSheet}
              >
                Apply
              </button>
            </div>
          </section>
        </div>
      )}

      <VenueDetailsModal
        open={Boolean(detailsVenue)}
        venue={detailsVenue}
        events={detailsVenue ? (eventsByVenue[detailsVenue.id] || []) : []}
        loadingEvents={Boolean(detailsVenue && loadingEventsId === detailsVenue.id)}
        onClose={() => setDetailsVenue(null)}
        onEdit={(v) => setModalState({ open: true, venue: v, initialValues: null, linkAfterCreate: null })}
      />

      <VenueMatchModal
        open={Boolean(matchGroup)}
        group={matchGroup}
        venues={allVenues.length > 0 ? allVenues : venues}
        onClose={() => setMatchGroup(null)}
        onLinkVenue={handleLinkGroup}
        onCreateNew={(group) => setModalState({
          open: true,
          venue: null,
          initialValues: {
            name: group.venue_name,
            address: group.address || '',
            city: 'Hyderabad',
            aliases: (group.raw_variants || []).filter((v) => v !== group.venue_name),
          },
          linkAfterCreate: group,
        })}
        onMarkTba={handleMarkTba}
      />

      <VenueFormModal
        open={modalState.open}
        venue={modalState.venue}
        initialValues={modalState.initialValues}
        onClose={() => setModalState({ open: false, venue: null, initialValues: null, linkAfterCreate: null })}
        onSaved={async (created) => {
          setAllVenues([])
          if (modalState.linkAfterCreate && created?.id) {
            await handleLinkGroup(created.id, modalState.linkAfterCreate)
          } else {
            setEventsByVenue({})
            await loadData()
          }
        }}
      />

      {mergeSource && (
        <div
          className="event-preview-overlay"
          role="presentation"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !merging) setMergeSource(null)
          }}
        >
          <section className="event-preview-modal community-modal" role="dialog" aria-modal="true" aria-labelledby="merge-venue-title">
            <div className="event-preview-top">
              <span className="admin-eyebrow">MERGE VENUE</span>
              <button type="button" onClick={() => setMergeSource(null)} disabled={merging} aria-label="Close">
                <X size={16} />
              </button>
            </div>
            <h2 id="merge-venue-title" className="community-modal-title">Merge "{mergeSource.name}"</h2>
            <p className="community-modal-copy">
              All {mergeSource.event_count} event(s) and aliases from "{mergeSource.name}" will move into the target venue, and "{mergeSource.name}" will be added as an alias and removed.
            </p>
            <form onSubmit={handleMergeConfirm} style={{ display: 'grid', gap: 12 }}>
              <label className="admin-field">
                Target venue
                <select
                  required
                  value={mergeTargetId}
                  onChange={(e) => setMergeTargetId(e.target.value)}
                  disabled={merging}
                >
                  <option value="">Choose target venue…</option>
                  {mergeTargets.map((v) => (
                    <option key={v.id} value={v.id}>{v.name}</option>
                  ))}
                </select>
              </label>
              <div className="community-modal-actions">
                <button type="button" className="admin-secondary-button" onClick={() => setMergeSource(null)} disabled={merging}>
                  Cancel
                </button>
                <button type="submit" className="admin-primary-button" disabled={merging || !mergeTargetId}>
                  {merging ? 'Merging…' : 'Confirm merge'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  )
}
