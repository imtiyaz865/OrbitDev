import assert from 'node:assert/strict'
import { createServer as createHttpServer } from 'node:http'
import { once } from 'node:events'
import autocannon from 'autocannon'
import { createApp } from '../app.js'
import { invalidatePublicCache } from '../services/publicCache.js'

function respondJson(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json' })
  response.end(JSON.stringify(body))
}

async function startLocalTestStack() {
  const sampleCommunities = [
    { id: 'c1', name: 'HydPy', slug: 'hydpy', website: 'https://hydpy.org', logo_url: null },
  ]
  const sampleEvents = [
    { id: 'e1', community_id: 'c1', status: 'published', deleted_at: null },
  ]

  let supabaseHits = 0
  const supabaseServer = createHttpServer((request, response) => {
    supabaseHits += 1
    const url = new URL(request.url, 'http://127.0.0.1')
    if (url.pathname === '/rest/v1/communities') return respondJson(response, 200, sampleCommunities)
    if (url.pathname === '/rest/v1/events') return respondJson(response, 200, sampleEvents)
    return respondJson(response, 404, { message: 'Not found' })
  })
  supabaseServer.listen(0, '127.0.0.1')
  await once(supabaseServer, 'listening')

  process.env.SUPABASE_URL = `http://127.0.0.1:${supabaseServer.address().port}`
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'load-test-key'
  process.env.OWNER_EMAIL = 'owner@example.com'

  invalidatePublicCache()
  const appServer = createApp().listen(0, '127.0.0.1')
  await once(appServer, 'listening')
  const baseUrl = `http://127.0.0.1:${appServer.address().port}`

  return {
    baseUrl,
    getSupabaseHits: () => supabaseHits,
    async close() {
      await Promise.all([appServer, supabaseServer].map((srv) => new Promise((resolve) => srv.close(resolve))))
    },
  }
}

async function run() {
  const externalTarget = process.argv[2]?.trim()
  const totalRequests = Number(process.env.LOAD_TEST_AMOUNT || 1000)
  const connections = Number(process.env.LOAD_TEST_CONNECTIONS || 20)
  const attackerIp = '203.0.113.250'
  const healthyUserIp = '203.0.113.251'

  const stack = externalTarget ? null : await startLocalTestStack()
  const baseUrl = externalTarget ? externalTarget.replace(/\/+$/, '') : stack.baseUrl
  const targetUrl = externalTarget ? baseUrl : `${baseUrl}/api/communities`

  try {
    console.log(`Running autocannon load test: ${totalRequests} requests (${connections} connections) -> ${targetUrl}`)

    const result = await autocannon({
      url: targetUrl,
      amount: totalRequests,
      connections,
      headers: externalTarget ? {} : { 'X-Forwarded-For': attackerIp },
    })

    const status200 = result.statusCodeStats?.['200']?.count || 0
    const status429 = result.statusCodeStats?.['429']?.count || 0
    const errors = result.errors || 0
    const timeouts = result.timeouts || 0

    console.log('--- Load Test Summary ---')
    console.log(`Total requests completed: ${result['2xx'] + result.non2xx} (target=${totalRequests})`)
    console.log(`HTTP 200 OK: ${status200}`)
    console.log(`HTTP 429 Too Many Requests: ${status429}`)
    console.log(`Errors: ${errors} | Timeouts: ${timeouts}`)
    console.log(`Latency p50=${result.latency.p50}ms | p95=${result.latency.p97_5}ms | max=${result.latency.max}ms`)
    if (stack) {
      console.log(`Supabase hits served across ${status200} allowed cached responses: ${stack.getSupabaseHits()}`)
    }

    const healthRoot = externalTarget ? new URL('/api/health', baseUrl).toString() : `${baseUrl}/api/health`
    const probeHeaders = externalTarget ? {} : { 'X-Forwarded-For': healthyUserIp }
    const healthRes = await fetch(healthRoot, { headers: probeHeaders })
    const healthBody = await healthRes.json()
    console.log(`Post-flood health check (${healthRoot}): ${healthRes.status} ${JSON.stringify(healthBody)}`)

    if (!externalTarget) {
      const blockedProbe = await fetch(targetUrl, { headers: { 'X-Forwarded-For': attackerIp } })
      const retryAfter = blockedProbe.headers.get('retry-after')
      const blockedBody = await blockedProbe.json()
      console.log(`Post-flood blocked client probe: status=${blockedProbe.status} Retry-After=${retryAfter} body=${JSON.stringify(blockedBody)}`)

      assert.equal(status200, 100, `Expected 100 allowed requests, got ${status200}`)
      assert.equal(status429, totalRequests - 100, `Expected ${totalRequests - 100} rate-limited requests, got ${status429}`)
      assert.equal(errors, 0)
      assert.equal(timeouts, 0)
      assert.equal(healthRes.status, 200)
      assert.equal(blockedProbe.status, 429)
      assert.ok(Number(retryAfter) >= 1)
      assert.ok(stack.getSupabaseHits() <= 2, `Expected in-memory cache to serve repeated requests (supabaseHits=${stack.getSupabaseHits()})`)
    }
  } finally {
    if (stack) await stack.close()
  }
}

run().catch((error) => {
  console.error('Load test failed:', error)
  process.exit(1)
})
