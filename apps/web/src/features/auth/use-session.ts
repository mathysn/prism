import type { SessionUser } from "@prism/shared";
import { useCallback, useEffect, useState } from "react";
import { fetchSessionUser, signOut as requestSignOut } from "./auth-api";

export type SessionState =
  | { status: "loading" }
  | { status: "signed-out" }
  | { status: "signed-in"; user: SessionUser }
  | { status: "error" };

/**
 * Who is signed in, read from GET /me. Plain state until TanStack Query
 * arrives with the interface shell (US-06).
 */
export function useSession() {
  const [state, setState] = useState<SessionState>({ status: "loading" });

  const refresh = useCallback(async (signal?: AbortSignal) => {
    try {
      const user = await fetchSessionUser(signal);
      setState(user ? { status: "signed-in", user } : { status: "signed-out" });
    } catch (error) {
      if (signal?.aborted) return;
      console.error(error);
      setState({ status: "error" });
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void refresh(controller.signal);
    return () => {
      controller.abort();
    };
  }, [refresh]);

  const signOut = useCallback(async () => {
    await requestSignOut();
    setState({ status: "signed-out" });
  }, []);

  return { state, refresh, signOut };
}
