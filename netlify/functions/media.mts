import type { Config, Context } from '@netlify/functions'
import { eq } from 'drizzle-orm'
import { db } from '../../db/index.js'
import { media, wishes } from '../../db/schema.js'
import { fail, files, isAdmin, PART_SIZE } from '../shared/server.js'
import { canView, loadSettings } from '../shared/session.js'

/** Serves an uploaded file, one stored part per request, so videos can be scrubbed. */
export default async (req: Request, context: Context) => {
  const settings = await loadSettings(context)
  const admin = await isAdmin(req, settings)
  if (!admin && !(await canView(req, settings))) return fail(401, 'This page needs a password.')

  const [found] = await db
    .select({ file: media, hidden: wishes.hidden })
    .from(media)
    .leftJoin(wishes, eq(media.wishId, wishes.id))
    .where(eq(media.id, context.params.id))
  const file = found?.file
  const shown = file && ((file.wishId || file.inGallery) ? !found.hidden : settings.songMediaId === file.id)
  if (!file?.ready || (!shown && !admin)) return fail(404, 'Not found')

  const headers = new Headers({
    // Chrome won't play video/quicktime, but plays the same H.264 file when it's called mp4.
    'Content-Type': file.mime === 'video/quicktime' ? 'video/mp4' : file.mime,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'private, max-age=86400',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'",
  })
  const parts = Math.ceil(file.size / PART_SIZE)
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') ?? '')

  if (!range || (!range[1] && !range[2])) {
    headers.set('Content-Length', String(file.size))
    if (req.method === 'HEAD') return new Response(null, { headers })
    let part = 0
    const body = new ReadableStream<Uint8Array>({
      async pull(controller) {
        if (part >= parts) return controller.close()
        const bytes = await files().get(`${file.id}/${part++}`, { type: 'arrayBuffer' })
        if (!bytes) return controller.error(new Error('Missing part'))
        controller.enqueue(new Uint8Array(bytes))
      },
    })
    return new Response(body, { headers })
  }

  const start = range[1] ? Number(range[1]) : Math.max(0, file.size - Number(range[2]))
  const wanted = range[1] && range[2] ? Number(range[2]) : file.size - 1
  if (start >= file.size || wanted < start) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${file.size}` } })
  const part = Math.floor(start / PART_SIZE)
  const end = Math.min(wanted, file.size - 1, (part + 1) * PART_SIZE - 1)
  const bytes = await files().get(`${file.id}/${part}`, { type: 'arrayBuffer' })
  if (!bytes) return fail(404, 'Not found')
  headers.set('Content-Range', `bytes ${start}-${end}/${file.size}`)
  headers.set('Content-Length', String(end - start + 1))
  return new Response(bytes.slice(start - part * PART_SIZE, end - part * PART_SIZE + 1), { status: 206, headers })
}

export const config: Config = { path: '/api/media/:id' }
