import type { UseQueryResult } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { ErrorState } from "./error-state";
import { LoadingState } from "./loading-state";

export interface QueryViewProps<TData> {
  query: Pick<UseQueryResult<TData>, "data" | "error" | "isError" | "isRefetching" | "refetch">;
  /** Rendered with the data once loaded and not empty. */
  children: (data: TData) => ReactNode;
  /** Says when the data counts as empty; `empty` is then rendered. */
  isEmpty?: (data: TData) => boolean;
  empty?: ReactNode;
  loading?: ReactNode;
  /** Title of the error state: "Impossible de charger ce dossier". */
  errorTitle?: string;
}

/**
 * The loading, error and empty states of a query in one place. Data already
 * shown stays on screen when a background refresh fails.
 */
export function QueryView<TData>({
  query,
  children,
  isEmpty,
  empty,
  loading = <LoadingState />,
  errorTitle,
}: QueryViewProps<TData>) {
  if (query.data === undefined) {
    if (query.isError) {
      return (
        <ErrorState
          title={errorTitle}
          error={query.error}
          retrying={query.isRefetching}
          onRetry={() => void query.refetch()}
        />
      );
    }
    return loading;
  }
  if (empty !== undefined && isEmpty?.(query.data)) return empty;
  return children(query.data);
}
