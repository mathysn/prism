import { type KeyboardEvent, useCallback, useState } from "react";

/**
 * Index reached by an arrow key in a grid of `count` items laid out in
 * `columns` columns, or null when the key does not move (edge or other key).
 */
export function nextGridIndex(
  key: string,
  index: number,
  count: number,
  columns: number,
): number | null {
  const last = count - 1;
  let next: number;
  switch (key) {
    case "ArrowRight":
      next = Math.min(index + 1, last);
      break;
    case "ArrowLeft":
      next = Math.max(index - 1, 0);
      break;
    case "ArrowDown":
      next = index + columns <= last ? index + columns : index;
      break;
    case "ArrowUp":
      next = index - columns >= 0 ? index - columns : index;
      break;
    case "Home":
      next = 0;
      break;
    case "End":
      next = last;
      break;
    default:
      return null;
  }
  return next === index ? null : next;
}

/** Number of columns of a CSS grid as laid out now. */
function columnCount(grid: HTMLElement): number {
  const template = getComputedStyle(grid).gridTemplateColumns;
  return Math.max(1, template.split(" ").filter(Boolean).length);
}

/**
 * Roving focus for a grid of links or buttons: one item in the tab order,
 * arrow keys (and Home / End) move between items row by row.
 * Items carry `data-grid-item`; give each `tabIndex={tabIndexOf(i)}` and
 * `onFocus={() => setActive(i)}`.
 */
export function useGridNavigation(count: number) {
  const [active, setActive] = useState(0);
  const current = Math.min(active, Math.max(count - 1, 0));

  const onKeyDown = useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const grid = event.currentTarget;
      const next = nextGridIndex(event.key, current, count, columnCount(grid));
      if (next === null) return;
      event.preventDefault();
      setActive(next);
      grid.querySelectorAll<HTMLElement>("[data-grid-item]")[next]?.focus();
    },
    [count, current],
  );

  return {
    onKeyDown,
    setActive,
    tabIndexOf: (index: number) => (index === current ? 0 : -1),
  };
}
