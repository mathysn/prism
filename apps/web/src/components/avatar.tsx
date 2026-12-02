import type { SessionUser } from "@prism/shared";
import { cn } from "../lib/cn";

/** Up to two initials of the name, or the first letter of the email. */
export function initials(user: Pick<SessionUser, "name" | "email">): string {
  const letters = user.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase())
    .join("");
  return letters || user.email.charAt(0).toUpperCase();
}

/** Round avatar with the user's initials (Verre avatar). */
export function Avatar({ user, className }: { user: SessionUser; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid size-8 flex-none place-items-center rounded-full bg-accent-soft text-xs font-bold text-accent-text shadow-[inset_0_0_0_1px_var(--accent-line)]",
        className,
      )}
    >
      {initials(user)}
    </span>
  );
}
