import { Popover as PopoverPrimitive } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "../../lib/cn";

/*
 * shadcn/ui Popover, restyled as a floating Verre glass panel (glass-fill,
 * radius-xl, as the « Traitements » panel of the mockups).
 */

export const Popover = PopoverPrimitive.Root;
export const PopoverTrigger = PopoverPrimitive.Trigger;
export const PopoverClose = PopoverPrimitive.Close;

export function PopoverContent({
  className,
  sideOffset = 8,
  align = "end",
  ...props
}: ComponentProps<typeof PopoverPrimitive.Content>) {
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        sideOffset={sideOffset}
        align={align}
        className={cn(
          "z-50 flex flex-col rounded-xl bg-glass-fill p-2 text-fg outline-none",
          "shadow-[inset_0_0_0_1px_var(--glass-line),var(--shadow-lg)] backdrop-blur-lg backdrop-saturate-150",
          "origin-(--radix-popover-content-transform-origin) data-[state=open]:animate-[menu-in_150ms_var(--ease-verre)]",
          className,
        )}
        {...props}
      />
    </PopoverPrimitive.Portal>
  );
}
