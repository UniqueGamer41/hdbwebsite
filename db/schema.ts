import { boolean, index, integer, pgTable, serial, text, timestamp } from 'drizzle-orm/pg-core'

export const wishes = pgTable('wishes', {
  id: serial().primaryKey(),
  name: text().notNull(),
  message: text().notNull(),
  hidden: boolean().notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

/** One uploaded photo, video or song. The bytes live in Netlify Blobs as `<id>/<part>`. */
export const media = pgTable(
  'media',
  {
    id: text().primaryKey(),
    kind: text().notNull(), // photo | video | audio
    mime: text().notNull(),
    size: integer().notNull(),
    ready: boolean().notNull().default(false),
    wishId: integer('wish_id').references(() => wishes.id, { onDelete: 'cascade' }),
    inGallery: boolean('in_gallery').notNull().default(false),
    caption: text().notNull().default(''),
    position: integer().notNull().default(0),
    width: integer().notNull().default(0),
    height: integer().notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('media_wish_idx').on(t.wishId), index('media_gallery_idx').on(t.inGallery, t.position)],
)

export const counters = pgTable('counters', {
  name: text().primaryKey(),
  value: integer().notNull().default(0),
})
