import type { Config, Context } from '@netlify/functions'
import { and, asc, desc, eq, isNull, or, sql } from 'drizzle-orm'
import { db } from '../../db/index.js'
import { counters, media, wishes } from '../../db/schema.js'
import { fail, ok } from '../shared/server.js'
import { canView, loadSettings } from '../shared/session.js'

const view = { id: media.id, kind: media.kind, width: media.width, height: media.height }

export default async (req: Request, context: Context) => {
  const settings = await loadSettings(context)
  if (!(await canView(req, settings))) return fail(401, 'This page needs a password.')

  if (new URL(req.url).pathname === '/api/ameen') {
    if (req.method !== 'POST') return fail(405, 'Method not allowed')
    const [row] = await db
      .insert(counters)
      .values({ name: 'ameen', value: 1 })
      .onConflictDoUpdate({ target: counters.name, set: { value: sql`${counters.value} + 1` } })
      .returning()
    return ok({ ameen: row.value })
  }

  const [gallery, wishRows, wishMedia, ameen] = await Promise.all([
    db
      .select({ ...view, caption: media.caption })
      .from(media)
      .leftJoin(wishes, eq(media.wishId, wishes.id))
      .where(and(eq(media.inGallery, true), eq(media.ready, true), or(isNull(media.wishId), eq(wishes.hidden, false))))
      .orderBy(asc(media.position), asc(media.createdAt)),
    db.select().from(wishes).where(eq(wishes.hidden, false)).orderBy(desc(wishes.id)),
    db
      .select({ ...view, wishId: media.wishId })
      .from(media)
      .innerJoin(wishes, eq(media.wishId, wishes.id))
      .where(and(eq(wishes.hidden, false), eq(media.ready, true)))
      .orderBy(asc(media.createdAt)),
    db.select().from(counters).where(eq(counters.name, 'ameen')),
  ])

  return ok({
    wishesOpen: settings.wishesOpen,
    song: settings.songMediaId ? `/api/media/${settings.songMediaId}` : settings.songUrl,
    gallery,
    wishes: wishRows.map(({ id, name, message, createdAt }) => ({
      id,
      name,
      message,
      createdAt,
      media: wishMedia.filter((m) => m.wishId === id).map(({ wishId, ...m }) => m),
    })),
    ameen: ameen[0]?.value ?? 0,
  })
}

export const config: Config = { path: ['/api/site', '/api/ameen'] }
