// Entry dates are plain calendar dates ("2026-11-30") in the writer's local time.

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
export const MONTHS_SHORT = MONTHS.map((m) => m.slice(0, 3));

export function toISODate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Noon local time, so daylight-saving shifts never move the day. */
export function fromISODate(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d, 12);
}

/**
 * Which day a moment counts toward. Before the cutoff hour (default 4 AM),
 * writing still belongs to the previous day.
 */
export function entryDateFor(now: Date, cutoffHour: number): string {
  const d = new Date(now);
  if (d.getHours() < cutoffHour) d.setDate(d.getDate() - 1);
  return toISODate(d);
}

export function addDays(iso: string, n: number): string {
  const d = fromISODate(iso);
  d.setDate(d.getDate() + n);
  return toISODate(d);
}

export function addYears(iso: string, n: number): string {
  const d = fromISODate(iso);
  const month = d.getMonth();
  d.setFullYear(d.getFullYear() + n);
  if (d.getMonth() !== month) d.setDate(0); // Feb 29 → Feb 28
  return toISODate(d);
}

export function formatLong(iso: string): string {
  const d = fromISODate(iso);
  return `${WEEKDAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}

export function formatShort(iso: string): string {
  const d = fromISODate(iso);
  return `${MONTHS_SHORT[d.getMonth()]} ${d.getDate()}`;
}

export function daysInMonth(year: number, monthIndex: number): number {
  return new Date(year, monthIndex + 1, 0).getDate();
}

export type Period = "two" | "month" | "quarter" | "year";

export interface Range {
  start: string;
  end: string;
  label: string;
  key: string;
}

/** Range for a Themes period. offset 0 = current; -1 = previous; and so on. */
export function periodRange(period: Period, today: string, offset: number): Range {
  const t = fromISODate(today);
  if (period === "two") {
    const start = addDays(today, -13);
    return { start, end: today, label: `${formatShort(start)} – ${formatShort(today)}`, key: `two:${today}` };
  }
  if (period === "month") {
    const idx = t.getFullYear() * 12 + t.getMonth() + offset;
    const y = Math.floor(idx / 12);
    const m = ((idx % 12) + 12) % 12;
    const start = toISODate(new Date(y, m, 1, 12));
    const endFull = toISODate(new Date(y, m, daysInMonth(y, m), 12));
    return { start, end: endFull < today ? endFull : today, label: `${MONTHS[m]} ${y}`, key: `month:${start}` };
  }
  if (period === "quarter") {
    const idx = t.getFullYear() * 4 + Math.floor(t.getMonth() / 3) + offset;
    const y = Math.floor(idx / 4);
    const q = ((idx % 4) + 4) % 4;
    const start = toISODate(new Date(y, q * 3, 1, 12));
    const endFull = toISODate(new Date(y, q * 3 + 2, daysInMonth(y, q * 3 + 2), 12));
    return {
      start,
      end: endFull < today ? endFull : today,
      label: `Q${q + 1} ${y} · ${MONTHS_SHORT[q * 3]} – ${MONTHS_SHORT[q * 3 + 2]}`,
      key: `quarter:${start}`,
    };
  }
  const y = t.getFullYear() + offset;
  const start = `${y}-01-01`;
  const endFull = `${y}-12-31`;
  const current = endFull >= today;
  return { start, end: current ? today : endFull, label: current ? `${y} · So far` : String(y), key: `year:${start}` };
}
