import { useCallback, useEffect, useId, useMemo, useState } from 'react'
import {
  Check,
  ChevronRight,
  Eye,
  Filter,
  GitMerge,
  Link2,
  LoaderCircle,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { toast } from 'react-toastify'
import { VenueDetailsModal } from '../../components/admin/VenueDetailsModal.jsx'
import { VenueFormModal } from '../../components/admin/VenueFormModal.jsx'
import { VenueMatchModal } from '../../components/admin/VenueMatchModal.jsx'
import {
  AMENITY_OPTIONS,
  CAPACITY_RANGE_OPTIONS,
  COMMON_HYDERABAD_AREAS,
  COST_TYPE_OPTIONS,
  VENUE_TYPE_OPTIONS,
  getAmenityLabel,
  getCostTypeLabel,
  getVenueTypeLabel,
} from '../../config/venueOptions.js'
import { adminApi } from '../../services/adminApi.js'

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

function parseAmenitiesParam(raw) {
  if (!raw) return []
  const allowed = new Set(AMENITY_OPTIONS.map((item) => item.value))
  return [...new Set(raw.split(',').map((s) => s.trim()).filter((s) => allowed.has(s)))]
}

function findCapacityRangeValue(minStr, maxStr) {
  const match = CAPACITY_RANGE_OPTIONS.find(
    (opt) => opt.value !== '' && opt.min === String(minStr || '') && opt.max === String(maxStr || ''),
  )
  return match ? match.value : ''
}

function isVenueMissingDetails(venue) {
  return !venue.area
    || venue.capacity === null
    || venue.capacity === undefined
    || !venue.venue_type
    || !venue.cost_type
    || !Array.isArray(venue.amenities)
    || venue.amenities.length === 0
}

function VenueQuickFillForm({ venue, areaSuggestions, onCancel, onSaved }) {
  const datalistId = useId()
  const [area, setArea] = useState(venue.area || '')
  const [capacity, setCapacity] = useState(venue.capacity != null ? String(venue.capacity) : '')
  const [venueType, setVenueType] = useState(venue.venue_type || '')
  const [costType, setCostType] = useState(venue.cost_type || '')
  const [amenities, setAmenities] = useState(Array.isArray(venue.amenities) ? venue.amenities : [])
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')

  function toggleAmenity(val) {
    setAmenities((prev) => (prev.includes(val) ? prev.filter((item) => item !== val) : [...prev, val]))
  }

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
        area: area.trim() || null,
        capacity: parsedCapacity,
        venue_type: venueType || null,
        cost_type: costType || null,
        amenities: amenities.length > 0 ? amenities : null,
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
          <span>Area</span>
          <input
            type="text"
            list={datalistId}
            disabled={saving}
            value={area}
            onChange={(e) => setArea(e.target.value)}
            placeholder="e.g. HITEC City"
          />
          <datalist id={datalistId}>
            {areaSuggestions.map((item) => <option key={item} value={item} />)}
          </datalist>
        </label>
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
        <div className="venue-amenity-pills" role="group" aria-label={`Amenities for ${venue.name}`}>
          {AMENITY_OPTIONS.map((opt) => {
            const active = amenities.includes(opt.value)
            return (
              <button
                key={opt.value}
                type="button"
                disabled={saving}
                aria-pressed={active}
                className={`venue-amenity-pill${active ? ' is-selected' : ''}`}
                onClick={() => toggleAmenity(opt.value)}
              >
                {opt.label}
              </button>
            )
          })}
        </div>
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
  const [facets, setFacets] = useState({ areas: [], incomplete_count: 0 })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const initialSearch = searchParams.get('search') || ''
  const [searchInput, setSearchInput] = useState(initialSearch)
  const [search, setSearch] = useState(initialSearch)
  const [area, setArea] = useState(() => searchParams.get('area') || '')
  const [capacityMin, setCapacityMin] = useState(() => searchParams.get('capacity_min') || '')
  const [capacityMax, setCapacityMax] = useState(() => searchParams.get('capacity_max') || '')
  const [venueType, setVenueType] = useState(() => searchParams.get('venue_type') || '')
  const [costType, setCostType] = useState(() => searchParams.get('cost_type') || '')
  const [amenities, setAmenities] = useState(() => parseAmenitiesParam(searchParams.get('amenities')))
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
    if (area) next.set('area', area)
    if (capacityMin !== '') next.set('capacity_min', capacityMin)
    if (capacityMax !== '') next.set('capacity_max', capacityMax)
    if (venueType) next.set('venue_type', venueType)
    if (costType) next.set('cost_type', costType)
    if (amenities.length > 0) next.set('amenities', amenities.join(','))
    if (incompleteOnly) next.set('incomplete', 'true')
    if (sortOption !== 'name_asc') next.set('sort', sortOption)
    if (page > 1) next.set('page', String(page))
    if (pageSize !== 20) next.set('size', String(pageSize))
    if (searchParams.get('edit')) next.set('edit', searchParams.get('edit'))
    setSearchParams(next, { replace: true })
  }, [
    tab,
    search,
    area,
    capacityMin,
    capacityMax,
    venueType,
    costType,
    amenities,
    incompleteOnly,
    sortOption,
    page,
    pageSize,
    setSearchParams,
  ]) // eslint-disable-line react-hooks/exhaustive-deps

  const hasActiveFilters = Boolean(
    search
    || area
    || capacityMin !== ''
    || capacityMax !== ''
    || venueType
    || costType
    || amenities.length > 0
    || incompleteOnly,
  )

  const activeFilterCount = [
    Boolean(area),
    capacityMin !== '' || capacityMax !== '',
    Boolean(venueType),
    Boolean(costType),
    amenities.length > 0,
    incompleteOnly,
  ].filter(Boolean).length

  const areaSuggestions = useMemo(() => {
    const seen = new Set()
    const merged = []
    for (const raw of [...(facets.areas || []), ...COMMON_HYDERABAD_AREAS]) {
      const trimmed = String(raw || '').trim()
      if (!trimmed) continue
      const key = trimmed.toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      merged.push(trimmed)
    }
    return merged.sort((a, b) => a.localeCompare(b))
  }, [facets.areas])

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
          area,
          capacity_min: capacityMin,
          capacity_max: capacityMax,
          venue_type: venueType,
          cost_type: costType,
          amenities,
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
      setFacets(venuesRes?.facets || { areas: [], incomplete_count: 0 })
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
    area,
    capacityMin,
    capacityMax,
    venueType,
    costType,
    amenities,
    incompleteOnly,
    page,
    pageSize,
  ]) // eslint-disable-line react-hooks/exhaustive-deps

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
    setArea('')
    setCapacityMin('')
    setCapacityMax('')
    setVenueType('')
    setCostType('')
    setAmenities([])
    setIncompleteOnly(false)
    setPage(1)
  }

  function handleCapacityPresetChange(presetValue) {
    const found = CAPACITY_RANGE_OPTIONS.find((opt) => opt.value === presetValue)
    setCapacityMin(found ? found.min : '')
    setCapacityMax(found ? found.max : '')
    setPage(1)
  }

  function toggleAmenityFilter(value) {
    setAmenities((prev) => (
      prev.includes(value) ? prev.filter((item) => item !== value) : [...prev, value]
    ))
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

  async function handleLinkGroup(venueId, group) {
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
  const totalPages = pagination.total_pages ?? 1
  const currentPage = Math.min(page, totalPages)
  const startIndex = totalVenues === 0 ? 0 : (currentPage - 1) * pageSize

  const areaDropdownOptions = useMemo(() => {
    const list = [...(facets.areas || [])]
    if (area && !list.some((a) => a.toLowerCase() === area.toLowerCase())) {
      list.unshift(area)
    }
    return list
  }, [facets.areas, area])

  function renderVenueMetaLine(v) {
    const missing = isVenueMissingDetails(v)
    return (
      <div className="venue-meta-row">
        <span className={!v.area ? 'venue-not-specified' : undefined}>
          Area: {v.area || 'Not specified'}
        </span>
        <span aria-hidden="true">·</span>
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
        <span aria-hidden="true">·</span>
        <span className={!v.amenities?.length ? 'venue-not-specified' : undefined}>
          Amenities: {v.amenities?.length ? v.amenities.map(getAmenityLabel).join(', ') : 'Not specified'}
        </span>
        {missing && <span className="venue-incomplete-badge">Needs details</span>}
      </div>
    )
  }

  return (
    <div className="admin-page admin-venues-page">
      <div className="admin-page-heading">
        <div>
          <span className="admin-eyebrow">DIRECTORY</span>
          <h1>Venues</h1>
          <p>Canonical Hyderabad venues, facility details, aliases, and event matching.</p>
        </div>
        <button
          type="button"
          className="admin-primary-button"
          onClick={() => setModalState({ open: true, venue: null, initialValues: null, linkAfterCreate: null })}
        >
          <Plus size={15} /> Add venue
        </button>
      </div>

      <div className="event-library-controls">
        <div className="admin-filter-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'all'}
            className={`admin-filter-tab${tab === 'all' ? ' is-active' : ''}`}
            onClick={() => setTab('all')}
          >
            All venues ({totalVenues})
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
                placeholder="Search venues, areas, or aliases…"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
              />
            </label>
            <select
              className="venue-sort-select"
              aria-label="Sort venues"
              value={sortOption}
              onChange={(e) => {
                setSortOption(e.target.value)
                setPage(1)
              }}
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
          </div>
        )}
      </div>

      {tab === 'all' && (
        <section className="venue-filter-bar" aria-label="Filter venues">
          <div className="venue-filter-row">
            <span className="venue-filter-label">
              <Filter size={14} /> Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
            </span>
            <select
              className="venue-filter-select"
              aria-label="Filter by area"
              value={area}
              onChange={(e) => {
                setArea(e.target.value)
                setPage(1)
              }}
            >
              <option value="">All areas</option>
              {areaDropdownOptions.map((item) => (
                <option key={item} value={item}>{item}</option>
              ))}
            </select>
            <select
              className="venue-filter-select"
              aria-label="Filter by capacity range"
              value={capacityPresetValue}
              onChange={(e) => handleCapacityPresetChange(e.target.value)}
            >
              {CAPACITY_RANGE_OPTIONS.map((opt) => (
                <option key={opt.value || 'any'} value={opt.value}>{opt.label}</option>
              ))}
            </select>
            <select
              className="venue-filter-select"
              aria-label="Filter by venue type"
              value={venueType}
              onChange={(e) => {
                setVenueType(e.target.value)
                setPage(1)
              }}
            >
              <option value="">All venue types</option>
              {VENUE_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
            <select
              className="venue-filter-select"
              aria-label="Filter by cost type"
              value={costType}
              onChange={(e) => {
                setCostType(e.target.value)
                setPage(1)
              }}
            >
              <option value="">All cost types</option>
              {COST_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
            {(facets.incomplete_count > 0 || incompleteOnly) && (
              <button
                type="button"
                aria-pressed={incompleteOnly}
                className={`venue-amenity-pill${incompleteOnly ? ' is-selected' : ''}`}
                onClick={() => {
                  setIncompleteOnly((prev) => !prev)
                  setPage(1)
                }}
              >
                Needs details ({facets.incomplete_count ?? 0})
              </button>
            )}
            {hasActiveFilters && (
              <button type="button" className="venue-clear-filters-btn" onClick={clearFilters}>
                <X size={13} /> Clear filters
              </button>
            )}
          </div>
          <div className="venue-filter-amenities">
            <span className="venue-filter-sublabel">Amenities:</span>
            <div className="venue-amenity-pills" role="group" aria-label="Filter by amenities">
              {AMENITY_OPTIONS.map((opt) => {
                const selected = amenities.includes(opt.value)
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={selected}
                    className={`venue-amenity-pill${selected ? ' is-selected' : ''}`}
                    onClick={() => toggleAmenityFilter(opt.value)}
                  >
                    {opt.label}
                  </button>
                )
              })}
            </div>
          </div>
        </section>
      )}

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
            <div className="venue-desktop-list">
              {venues.map((v) => {
                const isQuickEditing = quickEditId === v.id
                return (
                  <article key={v.id} className="venue-desktop-card-wrap">
                    <div className="venue-desktop-card" onClick={() => openVenueDetails(v)}>
                      <button
                        type="button"
                        className="venue-desktop-card-main"
                        onClick={(e) => {
                          e.stopPropagation()
                          openVenueDetails(v)
                        }}
                      >
                        <strong>{v.name}</strong>
                        {renderVenueMetaLine(v)}
                      </button>
                      <div className="venue-desktop-card-right" onClick={(e) => e.stopPropagation()}>
                        <span className="venue-count-pill">
                          {v.event_count} {v.event_count === 1 ? 'event' : 'events'}
                        </span>
                        <div className="venue-row-actions">
                          <button
                            type="button"
                            className={`admin-secondary-button venue-quick-fill-btn${isQuickEditing ? ' is-active' : ''}`}
                            onClick={() => setQuickEditId(isQuickEditing ? null : v.id)}
                          >
                            <SlidersHorizontal size={13} /> {isQuickEditing ? 'Close' : 'Quick fill'}
                          </button>
                          <button
                            type="button"
                            className="admin-icon-button"
                            aria-label={`View ${v.name}`}
                            onClick={() => openVenueDetails(v)}
                          >
                            <Eye size={14} />
                          </button>
                          <button
                            type="button"
                            className="admin-icon-button"
                            aria-label={`Edit ${v.name}`}
                            onClick={() => setModalState({ open: true, venue: v, initialValues: null, linkAfterCreate: null })}
                          >
                            <Pencil size={14} />
                          </button>
                          <button
                            type="button"
                            className="admin-icon-button"
                            aria-label={`Merge ${v.name}`}
                            onClick={() => {
                              setMergeSource(v)
                              setMergeTargetId('')
                            }}
                          >
                            <GitMerge size={14} />
                          </button>
                          <button
                            type="button"
                            className="admin-icon-button"
                            aria-label={`Delete ${v.name}`}
                            onClick={() => handleDelete(v)}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                        <ChevronRight size={15} className="venue-desktop-card-chevron" aria-hidden="true" />
                      </div>
                    </div>
                    {isQuickEditing && (
                      <VenueQuickFillForm
                        venue={v}
                        areaSuggestions={areaSuggestions}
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

            <div className="venue-mobile-list">
              {venues.map((v) => {
                const isQuickEditing = quickEditId === v.id
                return (
                  <article key={v.id} className="venue-mobile-card">
                    <button
                      type="button"
                      className="venue-mobile-card-head"
                      onClick={() => openVenueDetails(v)}
                    >
                      <div className="venue-mobile-card-title">
                        <strong>{v.name}</strong>
                        <small className={!v.area && v.capacity == null ? 'venue-not-specified' : undefined}>
                          {v.area || 'Area: Not specified'} · {v.capacity != null ? `${v.capacity} cap` : 'Capacity: Not specified'}
                        </small>
                      </div>
                      <div className="venue-mobile-card-meta">
                        <span className="venue-count-pill">{v.event_count} {v.event_count === 1 ? 'event' : 'events'}</span>
                        <ChevronRight size={15} />
                      </div>
                    </button>
                    <div className="venue-mobile-card-body">
                      {renderVenueMetaLine(v)}
                      <div className="venue-mobile-actions">
                        <button
                          type="button"
                          className="admin-secondary-button"
                          onClick={() => setQuickEditId(isQuickEditing ? null : v.id)}
                        >
                          <SlidersHorizontal size={13} /> {isQuickEditing ? 'Close' : 'Quick fill'}
                        </button>
                        <button
                          type="button"
                          className="admin-secondary-button"
                          onClick={() => setModalState({ open: true, venue: v, initialValues: null, linkAfterCreate: null })}
                        >
                          <Pencil size={13} /> Edit
                        </button>
                        <button
                          type="button"
                          className="admin-secondary-button"
                          onClick={() => handleDelete(v)}
                        >
                          <Trash2 size={13} /> Delete
                        </button>
                      </div>
                      {isQuickEditing && (
                        <VenueQuickFillForm
                          venue={v}
                          areaSuggestions={areaSuggestions}
                          onCancel={() => setQuickEditId(null)}
                          onSaved={async () => {
                            setQuickEditId(null)
                            setAllVenues([])
                            await loadData()
                          }}
                        />
                      )}
                    </div>
                  </article>
                )
              })}
            </div>

            <div className="venue-pagination">
              <span>
                Showing {startIndex + 1}–{Math.min(startIndex + venues.length, totalVenues)} of {totalVenues} {totalVenues === 1 ? 'venue' : 'venues'}
              </span>
              <div className="venue-pagination-controls">
                <button
                  type="button"
                  className="admin-secondary-button"
                  disabled={currentPage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </button>
                <span className="venue-pagination-page">
                  Page {currentPage} of {totalPages}
                </span>
                <button
                  type="button"
                  className="admin-secondary-button"
                  disabled={currentPage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Next
                </button>
              </div>
              <label className="venue-page-size-label">
                Rows per page
                <select
                  className="venue-page-size-select"
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value))
                    setPage(1)
                  }}
                >
                  <option value={10}>10</option>
                  <option value={20}>20</option>
                  <option value={50}>50</option>
                </select>
              </label>
            </div>
          </>
        )
      ) : unmatched.length === 0 ? (
        <p className="admin-muted">All non-generic event venues are matched.</p>
      ) : (
        <div className="venue-unmatched-list">
          {unmatched.map((group) => (
            <article key={group.venue_name} className="venue-unmatched-card">
              <div className="venue-unmatched-info">
                <div className="venue-unmatched-head">
                  <strong>{group.venue_name}</strong>
                  <span className="venue-count-pill">{group.count} event{group.count === 1 ? '' : 's'}</span>
                </div>
                {group.address && <p className="venue-unmatched-addr">{group.address}</p>}
                <p className="venue-unmatched-events">
                  Events: {group.event_names.slice(0, 4).join(', ')}
                  {group.event_names.length > 4 ? ` (+${group.event_names.length - 4} more)` : ''}
                </p>
                {group.suggestion && (
                  <p className="venue-unmatched-suggestion">
                    Suggested: <strong>{group.suggestion.name}</strong> ({Math.round(group.suggestion.confidence * 100)}% match)
                  </p>
                )}
              </div>

              <div className="venue-unmatched-actions">
                <button
                  type="button"
                  className="admin-primary-button"
                  onClick={() => setMatchGroup(group)}
                >
                  <Link2 size={14} /> Match Venue
                </button>
                <button
                  type="button"
                  className="admin-secondary-button"
                  onClick={() => handleMarkTba(group)}
                >
                  Mark as TBA
                </button>
              </div>
            </article>
          ))}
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
        knownAreas={facets.areas || []}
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
