import { Router } from 'express'
import { z } from 'zod'
import {
  checkAccountLockout,
  clearAccountLockout,
  getClientIp,
  recordFailedLogin,
} from '../middleware/security.js'
import { getSupabase } from '../services/supabase.js'
import { revokeToken } from '../services/tokenRevocation.js'
import { asyncHandler } from '../utils/asyncHandler.js'

export const authRouter = Router()

const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.').max(254),
  password: z.string().min(1, 'Password is required.').max(256),
})

async function authenticateWithSupabase(email, password) {
  const supabaseUrl = process.env.SUPABASE_URL?.trim()?.replace(/\/+$/, '')
  const apiKey = process.env.SUPABASE_ANON_KEY?.trim() || process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  if (!supabaseUrl || !apiKey) {
    return { status: 503, error: 'Authentication service is not configured.' }
  }

  const response = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: apiKey,
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({ email, password }),
  })

  const payload = await response.json().catch(() => ({}))
  if (!response.ok || !payload?.access_token || !payload?.user) {
    return { status: 401, error: 'Invalid login credentials.' }
  }

  return { status: 200, payload }
}

authRouter.post('/login', asyncHandler(async (request, response) => {
  response.setHeader('Cache-Control', 'private, no-store')
  const parsed = loginSchema.safeParse(request.body || {})
  if (!parsed.success) {
    return response.status(400).json({
      error: { message: parsed.error.issues[0]?.message || 'Enter a valid email and password.' },
    })
  }

  const email = parsed.data.email.trim().toLowerCase()
  const { password } = parsed.data
  const ip = getClientIp(request)

  const lockState = checkAccountLockout(email)
  if (lockState.locked) {
    response.setHeader('Retry-After', String(lockState.retryAfterSeconds))
    return response.status(429).json({
      error: {
        message: 'Too many failed login attempts for this account. Try again later.',
        code: 'account_locked',
        retry_after_seconds: lockState.retryAfterSeconds,
      },
    })
  }

  try {
    const authResult = await authenticateWithSupabase(email, password)
    if (authResult.status !== 200) {
      if (authResult.status === 503) {
        return response.status(503).json({ error: { message: authResult.error } })
      }
      const nextLock = recordFailedLogin(email, ip)
      if (nextLock.locked) {
        response.setHeader('Retry-After', String(nextLock.retryAfterSeconds))
        return response.status(429).json({
          error: {
            message: 'Too many failed login attempts for this account. Try again later.',
            code: 'account_locked',
            retry_after_seconds: nextLock.retryAfterSeconds,
          },
        })
      }
      return response.status(401).json({ error: { message: 'Invalid login credentials.' } })
    }

    const { payload } = authResult
    const supabase = getSupabase()
    const ownerEmail = process.env.OWNER_EMAIL?.trim().toLowerCase()
    if (!ownerEmail) {
      return response.status(503).json({ error: { message: 'The backend OWNER_EMAIL is not configured.' } })
    }

    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', payload.user.id)
      .maybeSingle()
    if (profileError) throw profileError

    if (profile?.role !== 'owner' || payload.user.email?.trim().toLowerCase() !== ownerEmail) {
      const nextLock = recordFailedLogin(email, ip)
      if (nextLock.locked) {
        response.setHeader('Retry-After', String(nextLock.retryAfterSeconds))
        return response.status(429).json({
          error: {
            message: 'Too many failed login attempts for this account. Try again later.',
            code: 'account_locked',
            retry_after_seconds: nextLock.retryAfterSeconds,
          },
        })
      }
      return response.status(403).json({
        error: { message: 'This account does not have the owner role. Sign in with the configured owner account.' },
      })
    }

    clearAccountLockout(email)
    return response.json({
      data: {
        session: {
          access_token: payload.access_token,
          refresh_token: payload.refresh_token,
          expires_in: payload.expires_in,
          token_type: payload.token_type || 'bearer',
        },
        user: {
          id: payload.user.id,
          email: payload.user.email,
        },
      },
    })
  } catch (error) {
    console.error('Admin login failed:', error.message)
    return response.status(503).json({
      error: { message: 'Unable to verify credentials right now. Check the Supabase connection.' },
    })
  }
}))

authRouter.post('/logout', asyncHandler(async (request, response) => {
  response.setHeader('Cache-Control', 'private, no-store')
  const authorization = request.get('authorization') || ''
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7).trim() : ''
  if (token) {
    revokeToken(token)
    try {
      await getSupabase().auth.admin?.signOut?.(token)
    } catch {
      // Token is revoked locally regardless of upstream admin signOut availability
    }
  }
  return response.json({ data: { logged_out: true } })
}))
