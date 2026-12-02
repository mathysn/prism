import { Brand } from "../brand";
import { ErrorState } from "./error-state";

/** Error before the shell exists (session check): brand and the error state, centered. */
export function FullPageError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return (
    <main className="grid min-h-dvh place-items-center bg-bg p-6">
      <div className="flex flex-col items-center gap-2">
        <Brand />
        <ErrorState title="Prism ne répond pas" error={error} onRetry={onRetry} />
      </div>
    </main>
  );
}
