/** Numbers of the upload panel, in French: "4,1 Mo/s", "3 min restantes". */

const oneDecimal = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });
const whole = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });

const UNITS = ["o", "Ko", "Mo", "Go", "To"] as const;

/** Decimal units (1 Mo = 1 000 000 octets), as file managers show sizes. */
export function formatBytes(bytes: number): string {
  let value = Math.max(0, bytes);
  let unit = 0;
  while (value >= 1000 && unit < UNITS.length - 1) {
    value /= 1000;
    unit += 1;
  }
  const format = unit === 0 || value >= 100 ? whole : oneDecimal;
  return `${format.format(value)} ${UNITS[unit] ?? "o"}`;
}

export function formatSpeed(bytesPerSecond: number): string {
  return `${formatBytes(bytesPerSecond)}/s`;
}

/** Time left, rounded the way a person says it; empty while unknown. */
export function formatRemaining(seconds: number | null, short = false): string {
  if (seconds === null || !Number.isFinite(seconds)) return "";
  const suffix = short ? "" : " restantes";
  if (seconds < 60) {
    const s = Math.max(5, Math.ceil(seconds / 5) * 5);
    return short ? `${s} s` : `${s} s restantes`;
  }
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 60) return `${minutes} min${suffix}`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return `${hours} h${rest > 0 ? ` ${String(rest).padStart(2, "0")}` : ""}${suffix}`;
}

/** Narrow no-break space, before "%" in French typography. */
const NNBSP = "\u202f";

/** "68 %", floored so that 100 % means done. */
export function formatPercent(fraction: number): string {
  const percent = Math.floor(Math.min(1, Math.max(0, fraction)) * 100);
  return whole.format(percent) + NNBSP + "%";
}
