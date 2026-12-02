import { meResponseSchema } from "@prism/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiRequestError, apiFetch, errorMessage } from "./api-client";

const user = { id: "u1", name: "Mathys", email: "mathys@exemple.fr" };

function mockFetch(response: Response | Error) {
  const fetchMock = vi.fn<typeof fetch>(() =>
    response instanceof Error ? Promise.reject(response) : Promise.resolve(response),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

async function failure(promise: Promise<unknown>): Promise<ApiRequestError> {
  const error: unknown = await promise.then(
    () => null,
    (reason: unknown) => reason,
  );
  if (!(error instanceof ApiRequestError)) throw new Error("expected an ApiRequestError");
  return error;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("apiFetch", () => {
  it("calls the API under /api and parses the body with the shared schema", async () => {
    const fetchMock = mockFetch(Response.json({ user, extra: "ignored" }));
    await expect(apiFetch("/me", { schema: meResponseSchema })).resolves.toEqual({ user });
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe("/api/me");
    expect(init?.method).toBe("GET");
  });

  it("sends a JSON body", async () => {
    const fetchMock = mockFetch(Response.json({ user }));
    await apiFetch("/x", { schema: meResponseSchema, method: "POST", body: { name: "Kyoto" } });
    const init = fetchMock.mock.calls[0]?.[1];
    expect(init?.body).toBe('{"name":"Kyoto"}');
    expect(new Headers(init?.headers).get("Content-Type")).toBe("application/json");
  });

  it("keeps the API's code and French message on an error status", async () => {
    mockFetch(
      Response.json(
        { error: "conflict", message: "Un dossier “Tokyo” existe déjà ici." },
        { status: 409 },
      ),
    );
    const error = await failure(apiFetch("/folders", { schema: meResponseSchema }));
    expect(error).toMatchObject({ kind: "http", status: 409, code: "conflict" });
    expect(error.message).toBe("Un dossier “Tokyo” existe déjà ici.");
    expect(error.isTransient).toBe(false);
  });

  it("falls back to a message by status when the body is not an API error", async () => {
    mockFetch(new Response("Bad gateway", { status: 502 }));
    const error = await failure(apiFetch("/me", { schema: meResponseSchema }));
    expect(error).toMatchObject({ kind: "http", status: 502, code: null });
    expect(error.message).toMatch(/serveur/);
    expect(error.isTransient).toBe(true);
  });

  it("flags 401 so the session can end", async () => {
    mockFetch(Response.json({ error: "unauthorized", message: "Connecte-toi." }, { status: 401 }));
    const error = await failure(apiFetch("/me", { schema: meResponseSchema }));
    expect(error.isUnauthorized).toBe(true);
  });

  it("turns a network failure into a retryable error", async () => {
    mockFetch(new TypeError("Failed to fetch"));
    const error = await failure(apiFetch("/me", { schema: meResponseSchema }));
    expect(error).toMatchObject({ kind: "network", status: null });
    expect(error.isTransient).toBe(true);
    expect(errorMessage(error)).toMatch(/ne répond pas/);
  });

  it("rejects a body that breaks the contract", async () => {
    mockFetch(Response.json({ user: { id: "u1" } }));
    const error = await failure(apiFetch("/me", { schema: meResponseSchema }));
    expect(error.kind).toBe("contract");
  });

  it("lets an abort through untouched", async () => {
    const controller = new AbortController();
    controller.abort();
    mockFetch(new DOMException("Aborted", "AbortError"));
    await expect(
      apiFetch("/me", { schema: meResponseSchema, signal: controller.signal }),
    ).rejects.toThrow(DOMException);
  });
});

describe("errorMessage", () => {
  it("hides unexpected errors behind a generic message", () => {
    expect(errorMessage(new Error("x is undefined"))).toBe(
      "Une erreur inattendue est survenue. Réessaie.",
    );
  });
});
