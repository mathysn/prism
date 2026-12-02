import type { HTMLAttributes } from "react";
import { cn } from "../../lib/cn";

/** Verre Skeleton (shadcn/ui Skeleton): a block that shimmers while content loads. */
export function Skeleton({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      data-slot="skeleton"
      className={cn(
        "animate-[shimmer_1.4s_linear_infinite] rounded-sm bg-[linear-gradient(90deg,var(--tint-1)_0%,var(--tint-2)_50%,var(--tint-1)_100%)] bg-size-[200%_100%]",
        className,
      )}
      {...props}
    />
  );
}
