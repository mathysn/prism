import { RotateCw } from "lucide-react";
import { Brand } from "./components/brand";
import { Button } from "./components/ui/button";
import { LoginPage } from "./features/auth/login-page";
import { useSession } from "./features/auth/use-session";
import { UserMenu } from "./features/auth/user-menu";

export function App() {
  const { state, refresh, signOut } = useSession();

  switch (state.status) {
    case "loading":
      return <main aria-busy="true" className="min-h-dvh bg-bg" />;
    case "error":
      return (
        <main className="grid min-h-dvh place-items-center bg-bg p-6 text-center">
          <div className="flex max-w-sm flex-col items-center gap-4">
            <Brand />
            <p className="text-muted">
              Le serveur ne répond pas. Vérifie ta connexion et réessaie.
            </p>
            <Button onClick={() => void refresh()}>
              <RotateCw aria-hidden="true" className="size-4" />
              Réessayer
            </Button>
          </div>
        </main>
      );
    case "signed-out":
      return <LoginPage onSignedIn={refresh} />;
    case "signed-in":
      // Placeholder until the interface shell (US-06): top bar and greeting.
      return (
        <div className="min-h-dvh bg-bg">
          <header className="sticky top-0 z-40 flex h-[60px] items-center justify-between gap-4 bg-glass-fill px-6 shadow-[inset_0_-1px_0_var(--glass-line)] backdrop-blur-lg backdrop-saturate-150 max-md:h-[52px] max-md:px-4">
            <Brand />
            <UserMenu user={state.user} onSignOut={signOut} />
          </header>
          <main className="px-6 py-8 max-md:px-4">
            <h1 className="text-[32px] leading-tight font-bold tracking-[-0.02em] max-md:text-2xl">
              Bonjour {state.user.name}
            </h1>
            <p className="mt-2 text-muted">Tes dossiers arrivent bientôt ici.</p>
          </main>
        </div>
      );
  }
}
