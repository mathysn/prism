import type { MediaProgress, ProcessingItem, ProcessingSummary } from "@prism/shared";
import { useQuery } from "@tanstack/react-query";
import { CircleAlert, CircleCheck, Film, Image, RefreshCw } from "lucide-react";
import { Link } from "react-router";
import { ErrorState } from "../../components/states/error-state";
import { Button } from "../../components/ui/button";
import { Skeleton } from "../../components/ui/skeleton";
import { cn } from "../../lib/cn";
import { folderUrl } from "../folders/folder-format";
import { processingSummaryQueryOptions, useRetryMedia } from "./processing-api";
import { formatPercent } from "../uploads/upload-format";
import { plural, runningCount, stageLabel } from "./processing-format";
import { useMediaProgress } from "./progress-store";

/** Verre Badge `--run`: spinner and a count. */
export function RunBadge({ children }: { children: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-xs bg-accent-soft px-[9px] py-[5px] text-[11.5px] leading-none font-semibold whitespace-nowrap text-accent-text shadow-[inset_0_0_0_1px_var(--accent-line)]">
      <span
        aria-hidden="true"
        className="size-2.5 flex-none animate-spin rounded-full border-2 border-current border-r-transparent"
      />
      {children}
    </span>
  );
}

/** Verre Progress, linear: the value, or a sliding segment while unknown. */
export function ProgressBar({ percent, label }: { percent: number | null; label: string }) {
  return (
    <span
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent ?? undefined}
      className="block h-1 overflow-hidden rounded-full bg-tint-2"
    >
      {percent === null ? (
        <span className="block h-full w-[35%] animate-[indeterminate_1.3s_ease-in-out_infinite] rounded-full bg-accent-grad-h" />
      ) : (
        <span
          className="block h-full rounded-full bg-accent-grad-h transition-[width] duration-300 ease-verre"
          style={{ width: `${String(percent)}%` }}
        />
      )}
    </span>
  );
}

