import { SIGN_IN_WINDOW_SECONDS } from "@prism/shared";
import type { SignInResult } from "./auth-api";

type Failure = Exclude<SignInResult, { ok: true }>;

function pause(seconds: number): string {
  return seconds >= SIGN_IN_WINDOW_SECONDS - 5 ? "une minute" : `${seconds} s`;
}

/** Message shown under the password field after a failed sign-in. */
export function signInErrorMessage(failure: Failure): string {
  switch (failure.reason) {
    case "invalid": {
      const base = "Email ou mot de passe incorrect.";
      const { remaining } = failure;
      if (remaining === null || remaining >= 3) return base;
      if (remaining === 0) return `${base} Nouvel essai possible dans une minute.`;
      const tries = remaining === 1 ? "Encore 1 essai" : `Encore ${remaining} essais`;
      return `${base} ${tries} avant une pause d'une minute.`;
    }
    case "rate_limited":
      return `Trop de tentatives. Réessaie dans ${pause(failure.retryAfterS)}.`;
    case "unavailable":
      return "Le serveur ne répond pas. Vérifie ta connexion et réessaie.";
  }
}
