import test from 'node:test'
import assert from 'node:assert/strict'
import { createApp } from './app.js'
import { asyncHandler } from './utils/asyncHandler.js'

async function startServer(app) {
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` })
    })
  })
}

test('async route rejection does not crash process and returns 500 with CORS headers and no stack leak', async () => {
  const allowedOrigin = 'http://localhost:5173'
  const app = createApp()

  // Insert a throwing async route before the final 4-arg error middleware
  const errorMiddlewareLayer = app._router.stack.pop()
  app.get(
    '/api/__test-async-boom',
    asyncHandler(async () => {
      throw new Error('Sensitive internal failure detail')
    }),
  )
  app._router.stack.push(errorMiddlewareLayer)

  const { server, baseUrl } = await startServer(app)
  try {
    const preflight = await fetch(`${baseUrl}/api/health`, {
      method: 'OPTIONS',
      headers: {
        Origin: allowedOrigin,
        'Access-Control-Request-Method': 'GET',
      },
    })
    assert.equal(preflight.status, 204)
    assert.equal(preflight.headers.get('access-control-allow-origin'), allowedOrigin)

    const errorResponse = await fetch(`${baseUrl}/api/__test-async-boom`, {
      headers: { Origin: allowedOrigin },
    })
    assert.equal(errorResponse.status, 500)
    assert.equal(errorResponse.headers.get('access-control-allow-origin'), allowedOrigin)

    const bodyText = await errorResponse.text()
    const body = JSON.parse(bodyText)
    assert.deepEqual(body, {
      error: { message: 'An unexpected server error occurred.' },
    })
    assert.equal(bodyText.includes('Sensitive internal failure detail'), false)
    assert.equal(bodyText.includes('appResilience.test.js'), false)

    // Process and server remain healthy after the async error
    const healthResponse = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: allowedOrigin },
    })
    assert.equal(healthResponse.status, 200)
    assert.equal(healthResponse.headers.get('access-control-allow-origin'), allowedOrigin)
    assert.deepEqual(await healthResponse.json(), { data: { status: 'ok' } })
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
})
