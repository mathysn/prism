import { useRouteError } from "react-router";
import { FullPageError } from "../components/states/full-page-error";
import { usePageTitle } from "../shell/page-meta";

/** Last resort when a route crashes while rendering: offer a reload. */
export function RouteErrorPage() {
  usePageTitle("Erreur");
  const error = useRouteError();
  console.error(error);
  return (
    <FullPageError
      error={error}
      onRetry={() => {
        window.location.reload();
      }}
    />
  );
}
