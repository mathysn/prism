import type { SessionUser } from "@prism/shared";
import type { Db } from "../db/client";

/** Hono environment of the API: set by the session middleware for every protected route. */
export interface AppEnv {
  Variables: {
    db: Db;
    user: SessionUser;
  };
}
