import type { Config, Context } from '@netlify/functions'
import { adminPasscode, checkPassword, fail, readJson } from '../shared/server.js'
import { loadSettings, safeEqual, sessionCookie, sha256 } from '../shared/session.js'

/** Visitor password (/api/enter) and admin passcode (/api/admin/login). Limited to slow down guessing. */
export default async (req: Request, context: Context) => {
  if (req.method !== 'POST') return fail(405, 'Method not allowed')
  const settings = await loadSettings(context)
  const { password } = await readJson(req)
  const attempt = typeof password === 'string' ? password.slice(0, 200) : ''
  const headers = new Headers({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
  const viewer = await sessionCookie(req, settings, 'viewer', String(settings.gateVersion))

  if (new URL(req.url).pathname === '/api/enter') {
    if (settings.siteLocked && !(await checkPassword(attempt, settings.passwordHash))) return fail(401, 'That password isn’t right. Try again.')
    headers.append('Set-Cookie', viewer)
    return new Response('{"ok":true}', { headers })
  }

  const passcode = adminPasscode()
  if (!passcode) return fail(503, 'No admin passcode is set for this site yet.')
  if (!safeEqual(await sha256(attempt), await sha256(passcode))) return fail(401, 'That passcode isn’t right. Try again.')
  headers.append('Set-Cookie', await sessionCookie(req, settings, 'admin', await sha256(passcode)))
  headers.append('Set-Cookie', viewer)
  return new Response('{"ok":true}', { headers })
}

export const config: Config = {
  path: ['/api/enter', '/api/admin/login'],
  rateLimit: { windowLimit: 10, windowSize: 60, aggregateBy: ['ip', 'domain'] },
}
