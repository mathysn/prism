import type { ComponentProps, ReactNode } from "react";
import { Drawer as DrawerPrimitive } from "vaul";
import { cn } from "../../lib/cn";

/*
 * Verre Sheet (shadcn/ui Drawer, on vaul): rises from the bottom on mobile,
 * closes with a swipe down, a tap on the scrim or Escape.
 */

export const Sheet = DrawerPrimitive.Root;
export const SheetTrigger = DrawerPrimitive.Trigger;
export const SheetClose = DrawerPrimitive.Close;

export interface SheetContentProps extends ComponentProps<typeof DrawerPrimitive.Content> {
  title: string;
  /** Hides the title visually (kept for screen readers). */
  hideTitle?: boolean;
  description?: ReactNode;
}

export function SheetContent({
  title,
  hideTitle = false,
  description,
  className,
  children,
  ...props
}: SheetContentProps) {
  return (
    <DrawerPrimitive.Portal>
      <DrawerPrimitive.Overlay className="fixed inset-0 z-50 bg-scrim" />
      <DrawerPrimitive.Content
        className={cn(
          "fixed inset-x-0 bottom-0 z-50 flex max-h-[85dvh] flex-col gap-3 rounded-t-2xl bg-glass-fill px-4 pt-2 pb-[calc(20px+env(safe-area-inset-bottom,0px))] text-fg outline-none",
          "shadow-[inset_0_1px_0_var(--glass-line),var(--shadow-lg)] backdrop-blur-lg backdrop-saturate-150",
          className,
        )}
        {...props}
      >
        <div
          aria-hidden="true"
          className="mb-1 h-[5px] w-10 flex-none self-center rounded-[3px] bg-border-strong"
        />
        <DrawerPrimitive.Title
          className={cn("text-base leading-[22px] font-bold", hideTitle && "sr-only")}
        >
          {title}
        </DrawerPrimitive.Title>
        {description ? (
          <DrawerPrimitive.Description className="text-sm text-muted">
            {description}
          </DrawerPrimitive.Description>
        ) : (
          <DrawerPrimitive.Description className="sr-only">{title}</DrawerPrimitive.Description>
        )}
        <div className="-mx-4 min-h-0 overflow-y-auto px-4">{children}</div>
      </DrawerPrimitive.Content>
    </DrawerPrimitive.Portal>
  );
}
