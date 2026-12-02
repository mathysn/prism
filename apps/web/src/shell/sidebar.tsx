import { Link, useLocation } from "react-router";
import { Brand } from "../components/brand";
import { Tooltip } from "../components/ui/tooltip";
import { cn } from "../lib/cn";
import { navItems } from "./nav-items";

/**
 * Verre Sidebar: 248 px on desktop (≥ 1024 px), a 64 px icon rail on tablets
 * (768 to 1023 px), absent on mobile where the TabBar takes over.
 */
export function Sidebar() {
  const { pathname } = useLocation();
  return (
    <aside
      aria-label="Barre latérale"
      className="sticky top-0 flex h-dvh w-16 flex-none flex-col gap-0.5 bg-surface p-3 shadow-[inset_-1px_0_0_var(--border)] max-md:hidden lg:w-[248px]"
    >
      <div className="flex h-9 items-center px-[7px] pb-1.5 lg:px-2.5">
        <Brand labelClassName="max-lg:sr-only" />
      </div>
      <nav aria-label="Navigation principale" className="flex flex-col gap-0.5 pt-2">
        {navItems.map(({ to, label, icon: Icon, isCurrent = (path) => path === to }) => (
          <Tooltip key={to} label={label} side="right" contentClassName="lg:hidden">
            <Link
              to={to}
              aria-current={isCurrent(pathname) ? "page" : undefined}
              className={cn(
                "flex h-9 items-center gap-2.5 overflow-hidden rounded-sm px-2.5 text-[13.5px] leading-none font-medium whitespace-nowrap text-fg hover:bg-tint-1 max-lg:justify-center",
                "[&_svg]:size-4 [&_svg]:flex-none [&_svg]:text-muted",
                "aria-[current=page]:bg-accent-soft aria-[current=page]:bg-[image:linear-gradient(90deg,color-mix(in_srgb,var(--accent-grad-1)_16%,transparent),color-mix(in_srgb,var(--accent-grad-3)_12%,transparent))]",
                "aria-[current=page]:font-semibold aria-[current=page]:text-accent-text aria-[current=page]:shadow-[inset_0_0_0_1px_var(--accent-line)] aria-[current=page]:[&_svg]:text-current",
              )}
            >
              <Icon aria-hidden="true" />
              <span className="max-lg:sr-only">{label}</span>
            </Link>
          </Tooltip>
        ))}
      </nav>
    </aside>
  );
}
