const DARK_QUERY = "(prefers-color-scheme: dark)";

/**
 * Applies the system theme to `<html data-theme>` and follows its changes.
 * The tokens switch on this attribute. A manual choice comes with US-06.
 */
export function followSystemTheme(root: HTMLElement = document.documentElement): () => void {
  const query = window.matchMedia(DARK_QUERY);
  const apply = () => {
    root.dataset.theme = query.matches ? "dark" : "light";
  };
  apply();
  query.addEventListener("change", apply);
  return () => {
    query.removeEventListener("change", apply);
  };
}
