import {
  RATE_LIMIT_REMAINING_HEADER,
  apiErrorSchema,
  authErrorSchema,
  authPaths,
  meResponseSchema,
} from "@prism/shared";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { sessions, users } from "../db/schema";
import { TEST_ORIGIN, TEST_PASSWORD, createTestApp, sessionCookie } from "../testing/test-app";
import { createUserAccount } from "./create-user";

type TestApp = Awaited<ReturnType<typeof createTestApp>>;

let t: TestApp;
const email = "mathys@exemple.fr";

beforeEach(async () => {
  t = await createTestApp();
  await createUserAccount(t.db, { email, password: TEST_PASSWORD, name: "Mathys" });
});

async function authError(response: Response) {
  return authErrorSchema.parse(await response.json());
}

describe("sign-in", () => {
  it("sets an httpOnly, Secure, SameSite=Lax session cookie", async () => {
    const response = await t.signIn(email, TEST_PASSWORD);
    expect(response.status).toBe(200);
    const cookie = response.headers.getSetCookie().find((c) => c.includes("session_token="));
    expect(cookie).toBeDefined();
    expect(cookie).toMatch(/^__Secure-/);
    expect(cookie).toMatch(/; HttpOnly/i);
    expect(cookie).toMatch(/; Secure/i);
    expect(cookie).toMatch(/; SameSite=Lax/i);

    const [stored] = await t.db.select().from(sessions);
    expect(stored?.ipAddress).toBe("203.0.113.1");
  });

  it("ignores a client IP header sent by the client itself", async () => {
    const response = await t.app.request(authPaths.signIn, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: TEST_ORIGIN,
        "x-prism-client-ip": "192.0.2.99",
      },
      body: JSON.stringify({ email, password: TEST_PASSWORD }),
    });
    expect(response.status).toBe(200);
    const [stored] = await t.db.select().from(sessions);
    expect(stored?.ipAddress).toBe("203.0.113.1");
  });

  it("accepts the email whatever its case", async () => {
    expect((await t.signIn("Mathys@Exemple.FR", TEST_PASSWORD)).status).toBe(200);
  });

  it("refuses a wrong password and an unknown email with the same error", async () => {
    const wrongPassword = await t.signIn(email, "not the password");
    expect(wrongPassword.status).toBe(401);
    expect((await authError(wrongPassword)).code).toBe("INVALID_EMAIL_OR_PASSWORD");
    expect(wrongPassword.headers.get(RATE_LIMIT_REMAINING_HEADER)).toBe("4");

    const unknown = await t.signIn("personne@exemple.fr", TEST_PASSWORD);
    expect(unknown.status).toBe(401);
    expect((await authError(unknown)).code).toBe("INVALID_EMAIL_OR_PASSWORD");
  });

  it("allows 5 attempts per minute and per IP", async () => {
    for (let i = 0; i < 5; i++) {
      expect((await t.signIn(email, "wrong", "198.51.100.7")).status).toBe(401);
    }
    const blocked = await t.signIn(email, TEST_PASSWORD, "198.51.100.7");
    expect(blocked.status).toBe(429);
    expect((await authError(blocked)).code).toBe("TOO_MANY_ATTEMPTS");
    expect(Number(blocked.headers.get("Retry-After"))).toBeGreaterThan(0);

    // Another IP keeps its own budget.
    expect((await t.signIn(email, TEST_PASSWORD, "198.51.100.8")).status).toBe(200);
  });

  it("has no public sign-up", async () => {
    const response = await t.app.request("/auth/sign-up/email", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: TEST_ORIGIN },
      body: JSON.stringify({ email: "intrus@exemple.fr", password: TEST_PASSWORD, name: "X" }),
    });
    expect(response.status).toBeGreaterThanOrEqual(400);
    const created = await t.db.select().from(users).where(eq(users.email, "intrus@exemple.fr"));
    expect(created).toHaveLength(0);
  });
});

describe("session", () => {
  it("returns the signed-in user on GET /me", async () => {
    const cookie = sessionCookie(await t.signIn(email, TEST_PASSWORD));
    const response = await t.app.request("/me", { headers: { Cookie: cookie } });
    expect(response.status).toBe(200);
    expect(meResponseSchema.parse(await response.json()).user).toMatchObject({
      name: "Mathys",
      email,
    });
  });

  it.each(["/me", "/folders/root", "/media/123", "/does-not-exist"])(
    "answers 401 on %s without a session",
    async (path) => {
      const response = await t.app.request(path);
      expect(response.status).toBe(401);
      expect(apiErrorSchema.parse(await response.json()).error).toBe("unauthorized");
    },
  );

  it("answers 401 with a forged cookie", async () => {
    const response = await t.app.request("/me", {
      headers: { Cookie: "__Secure-better-auth.session_token=forged.value" },
    });
    expect(response.status).toBe(401);
  });

  it("ends the session on sign-out", async () => {
    const cookie = sessionCookie(await t.signIn(email, TEST_PASSWORD));
    const signOut = await t.app.request(authPaths.signOut, {
      method: "POST",
      headers: { Cookie: cookie, Origin: TEST_ORIGIN },
    });
    expect(signOut.status).toBe(200);
    expect(signOut.headers.getSetCookie().join("\n")).toMatch(/session_token=;.*Max-Age=0/i);
    expect(await t.db.select().from(sessions)).toHaveLength(0);

    const after = await t.app.request("/me", { headers: { Cookie: cookie } });
    expect(after.status).toBe(401);
  });

  it("refuses a sign-out from another origin", async () => {
    const cookie = sessionCookie(await t.signIn(email, TEST_PASSWORD));
    const response = await t.app.request(authPaths.signOut, {
      method: "POST",
      headers: { Cookie: cookie, Origin: "https://evil.example" },
    });
    expect(response.status).toBe(403);
    expect(await t.db.select().from(sessions)).toHaveLength(1);
  });
});
