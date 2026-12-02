import { useQueryClient } from "@tanstack/react-query";
import { Navigate, useSearchParams } from "react-router";
import { FullPageError } from "../../components/states/full-page-error";
import { usePageTitle } from "../../shell/page-meta";
import { LoginPage } from "./login-page";
import { returnToFrom } from "./redirect";
import { sessionQueryKey, useSessionQuery } from "./use-session";

/** /connexion: the sign-in page, or straight back to the app when already signed in. */
export function LoginRoute() {
  usePageTitle("Connexion");
  const session = useSessionQuery();
  const queryClient = useQueryClient();
  const [search] = useSearchParams();

  if (session.data) return <Navigate to={returnToFrom(search)} replace />;
  if (session.data === undefined) {
    if (session.isError) {
      return <FullPageError error={session.error} onRetry={() => void session.refetch()} />;
    }
    return <main aria-busy="true" aria-label="Chargement" className="min-h-dvh bg-bg" />;
  }

  return (
    <LoginPage onSignedIn={() => queryClient.invalidateQueries({ queryKey: sessionQueryKey })} />
  );
}
