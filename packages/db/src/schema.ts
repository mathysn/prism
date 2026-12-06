import { mediaStatuses, mediaTypes, uploadStatuses, variantKinds } from "@prism/shared";
import { type SQL, sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const timestamptz = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
const createdAt = () => timestamptz("created_at").notNull().defaultNow();
const updatedAt = () =>
  timestamptz("updated_at")
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

export const mediaType = pgEnum("media_type", mediaTypes);
export const mediaStatus = pgEnum("media_status", mediaStatuses);
export const variantKind = pgEnum("variant_kind", variantKinds);
export const uploadStatus = pgEnum("upload_status", uploadStatuses);

/**
 * Users. Column set matches Better Auth's core `user` model (plural table
 * names, `usePlural: true` in the Drizzle adapter). Accounts are created with
 * `pnpm user:create`: there is no public sign-up.
 */
export const users = pgTable("users", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** Better Auth sessions: the httpOnly cookie carries the signed `token`. */
export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    token: text("token").notNull().unique(),
    expiresAt: timestamptz("expires_at").notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("sessions_user_id_idx").on(t.userId)],
);

/**
 * Better Auth accounts: one `credential` row per user holds the password
 * hash (scrypt). OAuth columns stay empty, kept for Better Auth's model.
 */
export const accounts = pgTable(
  "accounts",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    password: text("password"),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamptz("access_token_expires_at"),
    refreshTokenExpiresAt: timestamptz("refresh_token_expires_at"),
    scope: text("scope"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("accounts_user_id_idx").on(t.userId)],
);

/** Better Auth one-time tokens (password reset, email checks). */
export const verifications = pgTable(
  "verifications",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamptz("expires_at").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("verifications_identifier_idx").on(t.identifier)],
);

/**
 * Folder tree. Each user has one implicit root (`parent_id` null).
 * `path` is materialized from ancestor ids, `/{rootId}/{childId}/…/{id}/`, so
 * a subtree is `path LIKE '/…/{id}/%'` and renaming never touches it.
 * It is written in the same transaction as the move that changes it.
 */
export const folders = pgTable(
  "folders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    parentId: uuid("parent_id").references((): AnyPgColumn => folders.id, {
      onDelete: "cascade",
    }),
    name: text("name").notNull(),
    path: text("path").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("folders_parent_id_name_unique").on(t.parentId, t.name),
    uniqueIndex("folders_one_root_per_owner")
      .on(t.ownerId)
      .where(sql`${t.parentId} is null`),
    // text_pattern_ops makes `path LIKE 'prefix%'` use the index.
    index("folders_path_idx").on(t.path.op("text_pattern_ops")),
    index("folders_owner_id_idx").on(t.ownerId),
    check("folders_name_not_blank", sql`btrim(${t.name}) <> ''`),
    check("folders_name_no_slash", sql`position('/' in ${t.name}) = 0`),
  ],
);

export const media = pgTable(
  "media",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    folderId: uuid("folder_id")
      .notNull()
      .references(() => folders.id, { onDelete: "cascade" }),
    type: mediaType("type").notNull(),
    filename: text("filename").notNull(),
    // Sort key of the name (US-16): lower case, no accents, digit runs padded
    // so that « IMG_2 » comes before « IMG_10 ». Function from migration 0008.
    nameKey: text("name_key")
      .notNull()
      .generatedAlwaysAs((): SQL => sql`media_name_key(${media.filename})`),
    sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
    mime: text("mime").notNull(),
    // Key of the original in the originals bucket, `{ownerId}/{mediaId}/{name}`:
    // the name is the uploaded one, before any « (1) » suffix of `filename`.
    originalKey: text("original_key").notNull(),
    // Computed by the worker from the stored original (US-13): null until then.
    sha256: text("sha256"),
    width: integer("width"),
    height: integer("height"),
    durationS: doublePrecision("duration_s"),
    // EXIF date, else file modification date, else upload date: never null.
    takenAt: timestamptz("taken_at").notNull().defaultNow(),
    exif: jsonb("exif").$type<Record<string, unknown>>(),
    lat: doublePrecision("lat"),
    lng: doublePrecision("lng"),
    blurhash: text("blurhash"),
    status: mediaStatus("status").notNull().default("pending"),
    error: text("error"),
    createdAt: createdAt(),
  },
  (t) => [
    // Grid of a folder, newest first, cursor on (taken_at, id).
    index("media_folder_id_taken_at_idx").on(t.folderId, t.takenAt, t.id),
    // Grid of a folder sorted by name, cursor on (name_key, id).
    index("media_folder_id_name_key_idx").on(t.folderId, t.nameKey, t.id),
    index("media_owner_id_idx").on(t.ownerId),
    // « Traitements » panel (US-15): the few media not ready yet, per owner.
    index("media_owner_id_unfinished_idx")
      .on(t.ownerId, t.status, t.createdAt)
      .where(sql`${t.status} <> 'ready'`),
    // Two files of a folder never share a name: uploads get « (1) », « (2) ».
    unique("media_folder_id_filename_unique").on(t.folderId, t.filename),
    check("media_sha256_hex", sql`${t.sha256} ~ '^[0-9a-f]{64}$'`),
    check("media_size_bytes_positive", sql`${t.sizeBytes} >= 0`),
  ],
);

export const mediaVariants = pgTable(
  "media_variants",
  {
    mediaId: uuid("media_id")
      .notNull()
      .references(() => media.id, { onDelete: "cascade" }),
    kind: variantKind("kind").notNull(),
    s3Key: text("s3_key").notNull(),
    mime: text("mime").notNull(),
    width: integer("width"),
    height: integer("height"),
    sizeBytes: bigint("size_bytes", { mode: "number" }),
  },
  (t) => [primaryKey({ columns: [t.mediaId, t.kind] })],
);

/** Links each tus upload to its target folder and the relative path to recreate. */
export const uploadSessions = pgTable(
  "upload_sessions",
  {
    tusId: text("tus_id").primaryKey(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    folderId: uuid("folder_id")
      .notNull()
      .references(() => folders.id, { onDelete: "cascade" }),
    relativePath: text("relative_path"),
    status: uploadStatus("status").notNull().default("uploading"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("upload_sessions_owner_id_idx").on(t.ownerId)],
);

export type User = typeof users.$inferSelect;
export type Session = typeof sessions.$inferSelect;
export type Folder = typeof folders.$inferSelect;
export type NewFolder = typeof folders.$inferInsert;
export type Media = typeof media.$inferSelect;
export type NewMedia = typeof media.$inferInsert;
export type MediaVariant = typeof mediaVariants.$inferSelect;
export type UploadSession = typeof uploadSessions.$inferSelect;
