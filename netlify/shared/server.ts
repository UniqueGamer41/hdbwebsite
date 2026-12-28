import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { getStore } from '@netlify/blobs'
import { eq } from 'drizzle-orm'
import { db } from '../../db/index.js'
import { media } from '../../db/schema.js'
import { hasSession, isProduction, sha256, type Settings } from './session.js'

export const PART_SIZE = 3 * 1024 * 1024

export const fail = (status: number, error: string) =>
  Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } })

export const ok = (data: unknown, headers: HeadersInit = {}) => {
  const h = new Headers(headers)
  h.set('Cache-Control', 'no-store')
  return Response.json(data, { headers: h })
}

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  const body = await req.json().catch(() => null)
  return body && typeof body === 'object' && !Array.isArray(body) ? body : {}
}

export const text = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : '')

export const adminPasscode = () => process.env.ADMIN_PASSCODE ?? ''

export async function isAdmin(req: Request, settings: Settings) {
  const passcode = adminPasscode()
  return !!passcode && (await hasSession(req, settings, 'admin', await sha256(passcode)))
}

const derive = promisify(scrypt) as (password: string, salt: Buffer, length: number) => Promise<Buffer>

export async function hashPassword(password: string) {
  const salt = randomBytes(16)
  return `${salt.toString('hex')}:${(await derive(password, salt, 32)).toString('hex')}`
}

export async function checkPassword(password: string, stored: string) {
  const [salt, hash] = stored.split(':')
  if (!salt || !hash) return false
  return timingSafeEqual(await derive(password, Buffer.from(salt, 'hex'), 32), Buffer.from(hash, 'hex'))
}

export const files = () => getStore({ name: 'media', consistency: 'strong' })

type DeployInfo = { deploy?: { context?: string } }

/** Removes a file's row and bytes. */
export async function removeMedia(context: DeployInfo, id: string, size: number) {
  await db.delete(media).where(eq(media.id, id))
  // Previews work on a copy of the database, so they must not delete the live site's files.
  if (!isProduction(context) && context.deploy?.context !== 'dev') return
  const parts = Math.ceil(size / PART_SIZE)
  await Promise.all(Array.from({ length: parts }, (_, i) => files().delete(`${id}/${i}`)))
}
