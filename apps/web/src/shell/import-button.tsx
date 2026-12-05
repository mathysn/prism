import { ChevronDown, FileUp, FolderUp, Plus, Upload } from "lucide-react";
import { Button } from "../components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../components/ui/dropdown-menu";
import { Tooltip } from "../components/ui/tooltip";
import { useUpload } from "../features/uploads/upload-context";
import { cn } from "../lib/cn";

/** Why Importer is disabled: outside a folder, there is nowhere to import to. */
const NO_TARGET = "Ouvre un dossier pour y importer des fichiers";

/**
 * Importer of the top bar (desktop and tablet): picks files for the folder on
 * screen; its arrow offers a whole folder too, tree kept (US-11).
 */
export function ImportButton({ className }: { className?: string }) {
  const { target, pick } = useUpload();
  return (
    <span title={target ? undefined : NO_TARGET} className={cn("flex flex-none", className)}>
      <Button
        variant="primary"
        disabled={!target}
        aria-describedby={target ? undefined : "import-no-target"}
        className="rounded-r-none"
        onClick={() => {
          pick("files");
        }}
      >
        <Upload aria-hidden="true" className="size-4" />
        Importer
      </Button>
      <DropdownMenu>
        <Tooltip label="Plus d'options d'import">
          <DropdownMenuTrigger asChild>
            <Button
              variant="primary"
              icon
              disabled={!target}
              aria-label="Plus d'options d'import"
              className="w-[30px] rounded-l-none border-l border-on-accent/30"
            >
              <ChevronDown aria-hidden="true" className="size-4" />
            </Button>
          </DropdownMenuTrigger>
        </Tooltip>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            onSelect={() => {
              pick("files");
            }}
          >
            <FileUp aria-hidden="true" />
            Des fichiers
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() => {
              pick("folder");
            }}
          >
            <FolderUp aria-hidden="true" />
            Un dossier entier
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {target ? null : (
        <span id="import-no-target" className="sr-only">
          {NO_TARGET}
        </span>
      )}
    </span>
  );
}

/** Round Importer button in the middle of the mobile TabBar: opens the Import sheet. */
export function ImportFab() {
  const { target, setSheetOpen } = useUpload();
  return (
    <span title={target ? undefined : NO_TARGET} className="flex-none">
      <button
        type="button"
        disabled={!target}
        aria-label="Importer"
        aria-haspopup="dialog"
        onClick={() => {
          setSheetOpen(true);
        }}
        className={cn(
          "grid size-[50px] cursor-pointer place-items-center rounded-full bg-accent-grad text-on-accent",
          "shadow-[inset_0_1px_0_rgba(255,255,255,.4),inset_0_-2px_6px_rgba(0,0,0,.12),0_10px_20px_-8px_var(--accent-ring),var(--shadow-accent)]",
          "disabled:cursor-default disabled:opacity-45",
        )}
      >
        <Plus aria-hidden="true" className="size-[22px]" />
      </button>
    </span>
  );
}
