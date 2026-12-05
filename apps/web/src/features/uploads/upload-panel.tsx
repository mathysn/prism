import { Check, ChevronDown, CircleAlert, Film, Image, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "../../components/ui/button";
import { Tooltip } from "../../components/ui/tooltip";
import { cn } from "../../lib/cn";
import { DESKTOP_QUERY, useMediaQuery } from "../../lib/use-media-query";
import { FileLabel, VIDEO_NAME } from "./file-label";
import { InterruptedUploads } from "./interrupted-uploads";
import { formatPercent, formatRemaining, formatSpeed } from "./upload-format";
import type { UploadItem, UploadSnapshot, UploadSummary } from "./upload-manager";
import { uploadManager, useUploads } from "./upload-store";

/** Verre Progress ring (40 px): the global progress, with its value in mono. */
export function UploadRing({ fraction, label }: { fraction: number; label: string }) {
  const value = Math.floor(Math.min(1, Math.max(0, fraction)) * 100);
  return (
    <span
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value}
      className="relative grid size-10 flex-none place-items-center rounded-full font-mono text-[10.5px] font-semibold tabular-nums"
      style={{
        background: `conic-gradient(var(--accent-grad-1) 0, var(--accent-grad-2) ${String(value * 0.5)}%, var(--accent-grad-3) ${String(value)}%, var(--tint-2) 0)`,
      }}
    >
      <span aria-hidden="true" className="absolute inset-1 rounded-full bg-surface" />
      {value === 100 ? (
        <Check aria-hidden="true" className="relative size-4 text-accent-text" />
      ) : (
        <span aria-hidden="true" className="relative">
          {value}%
        </span>
      )}
    </span>
  );
}

function plural(count: number, one: string, many: string) {
  return `${String(count)} ${count > 1 ? many : one}`;
}

/** Title and figures of the panel's header. */
export function summaryText(summary: UploadSummary, refused: number) {
  if (summary.total === 0) {
    return {
      title: "Aucun fichier importé",
      figures: plural(refused, "fichier refusé", "fichiers refusés"),
    };
  }
  if (summary.pending > 0 && summary.stalled === summary.pending) {
    return {
      title: "Connexion perdue",
      figures: `${String(summary.done)} / ${String(summary.total)} · reprise au retour du réseau`,
    };
  }
  if (summary.pending > 0) {
    const parts = [`${String(summary.done)} / ${String(summary.total)}`];
    if (summary.speed !== null) parts.push(formatSpeed(summary.speed));
    const remaining = formatRemaining(summary.remainingS);
    if (remaining) parts.push(remaining);
    return {
      title: `Import de ${plural(summary.total, "fichier", "fichiers")}`,
      figures: parts.join(" · "),
    };
  }
  const parts = [plural(summary.done, "envoyé", "envoyés")];
  if (summary.failed > 0) parts.push(`${String(summary.failed)} en échec`);
  if (refused > 0) parts.push(plural(refused, "refusé", "refusés"));
  return { title: "Import terminé", figures: parts.join(" · ") };
}

function statusText(item: UploadItem): string {
  switch (item.status) {
    case "queued":
      return "En file";
    case "uploading":
      return formatPercent(item.size > 0 ? item.bytesUploaded / item.size : 0);
    case "stalled":
      return "En attente";
    case "done":
      return "Envoyé";
    default:
      return item.error ?? "Échec";
  }
}

function FileThumb({ item }: { item: UploadItem }) {
  const failed = item.status === "error" || item.status === "rejected";
  const Icon = failed ? CircleAlert : VIDEO_NAME.test(item.name) ? Film : Image;
  if (item.previewUrl && !failed) {
    return (
      <img
        src={item.previewUrl}
        alt=""
        loading="lazy"
        className="size-9 flex-none rounded-lg bg-tint-2 object-cover"
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid size-9 flex-none place-items-center rounded-lg",
        failed ? "bg-danger-soft text-danger" : "bg-tint-2 text-muted",
      )}
    >
      <Icon className="size-4" />
    </span>
  );
}

const STALLED_DETAIL = "Connexion perdue : l'envoi reprendra tout seul au retour du réseau.";

function UploadFileRow({ item }: { item: UploadItem }) {
  const stalled = item.status === "stalled";
  const active = item.status === "queued" || item.status === "uploading" || stalled;
  const failed = item.status === "error" || item.status === "rejected";
  const fraction = item.size > 0 ? item.bytesUploaded / item.size : 0;
  // A file of a whole folder shows where it goes: Kyoto/IMG_4821.HEIC.
  const label = item.relativePath ?? item.name;
  return (
    <li
      className="grid grid-cols-[36px_minmax(0,1fr)_auto] items-center gap-2.5 rounded-sm px-2 py-[7px] hover:bg-tint-1"
      title={item.errorDetail ?? (stalled ? STALLED_DETAIL : undefined)}
    >
      <FileThumb item={item} />
      <div className="flex min-w-0 flex-col gap-[5px]">
        <div className="flex justify-between gap-2 text-[12.5px]">
          <FileLabel item={item} />
          <span
            className={cn(
              "font-mono text-[11px] font-medium whitespace-nowrap text-muted tabular-nums",
              item.status === "done" && "text-success",
              failed && "text-danger",
            )}
          >
            {statusText(item)}
          </span>
        </div>
        {active ? (
          <span aria-hidden="true" className="block h-1 overflow-hidden rounded-full bg-tint-2">
            <span
              className={cn(
                "block h-full rounded-full bg-accent-grad-h transition-[width,opacity] duration-300 ease-verre",
                stalled && "opacity-40",
              )}
              style={{ width: `${String(fraction * 100)}%` }}
            />
          </span>
        ) : null}
        {item.errorDetail ? <span className="sr-only">{item.errorDetail}</span> : null}
        {stalled ? <span className="sr-only">{STALLED_DETAIL}</span> : null}
      </div>
      {active || failed ? (
        <Tooltip label={active ? "Annuler cet envoi" : "Retirer"}>
          <Button
            variant="ghost"
            size="sm"
            icon
            aria-label={active ? `Annuler l'envoi de ${label}` : `Retirer ${label}`}
            onClick={() => {
              if (active) uploadManager.cancel(item.id);
              else uploadManager.dismiss(item.id);
            }}
          >
            <X aria-hidden="true" className="size-4" />
          </Button>
        </Tooltip>
      ) : (
        <span />
      )}
    </li>
  );
}

