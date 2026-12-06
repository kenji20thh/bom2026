export function formatDate(iso: string, opts?: Intl.DateTimeFormatOptions) {
  return new Date(iso).toLocaleDateString(undefined, opts ?? { day: "numeric", month: "short", year: "numeric" });
}

export function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}

/** Seconds -> "m:ss" (e.g. 754 -> "12:34"). */
export function formatSurvival(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Parses "m:ss" (or plain seconds, e.g. "754") into seconds. Returns null if invalid. */
export function parseSurvival(raw: string): number | null {
  const t = raw.trim();
  if (t === "") return null;
  const m = /^(\d{1,3}):([0-5]?\d)$/.exec(t);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  return /^\d+$/.test(t) ? Number(t) : null;
}

export function pad2(n: number) {
  return String(n).padStart(2, "0");
}