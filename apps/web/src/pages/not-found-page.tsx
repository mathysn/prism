import { MapPinOff } from "lucide-react";
import { Link } from "react-router";
import { EmptyState } from "../components/states/empty-state";
import { usePageMeta } from "../shell/page-meta";

/** Unknown address inside the app. */
export function NotFoundPage() {
  usePageMeta({
    title: "Page introuvable",
    crumbs: [
      { label: "Mes photos", to: "/" },
      { label: "Page introuvable", to: "#" },
    ],
  });

  return (
    <div className="grid flex-1 place-items-center">
      <EmptyState
        icon={MapPinOff}
        title="Cette page n'existe pas"
        text="Le lien est peut-être incomplet, ou la page a été déplacée."
        actions={
          <Link
            to="/"
            className="inline-flex h-[38px] items-center rounded-md bg-tint-1 px-3.5 text-[13px] font-semibold text-fg shadow-[inset_0_0_0_1px_var(--glass-line)] hover:bg-tint-2"
          >
            Retour à mes photos
          </Link>
        }
      />
    </div>
  );
}
