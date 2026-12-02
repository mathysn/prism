import { z } from "zod";

/**
 * Authentication contracts (F1). Better Auth serves its endpoints under
 * `AUTH_BASE_PATH` on the API (`/api/auth/...` seen from the browser).
 */

export const AUTH_BASE_PATH = "/auth";

/** Paths relative to the API root, called by the web app. */
export const authPaths = {
  signIn: `${AUTH_BASE_PATH}/sign-in/email`,
  signOut: `${AUTH_BASE_PATH}/sign-out`,
} as const;

/** Password rules for accounts created with `pnpm user:create`. */
export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;

/** Sign-in attempts allowed per client IP within the window. */
export const SIGN_IN_MAX_ATTEMPTS = 5;
export const SIGN_IN_WINDOW_SECONDS = 60;

/** Response header with the attempts left in the current window. */
export const RATE_LIMIT_REMAINING_HEADER = "X-RateLimit-Remaining";

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email("Saisis une adresse email valide."));

export const newPasswordSchema = z
  .string()
  .min(
    PASSWORD_MIN_LENGTH,
    `Le mot de passe doit faire au moins ${PASSWORD_MIN_LENGTH} caractères.`,
  )
  .max(
    PASSWORD_MAX_LENGTH,
    `Le mot de passe ne peut pas dépasser ${PASSWORD_MAX_LENGTH} caractères.`,
  );

/** Body of `POST /auth/sign-in/email`. */
export const signInInputSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Saisis ton mot de passe."),
});
export type SignInInput = z.input<typeof signInInputSchema>;

/**
 * Error codes of the sign-in endpoint the web app turns into messages.
 * `INVALID_EMAIL_OR_PASSWORD` comes from Better Auth, `TOO_MANY_ATTEMPTS`
 * from the API's limiter (status 429, `Retry-After` header in seconds).
 */
export const signInErrorCodes = ["INVALID_EMAIL_OR_PASSWORD", "TOO_MANY_ATTEMPTS"] as const;

/** Error body of the auth endpoints (Better Auth's shape). */
export const authErrorSchema = z.object({
  code: z.string().optional(),
  message: z.string().optional(),
});
export type AuthError = z.infer<typeof authErrorSchema>;

/** The signed-in user as the API exposes it. */
export const sessionUserSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  email: z.email(),
});
export type SessionUser = z.infer<typeof sessionUserSchema>;

/** Response of `GET /me`. */
export const meResponseSchema = z.object({ user: sessionUserSchema });
export type MeResponse = z.infer<typeof meResponseSchema>;
