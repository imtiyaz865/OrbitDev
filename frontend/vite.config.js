import { readFileSync } from 'node:fs'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { TZ } from './src/config/timezone.js'
import { buildCspHeader } from './src/config/csp.js'

const STATIC_ROUTES = [
  { path: '/', changefreq: 'daily', priority: '1.0' },
  { path: '/events', changefreq: 'daily', priority: '0.9' },
  { path: '/community', changefreq: 'monthly', priority: '0.6' },
  { path: '/communities', changefreq: 'weekly', priority: '0.7' },
]
const SITEMAP_WEEKENDS = 8

function isoDate(date) {
  return date.toISOString().slice(0, 10)
}

/** Saturdays from this weekend onward, as YYYY-MM-DD pairs, in Hyderabad time. */
function upcomingWeekends(count) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date()).map((part) => [part.type, part.value]))
  const start = new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day)))
  const day = start.getUTCDay()
  start.setUTCDate(start.getUTCDate() + (day === 0 ? -1 : 6 - day))
  return Array.from({ length: count }, (_, index) => {
    const saturday = new Date(start)
    saturday.setUTCDate(start.getUTCDate() + index * 7)
    const sunday = new Date(saturday)
    sunday.setUTCDate(saturday.getUTCDate() + 1)
    return [isoDate(saturday), isoDate(sunday)]
  })
}

/** Published upcoming event slugs via the existing public API. Never fails the build. */
async function upcomingEventSlugs(apiBase) {
  if (!/^https?:\/\//.test(apiBase)) return []
  const base = apiBase.replace(/\/+$/, '')
  const requests = upcomingWeekends(SITEMAP_WEEKENDS).map(async ([start, end]) => {
    const response = await fetch(`${base}/events/weekends?start=${start}&end=${end}`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    })
    if (!response.ok) return []
    const payload = await response.json()
    const data = payload?.data ?? payload
    const events = Array.isArray(data) ? data : data?.events || []
    return events.map((event) => event?.slug).filter((slug) => typeof slug === 'string' && slug)
  })
  const results = await Promise.allSettled(requests)
  return [...new Set(results.flatMap((result) => (result.status === 'fulfilled' ? result.value : [])))]
}

function escapeXml(value) {
  return value.replace(/[<>&'"]/g, (char) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[char])
}

/**
 * Injects the canonical origin into index.html and emits robots.txt and
 * sitemap.xml at build time. Set VITE_SITE_URL (e.g. https://example.com).
 */
function orbitSeo(env) {
  const site = (env.VITE_SITE_URL || '').trim().replace(/\/+$/, '')
  const hasSite = /^https?:\/\//.test(site)
  return {
    name: 'orbit-seo',
    transformIndexHtml(html) {
      return html.replaceAll('%SITE_URL%', hasSite ? site : '')
    },
    async generateBundle() {
      const robots = [
        'User-agent: *',
        'Allow: /',
        'Disallow: /admin',
        'Disallow: /admin/',
        'Disallow: /reset-password',
        ...(hasSite ? ['', `Sitemap: ${site}/sitemap.xml`] : []),
        '',
      ].join('\n')
      this.emitFile({ type: 'asset', fileName: 'robots.txt', source: robots })

      if (!hasSite) {
        this.warn('VITE_SITE_URL is not set: sitemap.xml skipped and social image URLs stay relative.')
        return
      }
      let slugs = []
      try {
        slugs = await upcomingEventSlugs(env.VITE_API_BASE_URL || '')
      } catch {
        slugs = []
      }
      const entries = [
        ...STATIC_ROUTES.map((route) => `  <url><loc>${escapeXml(site + route.path)}</loc><changefreq>${route.changefreq}</changefreq><priority>${route.priority}</priority></url>`),
        ...slugs.map((slug) => `  <url><loc>${escapeXml(`${site}/events/${encodeURIComponent(slug)}`)}</loc><changefreq>weekly</changefreq><priority>0.7</priority></url>`),
      ]
      const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries.join('\n')}\n</urlset>\n`
      this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: sitemap })
    },
  }
}

function loadProductionHeaders(env) {
  const vercelConfig = JSON.parse(readFileSync(new URL('./vercel.json', import.meta.url), 'utf8'))
  const catchAllRule = vercelConfig.headers?.find((entry) => entry.source === '/(.*)')
  const headers = Object.fromEntries((catchAllRule?.headers || []).map(({ key, value }) => [key, value]))
  headers['Content-Security-Policy'] = buildCspHeader(env)
  return headers
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [react(), tailwindcss(), orbitSeo(env)],
    server: {
      port: 5173,
      proxy: {
        '/api': process.env.VITE_API_PROXY_TARGET || 'http://localhost:4000',
      },
      host: '0.0.0.0',
      allowedHosts: ['.trycloudflare.com']
    },
    preview: {
      headers: loadProductionHeaders(env),
    },
    esbuild: mode === 'production' ? { drop: ['console', 'debugger'] } : undefined,
    build: {
      target: 'es2020',
      cssCodeSplit: true,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return undefined
            if (id.includes('@supabase/supabase-js')) return 'vendor-supabase'
            if (id.includes('gsap')) return 'vendor-gsap'
            if (id.includes('lucide-react')) return 'vendor-icons'
            if (id.includes('react-router')) return 'vendor-router'
            if (id.includes('react-dom') || id.includes('react')) return 'vendor-react'
            return undefined
          },
        },
      },
    },
  }
})
