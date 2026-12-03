import { Check } from "lucide-react";
import { DropdownMenu as DropdownMenuPrimitive } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "../../lib/cn";

/*
 * shadcn/ui DropdownMenu, restyled as the Verre Menu: light glass, 36 px items,
 * muted icons, checked choice in accent text, destructive action last.
 */

/** Panel of the Verre Menu, shared with the ContextMenu. */
export const menuContentClass =
  "z-50 flex min-w-[220px] flex-col gap-px rounded-lg bg-glass-fill p-1.5 text-fg " +
  "shadow-[inset_0_0_0_1px_var(--glass-line),var(--shadow-lg)] backdrop-blur-lg backdrop-saturate-150 " +
  "data-[state=open]:animate-[menu-in_150ms_var(--ease-verre)]";

/** 36 px item of the Verre Menu, shared with the ContextMenu. */
export const menuItemClass =
  "flex h-9 cursor-pointer items-center gap-2.5 rounded-sm px-2.5 text-[13.5px] leading-none font-medium whitespace-nowrap outline-none select-none " +
  "data-highlighted:bg-tint-2 data-disabled:pointer-events-none data-disabled:opacity-45 " +
  "[&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted";

export const DropdownMenu = DropdownMenuPrimitive.Root;
export const DropdownMenuTrigger = DropdownMenuPrimitive.Trigger;
export const DropdownMenuGroup = DropdownMenuPrimitive.Group;
export const DropdownMenuRadioGroup = DropdownMenuPrimitive.RadioGroup;

export function DropdownMenuContent({
  className,
  sideOffset = 8,
  ...props
}: ComponentProps<typeof DropdownMenuPrimitive.Content>) {
  return (
    <DropdownMenuPrimitive.Portal>
      <DropdownMenuPrimitive.Content
        sideOffset={sideOffset}
        className={cn(
          menuContentClass,
          "origin-(--radix-dropdown-menu-content-transform-origin)",
          className,
        )}
        {...props}
      />
    </DropdownMenuPrimitive.Portal>
  );
}

export function DropdownMenuItem({
  className,
  variant = "default",
  ...props
}: ComponentProps<typeof DropdownMenuPrimitive.Item> & { variant?: "default" | "danger" }) {
  return (
    <DropdownMenuPrimitive.Item
      className={cn(
        menuItemClass,
        variant === "danger" && "text-danger [&_svg]:text-danger",
        className,
      )}
      {...props}
    />
  );
}

export function DropdownMenuRadioItem({
  className,
  children,
  ...props
}: ComponentProps<typeof DropdownMenuPrimitive.RadioItem>) {
  return (
    <DropdownMenuPrimitive.RadioItem
      className={cn(menuItemClass, "data-[state=checked]:font-semibold", className)}
      {...props}
    >
      {children}
      <DropdownMenuPrimitive.ItemIndicator className="ml-auto">
        <Check aria-hidden="true" className="text-accent-text!" />
      </DropdownMenuPrimitive.ItemIndicator>
    </DropdownMenuPrimitive.RadioItem>
  );
}

export function DropdownMenuLabel({
  className,
  ...props
}: ComponentProps<typeof DropdownMenuPrimitive.Label>) {
  return (
    <DropdownMenuPrimitive.Label
      className={cn(
        "px-2.5 pt-2 pb-1 text-[11px] leading-[14px] font-semibold tracking-[.08em] text-muted uppercase",
        className,
      )}
      {...props}
    />
  );
}

export function DropdownMenuSeparator({
  className,
  ...props
}: ComponentProps<typeof DropdownMenuPrimitive.Separator>) {
  return (
    <DropdownMenuPrimitive.Separator
      className={cn("mx-1 my-[5px] h-px bg-glass-line", className)}
      {...props}
    />
  );
}
