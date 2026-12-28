CREATE TABLE "counters" (
	"name" text PRIMARY KEY,
	"value" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "media" (
	"id" text PRIMARY KEY,
	"kind" text NOT NULL,
	"mime" text NOT NULL,
	"size" integer NOT NULL,
	"ready" boolean DEFAULT false NOT NULL,
	"wish_id" integer,
	"in_gallery" boolean DEFAULT false NOT NULL,
	"caption" text DEFAULT '' NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"width" integer DEFAULT 0 NOT NULL,
	"height" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "wishes" (
	"id" serial PRIMARY KEY,
	"name" text NOT NULL,
	"message" text NOT NULL,
	"hidden" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "media_wish_idx" ON "media" ("wish_id");--> statement-breakpoint
CREATE INDEX "media_gallery_idx" ON "media" ("in_gallery","position");--> statement-breakpoint
ALTER TABLE "media" ADD CONSTRAINT "media_wish_id_wishes_id_fkey" FOREIGN KEY ("wish_id") REFERENCES "wishes"("id") ON DELETE CASCADE;