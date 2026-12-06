import type { LucideIcon } from "lucide-react";
import { RadioGroup } from "radix-ui";
import { useLayoutEffect, useRef, useState } from "react";
import { cn } from "../../lib/cn";

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  icon?: LucideIcon;
}

export interface SegmentedControlProps<T extends string> {
  /** Name of the choice for screen readers (« Trier les photos »). */
  label: string;
  value: T;
  onValueChange: (value: T) => void;
  /** 2 to 5 short options; beyond, use a menu. */
  options: readonly SegmentedOption<T>[];
  className?: string;
}

/**
 * Verre SegmentedControl: one choice among a few, with a thumb that slides to
 * the chosen option (300 ms, cut with `prefers-reduced-motion`). A radio
 * group (shadcn/ui ToggleGroup type="single" restyled, on Radix RadioGroup):
 * Tab reaches the chosen option, the arrow keys choose another.
 */
export function SegmentedControl<T extends string>({
  label,
  value,
  onValueChange,
  options,
  className,
}: SegmentedControlProps<T>) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [thumb, setThumb] = useState<{ left: number; width: number } | null>(null);
  // The first position is set without sliding from the left edge.
  const [placed, setPlaced] = useState(false);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const place = () => {
      const checked = root.querySelector<HTMLElement>('[role="radio"][data-state="checked"]');
      if (checked) setThumb({ left: checked.offsetLeft, width: checked.offsetWidth });
    };
    place();
    // Fonts loading or a new width move the options.
    const observer = new ResizeObserver(place);
    observer.observe(root);
    return () => {
      observer.disconnect();
    };
  }, [value]);

  useLayoutEffect(() => {
    if (!thumb || placed) return;
    const frame = requestAnimationFrame(() => {
      setPlaced(true);
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [thumb, placed]);

  return (
    <RadioGroup.Root
      ref={rootRef}
      aria-label={label}
      value={value}
      orientation="horizontal"
      onValueChange={(next) => {
        const option = options.find((candidate) => candidate.value === next);
        if (option) onValueChange(option.value);
      }}
      className={cn(
        "relative inline-flex max-w-full rounded-lg bg-tint-1 p-1 shadow-[inset_0_0_0_1px_var(--glass-line)]",
        className,
      )}
    >
      {thumb ? (
        <span
          aria-hidden="true"
          className={cn(
            "absolute top-1 bottom-1 left-0 rounded-sm bg-surface shadow-sm",
            placed && "transition-[transform,width] duration-300 ease-verre",
          )}
          style={{ width: thumb.width, transform: `translateX(${thumb.left}px)` }}
        />
      ) : null}
      {options.map(({ value: optionValue, label: optionLabel, icon: Icon }) => (
        <RadioGroup.Item
          key={optionValue}
          value={optionValue}
          className={cn(
            "relative z-1 inline-flex h-[31px] cursor-pointer items-center gap-1.5 rounded-sm px-3 text-[12.5px] leading-none font-semibold whitespace-nowrap text-muted transition-colors duration-200 hover:text-fg data-[state=checked]:text-fg max-md:h-9",
            // Before the thumb is measured, the chosen option shows its own background.
            !thumb && "data-[state=checked]:bg-surface data-[state=checked]:shadow-sm",
          )}
        >
          {Icon ? <Icon aria-hidden="true" className="size-3.5" /> : null}
          {optionLabel}
        </RadioGroup.Item>
      ))}
    </RadioGroup.Root>
  );
}
