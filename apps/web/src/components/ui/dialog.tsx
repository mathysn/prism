import type { LucideIcon } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "../../lib/cn";

/*
 * Verre Dialog (shadcn/ui Dialog on Radix): blurred scrim, opaque surface
 * panel of 440 px at most, icon badge, title and context, actions on the
 * right. Escape and a click on the scrim close it; focus is trapped inside
 * and goes back to what opened it.
 */

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;

export interface DialogContentProps extends ComponentProps<typeof DialogPrimitive.Content> {
  title: string;
  /** Context under the title, in muted text (where the folder is created). */
  description?: ReactNode;
  icon?: LucideIcon;
}

export function DialogContent({
  title,
  description,
  icon: Icon,
  className,
  children,
  ...props
}: DialogContentProps) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-scrim p-4 backdrop-blur-[6px] data-[state=open]:animate-[fade-in_200ms_var(--ease-verre)]">
        <DialogPrimitive.Content
          className={cn(
            "flex w-[min(440px,100%)] flex-col gap-4 rounded-2xl bg-surface p-6 text-fg outline-none",
            "shadow-[inset_0_0_0_1px_var(--glass-line),var(--shadow-lg)]",
            "data-[state=open]:animate-[dialog-in_200ms_var(--ease-verre)]",
            className,
          )}
          {...props}
        >
          <div className="flex items-start gap-3">
            {Icon ? (
              <span
                aria-hidden="true"
                className="grid size-10 flex-none place-items-center rounded-[12px] bg-accent-soft text-accent-text"
              >
                <Icon className="size-5" />
              </span>
            ) : null}
            <div className="min-w-0">
              <DialogPrimitive.Title className="text-lg leading-6 font-bold tracking-[-0.01em]">
                {title}
              </DialogPrimitive.Title>
              {description ? (
                <DialogPrimitive.Description className="mt-0.5 truncate text-[13.5px] leading-5 text-muted">
                  {description}
                </DialogPrimitive.Description>
              ) : (
                <DialogPrimitive.Description className="sr-only">
                  {title}
                </DialogPrimitive.Description>
              )}
            </div>
          </div>
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Overlay>
    </DialogPrimitive.Portal>
  );
}

/** Row of actions, ghost then primary, aligned right. */
export function DialogActions({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("flex flex-wrap justify-end gap-2", className)} {...props} />;
}
