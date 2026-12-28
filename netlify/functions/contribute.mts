import type { Config, Context } from '@netlify/functions'
import { and, eq, inArray, isNull, ne } from 'drizzle-orm'
import { db } from '../../db/index.js'
import { media, wishes } from '../../db/schema.js'
import { fail, files, isAdmin, ok, PART_SIZE, readJson, text } from '../shared/server.js'
import { canView, loadSettings } from '../shared/session.js'

const MB = 1024 * 1024
const TYPES: Record<string, { kind: 'photo' | 'video' | 'audio'; max: number }> = {
  'image/jpeg': { kind: 'photo', max: 12 * MB },
  'image/png': { kind: 'photo', max: 12 * MB },
  'image/webp': { kind: 'photo', max: 12 * MB },
  'video/mp4': { kind: 'video', max: 80 * MB },
  'video/quicktime': { kind: 'video', max: 80 * MB },
  'video/webm': { kind: 'video', max: 80 * MB },
  'audio/mpeg': { kind: 'audio', max: 30 * MB },
  'audio/mp4': { kind: 'audio', max: 30 * MB },
  'audio/x-m4a': { kind: 'audio', max: 30 * MB },
}

/** Checks the first bytes really are the file type the browser claimed. */
function looksLike(mime: string, b: Uint8Array) {
  const ascii = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to))
  if (mime === 'image/jpeg') return b[0] === 0xff && b[1] === 0xd8
  if (mime === 'image/png') return ascii(1, 4) === 'PNG'
  if (mime === 'image/webp') return ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP'
  if (mime === 'video/webm') return b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3
  if (mime === 'audio/mpeg') return ascii(0, 3) === 'ID3' || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)
  return ['ftyp', 'moov', 'mdat', 'wide', 'free', 'skip'].includes(ascii(4, 8))
}

const whole = (value: unknown) => (Number.isInteger(value) && (value as number) > 0 && (value as number) < 20000 ? (value as number) : 0)

export default async (req: Request, context: Context) => {
  const settings = await loadSettings(context)
  const admin = await isAdmin(req, settings)
  if (!admin && !(await canView(req, settings))) return fail(401, 'This page needs a password.')
  if (!admin && !settings.wishesOpen) return fail(403, 'New wishes are closed right now.')

  const [, , resource, id, step] = new URL(req.url).pathname.split('/')

  if (resource === 'uploads' && !id && req.method === 'POST') {
    const body = await readJson(req)
    const mime = text(body.mime, 60)
    const size = Number(body.size)
    const type = TYPES[mime]
    if (!type || (type.kind === 'audio' && !admin)) return fail(415, 'That file type isn’t supported. Use a photo, or an MP4, MOV or WebM video.')
    if (!Number.isInteger(size) || size < 16) return fail(400, 'That file looks empty.')
    if (size > type.max) return fail(413, `That file is too big. The limit is ${type.max / MB} MB.`)
    const [row] = await db
      .insert(media)
      .values({ id: crypto.randomUUID(), kind: type.kind, mime, size, width: whole(body.width), height: whole(body.height) })
      .returning()
    return ok({ id: row.id, partSize: PART_SIZE })
  }

  if (resource === 'uploads' && id && step) {
    const [row] = await db.select().from(media).where(and(eq(media.id, id), eq(media.ready, false)))
    if (!row) return fail(404, 'That upload has expired. Please add the file again.')
    const parts = Math.ceil(row.size / PART_SIZE)

    if (step === 'done' && req.method === 'POST') {
      const { blobs } = await files().list({ prefix: `${id}/` })
      if (blobs.length !== parts) return fail(409, 'Part of that file didn’t arrive. Please try again.')
      await db.update(media).set({ ready: true }).where(eq(media.id, id))
      return ok({ id })
    }

    const part = Number(step)
    if (req.method !== 'PUT' || !Number.isInteger(part) || part < 0 || part >= parts) return fail(400, 'Bad upload part.')
    const bytes = await req.arrayBuffer()
    const expected = part === parts - 1 ? row.size - part * PART_SIZE : PART_SIZE
    if (bytes.byteLength !== expected) return fail(400, 'Part of that file didn’t arrive. Please try again.')
    if (part === 0 && !looksLike(row.mime, new Uint8Array(bytes))) return fail(415, 'That file doesn’t look like a photo or video.')
    await files().set(`${id}/${part}`, bytes)
    return ok({ part })
  }

  if (resource === 'wishes' && req.method === 'POST') {
    const body = await readJson(req)
    const name = text(body.name, 60)
    const message = text(body.message, 1500)
    if (!name) return fail(400, 'Add your name so Mahirah knows who it’s from.')
    if (!message) return fail(400, 'Write a few words before you send it.')
    const mediaIds = (Array.isArray(body.mediaIds) ? body.mediaIds : []).filter((m): m is string => typeof m === 'string').slice(0, 6)
    const hidden = settings.reviewFirst && !admin
    const [wish] = await db.insert(wishes).values({ name, message, hidden }).returning()
    const attached = mediaIds.length
      ? await db
          .update(media)
          .set({ wishId: wish.id })
          .where(and(inArray(media.id, mediaIds), eq(media.ready, true), isNull(media.wishId), eq(media.inGallery, false), ne(media.kind, 'audio')))
          .returning({ id: media.id, kind: media.kind, width: media.width, height: media.height })
      : []
    return ok({ pending: hidden, wish: { id: wish.id, name, message, createdAt: wish.createdAt, media: attached } })
  }

  return fail(404, 'Not found')
}

export const config: Config = {
  path: ['/api/uploads', '/api/uploads/:id/:step', '/api/wishes'],
  rateLimit: { windowLimit: 150, windowSize: 60, aggregateBy: ['ip', 'domain'] },
}
