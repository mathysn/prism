import type { ReactNode } from "react";
import { cn } from "../../lib/cn";

/**
 * Verre keyboard key (`.vr-kbd`), shown in buttons on desktop only: a phone
 * has no keyboard to press it with.
 */
export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <kbd
      aria-hidden="true"
      className={cn(
        "ml-0.5 rounded-[4px] bg-surface-2 px-[5px] py-[3px] font-mono text-[10.5px] leading-none font-medium text-muted shadow-[inset_0_-1px_0_var(--border)] max-md:hidden",
        className,
      )}
    >
      {children}
    </kbd>
  );
}
