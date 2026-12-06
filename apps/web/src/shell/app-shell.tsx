import { motion, useReducedMotion } from "motion/react";
import { useLocation, useOutlet } from "react-router";
import { useServerEvents } from "../features/processing/use-server-events";
import { FileDropZone } from "../features/uploads/file-drop-zone";
import { ImportSheet, UploadPill } from "../features/uploads/import-sheet";
import { UploadProvider } from "../features/uploads/upload-context";
import { UploadPanel } from "../features/uploads/upload-panel";
import { pageKeyOf } from "../features/viewer/viewer-paths";
import { useUploadRefresh } from "../features/uploads/use-upload-refresh";
import { Breadcrumb } from "./breadcrumb";
import { PageMetaProvider, useCurrentPageMeta } from "./page-meta";
import { Sidebar } from "./sidebar";
import { TabBar } from "./tab-bar";
import { TopBar } from "./top-bar";
import { TopBarSlotProvider } from "./top-bar-slot";

/** Levels from which mobile shows the breadcrumb under the top bar (root › … › parent › folder). */
const MOBILE_CRUMBS_FROM = 3;

/** Fade of a page that appears, on the Verre curve (200 ms). */
const pageTransition = { duration: 0.2, ease: [0.3, 0.7, 0.2, 1] } as const;

function ShellLayout() {
  const meta = useCurrentPageMeta();
  const location = useLocation();
  const outlet = useOutlet();
  const reduceMotion = useReducedMotion();
  useUploadRefresh();
  useServerEvents();

  return (
    <div className="relative isolate flex min-h-dvh bg-bg text-fg">
      {/* Pearly halo, very faint, top right of the app screens; never behind text. */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -top-[35%] -right-[12%] -z-10 h-[75%] w-[62%] bg-holo opacity-22 blur-[80px] dark:opacity-16"
      />
      <a
        href="#contenu"
        className="sr-only z-50 rounded-md bg-surface px-3 py-2 font-semibold focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Aller au contenu
      </a>

      <Sidebar />

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar meta={meta} />
        {/* Mobile: the top bar only names the parent, so deep paths get their breadcrumb here. */}
        {meta?.crumbs && meta.crumbs.length >= MOBILE_CRUMBS_FROM ? (
          <Breadcrumb crumbs={meta.crumbs} className="px-2 pt-2 md:hidden" />
        ) : null}
        <main
          id="contenu"
          tabIndex={-1}
          className="flex flex-1 flex-col px-4 pt-4 pb-[calc(84px+env(safe-area-inset-bottom,0px))] outline-none md:px-6 md:pt-6 md:pb-7 lg:px-7"
        >
          <motion.div
            // A media opened over a folder keeps its page (and its scroll).
            key={pageKeyOf(location.pathname)}
            className="flex flex-1 flex-col"
            initial={reduceMotion ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={pageTransition}
          >
            {outlet}
          </motion.div>
        </main>
      </div>

      <TabBar />
      <FileDropZone />
      <UploadPanel />
      <UploadPill />
      <ImportSheet />
    </div>
  );
}

/**
 * Interface shell of the signed-in app (Verre layout): sidebar or rail, glass
 * top bar, content, and the TabBar on mobile; imports (drop zone, panel,
 * mobile sheet) follow the user from folder to folder.
 */
export function AppShell() {
  return (
    <PageMetaProvider>
      <TopBarSlotProvider>
        <UploadProvider>
          <ShellLayout />
        </UploadProvider>
      </TopBarSlotProvider>
    </PageMetaProvider>
  );
}
