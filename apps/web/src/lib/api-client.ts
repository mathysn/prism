import { type ApiErrorCode, apiErrorSchema } from "@prism/shared";
import type { z } from "zod";

/** Every API call goes through /api: the Vite proxy in dev, the same origin in prod. */
export const API_BASE = "/api";

export function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}

export const NETWORK_ERROR_MESSAGE = "Le serveur ne répond pas. Vérifie ta connexion et réessaie.";
const CONTRACT_ERROR_MESSAGE = "Le serveur a renvoyé une réponse inattendue. Réessaie plus tard.";

function fallbackMessage(status: number): string {
  if (status === 401) return "Ta session a expiré. Reconnecte-toi.";
  if (status === 404) return "Cet élément n'existe pas ou n'est plus disponible.";
  if (status === 429) return "Trop de requêtes. Patiente un instant puis réessaie.";
  if (status >= 500) return "Le serveur a rencontré une erreur. Réessaie dans un instant.";
  return "La requête n'a pas abouti. Réessaie.";
}

type ApiRequestErrorKind = "http" | "network" | "contract";

/**
 * A failed API call. `http`: the API answered with an error status (its
 * `{ error, message }` body when present); `network`: no answer; `contract`:
 * the answer does not match the shared schema.
 */
export class ApiRequestError extends Error {
  override readonly name = "ApiRequestError";

  constructor(
    readonly kind: ApiRequestErrorKind,
    message: string,
    readonly status: number | null = null,
    readonly code: ApiErrorCode | null = null,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }

  get isUnauthorized(): boolean {
    return this.status === 401;
  }

  /** A retry can help: no answer, a server error, a timeout or a rate limit. */
  get isTransient(): boolean {
    if (this.kind === "network") return true;
    if (this.status === null) return false;
    return this.status >= 500 || this.status === 408 || this.status === 429;
  }
}

export interface ApiFetchOptions<TSchema extends z.ZodType> {
  /** Shared Zod schema of the success body; the result is its output type. */
  schema: TSchema;
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  /** Sent as JSON. */
  body?: unknown;
  signal?: AbortSignal;
}

/**
 * Typed fetch to the API: sends JSON, parses the answer with a shared schema
 * and turns every failure into an `ApiRequestError` with a French message.
 * The session cookie rides along (same origin).
 */
export async function apiFetch<TSchema extends z.ZodType>(
  path: string,
  { schema, method = "GET", body, signal }: ApiFetchOptions<TSchema>,
): Promise<z.output<TSchema>> {
  const headers = new Headers({ Accept: "application/json" });
  if (body !== undefined) headers.set("Content-Type", "application/json");

  let response: Response;
  try {
    response = await fetch(apiUrl(path), {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
      credentials: "same-origin",
    });
  } catch (error) {
    // A cancelled query is not a failure: let TanStack Query see the abort.
    if (signal?.aborted) throw error;
    throw new ApiRequestError("network", NETWORK_ERROR_MESSAGE, null, null, { cause: error });
  }

  const payload: unknown =
    response.status === 204 ? undefined : await response.json().catch(() => undefined);

  if (!response.ok) {
    const parsed = apiErrorSchema.safeParse(payload);
    throw new ApiRequestError(
      "http",
      parsed.data?.message ?? fallbackMessage(response.status),
      response.status,
      parsed.data?.error ?? null,
    );
  }

  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    throw new ApiRequestError("contract", CONTRACT_ERROR_MESSAGE, response.status, null, {
      cause: parsed.error,
    });
  }
  return parsed.data;
}

/** Message to show for any error thrown by a query or a mutation. */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiRequestError) return error.message;
  return "Une erreur inattendue est survenue. Réessaie.";
}
