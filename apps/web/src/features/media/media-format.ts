/** Duration of a video as its tile shows it: 0:42, 12:05, 1:02:09. */
export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

/** Duration said in words, for screen readers: « 1 min 5 s ». */
export function spokenDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const parts = [
    h > 0 ? `${h} h` : null,
    m > 0 ? `${m} min` : null,
    s > 0 || total === 0 ? `${s} s` : null,
  ];
  return parts.filter((part) => part !== null).join(" ");
}
