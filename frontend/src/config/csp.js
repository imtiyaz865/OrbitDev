export const DEFAULT_API_ORIGIN = 'https://orbitdev-qzdo.onrender.com'

const SUPABASE_CONNECT_SOURCES = [
  'https://*.supabase.co',
  'wss://*.supabase.co',
]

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
 * Always includes the production API origin (`DEFAULT_API_ORIGIN`) plus any
 * additional origin resolved from `VITE_API_BASE_URL` / `VITE_API_URL`.
 */
export function buildCspDirectives(env = {}) {
  const configuredOrigin = resolveApiOrigin(env)
  const connectSources = [
    "'self'",
    DEFAULT_API_ORIGIN,
    ...(configuredOrigin && configuredOrigin !== DEFAULT_API_ORIGIN ? [configuredOrigin] : []),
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
