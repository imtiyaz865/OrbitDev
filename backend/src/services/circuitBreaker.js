import { logStructured } from './logger.js'

const FAILURE_THRESHOLD = 5
const OPEN_DURATION_MS = 5 * 60_000

const breakers = new Map()

export class CircuitBreakerOpenError extends Error {
  constructor(service, retryAfterSeconds) {
    super(`Upstream service "${service}" is temporarily unavailable. Please try again shortly.`)
    this.status = 503
    this.code = 'circuit_open'
    this.service = service
    this.retryAfterSeconds = Math.max(1, Number(retryAfterSeconds) || Math.ceil(OPEN_DURATION_MS / 1000))
  }
}

function getOrCreateBreaker(service) {
  let state = breakers.get(service)
  if (!state) {
    state = { failures: 0, state: 'closed', openedAt: null, probeInFlight: false }
    breakers.set(service, state)
  }
  return state
}

export function isUpstreamTransientError(error) {
  if (!error) return false
  if (error.name === 'AbortError') return false
  if (error instanceof CircuitBreakerOpenError) return false
  const status = Number(error.status ?? error.statusCode)
  if (Number.isFinite(status) && status >= 400 && status < 500 && status !== 408 && status !== 429) {
    return false
  }
  return true
}

export async function executeWithBreaker(service, fn, { isFailure = isUpstreamTransientError, now = Date.now } = {}) {
  const breaker = getOrCreateBreaker(service)
  const currentNow = now()

  if (breaker.state === 'open') {
    const elapsed = currentNow - (breaker.openedAt || 0)
    if (elapsed < OPEN_DURATION_MS) {
      const retryAfterSeconds = Math.ceil((OPEN_DURATION_MS - elapsed) / 1000)
      throw new CircuitBreakerOpenError(service, retryAfterSeconds)
    }
    if (breaker.probeInFlight) {
      throw new CircuitBreakerOpenError(service, 5)
    }
    breaker.state = 'half_open'
    breaker.probeInFlight = true
  }

  try {
    const result = await fn()
    breaker.failures = 0
    breaker.state = 'closed'
    breaker.openedAt = null
    breaker.probeInFlight = false
    return result
  } catch (error) {
    breaker.probeInFlight = false
    if (!isFailure(error)) {
      if (breaker.state === 'half_open') {
        breaker.state = 'closed'
        breaker.failures = 0
        breaker.openedAt = null
      }
      throw error
    }

    breaker.failures += 1
    if (breaker.state === 'half_open' || breaker.failures >= FAILURE_THRESHOLD) {
      const wasOpen = breaker.state === 'open'
      breaker.state = 'open'
      breaker.openedAt = now()
      if (!wasOpen) {
        logStructured('warn', {
          event: 'circuit_breaker_open',
          service,
          failures: breaker.failures,
          open_seconds: Math.round(OPEN_DURATION_MS / 1000),
          reason: error?.message || 'upstream_failure',
        })
      }
    }
    throw error
  }
}

export function getCircuitBreakerSnapshot(now = Date.now()) {
  const snapshot = {}
  for (const [service, state] of breakers.entries()) {
    const remainingMs = state.state === 'open' && state.openedAt
      ? Math.max(0, OPEN_DURATION_MS - (now - state.openedAt))
      : 0
    snapshot[service] = {
      state: state.state,
      failures: state.failures,
      retry_after_seconds: remainingMs > 0 ? Math.ceil(remainingMs / 1000) : 0,
    }
  }
  return snapshot
}

export function resetCircuitBreakers(service) {
  if (service) {
    breakers.delete(service)
  } else {
    breakers.clear()
  }
}
