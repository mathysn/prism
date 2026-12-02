import { useSyncExternalStore } from "react";

/** Width from which the layout is no longer mobile (Tailwind `md`, 768 px). */
export const DESKTOP_QUERY = "(min-width: 768px)";

/** Whether a media query matches now, kept in sync as the window changes. */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", onChange);
      return () => {
        list.removeEventListener("change", onChange);
      };
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}
