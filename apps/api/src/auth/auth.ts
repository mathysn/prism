import { AUTH_BASE_PATH, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH, authPaths } from "@prism/shared";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import type { Db } from "../db/client";
import * as schema from "../db/schema";

/**
 * Header the API sets, overwriting any client value, with the IP it resolved
 * for the request (see client-ip.ts). Better Auth reads only this one.
 */
export const CLIENT_IP_HEADER = "x-prism-client-ip";

const DAY_S = 24 * 60 * 60;

export interface AuthOptions {
  db: Db;
  secret: string;
  /** Origin of the web app, e.g. http://localhost:5173. */
  publicUrl: string;
}

/**
 * Email + password authentication (F1), sessions stored in PostgreSQL and
 * carried by an httpOnly, Secure, SameSite=Lax cookie.
 */
export function createAuth({ db, secret, publicUrl }: AuthOptions) {
  return betterAuth({
    appName: "Prism",
    secret,
    baseURL: publicUrl,
    basePath: AUTH_BASE_PATH,
    trustedOrigins: [publicUrl],
    database: drizzleAdapter(db, { provider: "pg", schema, usePlural: true }),
    emailAndPassword: {
      enabled: true,
      // No public sign-up: accounts come from `pnpm user:create`.
      disableSignUp: true,
      minPasswordLength: PASSWORD_MIN_LENGTH,
      maxPasswordLength: PASSWORD_MAX_LENGTH,
    },
    session: {
      // Personal gallery: stay signed in 30 days, renewed once a day of use.
      expiresIn: 30 * DAY_S,
      updateAge: DAY_S,
    },
    rateLimit: {
      enabled: true,
      storage: "memory",
      // Sign-in has its own limiter in the API (5 per minute and per IP),
      // which also reports the attempts left.
      customRules: { [authPaths.signIn.slice(AUTH_BASE_PATH.length)]: false },
    },
    advanced: {
      ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] },
      // CSRF: cookie requests must come from PUBLIC_URL. Explicit, because
      // Better Auth skips the check when NODE_ENV is "test".
      disableOriginCheck: false,
      // Secure even in development: browsers accept it on http://localhost.
      useSecureCookies: true,
      defaultCookieAttributes: { httpOnly: true, secure: true, sameSite: "lax" },
    },
    telemetry: { enabled: false },
  });
}

export type Auth = ReturnType<typeof createAuth>;
