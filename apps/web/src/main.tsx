import "./styles/index.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router/dom";
import { AppProviders } from "./app";
import { sessionQueryKey } from "./features/auth/use-session";
import { createQueryClient } from "./lib/query-client";
import { createAppRouter } from "./router";
import { createBrowserThemeController } from "./theme/theme";

const root = document.getElementById("root");
if (!root) {
  throw new Error("Missing #root element in index.html");
}

const theme = createBrowserThemeController();

// A 401 on any call means the session ended: forget the user, the protected
// routes then send to the sign-in page.
const queryClient = createQueryClient({
  onUnauthorized: () => {
    queryClient.setQueryData(sessionQueryKey, null);
  },
});

const router = createAppRouter();

createRoot(root).render(
  <StrictMode>
    <AppProviders queryClient={queryClient} theme={theme}>
      <RouterProvider router={router} />
    </AppProviders>
  </StrictMode>,
);
