import { describe, expect, it } from "vitest";
import {
  PASSWORD_MIN_LENGTH,
  emailSchema,
  meResponseSchema,
  newPasswordSchema,
  signInInputSchema,
} from "./auth";
import { apiErrorSchema } from "./api-error";

describe("emailSchema", () => {
  it("trims and lowercases the address", () => {
    expect(emailSchema.parse("  Mathys@Exemple.FR ")).toBe("mathys@exemple.fr");
  });

  it("rejects an invalid address with a French message", () => {
    const result = emailSchema.safeParse("mathys@");
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe("Saisis une adresse email valide.");
  });
});

describe("newPasswordSchema", () => {
  it(`requires at least ${PASSWORD_MIN_LENGTH} characters`, () => {
    expect(newPasswordSchema.safeParse("a".repeat(PASSWORD_MIN_LENGTH - 1)).success).toBe(false);
    expect(newPasswordSchema.safeParse("a".repeat(PASSWORD_MIN_LENGTH)).success).toBe(true);
  });

  it("caps the length", () => {
    expect(newPasswordSchema.safeParse("a".repeat(129)).success).toBe(false);
  });
});

describe("signInInputSchema", () => {
  it("accepts any non-empty password (rules apply at creation only)", () => {
    expect(signInInputSchema.parse({ email: "a@b.fr", password: "x" })).toEqual({
      email: "a@b.fr",
      password: "x",
    });
  });

  it("asks for the password when it is empty", () => {
    const result = signInInputSchema.safeParse({ email: "a@b.fr", password: "" });
    expect(result.error?.issues[0]?.message).toBe("Saisis ton mot de passe.");
  });
});

it("validates GET /me and error bodies", () => {
  expect(
    meResponseSchema.safeParse({ user: { id: "u1", name: "Mathys", email: "a@b.fr" } }).success,
  ).toBe(true);
  expect(apiErrorSchema.safeParse({ error: "unauthorized", message: "…" }).success).toBe(true);
  expect(apiErrorSchema.safeParse({ error: "teapot", message: "…" }).success).toBe(false);
});
