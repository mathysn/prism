import { ChevronRight } from "lucide-react";
import { Fragment } from "react";
import { Link } from "react-router";
import { cn } from "../lib/cn";
import type { Crumb } from "./page-meta";

/**
 * Verre Breadcrumb: each level is a link, the last one is the current page.
 * Shortening long paths behind a menu comes with folder navigation (US-07).
 */
export function Breadcrumb({ crumbs, className }: { crumbs: Crumb[]; className?: string }) {
  return (
    <nav aria-label="Fil d'Ariane" className={cn("min-w-0", className)}>
      <ol className="flex min-w-0 items-center gap-0.5 text-[13.5px] leading-none font-medium text-muted">
        {crumbs.map((crumb, index) => {
          const current = index === crumbs.length - 1;
          return (
            <Fragment key={crumb.to}>
              {index > 0 ? (
                <li aria-hidden="true" className="flex flex-none">
                  <ChevronRight className="size-3.5 opacity-60" />
                </li>
              ) : null}
              <li className={cn("flex", current ? "min-w-0" : "flex-none")}>
                {current ? (
                  <span aria-current="page" className="truncate px-2 py-1.5 font-bold text-fg">
                    {crumb.label}
                  </span>
                ) : (
                  <Link
                    to={crumb.to}
                    className="rounded-xs px-2 py-1.5 whitespace-nowrap hover:bg-tint-1 hover:text-fg"
                  >
                    {crumb.label}
                  </Link>
                )}
              </li>
            </Fragment>
          );
        })}
      </ol>
    </nav>
  );
}