function Thumb({ item, failed = false }: { item: ProcessingItem; failed?: boolean }) {
  const Icon = failed ? CircleAlert : item.type === "video" ? Film : Image;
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

/** « Kyoto/IMG_4821.HEIC », linking to its folder; the root's media show their name only. */
function ItemName({ item, suffix }: { item: ProcessingItem; suffix?: string }) {
  const name = item.folderName ? `${item.folderName}/${item.filename}` : item.filename;
  return (
    <Link
      to={folderUrl(item.folderId, item.folderName === null)}
      title={name}
      className="min-w-0 truncate font-semibold hover:underline"
    >
      {name}
      {suffix ? <span className="font-normal text-muted"> · {suffix}</span> : null}
    </Link>
  );
}

const rowClass =
  "grid grid-cols-[36px_minmax(0,1fr)_auto] items-center gap-2.5 rounded-sm px-2 py-[7px] hover:bg-tint-1";

function ActiveRow({ item }: { item: ProcessingItem }) {
  const progress: MediaProgress | null = useMediaProgress(item.id, item.progress);
  const running = item.status === "processing" || progress !== null;
  const percent = running && progress ? progress.percent : null;
  return (
    <li className={rowClass}>
      <Thumb item={item} />
      <div className="flex min-w-0 flex-col gap-[5px]">
        <div className="flex justify-between gap-2 text-[12.5px]">
          <ItemName item={item} suffix={running ? stageLabel(item.type, progress) : undefined} />
          <span className="font-mono text-[11px] font-medium whitespace-nowrap text-muted tabular-nums">
            {percent !== null ? formatPercent(percent / 100) : running ? "En cours" : "En file"}
          </span>
        </div>
        <ProgressBar percent={percent} label={`Traitement de ${item.filename}`} />
      </div>
      <span />
    </li>
  );
}

function ErrorRow({ item }: { item: ProcessingItem }) {
  const retry = useRetryMedia();
  return (
    <li className={rowClass}>
      <Thumb item={item} failed />
      <div className="flex min-w-0 flex-col gap-0.5 text-[12.5px]">
        <ItemName item={item} />
        <span className="text-[11.5px] leading-[15px] text-danger">
          {item.error ?? "Le traitement a échoué."}
        </span>
      </div>
      <Button
        size="sm"
        loading={retry.isPending}
        aria-label={`Relancer ${item.filename}`}
        onClick={() => {
          retry.mutate({
            id: item.id,
            folderId: item.folderId,
            error: item.error,
            filename: item.filename,
          });
        }}
      >
        <RefreshCw aria-hidden="true" className="size-3.5" />
        Relancer
      </Button>
    </li>
  );
}

function SectionLabel({ children }: { children: string }) {
  return (
    <h3 className="px-2 pt-1.5 pb-1 text-[11px] leading-[14px] font-semibold tracking-[.08em] text-muted uppercase">
      {children}
    </h3>
  );
}

function PanelBody({ summary }: { summary: ProcessingSummary }) {
  const running = runningCount(summary);
  const hiddenActive = running - summary.active.length;
  const hiddenErrors = summary.errorCount - summary.errors.length;
  if (running === 0 && summary.errorCount === 0) {
    return (
      <div className="flex flex-col items-center gap-2 px-4 py-6 text-center">
        <CircleCheck aria-hidden="true" className="size-6 text-success" />
        <p className="font-semibold">Tout est prêt</p>
        <p className="text-[13px] text-muted">
          Aucun traitement en cours : tes photos et vidéos sont prêtes.
        </p>
      </div>
    );
  }
  return (
    <>
      {summary.active.length > 0 ? (
        <ul aria-label="Traitements en cours" className="flex flex-col">
          {summary.active.map((item) => (
            <ActiveRow key={item.id} item={item} />
          ))}
        </ul>
      ) : null}
      {hiddenActive > 0 ? (
        <p className="px-2 py-1.5 text-[12px] text-muted">
          Et {plural(hiddenActive, "autre média", "autres médias")} en file
        </p>
      ) : null}
      {summary.errorCount > 0 ? (
        <section aria-label="Erreurs" className="flex flex-col">
          {summary.active.length > 0 ? (
            <div aria-hidden="true" className="mx-2 my-1.5 h-px bg-border" />
          ) : null}
          <SectionLabel>{`Erreurs · ${String(summary.errorCount)}`}</SectionLabel>
          <ul aria-label="Médias en échec" className="flex flex-col">
            {summary.errors.map((item) => (
              <ErrorRow key={item.id} item={item} />
            ))}
          </ul>
          {hiddenErrors > 0 ? (
            <p className="px-2 py-1.5 text-[12px] text-muted">
              Et {plural(hiddenErrors, "autre échec", "autres échecs")}
            </p>
          ) : null}
        </section>
      ) : null}
    </>
  );
}

/** Title row of the panel: « Traitements » and how many run. */
export function ProcessingHeader({
  summary,
  hideTitle = false,
}: {
  summary: ProcessingSummary | undefined;
  hideTitle?: boolean;
}) {
  const running = summary ? runningCount(summary) : 0;
  return (
    <div className="flex items-center gap-2 px-2 pt-2 pb-2.5">
      <h2 className={cn("flex-1 text-base leading-[22px] font-bold", hideTitle && "sr-only")}>
        Traitements
      </h2>
      {running > 0 ? <RunBadge>{`${String(running)} en cours`}</RunBadge> : null}
    </div>
  );
}

/**
 * Verre « Traitements » panel (US-15): media running (with their progress)
 * and waiting, then the failed ones with « Relancer ». Updated live by the
 * server events.
 */
export function ProcessingPanel({ hideTitle = false }: { hideTitle?: boolean }) {
  const query = useQuery(processingSummaryQueryOptions());
  return (
    <div className="flex min-h-0 flex-col">
      <ProcessingHeader summary={query.data} hideTitle={hideTitle} />
      <div aria-live="polite" className="min-h-0 overflow-y-auto">
        {query.data ? (
          <PanelBody summary={query.data} />
        ) : query.isError ? (
          <ErrorState
            title="Impossible d'afficher les traitements"
            error={query.error}
            retrying={query.isRefetching}
            onRetry={() => void query.refetch()}
          />
        ) : (
          <div aria-busy="true" className="flex flex-col gap-2 px-2 py-1">
            <Skeleton className="h-9 rounded-sm" />
            <Skeleton className="h-9 rounded-sm" />
          </div>
        )}
      </div>
    </div>
  );
}
