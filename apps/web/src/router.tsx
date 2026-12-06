import { type RouteObject, createBrowserRouter } from "react-router";
import { FolderPage } from "./features/folders/folder-page";
import { LoginRoute } from "./features/auth/login-route";
import { SIGN_IN_PATH } from "./features/auth/redirect";
import { RequireSession } from "./features/auth/require-session";
import { NotFoundPage } from "./pages/not-found-page";
import { RouteErrorPage } from "./pages/route-error-page";
import { AppShell } from "./shell/app-shell";

/**
 * Client-side routes. Everything but the sign-in page is protected: without a
 * session, `RequireSession` sends to /connexion and back after signing in.
 */
export const routes: RouteObject[] = [
  {
    errorElement: <RouteErrorPage />,
    children: [
      { path: SIGN_IN_PATH, element: <LoginRoute /> },
      {
        element: <RequireSession />,
        children: [
          {
            element: <AppShell />,
            children: [
              { index: true, element: <FolderPage /> },
              { path: "f/:folderId", element: <FolderPage /> },
              // The same page, with a media open over it (US-17): the grid stays as it was.
              { path: "f/:folderId/m/:mediaId", element: <FolderPage /> },
              { path: "*", element: <NotFoundPage /> },
            ],
          },
        ],
      },
    ],
  },
];

export function createAppRouter() {
  return createBrowserRouter(routes);
}
