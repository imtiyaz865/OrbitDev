const preloadCache = new Map()

/**
 * Shared dynamic importers used by React.lazy in App.jsx and by the curtain
 * transition preloader so destination chunks warm up during the cover phase.
 */
export const publicRouteImporters = {
  PublicLayout: () => import('../components/PublicLayout.jsx').then((m) => ({ default: m.PublicLayout })),
  HomePage: () => import('../pages/HomePage.jsx').then((m) => ({ default: m.HomePage })),
  EventsPage: () => import('../pages/EventsPage.jsx').then((m) => ({ default: m.EventsPage })),
  EventDetailPage: () => import('../pages/EventDetailPage.jsx').then((m) => ({ default: m.EventDetailPage })),
  CommunityPage: () => import('../pages/CommunityPage.jsx').then((m) => ({ default: m.CommunityPage })),
  CommunitiesPage: () => import('../pages/CommunitiesPage.jsx').then((m) => ({ default: m.CommunitiesPage })),
  NotFoundPage: () => import('../pages/NotFoundPage.jsx').then((m) => ({ default: m.NotFoundPage })),
}

/** Routes that must never receive the public curtain transition. */
export function isTransitionExcluded(pathname = '') {
  const clean = normalizePathname(pathname)
  return clean === '/admin'
    || clean.startsWith('/admin/')
    || clean === '/organiser'
    || clean.startsWith('/organiser/')
    || clean === '/reset-password'
}

export function normalizePathname(pathname = '/') {
  if (!pathname) return '/'
  const trimmed = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
  return trimmed || '/'
}

/** Match a public pathname to its route chunk key. */
export function matchPublicRouteKey(pathname = '/') {
  const path = normalizePathname(pathname)
  if (isTransitionExcluded(path)) return null
  if (path === '/') return 'HomePage'
  if (path === '/events') return 'EventsPage'
  if (/^\/events\/[^/]+$/.test(path)) return 'EventDetailPage'
  if (path === '/community') return 'CommunityPage'
  if (path === '/communities') return 'CommunitiesPage'
  return 'NotFoundPage'
}

/** Preload the JS chunk for a public route, memoizing the resulting promise. */
export function preloadPublicRoute(pathname = '/') {
  const key = matchPublicRouteKey(pathname)
  if (!key || !publicRouteImporters[key]) return Promise.resolve()
  if (!preloadCache.has(key)) {
    const promise = publicRouteImporters[key]().catch(() => {
      preloadCache.delete(key)
    })
    preloadCache.set(key, promise)
  }
  return preloadCache.get(key)
}

/** Human-readable destination label displayed while the curtain covers the screen. */
export function getDestinationLabel(pathname = '/') {
  const path = normalizePathname(pathname)
  if (path === '/') return 'Home'
  if (path === '/events') return 'Events'
  if (/^\/events\/[^/]+$/.test(path)) return 'Event'
  if (path === '/communities') return 'Communities'
  if (path === '/community') return 'Community'
  return 'The Orbit'
}
