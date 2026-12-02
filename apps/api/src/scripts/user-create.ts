import { parseArgs } from "node:util";
import { PASSWORD_MIN_LENGTH } from "@prism/shared";
import { ZodError } from "zod";
import { UserExistsError, createUserAccount } from "../auth/create-user";
import { createDb } from "../db/client";
import { loadDbScriptEnv } from "../db/db-env";

const USAGE = `Usage : pnpm user:create <email> [--name "Prénom Nom"]
Le mot de passe (${PASSWORD_MIN_LENGTH} caractères minimum) est demandé sans s'afficher,
ou lu sur l'entrée standard : echo "…" | pnpm user:create <email>`;

function fail(message: string): never {
  console.error(`[user:create] ${message}`);
  process.exit(1);
}

/** Reads a line from the terminal without echoing it. */
function promptHidden(question: string): Promise<string> {
  const { stdin, stdout } = process;
  stdout.write(question);
  stdin.setRawMode(true);
  stdin.setEncoding("utf8");
  stdin.resume();
  return new Promise((resolve, reject) => {
    let value = "";
    const done = () => {
      stdin.off("data", onData);
      stdin.setRawMode(false);
      stdin.pause();
      stdout.write("\n");
    };
    const onData = (chunk: string) => {
      for (const char of chunk) {
        if (char === "\r" || char === "\n") {
          done();
          resolve(value);
          return;
        }
        if (char === "\u0003" || char === "\u0004") {
          done();
          reject(new Error("création annulée."));
          return;
        }
        if (char === "\u007f" || char === "\b") value = Array.from(value).slice(0, -1).join("");
        else value += char;
      }
    };
    stdin.on("data", onData);
  });
}

/** First line of a piped stdin. */
async function readStdinLine(): Promise<string> {
  let input = "";
  for await (const chunk of process.stdin) input += String(chunk);
  return input.split(/\r?\n/)[0] ?? "";
}

async function readPassword(): Promise<string> {
  if (!process.stdin.isTTY) return readStdinLine();
  const password = await promptHidden("Mot de passe : ");
  const confirmation = await promptHidden("Confirme le mot de passe : ");
  if (password !== confirmation) fail("les deux mots de passe sont différents.");
  return password;
}

const { positionals, values } = (() => {
  try {
    return parseArgs({
      allowPositionals: true,
      options: { name: { type: "string" }, help: { type: "boolean", short: "h" } },
    });
  } catch (error) {
    return fail(`${error instanceof Error ? error.message : String(error)}\n${USAGE}`);
  }
})();

if (values.help) {
  console.log(USAGE);
  process.exit(0);
}
const [email, ...extra] = positionals;
if (!email || extra.length > 0) fail(USAGE);

const env = loadDbScriptEnv("user:create");
let password: string;
try {
  password = await readPassword();
} catch (error) {
  fail(error instanceof Error ? error.message : String(error));
}

const { db, close } = createDb(env.DATABASE_URL, { max: 1 });
try {
  const user = await createUserAccount(db, { email, password, name: values.name });
  console.log(`[user:create] compte créé : ${user.email} (${user.name})`);
} catch (error) {
  if (error instanceof UserExistsError) fail(error.message);
  if (error instanceof ZodError) fail(error.issues.map((issue) => issue.message).join("\n"));
  throw error;
} finally {
  await close();
}
