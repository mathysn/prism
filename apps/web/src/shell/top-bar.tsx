import { ChevronLeft } from "lucide-react";
import { Link } from "react-router";
import { UserMenu } from "../features/auth/user-menu";
import { ProcessingButton } from "../features/processing/processing-button";
import { Breadcrumb } from "./breadcrumb";
import { ImportButton } from "./import-button";
import type { PageMeta } from "./page-meta";
import { useTopBarSlotRef } from "./top-bar-slot";

/**
 * Verre TopBar, sticky glass over the content. Desktop and tablet: breadcrumb,
 * Traitements, Importer, account menu (60 px). Mobile: back to the parent, the
 * page title, Traitements and the page's actions (52 px); Importer and the
 * account move to the TabBar.
 */
export function TopBar({ meta }: { meta: PageMeta | null }) {
  const slotRef = useTopBarSlotRef();
  const crumbs = meta?.crumbs ?? (meta ? [{ label: meta.title, to: "" }] : []);
  const parent = crumbs.length > 1 ? crumbs[crumbs.length - 2] : undefined;

  return (
    <header className="sticky top-0 z-40 flex h-[60px] flex-none items-center gap-3 bg-glass-fill px-4 shadow-[inset_0_-1px_0_var(--glass-line)] backdrop-blur-lg backdrop-saturate-150 max-md:h-[52px] max-md:gap-1.5 max-md:px-2 lg:px-6">
      <Breadcrumb crumbs={crumbs} className="flex-1 max-md:hidden" />

      <div className="flex min-w-0 flex-1 items-center gap-1.5 md:hidden">
        {parent ? (
          <Link
            to={parent.to}
            aria-label={`Retour à ${parent.label}`}
            className="grid size-11 flex-none place-items-center rounded-md text-muted hover:bg-tint-1 hover:text-fg"
          >
            <ChevronLeft aria-hidden="true" className="size-5" />
          </Link>
        ) : null}
        <div className={parent ? "min-w-0" : "min-w-0 px-2"}>
          <p className="truncate text-[17px] leading-[22px] font-bold">{meta?.title}</p>
          {meta?.subtitle ? (
            <p className="truncate font-mono text-[11px] leading-[14px] font-medium text-muted">
              {meta.subtitle}
            </p>
          ) : null}
        </div>
      </div>
      <ProcessingButton />
      {/* Mobile actions of the page (TopBarActions), such as the folder's actions. */}
      <div ref={slotRef} className="flex flex-none items-center md:hidden" />

      <ImportButton className="max-md:hidden" />
      <div className="max-md:hidden">
        <UserMenu />
      </div>
    </header>
  );
}
