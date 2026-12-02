import { ChevronRight, Ellipsis, Folder } from "lucide-react";
import { Fragment, type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../components/ui/dropdown-menu";
import { Tooltip } from "../components/ui/tooltip";
import { cn } from "../lib/cn";
import type { Crumb } from "./page-meta";

/** Root and current page always stay visible; `hidden` levels after the root go in a menu. */
export function collapseCrumbs(
  crumbs: readonly Crumb[],
  hidden: number,
): { head: Crumb[]; hidden: Crumb[]; tail: Crumb[] } {
  const count = Math.min(Math.max(hidden, 0), Math.max(crumbs.length - 2, 0));
  if (count === 0) return { head: [...crumbs], hidden: [], tail: [] };
  return {
    head: crumbs.slice(0, 1),
    hidden: crumbs.slice(1, 1 + count),
    tail: crumbs.slice(1 + count),
  };
}

const SEPARATOR = (
  <li aria-hidden="true" className="flex flex-none">
    <ChevronRight className="size-3.5 opacity-60" />
  </li>
);

const levelClass = "rounded-xs px-2 py-1.5 whitespace-nowrap hover:bg-tint-1 hover:text-fg";

function CrumbItem({
  crumb,
  current,
  currentRef,
}: {
  crumb: Crumb;
  current: boolean;
  currentRef: RefObject<HTMLSpanElement | null>;
}) {
  return (
    <li className={cn("flex", current ? "min-w-0" : "flex-none")}>
      {current ? (
        <span
          ref={currentRef}
          aria-current="page"
          className="truncate px-2 py-1.5 font-bold text-fg"
        >
          {crumb.label}
        </span>
      ) : (
        <Link to={crumb.to} className={levelClass}>
          {crumb.label}
        </Link>
      )}
    </li>
  );
}

/**
 * Verre Breadcrumb: each level is a link, the last one is the current page.
 * When the levels do not fit (deep paths, mobile), the middle ones collapse
 * one by one behind a "…" button that opens them in a menu; the root and the
 * current folder stay visible.
 */
export function Breadcrumb({ crumbs, className }: { crumbs: Crumb[]; className?: string }) {
  const navRef = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const currentRef = useRef<HTMLSpanElement>(null);
  const key = crumbs.map((crumb) => crumb.to).join("\n");
  // Collapsed levels, for this path only: a new path starts fully expanded.
  const [state, setState] = useState({ key, hidden: 0 });
  const hidden = state.key === key ? state.hidden : 0;
  const parts = collapseCrumbs(crumbs, hidden);

  // Measure before paint: collapse one more level while something overflows.
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list || hidden >= crumbs.length - 2) return;
    const current = currentRef.current;
    const overflows =
      list.scrollWidth > list.clientWidth + 1 ||
      (current !== null && current.scrollWidth > current.clientWidth + 1);
    if (overflows) setState({ key, hidden: hidden + 1 });
  });

  // A wider or narrower bar: start over from the full path.
  useEffect(() => {
    const nav = navRef.current;
    if (!nav || typeof ResizeObserver === "undefined") return;
    let width = nav.clientWidth;
    const observer = new ResizeObserver(() => {
      if (nav.clientWidth === width) return;
      width = nav.clientWidth;
      setState((previous) => ({ key: previous.key, hidden: 0 }));
    });
    observer.observe(nav);
    return () => {
      observer.disconnect();
    };
  }, []);

  const last = crumbs.length - 1;
  return (
    <nav ref={navRef} aria-label="Fil d'Ariane" className={cn("min-w-0", className)}>
      <ol
        ref={listRef}
        className="flex min-w-0 items-center gap-0.5 overflow-hidden text-[13.5px] leading-none font-medium text-muted"
      >
        {parts.head.map((crumb, index) => (
          <Fragment key={crumb.to}>
            {index > 0 ? SEPARATOR : null}
            <CrumbItem crumb={crumb} current={index === last} currentRef={currentRef} />
          </Fragment>
        ))}
        {parts.hidden.length > 0 ? (
          <>
            {SEPARATOR}
            <li className="flex flex-none">
              <DropdownMenu>
                <Tooltip label="Dossiers masqués">
                  <DropdownMenuTrigger
                    aria-label={
                      parts.hidden.length > 1
                        ? `Afficher les ${parts.hidden.length} dossiers masqués`
                        : "Afficher le dossier masqué"
                    }
                    className={cn(levelClass, "grid cursor-pointer place-items-center px-1.5")}
                  >
                    <Ellipsis aria-hidden="true" className="size-4" />
                  </DropdownMenuTrigger>
                </Tooltip>
                <DropdownMenuContent align="start" className="max-w-[min(320px,90vw)]">
                  {parts.hidden.map((crumb) => (
                    <DropdownMenuItem key={crumb.to} asChild>
                      <Link to={crumb.to}>
                        <Folder aria-hidden="true" />
                        <span className="truncate">{crumb.label}</span>
                      </Link>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            </li>
            {parts.tail.map((crumb, index) => (
              <Fragment key={crumb.to}>
                {SEPARATOR}
                <CrumbItem
                  crumb={crumb}
                  current={index === parts.tail.length - 1}
                  currentRef={currentRef}
                />
              </Fragment>
            ))}
          </>
        ) : null}
      </ol>
    </nav>
  );
}
