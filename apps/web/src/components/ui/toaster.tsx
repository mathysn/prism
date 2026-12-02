import { CircleAlert, Check, X } from "lucide-react";
import { Toaster as Sonner, toast } from "sonner";
import { cn } from "../../lib/cn";

/** How long a toast stays without an action (Verre Toast: 4 s). */
export const TOAST_DURATION_MS = 4000;

/**
 * Where toasts appear (shadcn/ui Sonner): bottom left on desktop, above the
 * TabBar on mobile, 3 at most on screen.
 */
export function Toaster() {
  return (
    <Sonner
      position="bottom-left"
      visibleToasts={3}
      duration={TOAST_DURATION_MS}
      gap={8}
      offset={{ bottom: 24, left: 24 }}
      mobileOffset={{
        bottom: "calc(84px + env(safe-area-inset-bottom, 0px))",
        left: 16,
        right: 16,
      }}
      containerAriaLabel="Notifications"
    />
  );
}

interface ToastCardProps {
  tone: "success" | "error";
  title: string;
  description?: string;
  onClose: () => void;
}

/**
 * Verre Toast: dark glass, icon, text over two lines for an error, close
 * button. The denser `glass-dark-hover` keeps 4.5:1 for the second line over
 * a light, empty page (`glass-dark` is meant for photos).
 */
function ToastCard({ tone, title, description, onClose }: ToastCardProps) {
  const Icon = tone === "error" ? CircleAlert : Check;
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className="flex w-full items-center gap-3 rounded-lg bg-glass-dark-hover py-2.5 pr-2.5 pl-3.5 text-[13.5px] text-on-glass-dark shadow-[inset_0_0_0_1px_var(--glass-dark-line),var(--shadow-lg)] backdrop-blur-lg backdrop-saturate-160 md:w-[min(420px,calc(100vw-48px))]"
    >
      <Icon
        aria-hidden="true"
        className={cn(
          "size-4 flex-none",
          tone === "error" ? "text-danger-on-dark" : "text-accent-on-dark",
        )}
      />
      <div className="min-w-0 flex-1">
        <p className="font-medium break-words">{title}</p>
        {description ? (
          <p className="text-xs break-words text-on-glass-dark/70">{description}</p>
        ) : null}
      </div>
      <button
        type="button"
        aria-label="Fermer"
        onClick={onClose}
        className="grid size-8 flex-none cursor-pointer place-items-center rounded-sm text-on-glass-dark hover:bg-white/12"
      >
        <X aria-hidden="true" className="size-4" />
      </button>
    </div>
  );
}

/** Shows a toast: what happened, and for an error why, on two lines. */
export function showToast(
  tone: ToastCardProps["tone"],
  title: string,
  description?: string,
): string | number {
  return toast.custom(
    (id) => (
      <ToastCard
        tone={tone}
        title={title}
        description={description}
        onClose={() => {
          toast.dismiss(id);
        }}
      />
    ),
    { duration: TOAST_DURATION_MS },
  );
}
