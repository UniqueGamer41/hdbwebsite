// Runs in both Node (functions) and Deno (edge), so it only uses Web APIs.
import { getStore } from '@netlify/blobs'

export type Settings = {
  /** Random key that signs session cookies. Created on first use. */
  secret: string
  siteLocked: boolean
  passwordHash: string
  /** Goes up whenever the visitor password changes, which signs everyone out. */
  gateVersion: number
  wishesOpen: boolean
  reviewFirst: boolean
  songUrl: string
  songMediaId: string
}

type DeployInfo = { deploy?: { context?: string } }

export const isProduction = (context: DeployInfo) => context.deploy?.context === 'production'

const settingsStore = (context: DeployInfo) =>
  getStore({ name: isProduction(context) ? 'settings' : 'settings-preview', consistency: 'strong' })

const hex = (bytes: ArrayBuffer | Uint8Array) =>
  Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('')

export async function loadSettings(context: DeployInfo): Promise<Settings> {
  const store = settingsStore(context)
  const saved = (await store.get('site', { type: 'json' })) as Settings | null
  if (saved) return saved
  const fresh: Settings = {
    secret: hex(crypto.getRandomValues(new Uint8Array(32))),
    siteLocked: false,
    passwordHash: '',
    gateVersion: 1,
    wishesOpen: true,
    reviewFirst: false,
    songUrl: '',
    songMediaId: '',
  }
  // Two first visitors can race here; onlyIfNew makes both end up with the same key.
  await store.setJSON('site', fresh, { onlyIfNew: true })
  return ((await store.get('site', { type: 'json' })) as Settings | null) ?? fresh
}

export const saveSettings = (context: DeployInfo, settings: Settings) => settingsStore(context).setJSON('site', settings)

export async function sha256(text: string) {
  return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))
}

async function sign(secret: string, text: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text)))
}

export function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

export type Role = 'viewer' | 'admin'
const COOKIE: Record<Role, string> = { viewer: 'night_pass', admin: 'night_admin' }
const DAYS: Record<Role, number> = { viewer: 30, admin: 7 }

/** `bound` ties the session to the current password, so changing it ends old sessions. */
export async function sessionCookie(req: Request, settings: Settings, role: Role, bound: string) {
  const expires = Math.floor(Date.now() / 1000) + DAYS[role] * 86400
  const token = `${expires}.${await sign(settings.secret, `${role}|${expires}|${bound}`)}`
  return cookie(req, role, token, DAYS[role] * 86400)
}

export const clearCookie = (req: Request, role: Role) => cookie(req, role, '', 0)

function cookie(req: Request, role: Role, value: string, maxAge: number) {
  const secure = new URL(req.url).protocol === 'https:' ? '; Secure' : ''
  return `${COOKIE[role]}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`
}

export async function hasSession(req: Request, settings: Settings, role: Role, bound: string) {
  const header = req.headers.get('cookie') ?? ''
  const token = header.split(/;\s*/).find((c) => c.startsWith(`${COOKIE[role]}=`))?.slice(COOKIE[role].length + 1)
  if (!token) return false
  const [expires, mac] = token.split('.')
  if (!mac || !(Number(expires) > Date.now() / 1000)) return false
  return safeEqual(mac, await sign(settings.secret, `${role}|${expires}|${bound}`))
}

export const canView = async (req: Request, settings: Settings) =>
  !settings.siteLocked || (await hasSession(req, settings, 'viewer', String(settings.gateVersion)))
