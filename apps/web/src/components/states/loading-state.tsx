import { cn } from "../../lib/cn";
import { Skeleton } from "../ui/skeleton";

export interface LoadingStateProps {
  /** Read by screen readers: "Chargement du dossier". */
  label?: string;
  /** Placeholder tiles under the title lines (grid pages). */
  tiles?: number;
  className?: string;
}

/**
 * Generic loading state: the page structure in skeletons, never a full-screen
 * spinner (Verre Skeleton guide).
 */
export function LoadingState({ label = "Chargement", tiles = 0, className }: LoadingStateProps) {
  return (
    <div role="status" aria-busy="true" className={cn("flex flex-col gap-6", className)}>
      <span className="sr-only">{label}…</span>
      <div aria-hidden="true" className="flex flex-col gap-2">
        <Skeleton className="h-8 w-56 max-w-[70%]" />
        <Skeleton className="h-3.5 w-36 max-w-[50%]" />
      </div>
      {tiles > 0 ? (
        <div
          aria-hidden="true"
          className="grid grid-cols-3 gap-[3px] md:grid-cols-5 md:gap-1.5 lg:grid-cols-6 xl:grid-cols-8"
        >
          {Array.from({ length: tiles }, (_, index) => (
            <Skeleton key={index} className="aspect-square rounded-md max-md:rounded-[6px]" />
          ))}
        </div>
      ) : null}
    </div>
  );
}
