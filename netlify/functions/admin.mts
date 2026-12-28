import type { Config, Context } from '@netlify/functions'
import { and, asc, desc, eq, inArray, isNull, lt, max, ne } from 'drizzle-orm'
import { db } from '../../db/index.js'
import { media, wishes } from '../../db/schema.js'
import { fail, hashPassword, isAdmin, ok, readJson, removeMedia, text } from '../shared/server.js'
import { clearCookie, loadSettings, saveSettings, sessionCookie, type Settings } from '../shared/session.js'

const publicSettings = (s: Settings) => ({
  siteLocked: s.siteLocked,
  hasPassword: !!s.passwordHash,
  wishesOpen: s.wishesOpen,
  reviewFirst: s.reviewFirst,
  songUrl: s.songUrl,
  songMediaId: s.songMediaId,
})

export default async (req: Request, context: Context) => {
  const settings = await loadSettings(context)
  if (!(await isAdmin(req, settings))) return fail(401, 'Enter the passcode to continue.')

  const [, , , resource, id] = new URL(req.url).pathname.split('/')
  const action = `${req.method} ${resource}`

  if (action === 'GET state') {
    // Files that were uploaded but never sent with a wish are cleared after a day.
    const stale = await db
      .select()
      .from(media)
      .where(and(isNull(media.wishId), eq(media.inGallery, false), ne(media.id, settings.songMediaId), lt(media.createdAt, new Date(Date.now() - 86400_000))))
      .limit(20)
    await Promise.all(stale.map((m) => removeMedia(context, m.id, m.size)))

    const [gallery, wishRows, wishMedia] = await Promise.all([
      db.select().from(media).where(and(eq(media.inGallery, true), eq(media.ready, true))).orderBy(asc(media.position), asc(media.createdAt)),
      db.select().from(wishes).orderBy(desc(wishes.id)),
      db.select().from(media).where(eq(media.ready, true)).orderBy(asc(media.createdAt)),
    ])
    return ok({
      settings: publicSettings(settings),
      gallery,
      wishes: wishRows.map((w) => ({ ...w, media: wishMedia.filter((m) => m.wishId === w.id) })),
    })
  }

  if (action === 'PUT settings') {
    const body = await readJson(req)
    const next = { ...settings }
    for (const key of ['siteLocked', 'wishesOpen', 'reviewFirst'] as const) if (typeof body[key] === 'boolean') next[key] = body[key]
    const password = text(body.password, 200)
    if (password) {
      if (password.length < 4) return fail(400, 'Use at least 4 characters for the password.')
      next.passwordHash = await hashPassword(password)
      next.gateVersion += 1
    }
    if (next.siteLocked && !next.passwordHash) return fail(400, 'Choose a password first, then turn this on.')
    if (typeof body.songUrl === 'string') {
      const url = text(body.songUrl, 500)
      if (url && !/^https:\/\//.test(url)) return fail(400, 'Paste a full link that starts with https://')
      next.songUrl = url
      next.songMediaId = ''
    }
    if (typeof body.songMediaId === 'string') {
      const [song] = await db.select().from(media).where(and(eq(media.id, body.songMediaId), eq(media.kind, 'audio'), eq(media.ready, true)))
      if (!song) return fail(404, 'That song didn’t upload. Please try again.')
      next.songMediaId = song.id
      next.songUrl = ''
    }
    await saveSettings(context, next)
    if (settings.songMediaId && settings.songMediaId !== next.songMediaId) {
      const [old] = await db.select().from(media).where(eq(media.id, settings.songMediaId))
      if (old) await removeMedia(context, old.id, old.size)
    }
    // A new password signs every visitor out, but shouldn't lock out the person who changed it.
    return ok(publicSettings(next), { 'Set-Cookie': await sessionCookie(req, next, 'viewer', String(next.gateVersion)) })
  }

  if (action === 'POST gallery') {
    const body = await readJson(req)
    const ids = (Array.isArray(body.ids) ? body.ids : []).filter((m): m is string => typeof m === 'string').slice(0, 100)
    const [{ last }] = await db.select({ last: max(media.position) }).from(media).where(eq(media.inGallery, true))
    for (const [i, mediaId] of ids.entries()) {
      await db
        .update(media)
        .set({ inGallery: true, position: (last ?? 0) + i + 1 })
        .where(and(eq(media.id, mediaId), eq(media.ready, true), ne(media.kind, 'audio')))
    }
    return ok({ added: ids.length })
  }

  if (action === 'PUT gallery') {
    const body = await readJson(req)
    const ids = (Array.isArray(body.ids) ? body.ids : []).filter((m): m is string => typeof m === 'string').slice(0, 500)
    const rows = ids.length ? await db.select({ id: media.id }).from(media).where(inArray(media.id, ids)) : []
    const known = new Set(rows.map((r) => r.id))
    await Promise.all(ids.filter((m) => known.has(m)).map((m, i) => db.update(media).set({ position: i + 1 }).where(eq(media.id, m))))
    return ok({ ok: true })
  }

  if (resource === 'media' && id) {
    const [file] = await db.select().from(media).where(eq(media.id, id))
    if (!file) return fail(404, 'That file is already gone.')
    if (req.method === 'PATCH') {
      const body = await readJson(req)
      const change: Partial<typeof media.$inferInsert> = {}
      if (typeof body.caption === 'string') change.caption = text(body.caption, 140)
      if (typeof body.inGallery === 'boolean') change.inGallery = body.inGallery
      if (Object.keys(change).length) await db.update(media).set(change).where(eq(media.id, id))
      return ok({ ok: true })
    }
    if (req.method === 'DELETE') {
      await removeMedia(context, file.id, file.size)
      return ok({ ok: true })
    }
  }

  const wishId = Number(id)
  if (resource === 'wishes' && Number.isInteger(wishId)) {
    if (req.method === 'PATCH') {
      const { hidden } = await readJson(req)
      if (typeof hidden === 'boolean') await db.update(wishes).set({ hidden }).where(eq(wishes.id, wishId))
      return ok({ ok: true })
    }
    if (req.method === 'DELETE') {
      const attached = await db.select().from(media).where(eq(media.wishId, wishId))
      await Promise.all(attached.map((m) => removeMedia(context, m.id, m.size)))
      await db.delete(wishes).where(eq(wishes.id, wishId))
      return ok({ ok: true })
    }
  }

  if (action === 'POST logout') return ok({ ok: true }, { 'Set-Cookie': clearCookie(req, 'admin') })

  return fail(404, 'Not found')
}

export const config: Config = {
  path: ['/api/admin/state', '/api/admin/settings', '/api/admin/gallery', '/api/admin/media/:id', '/api/admin/wishes/:id', '/api/admin/logout'],
}
