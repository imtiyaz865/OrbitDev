import { resolveApiBaseUrl } from '../config/csp.js'

const ENV = import.meta.env || {}
const API_BASE_URL = resolveApiBaseUrl(ENV.VITE_API_BASE_URL)
const SUPABASE_URL = (ENV.VITE_SUPABASE_URL || '').replace(/\/$/, '')
const PUBLIC_DATA_URL = (
  ENV.VITE_PUBLIC_DATA_URL
  || (SUPABASE_URL ? `${SUPABASE_URL}/storage/v1/object/public/public-data` : '')
).replace(/\/$/, '')

const CACHE_TTL_MS = 60_000
const STALE_TTL_MS = 5 * 60_000
const SNAPSHOT_MAX_AGE_MS = 24 * 60 * 60_000
const MAX_CACHE_ENTRIES = 100
const COLD_START_NOTICE_MS = 3000
const MAX_WAKE_RETRY_MS = 60_000
const RETRY_DELAYS_MS = [2000, 4000, 7000, 10000, 12000, 12000, 13000]

const responseCache = new Map()
const inFlightRequests = new Map()
const wakeListeners = new Set()
let slowRequestCount = 0
let preloadedSnapshot = false

export function onServerWakeChange(listener) {
  wakeListeners.add(listener)
  listener(slowRequestCount > 0)
  return () => wakeListeners.delete(listener)
}

function notifyWaking(isWaking) {
  for (const listener of wakeListeners) {
    try {
      listener(isWaking)
    } catch {
      // Ignore listener errors
    }
  }
}

export function preloadSnapshot() {
  if (preloadedSnapshot || typeof document === 'undefined' || !PUBLIC_DATA_URL) return
  preloadedSnapshot = true
  try {
    const origin = new URL(PUBLIC_DATA_URL).origin
    if (!document.querySelector(`link[rel="preconnect"][href="${origin}"]`)) {
      const preconnect = document.createElement('link')
      preconnect.rel = 'preconnect'
      preconnect.href = origin
      preconnect.crossOrigin = 'anonymous'
      document.head.appendChild(preconnect)
    }
    const href = `${PUBLIC_DATA_URL}/events.json`
    if (!document.querySelector(`link[rel="preload"][href="${href}"]`)) {
      const preload = document.createElement('link')
      preload.rel = 'preload'
      preload.as = 'fetch'
      preload.href = href
      preload.crossOrigin = 'anonymous'
      document.head.appendChild(preload)
    }
  } catch {
    // Ignore invalid URL
  }
}

function waitWithSignal(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'))
      return
    }
    const timer = window.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    const onAbort = () => {
      window.clearTimeout(timer)
      reject(new DOMException('Aborted', 'AbortError'))
    }
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

async function fetchWithRetry(url, { signal } = {}) {
  const startedAt = Date.now()
  let didNotifySlow = false
  const slowTimer = window.setTimeout(() => {
    didNotifySlow = true
    slowRequestCount += 1
    if (slowRequestCount === 1) notifyWaking(true)
  }, COLD_START_NOTICE_MS)

  try {
    for (let attempt = 0; ; attempt += 1) {
      try {
        const response = await fetch(url, {
          signal,
          headers: { Accept: 'application/json' },
        })
        const transientStatus = response.status === 502 || response.status === 503 || response.status === 504
        const elapsed = Date.now() - startedAt
        if (transientStatus && attempt < RETRY_DELAYS_MS.length && elapsed < MAX_WAKE_RETRY_MS) {
          await waitWithSignal(RETRY_DELAYS_MS[attempt], signal)
          continue
        }
        const payload = await response.json().catch(() => ({}))
        if (!response.ok) {
          const err = new Error(payload.error?.message || payload.message || `Request failed (${response.status})`)
          err.status = response.status
          throw err
        }
        return payload.data ?? payload
      } catch (err) {
        if (err?.name === 'AbortError' || signal?.aborted) throw err
        if (Number.isInteger(err?.status) && err.status < 502) throw err
        const elapsed = Date.now() - startedAt
        if (attempt < RETRY_DELAYS_MS.length && elapsed < MAX_WAKE_RETRY_MS) {
          await waitWithSignal(RETRY_DELAYS_MS[attempt], signal)
          continue
        }
        throw err
      }
    }
  } finally {
    window.clearTimeout(slowTimer)
    if (didNotifySlow) {
      slowRequestCount = Math.max(0, slowRequestCount - 1)
      if (slowRequestCount === 0) notifyWaking(false)
    }
  }
}

function setCachedResponse(key, data) {
  while (responseCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = responseCache.keys().next().value
    if (oldest === undefined) break
    responseCache.delete(oldest)
  }
  responseCache.set(key, { data, cachedAt: Date.now() })
}

