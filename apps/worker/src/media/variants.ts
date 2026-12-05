import { type Db, mediaVariants } from "@prism/db";
import { sql } from "drizzle-orm";

export type VariantRow = typeof mediaVariants.$inferInsert;

/** Writes variant rows, replacing those of the same media and kind (jobs are idempotent). */
export async function upsertVariants(db: Pick<Db, "insert">, rows: VariantRow[]): Promise<void> {
  if (rows.length === 0) return;
  await db
    .insert(mediaVariants)
    .values(rows)
    .onConflictDoUpdate({
      target: [mediaVariants.mediaId, mediaVariants.kind],
      set: {
        s3Key: sql`excluded.s3_key`,
        mime: sql`excluded.mime`,
        width: sql`excluded.width`,
        height: sql`excluded.height`,
        sizeBytes: sql`excluded.size_bytes`,
      },
    });
}
