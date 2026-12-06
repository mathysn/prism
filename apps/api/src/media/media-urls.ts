import { GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { SIGNED_URL_TTL_S, SIGNED_URL_WINDOW_S } from "@prism/shared";
import type { ApiEnv } from "../env";

/**
 * Signs the URLs the browser reads the media files with, straight from S3
 * (never through the API).
 */
export interface MediaUrlSigner {
  /** GET URL of a derivative (`{mediaId}/{kind}` in the derived bucket). */
  derived: (key: string) => Promise<string>;
}

/**
 * Start of the signing window holding `now`. Every URL of a file signed in
 * the same window is the same, so the browser's cache keeps serving it.
 */
export function signingWindowStart(now: Date): Date {
  const windowMs = SIGNED_URL_WINDOW_S * 1000;
  return new Date(Math.floor(now.getTime() / windowMs) * windowMs);
}

/**
 * Lets the browser keep a file until its URL expires. Derivatives under a
 * key never change (a new one gets a new key or replaces a media's own).
 */
const CACHE_CONTROL = `private, max-age=${SIGNED_URL_TTL_S - SIGNED_URL_WINDOW_S}, immutable`;

/**
 * Signer of the derived bucket. `S3_PUBLIC_ENDPOINT` is the address the
 * browser reaches S3 at, when it differs from the API's (a container name in
 * Docker, a public host behind Cloudflare Tunnel): the signature covers the host.
 */
export function createS3MediaUrlSigner(
  env: Pick<
    ApiEnv,
    | "S3_ENDPOINT"
    | "S3_PUBLIC_ENDPOINT"
    | "S3_REGION"
    | "S3_ACCESS_KEY_ID"
    | "S3_SECRET_ACCESS_KEY"
    | "S3_FORCE_PATH_STYLE"
    | "S3_BUCKET_DERIVED"
  >,
  clock: () => Date = () => new Date(),
): MediaUrlSigner {
  const client = new S3Client({
    endpoint: env.S3_PUBLIC_ENDPOINT ?? env.S3_ENDPOINT,
    region: env.S3_REGION,
    forcePathStyle: env.S3_FORCE_PATH_STYLE,
    credentials: {
      accessKeyId: env.S3_ACCESS_KEY_ID,
      secretAccessKey: env.S3_SECRET_ACCESS_KEY,
    },
  });
  return {
    derived: (key) =>
      getSignedUrl(
        client,
        new GetObjectCommand({
          Bucket: env.S3_BUCKET_DERIVED,
          Key: key,
          ResponseCacheControl: CACHE_CONTROL,
        }),
        { expiresIn: SIGNED_URL_TTL_S, signingDate: signingWindowStart(clock()) },
      ),
  };
}
