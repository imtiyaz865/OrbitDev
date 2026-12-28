import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { buildCspHeader, CUSTOM_API_ORIGIN, DEFAULT_API_ORIGIN, resolveApiBaseUrl, resolveApiOrigin } from './csp.js'

const vercelConfig = JSON.parse(readFileSync(new URL('../../vercel.json', import.meta.url), 'utf8'))
const catchAllHeaders = vercelConfig.headers.find((entry) => entry.source === '/(.*)')?.headers || []
const headerMap = Object.fromEntries(catchAllHeaders.map(({ key, value }) => [key, value]))

test('vercel.json Content-Security-Policy matches shared CSP builder', () => {
  assert.equal(headerMap['Content-Security-Policy'], buildCspHeader())
})

test('resolveApiOrigin extracts origin from VITE_API_BASE_URL or VITE_API_URL', () => {
  assert.equal(resolveApiOrigin({ VITE_API_BASE_URL: 'https://orbitdev-qzdo.onrender.com/api' }), DEFAULT_API_ORIGIN)
  assert.equal(resolveApiOrigin({ VITE_API_BASE_URL: 'https://api.findbyorbit.tech/api' }), CUSTOM_API_ORIGIN)
  assert.equal(resolveApiOrigin({ VITE_API_BASE_URL: 'http://localhost:4000/api' }), 'http://localhost:4000')
  assert.equal(resolveApiOrigin({ VITE_API_URL: 'https://api.example.com/v1/' }), 'https://api.example.com')
  assert.equal(resolveApiOrigin({ VITE_API_BASE_URL: '/api' }), null)
  assert.equal(resolveApiOrigin({}), null)
})

test('resolveApiBaseUrl always ensures requests target /api', () => {
  assert.equal(resolveApiBaseUrl(''), '/api')
  assert.equal(resolveApiBaseUrl('/api'), '/api')
  assert.equal(resolveApiBaseUrl('/api/'), '/api')
  assert.equal(resolveApiBaseUrl('https://api.findbyorbit.tech'), 'https://api.findbyorbit.tech/api')
  assert.equal(resolveApiBaseUrl('https://api.findbyorbit.tech/'), 'https://api.findbyorbit.tech/api')
  assert.equal(resolveApiBaseUrl('https://api.findbyorbit.tech/api'), 'https://api.findbyorbit.tech/api')
  assert.equal(resolveApiBaseUrl('https://api.findbyorbit.tech/api/'), 'https://api.findbyorbit.tech/api')
  assert.equal(resolveApiBaseUrl('http://localhost:4000/api'), 'http://localhost:4000/api')
})

test('buildCspHeader appends custom API origin while keeping production and Supabase origins', () => {
  const csp = buildCspHeader({ VITE_API_BASE_URL: 'http://localhost:4000/api' })
  assert.match(
    csp,
    /connect-src 'self' https:\/\/orbitdev-qzdo\.onrender\.com https:\/\/api\.findbyorbit\.tech http:\/\/localhost:4000 https:\/\/\*\.supabase\.co wss:\/\/\*\.supabase\.co/,
  )
})

test('vercel.json preserves strict security headers and avoids unsafe script-src', () => {
  const csp = headerMap['Content-Security-Policy']
  assert.ok(csp.includes("script-src 'self';"))
  assert.ok(!/script-src[^;]*(\*|'unsafe-inline'|'unsafe-eval')/.test(csp))
  assert.ok(csp.includes("frame-ancestors 'none'"))
  assert.ok(csp.includes("base-uri 'self'"))
  assert.ok(csp.includes("form-action 'self'"))
  assert.equal(headerMap['X-Content-Type-Options'], 'nosniff')
  assert.equal(headerMap['X-Frame-Options'], 'DENY')
  assert.equal(headerMap['Referrer-Policy'], 'strict-origin-when-cross-origin')
  assert.match(headerMap['Strict-Transport-Security'], /max-age=31536000/)
})
