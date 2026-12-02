import { and, eq, isNull } from "drizzle-orm";
import { ZodError } from "zod";
import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "../db/client";
import { accounts, folders } from "../db/schema";
import { createTestDb } from "../db/testing/test-db";
import { UserExistsError, createUserAccount, nameFromEmail } from "./create-user";

let db: Db;
const password = "un mot de passe solide";

beforeEach(async () => {
  ({ db } = await createTestDb());
});

describe("createUserAccount", () => {
  it("creates the user, a hashed credential and the root folder", async () => {
    const user = await createUserAccount(db, { email: " Mathys@Exemple.fr ", password });
    expect(user).toMatchObject({ email: "mathys@exemple.fr", name: "Mathys", emailVerified: true });

    const [account] = await db.select().from(accounts).where(eq(accounts.userId, user.id));
    expect(account?.providerId).toBe("credential");
    expect(account?.password).toBeTruthy();
    expect(account?.password).not.toContain(password);

    const roots = await db
      .select()
      .from(folders)
      .where(and(eq(folders.ownerId, user.id), isNull(folders.parentId)));
    expect(roots).toHaveLength(1);
  });

  it("refuses an email already used, whatever its case", async () => {
    await createUserAccount(db, { email: "mathys@exemple.fr", password });
    await expect(
      createUserAccount(db, { email: "MATHYS@exemple.fr", password }),
    ).rejects.toBeInstanceOf(UserExistsError);
  });

  it("refuses a short password or an invalid email", async () => {
    await expect(createUserAccount(db, { email: "a@b.fr", password: "court" })).rejects.toThrow(
      ZodError,
    );
    await expect(createUserAccount(db, { email: "pas-un-email", password })).rejects.toThrow(
      ZodError,
    );
  });
});

it("derives a display name from the email", () => {
  expect(nameFromEmail("jean.dupont@exemple.fr")).toBe("Jean Dupont");
  expect(nameFromEmail("mathys@exemple.fr")).toBe("Mathys");
});
