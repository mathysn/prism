import { S3Store } from "@tus/s3-store";
import type { ApiEnv } from "../env";

/** Size of the S3 multipart parts: memory per running upload, and what a resume re-sends at most. */
const PART_SIZE = 16 * 1024 ** 2;

/** tus data store writing the originals to the S3 bucket (MinIO in dev, MinIO or R2 in prod). */
export function createS3UploadStore(
  env: Pick<
    ApiEnv,
    | "S3_ENDPOINT"
    | "S3_REGION"
    | "S3_ACCESS_KEY_ID"
    | "S3_SECRET_ACCESS_KEY"
    | "S3_FORCE_PATH_STYLE"
    | "S3_BUCKET_ORIGINALS"
  >,
): S3Store {
  return new S3Store({
    partSize: PART_SIZE,
    s3ClientConfig: {
      bucket: env.S3_BUCKET_ORIGINALS,
      endpoint: env.S3_ENDPOINT,
      region: env.S3_REGION,
      forcePathStyle: env.S3_FORCE_PATH_STYLE,
      credentials: {
        accessKeyId: env.S3_ACCESS_KEY_ID,
        secretAccessKey: env.S3_SECRET_ACCESS_KEY,
      },
    },
  });
}
