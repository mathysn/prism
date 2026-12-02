import { APP_NAME } from "@prism/shared";
import { Triangle } from "lucide-react";
import { cn } from "../lib/cn";

/** "Prism" next to its mark: rounded square in the pearly --holo reflection. */
export function Brand({ labelClassName }: { labelClassName?: string }) {
  return (
    <span className="inline-flex items-center gap-[9px] text-base leading-none font-bold tracking-[-0.02em] whitespace-nowrap">
      <span
        aria-hidden="true"
        className="grid size-[26px] flex-none place-items-center rounded-[8px] bg-holo text-white shadow-[inset_0_1px_0_rgba(255,255,255,.55),inset_0_0_0_1px_rgba(255,255,255,.3),0_4px_12px_-4px_var(--accent-ring)]"
      >
        <Triangle
          className="size-[15px] drop-shadow-[0_1px_1.5px_rgba(30,30,80,.35)]"
          strokeWidth={2}
        />
      </span>
      <span className={cn(labelClassName)}>{APP_NAME}</span>
    </span>
  );
}
