ALTER TABLE "media_variants" ALTER COLUMN "kind" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "public"."variant_kind";--> statement-breakpoint
CREATE TYPE "public"."variant_kind" AS ENUM('thumb', 'preview_avif', 'preview_webp', 'poster', 'hls_360p', 'hls_720p', 'hls_1080p', 'hls_master');--> statement-breakpoint
ALTER TABLE "media_variants" ALTER COLUMN "kind" SET DATA TYPE "public"."variant_kind" USING "kind"::"public"."variant_kind";--> statement-breakpoint
ALTER TABLE "media" ADD COLUMN "original_key" text;