import { getSupabase } from '../services/supabase.js'
import {
  ORGANISER_COOKIE_NAME,
  getOrganiserSessionSecret,
  parseCookieHeader,
  verifyOrganiserToken,
} from '../services/organiserAuthService.js'

export async function requireOrganiser(request, response, next) {
  try {
    const secret = getOrganiserSessionSecret()
    if (!secret) {
      return response.status(503).json({ error: { message: 'Organiser authentication is not configured.' } })
    }

    const cookies = parseCookieHeader(request.headers.cookie)
    const token = cookies[ORGANISER_COOKIE_NAME]
    const payload = verifyOrganiserToken(token, secret)
    if (!payload) {
      return response.status(401).json({ error: { message: 'Sign in to continue.' } })
    }

    const supabase = getSupabase()
    const { data: account, error } = await supabase
      .from('organiser_accounts')
      .select('id,community_id,username,is_active,token_version')
      .eq('id', payload.sub)
      .maybeSingle()
    if (error) throw error

    if (
      !account
      || !account.is_active
      || account.token_version !== payload.tv
      || account.community_id !== payload.cid
    ) {
      return response.status(401).json({ error: { message: 'Your session has ended. Sign in again.' } })
    }

    request.organiser = {
      id: account.id,
      community_id: account.community_id,
      username: account.username,
    }
    return next()
  } catch (error) {
    console.error('Organiser authorization failed:', error.message)
    return response.status(503).json({ error: { message: 'Organiser session could not be verified.' } })
  }
}
