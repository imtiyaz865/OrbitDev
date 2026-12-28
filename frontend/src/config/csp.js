export const DEFAULT_API_ORIGIN = 'https://orbitdev-qzdo.onrender.com'
export const CUSTOM_API_ORIGIN = 'https://api.findbyorbit.tech'

const DEFAULT_API_ORIGINS = [
  DEFAULT_API_ORIGIN,
  CUSTOM_API_ORIGIN,
]

const SUPABASE_CONNECT_SOURCES = [
  'https://*.supabase.co',
  'wss://*.supabase.co',
]

/**
 * Normalizes `VITE_API_BASE_URL` so every auth, admin, and public request
 * targets a `/api` prefix (e.g. `https://api.findbyorbit.tech` ->
 * `https://api.findbyorbit.tech/api`, empty -> `/api`).
 */
export function resolveApiBaseUrl(rawValue = '') {
  const trimmed = String(rawValue || '').trim().replace(/\/+$/, '')
  if (!trimmed) return '/api'
  if (/\/api$/i.test(trimmed)) return trimmed
  return `${trimmed}/api`
}

/**
 * Extracts the origin from the configured frontend API base URL env var
 * (`VITE_API_BASE_URL` or `VITE_API_URL`) when it is an absolute http(s) URL.
 */
export function resolveApiOrigin(env = {}) {
  const raw = (env.VITE_API_BASE_URL || env.VITE_API_URL || '').trim()
  if (!raw || !/^https?:\/\//i.test(raw)) return null
  try {
    return new URL(raw).origin
  } catch {
    return null
  }
}

/**
 * Builds the Content-Security-Policy directive string for the frontend SPA.
 * Always includes the production API origins (`DEFAULT_API_ORIGIN` and
 * `CUSTOM_API_ORIGIN`) plus any additional origin resolved from
 * `VITE_API_BASE_URL` / `VITE_API_URL`.
 */
export function buildCspDirectives(env = {}) {
  const configuredOrigin = resolveApiOrigin(env)
  const connectSources = [
    "'self'",
    ...DEFAULT_API_ORIGINS,
    ...(configuredOrigin && !DEFAULT_API_ORIGINS.includes(configuredOrigin) ? [configuredOrigin] : []),
    ...SUPABASE_CONNECT_SOURCES,
    'https://api.web3forms.com',
  ]

  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' https: data: blob:",
    "media-src 'none'",
    "object-src 'none'",
    "frame-src 'none'",
    `connect-src ${connectSources.join(' ')}`,
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ]
}

export function buildCspHeader(env = {}) {
  return buildCspDirectives(env).join('; ')
}
