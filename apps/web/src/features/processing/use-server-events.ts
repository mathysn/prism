import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { applyServerEvent, createRefreshScheduler } from "./apply-server-event";
import { type EventSourceFactory, ServerEvents } from "./server-events";

/**
 * Keeps the app in step with the processing (US-15): one `GET /events`
 * stream while the shell is mounted (signed in), its events applied to the
 * grids and the « Traitements » panel, everything reloaded after a cut.
 */
export function useServerEvents(createSource?: EventSourceFactory): void {
  const queryClient = useQueryClient();
  useEffect(() => {
    const refresh = createRefreshScheduler(queryClient);
    const events = new ServerEvents({
      onEvent: (event) => {
        applyServerEvent(queryClient, refresh, event);
      },
      onReconnect: refresh.all,
      ...(createSource ? { createSource } : {}),
    });
    events.start();
    return () => {
      events.stop();
      refresh.cancel();
    };
  }, [queryClient, createSource]);
}
