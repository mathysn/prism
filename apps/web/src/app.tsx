import { type QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MotionConfig } from "motion/react";
import type { ReactNode } from "react";
import { TooltipProvider } from "./components/ui/tooltip";
import type { ThemeController } from "./theme/theme";
import { ThemeProvider } from "./theme/theme-context";

export interface AppProvidersProps {
  queryClient: QueryClient;
  theme: ThemeController;
  children: ReactNode;
}

/** App-wide providers: theme, server state, motion settings, tooltips. */
export function AppProviders({ queryClient, theme, children }: AppProvidersProps) {
  return (
    <ThemeProvider controller={theme}>
      <QueryClientProvider client={queryClient}>
        {/* Motion follows prefers-reduced-motion: no transforms when it is set. */}
        <MotionConfig reducedMotion="user">
          <TooltipProvider>{children}</TooltipProvider>
        </MotionConfig>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