function withCallerSignal(promise, signal) {
  if (!signal) return promise
  if (signal.aborted) return Promise.reject(new DOMException('Aborted', 'AbortError'))
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(new DOMException('Aborted', 'AbortError'))
    signal.addEventListener('abort', onAbort, { once: true })
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort)
        resolve(value)
      },
      (err) => {
        signal.removeEventListener('abort', onAbort)
        reject(err)
      },
    )
  })
}

async function request(path, { signal, ttlMs = CACHE_TTL_MS } = {}) {
  const cached = responseCache.get(path)
  const age = cached ? Date.now() - cached.cachedAt : Infinity

  if (cached && age < ttlMs) return cached.data

  const runFetch = () => {
    if (inFlightRequests.has(path)) return withCallerSignal(inFlightRequests.get(path), signal)
    const promise = fetchWithRetry(`${API_BASE_URL}${path}`)
      .then((data) => {
        setCachedResponse(path, data)
        return data
      })
      .finally(() => {
        inFlightRequests.delete(path)
      })
    inFlightRequests.set(path, promise)
    return withCallerSignal(promise, signal)
  }

  if (cached && age < STALE_TTL_MS) {
    runFetch().catch(() => {})
    return cached.data
  }

  return runFetch()
}

function readLocalSnapshot(name) {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(`orbit:snap:v1:${name}`)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed?.savedAt || Date.now() - parsed.savedAt > SNAPSHOT_MAX_AGE_MS) {
      window.localStorage.removeItem(`orbit:snap:v1:${name}`)
      return null
    }
    return parsed.data ?? null
  } catch {
    return null
  }
}

function writeLocalSnapshot(name, data) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(`orbit:snap:v1:${name}`, JSON.stringify({
      savedAt: Date.now(),
      data,
    }))
  } catch {
    // Ignore quota errors
  }
}

async function fetchSnapshotFile(filename, signal) {
  if (!PUBLIC_DATA_URL) throw new Error('Snapshot URL not configured.')
  const cacheKey = `snapshot:${filename}`
  const mem = responseCache.get(cacheKey)
  if (mem && Date.now() - mem.cachedAt < CACHE_TTL_MS) return mem.data

  if (inFlightRequests.has(cacheKey)) {
    return withCallerSignal(inFlightRequests.get(cacheKey), signal)
  }
  const promise = fetch(`${PUBLIC_DATA_URL}/${filename}`, {
    headers: { Accept: 'application/json' },
  })
    .then(async (res) => {
      if (!res.ok) throw new Error(`Snapshot HTTP ${res.status}`)
      const data = await res.json()
      setCachedResponse(cacheKey, data)
      writeLocalSnapshot(filename, data)
      return data
    })
    .finally(() => {
      inFlightRequests.delete(cacheKey)
    })
  inFlightRequests.set(cacheKey, promise)
  return withCallerSignal(promise, signal)
}

async function getSnapshotWithFallback(filename, fallbackFn, signal) {
  const mem = responseCache.get(`snapshot:${filename}`)
  if (mem && Date.now() - mem.cachedAt < CACHE_TTL_MS) return mem.data

  const local = readLocalSnapshot(filename)
  if (local !== null) {
    // Stale-while-revalidate: refresh quietly in background.
    fetchSnapshotFile(filename).catch(() => {})
    return local
  }

  try {
    return await fetchSnapshotFile(filename, signal)
  } catch (err) {
    if (err?.name === 'AbortError' || signal?.aborted) throw err
    return fallbackFn()
  }
}

function eventDateKey(ev) {
  if (ev?.start_date) return String(ev.start_date).slice(0, 10)
  if (ev?.start_at) return String(ev.start_at).slice(0, 10)
  return ''
}

export const api = {
  getWeekendEvents: async (start, end, signal) => {
    preloadSnapshot()
    const all = await getSnapshotWithFallback(
      'events.json',
      () => request(`/events/weekends?start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}`, { signal }),
      signal,
    )
    const list = Array.isArray(all) ? all : all?.events || []
    return list.filter((ev) => {
      const d = eventDateKey(ev)
      return d && d >= start && d <= end
    })
  },
  getEventFromSnapshot: (slug) => {
    const mem = responseCache.get('snapshot:events.json')?.data
    const list = Array.isArray(mem) ? mem : readLocalSnapshot('events.json')
    if (!Array.isArray(list)) return null
    return list.find((ev) => ev?.slug === slug || ev?.id === slug) || null
  },
  getEvent: (slug, signal) => request(`/events/${encodeURIComponent(slug)}`, { signal }),
  getCommunities: (signal) => getSnapshotWithFallback(
    'communities.json',
    () => request('/communities', { signal, ttlMs: 5 * 60_000 }),
    signal,
  ),
  getCollaborations: (signal) => getSnapshotWithFallback(
    'collaborations.json',
    () => request('/collaborations', { signal, ttlMs: 5 * 60_000 }),
    signal,
  ),
  getCommunity: (slug, signal) => request(`/communities/${encodeURIComponent(slug)}`, { signal, ttlMs: 5 * 60_000 }),
}
