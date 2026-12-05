import { EnvError, databaseEnvSchema, nodeEnvSchema, parseEnv } from "@prism/shared";
import { z } from "zod";

const dbScriptEnvSchema = z.object({ ...nodeEnvSchema.shape, ...databaseEnvSchema.shape });

/** Env for the db:* scripts; exits with the list of problems if invalid. */
export function loadDbScriptEnv(script: string): z.output<typeof dbScriptEnvSchema> {
  try {
    return parseEnv(dbScriptEnvSchema, process.env);
  } catch (error) {
    if (error instanceof EnvError) {
      console.error(`[${script}] ${error.message}\nSee .env.example.`);
      process.exit(1);
    }
    throw error;
  }
}
