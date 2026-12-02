import { useEffect, useRef } from "react";

/** True when the key is typed into a field, or lands in an open dialog or menu. */
export function isTypingOrInLayer(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  if (target.closest("input, textarea, select")) return true;
  return target.closest('[role="dialog"], [role="alertdialog"], [role="menu"]') !== null;
}

/** Whether a key event is the bare single-key shortcut `key` (no modifier, case-insensitive). */
export function matchesHotkey(event: KeyboardEvent, key: string): boolean {
  if (event.defaultPrevented || event.repeat || event.isComposing) return false;
  if (event.ctrlKey || event.metaKey || event.altKey) return false;
  if (event.key.toLowerCase() !== key.toLowerCase()) return false;
  if (isTypingOrInLayer(event.target)) return false;
  // A modal (Radix dialog, vaul sheet) makes the rest of the page inert.
  return document.querySelector('[role="dialog"][data-state="open"]') === null;
}

/**
 * Single-key shortcut of the page (`N` for Nouveau dossier), ignored while
 * typing, with a modifier, or while a dialog or menu is open.
 */
export function useHotkey(key: string, handler: () => void, enabled = true): void {
  const handlerRef = useRef(handler);
  useEffect(() => {
    handlerRef.current = handler;
  });

  useEffect(() => {
    if (!enabled) return;
    function onKeyDown(event: KeyboardEvent) {
      if (!matchesHotkey(event, key)) return;
      event.preventDefault();
      handlerRef.current();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [key, enabled]);
}
