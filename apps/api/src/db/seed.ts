import { parseArgs } from "node:util";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { createDb, loadDbScriptEnv } from "@prism/db";
import { parseEnv, s3EnvSchema } from "@prism/shared";
import { GRID_THUMB_COUNT, gridThumbKey, gridThumbPng, seedGrid } from "./seed-grid";
import { DEMO_USER, seedDemo } from "./seed-data";

/**
 * pnpm db:seed                                 demo account and folders
 * pnpm db:seed --grid 10000 --email <email>    + a folder of 10 000 ready media
 *                                              for that account (grid, US-16)
 */
const { values } = parseArgs({
  options: { grid: { type: "string" }, email: { type: "string" } },
});

const env = loadDbScriptEnv("db:seed");
if (env.NODE_ENV === "production") {
  console.error("[db:seed] refusing to seed demo data in production");
  process.exit(1);
}

const gridCount = values.grid === undefined ? null : Number(values.grid);
if (gridCount !== null && (!Number.isInteger(gridCount) || gridCount < 1 || !values.email)) {
  console.error("[db:seed] usage: pnpm db:seed --grid <count> --email <account email>");
  process.exit(1);
}

const { db, close } = createDb(env.DATABASE_URL, { max: 1 });

try {
  const { folderCount } = await seedDemo(db);
  console.log(`[db:seed] ${DEMO_USER.email}: ${folderCount} folders (root included)`);

  if (gridCount !== null && values.email) {
    const result = await seedGrid(db, { email: values.email, count: gridCount });
    if (!result) {
      console.error(`[db:seed] no account ${values.email}: create it with pnpm user:create`);
      process.exitCode = 1;
    } else if (!result.created) {
      console.log(`[db:seed] « ${result.folder.name} » already exists: delete it to seed again`);
    } else {
      // The thumbnails the media point to, in the derived bucket.
      const s3 = parseEnv(s3EnvSchema, process.env);
      const client = new S3Client({
        endpoint: s3.S3_ENDPOINT,
        region: s3.S3_REGION,
        forcePathStyle: s3.S3_FORCE_PATH_STYLE,
        credentials: { accessKeyId: s3.S3_ACCESS_KEY_ID, secretAccessKey: s3.S3_SECRET_ACCESS_KEY },
      });
      for (let index = 0; index < GRID_THUMB_COUNT; index++) {
        await client.send(
          new PutObjectCommand({
            Bucket: s3.S3_BUCKET_DERIVED,
            Key: gridThumbKey(index),
            Body: gridThumbPng(index),
            ContentType: "image/png",
          }),
        );
      }
      console.log(
        `[db:seed] ${values.email}: « ${result.folder.name} » with ${gridCount} media, ${GRID_THUMB_COUNT} thumbnails in ${s3.S3_BUCKET_DERIVED}`,
      );
    }
  }
} finally {
  await close();
}
