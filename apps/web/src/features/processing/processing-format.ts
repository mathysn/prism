import type { MediaProgress, MediaType, ProcessingSummary, VariantKind } from "@prism/shared";

const renditionLabels: Partial<Record<VariantKind, string>> = {
  hls_360p: "HLS 360p",
  hls_720p: "HLS 720p",
  hls_1080p: "HLS 1080p",
  hls_original: "HLS original",
};

/** What the worker is making: « HLS 1080p », « aperçu » (video poster) or « aperçus » (photo). */
export function stageLabel(type: MediaType, progress: MediaProgress | null): string {
  if (type === "photo") return "aperçus";
  const rendition = progress?.current ? renditionLabels[progress.current] : undefined;
  return rendition ?? "aperçu";
}

/** Media waiting or running. */
export function runningCount(summary: Pick<ProcessingSummary, "pendingCount" | "processingCount">) {
  return summary.pendingCount + summary.processingCount;
}

const numberFormat = new Intl.NumberFormat("fr-FR");

export function plural(count: number, one: string, many: string): string {
  return `${numberFormat.format(count)} ${count > 1 ? many : one}`;
}

/** Accessible name of the top bar button: what it would open on. */
export function processingButtonLabel(summary: ProcessingSummary | undefined): string {
  if (!summary) return "Traitements";
  const parts: string[] = [];
  const running = runningCount(summary);
  if (running > 0) parts.push(`${numberFormat.format(running)} en cours`);
  if (summary.errorCount > 0) parts.push(plural(summary.errorCount, "échec", "échecs"));
  return parts.length > 0 ? `Traitements : ${parts.join(", ")}` : "Traitements";
}
