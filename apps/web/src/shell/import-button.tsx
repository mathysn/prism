import { Plus, Upload } from "lucide-react";
import { Button } from "../components/ui/button";
import { cn } from "../lib/cn";

/** Why Importer is disabled until uploads exist (US-10). */
const SOON = "L'import arrive bientôt";

/** Importer of the top bar (desktop and tablet). */
export function ImportButton({ className }: { className?: string }) {
  return (
    <span title={SOON} className={cn("flex-none", className)}>
      <Button variant="primary" disabled aria-describedby="import-soon">
        <Upload aria-hidden="true" className="size-4" />
        Importer
      </Button>
      <span id="import-soon" className="sr-only">
        {SOON}
      </span>
    </span>
  );
}

/** Round Importer button in the middle of the mobile TabBar. */
export function ImportFab() {
  return (
    <span title={SOON} className="flex-none">
      <button
        type="button"
        disabled
        aria-label="Importer"
        aria-describedby="import-fab-soon"
        className={cn(
          "grid size-[50px] cursor-pointer place-items-center rounded-full bg-accent-grad text-on-accent",
          "shadow-[inset_0_1px_0_rgba(255,255,255,.4),inset_0_-2px_6px_rgba(0,0,0,.12),0_10px_20px_-8px_var(--accent-ring),var(--shadow-accent)]",
          "disabled:cursor-default disabled:opacity-45",
        )}
      >
        <Plus aria-hidden="true" className="size-[22px]" />
      </button>
      <span id="import-fab-soon" className="sr-only">
        {SOON}
      </span>
    </span>
  );
}
