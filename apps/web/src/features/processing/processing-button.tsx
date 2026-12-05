import { useQuery } from "@tanstack/react-query";
import { Activity } from "lucide-react";
import { useState } from "react";
import { Button } from "../../components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "../../components/ui/popover";
import { Sheet, SheetContent, SheetTrigger } from "../../components/ui/sheet";
import { Tooltip } from "../../components/ui/tooltip";
import { cn } from "../../lib/cn";
import { DESKTOP_QUERY, useMediaQuery } from "../../lib/use-media-query";
import { processingSummaryQueryOptions } from "./processing-api";
import { processingButtonLabel, runningCount } from "./processing-format";
import { ProcessingPanel } from "./processing-panel";

/** Dot on the button: accent while media wait or run, danger when only failures remain. */
function StateDot({ tone }: { tone: "run" | "error" | null }) {
  if (!tone) return null;
  return (
    <span
      aria-hidden="true"
      data-testid="processing-dot"
      className={cn(
        "pointer-events-none absolute top-[7px] right-[7px] size-[7px] rounded-full shadow-[0_0_0_2px_var(--surface)]",
        tone === "run" ? "bg-accent" : "bg-danger",
      )}
    />
  );
}

/**
 * « Traitements » button of the top bar (Verre TopBar): a dot while media
 * are processed, the panel in a popover (desktop and tablet) or a Sheet
 * (mobile, 44 px target).
 */
export function ProcessingButton() {
  const desktop = useMediaQuery(DESKTOP_QUERY);
  const [open, setOpen] = useState(false);
  const { data: summary } = useQuery(processingSummaryQueryOptions());
  const tone = summary
    ? runningCount(summary) > 0
      ? "run"
      : summary.errorCount > 0
        ? "error"
        : null
    : null;
  const label = processingButtonLabel(summary);

  const trigger = (
    <Button
      variant={desktop ? "secondary" : "ghost"}
      icon
      aria-label={label}
      className={cn(
        "relative flex-none",
        !desktop && "size-11",
        open && "shadow-[inset_0_0_0_1px_var(--accent),0_0_0_4px_var(--accent-ring)]",
      )}
    >
      <Activity aria-hidden="true" className={desktop ? "size-4" : "size-5"} />
      <StateDot tone={tone} />
    </Button>
  );

  if (!desktop) {
    return (
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>{trigger}</SheetTrigger>
        <SheetContent title="Traitements" hideTitle>
          <ProcessingPanel />
        </SheetContent>
      </Sheet>
    );
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip label="Traitements">
        <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      </Tooltip>
      <PopoverContent aria-label="Traitements" className="max-h-[min(70vh,560px)] w-[380px]">
        <ProcessingPanel />
      </PopoverContent>
    </Popover>
  );
}
