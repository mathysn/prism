import { Tooltip as TooltipPrimitive } from "radix-ui";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "../../lib/cn";

/** One provider for the app: 500 ms before showing (Verre Tooltip). */
export function TooltipProvider({
  delayDuration = 500,
  ...props
}: ComponentProps<typeof TooltipPrimitive.Provider>) {
  return <TooltipPrimitive.Provider delayDuration={delayDuration} {...props} />;
}

export interface TooltipProps {
  /** The text; never information that is not available elsewhere. */
  label: ReactNode;
  /** Keyboard shortcut shown in a `kbd`. */
  shortcut?: string;
  side?: ComponentProps<typeof TooltipPrimitive.Content>["side"];
  /** Classes of the bubble, such as `lg:hidden` when the label is visible on desktop. */
  contentClassName?: string;
  /** The trigger: a single focusable element (an icon button). */
  children: ReactNode;
}

/** Dark tooltip of icon buttons, on hover or focus (shadcn/ui Tooltip restyled). */
export function Tooltip({
  label,
  shortcut,
  side = "bottom",
  contentClassName,
  children,
}: TooltipProps) {
  return (
    <TooltipPrimitive.Root>
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content
          side={side}
          sideOffset={8}
          className={cn(
            "z-50 inline-flex items-center gap-2 rounded-[8px] bg-tooltip px-[9px] py-1.5 text-xs leading-none font-medium whitespace-nowrap text-on-glass-dark",
            "shadow-[inset_0_0_0_1px_var(--glass-dark-line),var(--shadow-md)]",
            "origin-(--radix-tooltip-content-transform-origin) animate-[menu-in_150ms_var(--ease-verre)]",
            contentClassName,
          )}
        >
          {label}
          {shortcut ? (
            <kbd className="rounded-[4px] bg-white/14 px-[5px] py-[3px] font-mono text-[10.5px] leading-none font-medium text-white/80">
              {shortcut}
            </kbd>
          ) : null}
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}
