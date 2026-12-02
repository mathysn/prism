import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";
import { ApiRequestError } from "./api-client";

/** Failed attempts after which a query gives up (3 tries in all). */
const MAX_RETRIES = 2;

/** Retries only what can succeed later: no answer, 5xx, 408, 429. */
export function shouldRetry(failureCount: number, error: unknown): boolean {
  if (failureCount >= MAX_RETRIES) return false;
  return error instanceof ApiRequestError && error.isTransient;
}

export interface QueryClientOptions {
  /** Called when the API answers 401: the session ended or was revoked. */
  onUnauthorized?: () => void;
}

/** The app's TanStack Query client, with the API's retry and 401 policy. */
export function createQueryClient({ onUnauthorized }: QueryClientOptions = {}): QueryClient {
  const handleError = (error: unknown) => {
    if (error instanceof ApiRequestError && error.isUnauthorized) onUnauthorized?.();
  };

  return new QueryClient({
    queryCache: new QueryCache({ onError: handleError }),
    mutationCache: new MutationCache({ onError: handleError }),
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        retry: shouldRetry,
        refetchOnWindowFocus: true,
      },
      mutations: { retry: false },
    },
  });
}
