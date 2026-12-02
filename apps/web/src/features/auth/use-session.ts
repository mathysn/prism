import type { SessionUser } from "@prism/shared";
import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, use } from "react";
import { fetchSessionUser, signOut } from "./auth-api";

export const sessionQueryKey = ["session"] as const;

/** Who is signed in (GET /me): the user, or null without a session. */
export const sessionQueryOptions = queryOptions({
  queryKey: sessionQueryKey,
  queryFn: ({ signal }) => fetchSessionUser(signal),
  staleTime: 5 * 60_000,
});

export function useSessionQuery() {
  return useQuery(sessionQueryOptions);
}

/** Signed-in user, provided by the protected routes. */
export const SessionUserContext = createContext<SessionUser | null>(null);

/** The signed-in user, inside a protected route. */
export function useSessionUser(): SessionUser {
  const user = use(SessionUserContext);
  if (!user) throw new Error("useSessionUser must be used inside a protected route");
  return user;
}

/** Signs out, then forgets every cached query: the protected routes send to sign-in. */
export function useSignOut() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: signOut,
    onSuccess: () => {
      queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== sessionQueryKey[0] });
      queryClient.setQueryData(sessionQueryKey, null);
    },
  });
}
