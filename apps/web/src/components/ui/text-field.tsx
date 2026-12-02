import { type InputHTMLAttributes, type ReactNode, type Ref, useId } from "react";
import { cn } from "../../lib/cn";

export interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "size"> {
  label: string;
  /** Help under the field; replaced by `error` when there is one. */
  hint?: ReactNode;
  error?: ReactNode;
  /** Icon before the input (Lucide, 16 px). */
  leading?: ReactNode;
  /** Element after the input, such as a show-password button. */
  trailing?: ReactNode;
  size?: "md" | "lg";
  ref?: Ref<HTMLInputElement>;
}

/** Verre TextField: label always visible above, error that says how to fix. */
export function TextField({
  label,
  hint,
  error,
  leading,
  trailing,
  size = "md",
  className,
  id,
  ref,
  ...props
}: TextFieldProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const messageId = `${inputId}-message`;
  const hasError = Boolean(error);
  const message = hasError ? error : hint;

  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <label htmlFor={inputId} className="text-[13px] leading-[18px] font-semibold">
        {label}
      </label>
      <div
        className={cn(
          "flex items-center gap-[9px] rounded-md bg-tint-1 px-3 text-muted",
          "shadow-[inset_0_0_0_1px_var(--glass-line)] transition-[box-shadow,background] duration-150",
          "focus-within:bg-surface focus-within:shadow-[inset_0_0_0_1px_var(--accent),0_0_0_4px_var(--accent-ring)]",
          hasError &&
            "shadow-[inset_0_0_0_1px_var(--danger),0_0_0_4px_var(--danger-soft)] focus-within:shadow-[inset_0_0_0_1px_var(--danger),0_0_0_4px_var(--danger-soft)]",
          size === "lg" ? "h-12" : "h-[42px]",
        )}
      >
        {leading}
        <input
          ref={ref}
          id={inputId}
          aria-invalid={hasError || undefined}
          aria-describedby={message ? messageId : undefined}
          className="min-w-0 flex-1 border-0 bg-transparent font-medium text-fg outline-none placeholder:font-normal placeholder:text-muted"
          {...props}
        />
        {trailing}
      </div>
      {message ? (
        <p
          id={messageId}
          role={hasError ? "alert" : undefined}
          className={cn("text-xs leading-4", hasError ? "text-danger" : "text-muted")}
        >
          {message}
        </p>
      ) : null}
    </div>
  );
}
