import type { SessionUser } from "@prism/shared";
import { LogOut } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

function initials(user: SessionUser): string {
  const letters = user.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase())
    .join("");
  return letters || user.email.charAt(0).toUpperCase();
}

export interface UserMenuProps {
  user: SessionUser;
  onSignOut: () => Promise<void>;
}

/**
 * Avatar with the account menu (Verre Menu). For now it only signs out;
 * US-06 adds the theme choice and moves it to shadcn's DropdownMenu.
 */
export function UserMenu({ user, onSignOut }: UserMenuProps) {
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const firstItemRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    firstItemRef.current?.focus();
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await onSignOut();
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={`Compte de ${user.name}`}
        title={user.email}
        onClick={() => {
          setOpen((value) => !value);
        }}
        className="grid size-8 cursor-pointer place-items-center rounded-full bg-accent-soft text-xs font-bold text-accent-text shadow-[inset_0_0_0_1px_var(--accent-line)] max-md:size-11"
      >
        {initials(user)}
      </button>

      {open ? (
        <div
          id={menuId}
          role="menu"
          aria-label="Compte"
          className="absolute top-[calc(100%+8px)] right-0 z-50 flex min-w-[240px] origin-top-right animate-[menu-in_150ms_var(--ease-verre)] flex-col gap-px rounded-lg bg-glass-fill p-1.5 shadow-[inset_0_0_0_1px_var(--glass-line),var(--shadow-lg)] backdrop-blur-lg backdrop-saturate-150"
        >
          <div className="flex flex-col gap-0.5 px-2.5 pt-2 pb-2.5">
            <span className="truncate text-[13.5px] font-semibold">{user.name}</span>
            <span className="truncate text-xs text-muted">{user.email}</span>
          </div>
          <div role="separator" className="mx-1 my-1 h-px bg-glass-line" />
          <button
            ref={firstItemRef}
            type="button"
            role="menuitem"
            disabled={signingOut}
            onClick={() => void handleSignOut()}
            className="flex h-9 cursor-pointer items-center gap-2.5 rounded-sm px-2.5 text-left text-[13.5px] font-medium text-fg outline-none hover:bg-tint-2 focus-visible:bg-tint-2 disabled:opacity-45 max-md:h-12"
          >
            <LogOut aria-hidden="true" className="size-4 text-muted" />
            {signingOut ? "Déconnexion…" : "Se déconnecter"}
          </button>
        </div>
      ) : null}
    </div>
  );
}
