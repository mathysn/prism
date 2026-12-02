import { CloudOff, RotateCw } from "lucide-react";
import { errorMessage } from "../../lib/api-client";
import { Button } from "../ui/button";

export interface ErrorStateProps {
  /** What could not be done: "Impossible de charger ce dossier". */
  title?: string;
  /** The error thrown by the query; its message says why. */
  error: unknown;
  onRetry?: () => void;
  /** True while the retry runs. */
  retrying?: boolean;
}

/** Generic error state: what failed, why, and "Réessayer". */
export function ErrorState({
  title = "Impossible de charger cette page",
  error,
  onRetry,
  retrying = false,
}: ErrorStateProps) {
  return (
    <section
      role="alert"
      className="mx-auto flex max-w-[420px] flex-col items-center gap-3 px-4 py-8 text-center"
    >
      <span
        aria-hidden="true"
        className="mb-1 grid size-12 place-items-center rounded-full bg-danger-soft text-danger"
      >
        <CloudOff className="size-[22px]" />
      </span>
      <h2 className="text-lg leading-6 font-bold">{title}</h2>
      <p className="text-sm leading-[21px] text-muted">{errorMessage(error)}</p>
      {onRetry ? (
        <Button onClick={onRetry} loading={retrying} loadingLabel="Nouvel essai…" className="mt-1">
          <RotateCw aria-hidden="true" className="size-4" />
          Réessayer
        </Button>
      ) : null}
    </section>
  );
}
