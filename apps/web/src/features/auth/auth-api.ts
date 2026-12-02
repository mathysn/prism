import {
  RATE_LIMIT_REMAINING_HEADER,
  type SessionUser,
  type SignInInput,
  authErrorSchema,
  authPaths,
  meResponseSchema,
} from "@prism/shared";
import { apiUrl } from "../../lib/api";

export type SignInResult =
  | { ok: true }
  | { ok: false; reason: "invalid"; remaining: number | null }
  | { ok: false; reason: "rate_limited"; retryAfterS: number }
  | { ok: false; reason: "unavailable" };

function headerNumber(response: Response, name: string): number | null {
  const value = response.headers.get(name);
  if (value === null || value.trim() === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

/** The signed-in user, or null without a valid session. Throws on a server failure. */
export async function fetchSessionUser(signal?: AbortSignal): Promise<SessionUser | null> {
  const response = await fetch(apiUrl("/me"), { signal, headers: { Accept: "application/json" } });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error(`GET /me failed: ${response.status}`);
  return meResponseSchema.parse(await response.json()).user;
}

export async function signIn(input: SignInInput): Promise<SignInResult> {
  let response: Response;
  try {
    response = await fetch(apiUrl(authPaths.signIn), {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(input),
    });
  } catch {
    return { ok: false, reason: "unavailable" };
  }
  if (response.ok) return { ok: true };

  if (response.status === 429) {
    return {
      ok: false,
      reason: "rate_limited",
      retryAfterS: headerNumber(response, "Retry-After") ?? 60,
    };
  }
  const body = authErrorSchema.safeParse(await response.json().catch(() => null));
  if (response.status === 401 && body.data?.code === "INVALID_EMAIL_OR_PASSWORD") {
    return {
      ok: false,
      reason: "invalid",
      remaining: headerNumber(response, RATE_LIMIT_REMAINING_HEADER),
    };
  }
  return { ok: false, reason: "unavailable" };
}

export async function signOut(): Promise<void> {
  const response = await fetch(apiUrl(authPaths.signOut), { method: "POST" });
  if (!response.ok) throw new Error(`Sign-out failed: ${response.status}`);
}
