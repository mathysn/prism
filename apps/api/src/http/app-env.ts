import type { Db } from "@prism/db";
import type { SessionUser } from "@prism/shared";

/** Hono environment of the API: set by the session middleware for every protected route. */
export interface AppEnv {
  Variables: {
    db: Db;
    user: SessionUser;
  };
}
