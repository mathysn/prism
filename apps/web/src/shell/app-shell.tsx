import { motion, useReducedMotion } from "motion/react";
import { useLocation, useOutlet } from "react-router";
import { PageMetaProvider, useCurrentPageMeta } from "./page-meta";
import { Sidebar } from "./sidebar";
import { TabBar } from "./tab-bar";
import { TopBar } from "./top-bar";

/** Fade of a page that appears, on the Verre curve (200 ms). */
const pageTransition = { duration: 0.2, ease: [0.3, 0.7, 0.2, 1] } as const;

function ShellLayout() {
  const meta = useCurrentPageMeta();
  const location = useLocation();
  const outlet = useOutlet();
  const reduceMotion = useReducedMotion();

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
        <main
          id="contenu"
          tabIndex={-1}
          className="flex flex-1 flex-col px-4 pt-4 pb-[calc(84px+env(safe-area-inset-bottom,0px))] outline-none md:px-6 md:pt-6 md:pb-7 lg:px-7"
        >
          <motion.div
            key={location.pathname}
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
    </div>
  );
}

/**
 * Interface shell of the signed-in app (Verre layout): sidebar or rail, glass
 * top bar, content, and the TabBar on mobile.
 */
export function AppShell() {
  return (
    <PageMetaProvider>
      <ShellLayout />
    </PageMetaProvider>
  );
}
