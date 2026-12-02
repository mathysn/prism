import { Navigate, Outlet, useLocation } from "react-router";
import { FullPageError } from "../../components/states/full-page-error";
import { signInUrl } from "./redirect";
import { SessionUserContext, useSessionQuery } from "./use-session";

/**
 * Guard of the protected routes: waits for GET /me, sends to the sign-in page
 * without a session (and back here after), then provides the user.
 */
export function RequireSession() {
  const session = useSessionQuery();
  const location = useLocation();

  if (session.data === undefined) {
    if (session.isError) {
      return <FullPageError error={session.error} onRetry={() => void session.refetch()} />;
    }
    return <main aria-busy="true" aria-label="Chargement" className="min-h-dvh bg-bg" />;
  }

  if (session.data === null) {
    return <Navigate to={signInUrl(location.pathname + location.search + location.hash)} replace />;
  }

  return (
    <SessionUserContext value={session.data}>
      <Outlet />
    </SessionUserContext>
  );
}
