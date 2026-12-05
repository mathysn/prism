import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { GetObjectCommand, NoSuchKey, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import type { WorkerEnv } from "../env";
import { type MediaStorage, OriginalMissingError } from "./media-storage";

type S3Env = Pick<
  WorkerEnv,
  | "S3_ENDPOINT"
  | "S3_REGION"
  | "S3_ACCESS_KEY_ID"
  | "S3_SECRET_ACCESS_KEY"
  | "S3_FORCE_PATH_STYLE"
  | "S3_BUCKET_ORIGINALS"
  | "S3_BUCKET_DERIVED"
>;

/** Media storage on S3 (MinIO in dev, MinIO or R2 in prod). The original is streamed to disk, never held in memory. */
export function createS3MediaStorage(env: S3Env): MediaStorage & { close: () => void } {
  const client = new S3Client({
    endpoint: env.S3_ENDPOINT,
    region: env.S3_REGION,
    forcePathStyle: env.S3_FORCE_PATH_STYLE,
    credentials: { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY },
  });

  return {
    async downloadOriginal(key, path) {
      let body;
      try {
        ({ Body: body } = await client.send(
          new GetObjectCommand({ Bucket: env.S3_BUCKET_ORIGINALS, Key: key }),
        ));
      } catch (error) {
        if (error instanceof NoSuchKey) throw new OriginalMissingError(key);
        throw error;
      }
      if (!body) throw new OriginalMissingError(key);
      const hash = createHash("sha256");
      await pipeline(
        Readable.fromWeb(body.transformToWebStream()),
        new Transform({
          transform(chunk: Buffer, _encoding, callback) {
            hash.update(chunk);
            callback(null, chunk);
          },
        }),
        createWriteStream(path),
      );
      return { sha256: hash.digest("hex") };
    },

    async putDerived(key, body, contentType) {
      await client.send(
        new PutObjectCommand({
          Bucket: env.S3_BUCKET_DERIVED,
          Key: key,
          Body: body,
          ContentType: contentType,
        }),
      );
    },

    async putDerivedFile(key, path, contentType) {
      const { size } = await stat(path);
      await client.send(
        new PutObjectCommand({
          Bucket: env.S3_BUCKET_DERIVED,
          Key: key,
          Body: createReadStream(path),
          ContentLength: size,
          ContentType: contentType,
        }),
      );
    },

    async getDerived(key) {
      try {
        const { Body: body } = await client.send(
          new GetObjectCommand({ Bucket: env.S3_BUCKET_DERIVED, Key: key }),
        );
        return body ? Buffer.from(await body.transformToByteArray()) : null;
      } catch (error) {
        if (error instanceof NoSuchKey) return null;
        throw error;
      }
    },

    close: () => {
      client.destroy();
    },
  };
}
