import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "../../lib/cn";

type Variant = "primary" | "secondary" | "ghost";
type Size = "sm" | "md" | "lg";

const base =
  "inline-flex items-center justify-center gap-[7px] whitespace-nowrap font-semibold leading-none " +
  "cursor-pointer transition-[background,box-shadow,filter,transform] duration-150 ease-verre " +
  "active:scale-[.97] disabled:pointer-events-none disabled:opacity-45 aria-disabled:pointer-events-none";

const variants: Record<Variant, string> = {
  // Soft accent gradient with a 1 px white highlight on top (Verre "glass" effect).
  primary:
    "bg-accent-grad text-on-accent hover:brightness-106 " +
    "shadow-[inset_0_1px_0_rgba(255,255,255,.35),inset_0_0_0_1px_rgba(0,0,0,.06),var(--shadow-accent)]",
  secondary: "bg-tint-1 shadow-[inset_0_0_0_1px_var(--glass-line)] hover:bg-tint-2",
  ghost: "text-muted hover:bg-tint-1 hover:text-fg",
};

const sizes: Record<Size, string> = {
  sm: "h-8 rounded-sm text-[12.5px]",
  md: "h-[38px] rounded-md text-[13px]",
  lg: "h-[46px] rounded-lg text-[14.5px]",
};

const paddings: Record<Size, string> = { sm: "px-2.5", md: "px-3.5", lg: "px-5" };
const iconWidths: Record<Size, string> = { sm: "w-8", md: "w-[38px]", lg: "w-[46px]" };

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  /** Square button holding only an icon: needs an `aria-label`. */
  icon?: boolean;
  block?: boolean;
  /** Shows a spinner, disables the button and replaces the label. */
  loading?: boolean;
  loadingLabel?: ReactNode;
}

export function Button({
  variant = "secondary",
  size = "md",
  icon = false,
  block = false,
  loading = false,
  loadingLabel,
  className,
  children,
  disabled,
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled ?? loading}
      aria-busy={loading || undefined}
      className={cn(
        base,
        variants[variant],
        sizes[size],
        icon ? iconWidths[size] : paddings[size],
        block && "w-full",
        variant !== "ghost" && variant !== "primary" && "text-fg",
        className,
      )}
      {...props}
    >
      {loading ? (
        <>
          <span
            aria-hidden="true"
            className="size-3.5 flex-none animate-spin rounded-full border-2 border-current border-r-transparent"
          />
          {loadingLabel ?? children}
        </>
      ) : (
        children
      )}
    </button>
  );
}
