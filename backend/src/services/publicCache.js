import { executeWithBreaker } from './circuitBreaker.js'
import { logStructured } from './logger.js'

const DEFAULT_TTL_MS = 60_000
const STALE_FALLBACK_TTL_MS = 15 * 60_000
const MAX_ENTRIES = 200
const HIGH_RSS_BYTES = 400 * 1024 * 1024
const store = new Map()
const inFlight = new Map()

export function getPublicCacheStats() {
  return {
    entries: store.size,
    in_flight: inFlight.size,
  }
}

export function clearCachesIfMemoryHigh() {
  const rss = process.memoryUsage().rss
  if (rss > HIGH_RSS_BYTES) {
    console.warn(JSON.stringify({
      level: 'warn',
      event: 'high_memory_cache_purge',
      rss_mb: Math.round(rss / (1024 * 1024)),
      cleared_entries: store.size,
    }))
    store.clear()
    return true
  }
  return false
}

export function getCached(key) {
  const entry = store.get(key)
  if (!entry) return null
  if (!Number.isFinite(entry.expiresAt) || Date.now() > entry.expiresAt) {
    return null
  }
  // Touch entry for LRU order
  store.delete(key)
  store.set(key, entry)
  return entry.value
}

export function getStaleCached(key) {
  const entry = store.get(key)
  if (!entry) return null
  if (Date.now() > entry.staleUntil) {
    store.delete(key)
    return null
  }
  return entry.value
}

export function setCached(key, value, ttlMs = DEFAULT_TTL_MS) {
  clearCachesIfMemoryHigh()
  if (store.has(key)) store.delete(key)
  while (store.size >= MAX_ENTRIES) {
    const oldestKey = store.keys().next().value
    if (oldestKey === undefined) break
    store.delete(oldestKey)
  }
  const now = Date.now()
  store.set(key, {
    value,
    expiresAt: now + ttlMs,
    staleUntil: now + Math.max(ttlMs, STALE_FALLBACK_TTL_MS),
  })
}

export async function getOrSetCached(key, loader, ttlMs = DEFAULT_TTL_MS, { breaker = 'supabase' } = {}) {
  const existing = getCached(key)
  if (existing !== null) return existing

  const pending = inFlight.get(key)
  if (pending) return pending

  const runLoader = () => (breaker ? executeWithBreaker(breaker, loader) : Promise.resolve().then(loader))

  const promise = runLoader()
    .then((value) => {
      if (value !== null && value !== undefined) {
        setCached(key, value, ttlMs)
      }
      return value
    })
    .catch((err) => {
      const stale = getStaleCached(key)
      if (stale !== null) {
        logStructured('warn', {
          event: 'serving_stale_cache',
          key,
          reason: err?.message || String(err),
        })
        return stale
      }
      throw err
    })
    .finally(() => {
      inFlight.delete(key)
    })

  inFlight.set(key, promise)
  return promise
}

export function invalidatePublicCache(prefix = '') {
  if (!prefix) {
    store.clear()
    return
  }
  for (const key of store.keys()) {
    if (key.startsWith(prefix)) store.delete(key)
  }
}