/** The files of the import: progress, status, cancel or remove. */
export function UploadList({
  items,
  className,
}: {
  items: UploadSnapshot["items"];
  className?: string;
}) {
  return (
    <ul aria-label="Fichiers de l'import" className={cn("flex flex-col", className)}>
      {items.map((item) => (
        <UploadFileRow key={item.id} item={item} />
      ))}
    </ul>
  );
}

/** Ring, title and figures; also announced to screen readers when the import ends. */
export function UploadHeader({
  snapshot,
  children,
}: {
  snapshot: UploadSnapshot;
  children?: React.ReactNode;
}) {
  const refused = snapshot.items.filter((item) => item.status === "rejected").length;
  const { title, figures } = summaryText(snapshot.summary, refused);
  return (
    <div className="flex items-center gap-3 py-3 pr-3 pl-3.5">
      <UploadRing fraction={snapshot.summary.fraction} label="Progression de l'import" />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="truncate text-sm font-bold">{title}</p>
        <p className="truncate font-mono text-[11.5px] font-medium text-muted tabular-nums">
          {figures}
        </p>
      </div>
      {children}
    </div>
  );
}

/** Live region: says once when an import ends, and how it went. */
function DoneAnnouncer({ snapshot }: { snapshot: UploadSnapshot }) {
  const pending = snapshot.summary.pending;
  const previous = useRef(pending);
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (previous.current > 0 && pending === 0 && snapshot.summary.total > 0) {
      const { title, figures } = summaryText(snapshot.summary, 0);
      setMessage(`${title} : ${figures}.`);
    }
    previous.current = pending;
  }, [pending, snapshot.summary]);
  return (
    <p role="status" className="sr-only">
      {message}
    </p>
  );
}

/** Closes the interrupted uploads until the next visit. */
export function LaterButton() {
  return (
    <Tooltip label="Plus tard">
      <Button
        variant="ghost"
        size="sm"
        icon
        aria-label="Reprendre plus tard"
        onClick={() => {
          uploadManager.hideInterrupted();
        }}
      >
        <X aria-hidden="true" className="size-4" />
      </Button>
    </Tooltip>
  );
}

/**
 * Verre UploadPanel, desktop and tablet: floats bottom right while there are
 * files in the list, or files a closed tab left unfinished (US-12); collapses
 * to its header; closes once nothing is left to send.
 */
export function UploadPanel() {
  const snapshot = useUploads();
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  const [collapsed, setCollapsed] = useState(false);
  const listId = useId();
  const busy = snapshot.summary.pending > 0;
  const hasItems = snapshot.items.length > 0;
  const showInterrupted = snapshot.interrupted.length > 0 && !snapshot.interruptedHidden;
  if ((!hasItems && !showInterrupted) || !isDesktop) return null;

  return (
    <div className="fixed right-6 bottom-6 z-40 flex max-h-[calc(100vh-96px)] w-[min(380px,calc(100vw-48px))] flex-col overflow-hidden rounded-xl bg-glass-fill shadow-[inset_0_0_0_1px_var(--glass-line),var(--shadow-lg)] backdrop-blur-lg backdrop-saturate-150">
      {hasItems ? (
        <section aria-label="Import en cours" className="flex min-h-0 flex-col">
          <DoneAnnouncer snapshot={snapshot} />
          <UploadHeader snapshot={snapshot}>
            <Tooltip label={collapsed ? "Afficher les fichiers" : "Réduire"}>
              <Button
                variant="ghost"
                size="sm"
                icon
                aria-label={collapsed ? "Afficher les fichiers" : "Réduire"}
                aria-expanded={!collapsed}
                aria-controls={listId}
                onClick={() => {
                  setCollapsed(!collapsed);
                }}
              >
                <ChevronDown
                  aria-hidden="true"
                  className={cn(
                    "size-4 transition-transform duration-200 ease-verre",
                    collapsed && "rotate-180",
                  )}
                />
              </Button>
            </Tooltip>
            {busy ? null : (
              <Tooltip label="Fermer">
                <Button
                  variant="ghost"
                  size="sm"
                  icon
                  aria-label="Fermer le panneau d'import"
                  onClick={() => {
                    uploadManager.clear();
                    setCollapsed(false);
                  }}
                >
                  <X aria-hidden="true" className="size-4" />
                </Button>
              </Tooltip>
            )}
          </UploadHeader>
          <div
            id={listId}
            hidden={collapsed}
            className="max-h-60 overflow-auto px-1.5 pt-1 pb-2 shadow-[inset_0_1px_0_var(--glass-line)]"
          >
            <UploadList items={snapshot.items} />
          </div>
        </section>
      ) : null}
      {showInterrupted ? (
        <InterruptedUploads
          uploads={snapshot.interrupted}
          allowFolder
          className={hasItems ? "shadow-[inset_0_1px_0_var(--glass-line)]" : undefined}
        >
          <LaterButton />
        </InterruptedUploads>
      ) : null}
    </div>
  );
}
