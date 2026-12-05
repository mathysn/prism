-- Custom migration (drizzle-kit generate --custom): original_key of the media
-- uploaded before it existed. The tus id of their upload session is the key;
-- once the session is purged, the key is rebuilt from the file name, which
-- only differs for a name given a « (1) » suffix.
UPDATE "media" SET "original_key" = COALESCE(
  (
    SELECT "upload_sessions"."tus_id"
    FROM "upload_sessions"
    WHERE "upload_sessions"."owner_id" = "media"."owner_id"
      AND "upload_sessions"."tus_id" LIKE "media"."owner_id" || '/' || "media"."id" || '/%'
    LIMIT 1
  ),
  "media"."owner_id" || '/' || "media"."id" || '/' || "media"."filename"
)
WHERE "media"."original_key" IS NULL;
