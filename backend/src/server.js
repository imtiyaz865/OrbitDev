import 'dotenv/config'
import { createApp } from './app.js'
import { getRequestContext } from './utils/requestContext.js'

const port = Number(process.env.PORT || 4000)
const app = createApp()

const server = app.listen(port, () => {
  console.log(`The Orbit API listening on port ${port}`)
})
server.requestTimeout = Number(process.env.SERVER_REQUEST_TIMEOUT_MS || 65_000)
server.headersTimeout = 20_000
server.keepAliveTimeout = 65_000

let isShuttingDown = false
const SHUTDOWN_TIMEOUT_MS = Number(process.env.SHUTDOWN_TIMEOUT_MS || 10_000)

function formatErrorDetails(error) {
  const context = getRequestContext()
  const route = context ? `${context.method} ${context.path}` : 'unknown'
  if (error instanceof Error) {
    return {
      route,
      message: error.message,
      code: error.code || null,
      stack: error.stack || null,
    }
  }
  return {
    route,
    message: String(error),
    code: null,
    stack: null,
  }
}

function isUnsafeExceptionState(error) {
  const fatalCodes = new Set(['EADDRINUSE', 'EACCES', 'ERR_IPC_CHANNEL_CLOSED'])
  if (error && fatalCodes.has(error.code)) return true
  // Programmer / memory / binding errors leave V8 or server state unreliable
  if (error instanceof TypeError || error instanceof ReferenceError || error instanceof RangeError) {
    return false
  }
  return Boolean(error?.fatal)
}

function shutdownGracefully(signal, exitCode = 0) {
  if (isShuttingDown) return
  isShuttingDown = true
  console.log(`[server][shutdown] Received ${signal}. Closing HTTP server and waiting for in-flight requests...`)

  const forceTimer = setTimeout(() => {
    console.error(`[server][shutdown] Timed out after ${SHUTDOWN_TIMEOUT_MS}ms; forcing exit.`)
    process.exit(exitCode || 1)
  }, SHUTDOWN_TIMEOUT_MS)
  forceTimer.unref()

  server.close((closeError) => {
    clearTimeout(forceTimer)
    if (closeError) {
      console.error('[server][shutdown] Error closing HTTP server:', closeError.message, closeError.stack)
      process.exit(1)
    }
    console.log('[server][shutdown] HTTP server closed cleanly.')
    process.exit(exitCode)
  })
}

process.on('unhandledRejection', (reason) => {
  const details = formatErrorDetails(reason)
  console.error('[process][unhandledRejection]', details)
})

process.on('uncaughtException', (error) => {
  const details = formatErrorDetails(error)
  console.error('[process][uncaughtException]', details)
  if (isUnsafeExceptionState(error)) {
    shutdownGracefully('uncaughtException', 1)
  }
})

process.on('SIGTERM', () => shutdownGracefully('SIGTERM', 0))
process.on('SIGINT', () => shutdownGracefully('SIGINT', 0))
