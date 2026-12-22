import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

const LOCK_FILE_PATH = path.join(os.tmpdir(), 'the-orbit-global-job.lock')
const STALE_LOCK_MS = 60 * 60_000

let activeJob = null

export class GlobalJobConflictError extends Error {
  constructor(currentJob, requestedJob) {
    super(`Background job "${currentJob}" is already running; cannot start "${requestedJob}".`)
    this.status = 409
    this.code = 'job_in_progress'
    this.currentJob = currentJob
  }
}

export function getActiveGlobalJob() {
  return activeJob
}

function shouldUseFileLock() {
  if (process.env.ORBIT_DISABLE_FILE_LOCK === '1') return false
  // Unit tests run mock jobs in-process (sometimes with NODE_ENV=test or node --test).
  if (process.env.NODE_ENV === 'test' || process.execArgv.includes('--test')) return false
  return true
}

async function acquireFileLock(jobName) {
  if (!shouldUseFileLock()) return false
  const payload = JSON.stringify({ jobName, pid: process.pid, startedAt: Date.now() })
  try {
    const handle = await fs.open(LOCK_FILE_PATH, 'wx')
    await handle.writeFile(payload, 'utf8')
    await handle.close()
    return true
  } catch (error) {
    if (error?.code !== 'EEXIST') return false
    try {
      const raw = await fs.readFile(LOCK_FILE_PATH, 'utf8')
      const existing = JSON.parse(raw)
      const isStale = !existing?.startedAt || (Date.now() - existing.startedAt) > STALE_LOCK_MS
      let pidAlive = false
      if (Number.isInteger(existing?.pid) && existing.pid > 0) {
        try {
          process.kill(existing.pid, 0)
          pidAlive = true
        } catch {
          pidAlive = false
        }
      }
      if (isStale || !pidAlive) {
        await fs.rm(LOCK_FILE_PATH, { force: true })
        const handle = await fs.open(LOCK_FILE_PATH, 'wx')
        await handle.writeFile(payload, 'utf8')
        await handle.close()
        return true
      }
      throw new GlobalJobConflictError(existing.jobName || 'background_job', jobName)
    } catch (innerError) {
      if (innerError instanceof GlobalJobConflictError) throw innerError
      return false
    }
  }
}

async function releaseFileLock(acquired) {
  if (!acquired) return
  await fs.rm(LOCK_FILE_PATH, { force: true }).catch(() => {})
}

export async function withGlobalJobLock(jobName, fn) {
  if (activeJob) {
    throw new GlobalJobConflictError(activeJob, jobName)
  }
  const fileLockAcquired = await acquireFileLock(jobName)
  activeJob = jobName
  try {
    return await fn()
  } finally {
    activeJob = null
    await releaseFileLock(fileLockAcquired)
  }
}
