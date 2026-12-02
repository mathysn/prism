import { emailSchema, newPasswordSchema } from "@prism/shared";
import { hashPassword } from "better-auth/crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "../db/client";
import { ensureRootFolder } from "../db/folders";
import { type User, accounts, users } from "../db/schema";

/** Better Auth's provider id for email + password accounts. */
const CREDENTIAL_PROVIDER = "credential";

export class UserExistsError extends Error {
  constructor(email: string) {
    super(`Un compte existe déjà pour ${email}.`);
    this.name = "UserExistsError";
  }
}

const createUserInputSchema = z.object({
  email: emailSchema,
  password: newPasswordSchema,
  name: z
    .string()
    .trim()
    .max(100)
    .optional()
    .transform((value) => (value === "" ? undefined : value)),
});
export type CreateUserInput = z.input<typeof createUserInputSchema>;

/** "jean.dupont@exemple.fr" → "Jean Dupont", used when no name is given. */
export function nameFromEmail(email: string): string {
  const local = email.split("@")[0] ?? email;
  return local
    .split(/[._+-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

/**
 * Creates an account the way Better Auth's sign-up would (user + `credential`
 * account with a scrypt hash), plus the user's root folder, in one
 * transaction. This is the only way to create an account: sign-up is off.
 * Throws a `ZodError` for an invalid email or password, `UserExistsError`
 * when the email is taken.
 */
export async function createUserAccount(db: Db, input: CreateUserInput): Promise<User> {
  const { email, password, name } = createUserInputSchema.parse(input);
  const passwordHash = await hashPassword(password);

  return db.transaction(async (tx) => {
    const [existing] = await tx.select({ id: users.id }).from(users).where(eq(users.email, email));
    if (existing) throw new UserExistsError(email);

    const id = crypto.randomUUID();
    const [user] = await tx
      .insert(users)
      .values({ id, email, name: name ?? nameFromEmail(email), emailVerified: true })
      .returning();
    if (!user) throw new Error("User insert returned no row");

    await tx.insert(accounts).values({
      id: crypto.randomUUID(),
      userId: id,
      accountId: id,
      providerId: CREDENTIAL_PROVIDER,
      password: passwordHash,
    });
    await ensureRootFolder(tx, id);
    return user;
  });
}
