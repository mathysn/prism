import { FolderOpen } from "lucide-react";
import { EmptyState } from "../components/states/empty-state";
import { usePageMeta } from "../shell/page-meta";

/** Home of the app. Shows the root folder once folder navigation exists (US-07). */
export function HomePage() {
  usePageMeta({ title: "Mes photos", crumbs: [{ label: "Mes photos", to: "/" }] });

  return (
    <div className="flex flex-1 flex-col gap-6">
      <h1 className="text-[32px] leading-[38px] font-bold tracking-[-0.02em] max-md:sr-only">
        Mes photos
      </h1>
      <div className="grid flex-1 place-items-center">
        <EmptyState
          icon={FolderOpen}
          title="Tes dossiers arrivent ici"
          text="Bientôt, tu pourras parcourir tes dossiers et y importer tes photos et tes vidéos."
        />
      </div>
    </div>
  );
}
