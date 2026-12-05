import { Film, Image, RotateCcw, X } from "lucide-react";
import { useId } from "react";
import { Button } from "../../components/ui/button";
import { Tooltip } from "../../components/ui/tooltip";
import { cn } from "../../lib/cn";
import { FileLabel, VIDEO_NAME } from "./file-label";
import type { UnfinishedUpload } from "./resume-store";
import { useUpload } from "./upload-context";
import { formatBytes } from "./upload-format";
import { uploadManager } from "./upload-store";

/** Rows shown at most: a whole folder can leave hundreds of files. */
const MAX_ROWS = 50;

function plural(count: number, one: string, many: string) {
  return `${String(count)} ${count > 1 ? many : one}`;
}

function InterruptedRow({ upload }: { upload: UnfinishedUpload }) {
  const Icon = VIDEO_NAME.test(upload.name) ? Film : Image;
  const label = upload.relativePath ?? upload.name;
  return (
    <li className="grid grid-cols-[36px_minmax(0,1fr)_auto] items-center gap-2.5 rounded-sm px-2 py-[7px] hover:bg-tint-1">
      <span
        aria-hidden="true"
        className="grid size-9 flex-none place-items-center rounded-lg bg-tint-2 text-muted"
      >
        <Icon className="size-4" />
      </span>
      <div className="flex min-w-0 flex-col gap-0.5 text-[12.5px]">
        <FileLabel item={upload} />
        <span className="truncate text-[11.5px] text-muted">
          dans {upload.folderName} ·{" "}
          <span className="font-mono tabular-nums">{formatBytes(upload.size)}</span>
        </span>
      </div>
      <Tooltip label="Oublier cet envoi">
        <Button
          variant="ghost"
          size="sm"
          icon
          aria-label={`Oublier l'envoi de ${label}`}
          onClick={() => {
            uploadManager.forget(upload.key);
          }}
        >
          <X aria-hidden="true" className="size-4" />
        </Button>
      </Tooltip>
    </li>
  );
}

/**
 * The files of an import that a closed tab left unfinished (US-12, guide
 * UploadPanel: « les envois interrompus réapparaissent au retour avec
 * Reprendre »). Picking them again resumes each one where the server
 * stopped; « Oublier » drops one, and its bytes on the server.
 */
export function InterruptedUploads({
  uploads,
  allowFolder,
  className,
  children,
}: {
  uploads: readonly UnfinishedUpload[];
  /** Offer the folder picker (desktop) when files of a whole folder are waiting. */
  allowFolder: boolean;
  className?: string;
  /** Extra header actions (close). */
  children?: React.ReactNode;
}) {
  const { resume } = useUpload();
  const titleId = useId();
  const bytes = uploads.reduce((sum, upload) => sum + upload.size, 0);
  const fromFolder = allowFolder && uploads.some((upload) => upload.relativePath !== null);
  const hidden = uploads.length - MAX_ROWS;

  return (
    <section aria-labelledby={titleId} className={cn("flex min-h-0 flex-col", className)}>
      <div className="flex items-center gap-3 py-3 pr-3 pl-3.5">
        <span
          aria-hidden="true"
          className="grid size-10 flex-none place-items-center rounded-full bg-tint-2 text-accent-text"
        >
          <RotateCcw className="size-[18px]" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <p id={titleId} className="truncate text-sm font-bold">
            {plural(uploads.length, "envoi interrompu", "envois interrompus")}
          </p>
          <p className="truncate font-mono text-[11.5px] font-medium text-muted tabular-nums">
            {formatBytes(bytes)}
          </p>
        </div>
        {children}
      </div>
      <p className="px-3.5 text-[12.5px] text-muted">
        Choisis à nouveau ces fichiers : l'envoi reprend là où il s'était arrêté.
      </p>
      <div className="flex flex-wrap gap-2 px-3.5 pt-2.5 pb-1">
        <Button
          variant="primary"
          size="sm"
          onClick={() => {
            resume("files");
          }}
        >
          Reprendre
        </Button>
        {fromFolder ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              resume("folder");
            }}
          >
            Choisir le dossier
          </Button>
        ) : null}
      </div>
      <ul
        aria-label="Fichiers à reprendre"
        className="flex max-h-48 flex-col overflow-auto px-1.5 pt-1 pb-2"
      >
        {uploads.slice(0, MAX_ROWS).map((upload) => (
          <InterruptedRow key={upload.key} upload={upload} />
        ))}
        {hidden > 0 ? (
          <li className="px-2 py-1.5 text-[12px] text-muted">
            et {plural(hidden, "autre fichier", "autres fichiers")}
          </li>
        ) : null}
      </ul>
    </section>
  );
}
