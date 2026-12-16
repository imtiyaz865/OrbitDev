import 'dotenv/config'
import { createApp } from './app.js'

const port = Number(process.env.PORT || 4000)
const app = createApp()

const server = app.listen(port, () => {
  console.log(`The Orbit API listening on port ${port}`)
})
server.requestTimeout = Number(process.env.SERVER_REQUEST_TIMEOUT_MS || 65_000)
server.headersTimeout = 20_000
server.keepAliveTimeout = 65_000
