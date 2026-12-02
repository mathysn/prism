import { type ReactNode, createContext, use, useMemo, useState } from "react";
import { createPortal } from "react-dom";

interface TopBarSlotStore {
  slot: HTMLElement | null;
  setSlot: (element: HTMLElement | null) => void;
}

const TopBarSlotContext = createContext<TopBarSlotStore | null>(null);

/** Holds the element of the mobile top bar where the page puts its actions. */
export function TopBarSlotProvider({ children }: { children: ReactNode }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const store = useMemo(() => ({ slot, setSlot }), [slot]);
  return <TopBarSlotContext value={store}>{children}</TopBarSlotContext>;
}

/** Ref callback of the slot, for the top bar. */
export function useTopBarSlotRef(): ((element: HTMLElement | null) => void) | undefined {
  return use(TopBarSlotContext)?.setSlot;
}

/**
 * Actions of the current page in the mobile top bar (maquette M-Dossier:
 * "Actions du dossier"), rendered there through a portal so they keep the
 * page's state and handlers.
 */
export function TopBarActions({ children }: { children: ReactNode }) {
  const slot = use(TopBarSlotContext)?.slot;
  return slot ? createPortal(children, slot) : null;
}
