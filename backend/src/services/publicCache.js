const DEFAULT_TTL_MS = 60_000
const MAX_ENTRIES = 200
const store = new Map()
const inFlight = new Map()

export function getCached(key) {
  const entry = store.get(key)
  if (!entry) return null
  if (!Number.isFinite(entry.expiresAt) || Date.now() > entry.expiresAt) {
    store.delete(key)
    return null
  }
  return entry.value
}

export function setCached(key, value, ttlMs = DEFAULT_TTL_MS) {
  if (store.size >= MAX_ENTRIES) {
    const oldestKey = store.keys().next().value
    if (oldestKey !== undefined) store.delete(oldestKey)
  }
  store.set(key, { value, expiresAt: Date.now() + ttlMs })
}

export async function getOrSetCached(key, loader, ttlMs = DEFAULT_TTL_MS) {
  const existing = getCached(key)
  if (existing !== null) return existing

  const pending = inFlight.get(key)
  if (pending) return pending

  const promise = Promise.resolve()
    .then(loader)
    .then((value) => {
      if (value !== null && value !== undefined) {
        setCached(key, value, ttlMs)
      }
      return value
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
