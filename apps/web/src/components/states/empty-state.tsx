import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "../../lib/cn";

export interface EmptyStateProps {
  /** Icon of the context (Lucide), on the card in front of the two frames. */
  icon: LucideIcon;
  title: string;
  text?: ReactNode;
  /** Buttons that get out of the empty state (Importer, Nouveau dossier). */
  actions?: ReactNode;
  className?: string;
}

/**
 * Verre EmptyState: two tilted photo frames and a card with the context icon,
 * a title that says what is empty and, when there is one, the way out.
 */
export function EmptyState({ icon: Icon, title, text, actions, className }: EmptyStateProps) {
  return (
    <section
      aria-label={title}
      className={cn(
        "mx-auto flex max-w-[420px] flex-col items-center gap-3 px-4 py-8 text-center",
        className,
      )}
    >
      <div aria-hidden="true" className="relative mb-2 h-24 w-[120px]">
        <span className="absolute top-3 left-1 h-[76px] w-16 -rotate-10 rounded-[14px] bg-accent-soft shadow-[0_0_0_3px_var(--surface),var(--shadow-md)]" />
        <span className="absolute top-3 right-1 h-[76px] w-16 rotate-9 rounded-[14px] bg-surface-2 shadow-[0_0_0_3px_var(--surface),var(--shadow-md)]" />
        <span className="absolute top-1 left-7 grid h-[76px] w-16 place-items-center rounded-[14px] bg-surface text-accent-text shadow-[0_0_0_3px_var(--surface),var(--shadow-md)]">
          <Icon className="size-[22px]" />
        </span>
      </div>
      <h2 className="text-lg leading-6 font-bold">{title}</h2>
      {text ? <p className="text-sm leading-[21px] text-muted">{text}</p> : null}
      {actions ? <div className="mt-1 flex flex-wrap justify-center gap-2">{actions}</div> : null}
    </section>
  );
}
