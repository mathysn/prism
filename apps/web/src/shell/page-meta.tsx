import { APP_NAME } from "@prism/shared";
import {
  type ReactNode,
  createContext,
  use,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
} from "react";

/** One level of the breadcrumb; the last one is the current page. */
export interface Crumb {
  label: string;
  to: string;
}

export interface PageMeta {
  /** Page title, also the mobile top bar title and the document title. */
  title: string;
  /** Breadcrumb from the root to this page; defaults to the title alone. */
  crumbs?: Crumb[];
  /** Short line under the mobile title (counts, sizes). */
  subtitle?: string;
}

interface PageMetaStore {
  meta: PageMeta | null;
  setMeta: (meta: PageMeta | null) => void;
}

const PageMetaContext = createContext<PageMetaStore | null>(null);

/** Holds what the current page tells the shell (title, breadcrumb). */
export function PageMetaProvider({ children }: { children: ReactNode }) {
  const [meta, setMeta] = useState<PageMeta | null>(null);
  const store = useMemo(() => ({ meta, setMeta }), [meta]);
  return <PageMetaContext value={store}>{children}</PageMetaContext>;
}

/** What the shell shows for the current page. */
export function useCurrentPageMeta(): PageMeta | null {
  return use(PageMetaContext)?.meta ?? null;
}

/** Sets the document title: "Mes photos · Prism". */
export function usePageTitle(title: string): void {
  useEffect(() => {
    document.title = `${title} · ${APP_NAME}`;
  }, [title]);
}

/** Declares the page's title and breadcrumb to the shell. */
export function usePageMeta(meta: PageMeta): void {
  const setMeta = use(PageMetaContext)?.setMeta;
  const key = JSON.stringify(meta);
  usePageTitle(meta.title);

  useLayoutEffect(() => {
    setMeta?.(JSON.parse(key) as PageMeta);
    return () => {
      setMeta?.(null);
    };
  }, [key, setMeta]);
}
