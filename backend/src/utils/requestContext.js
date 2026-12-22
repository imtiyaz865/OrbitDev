import { AsyncLocalStorage } from 'node:async_hooks'

const requestContextStorage = new AsyncLocalStorage()

export function requestContextMiddleware(request, _response, next) {
  const context = {
    method: request.method,
    path: request.originalUrl || request.url,
    startedAt: Date.now(),
  }
  return requestContextStorage.run(context, next)
}

export function getRequestContext() {
  return requestContextStorage.getStore() || null
}
