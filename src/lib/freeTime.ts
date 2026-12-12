import { DateTime } from "luxon";
import type { Interval } from "./slots";

/**
 * Social hours the Phone Book looks at: weekday evenings and weekend days.
 * Hours are in the viewer's time zone; [start, end) as whole hours.
 */
export const SOCIAL_HOURS = {
  weekday: [17, 21] as const,
  weekend: [10, 21] as const,
};

/** Shortest free stretch worth showing, in minutes. */
export const MIN_FREE_MIN = 60;

/** Merge overlapping or touching busy blocks, sorted by start. */
export function mergeBusy(busy: Interval[]): Interval[] {
  const sorted = busy.filter((b) => b.end > b.start).sort((a, b) => a.start - b.start);
  const out: Interval[] = [];
  for (const b of sorted) {
    const last = out.at(-1);
    if (last && b.start <= last.end) last.end = Math.max(last.end, b.end);
    else out.push({ start: b.start, end: b.end });
  }
  return out;
}

/**
 * Free stretches inside social hours for the next `days` days, starting the day of `from`,
 * after taking out every busy block. Stretches cut short by "now" start at the next half hour.
 */
export function freeWindows(
  busy: Interval[],
  opts: { timeZone: string; from: number; days: number; now?: number; minMinutes?: number },
): Interval[] {
  const now = opts.now ?? opts.from;
  const min = (opts.minMinutes ?? MIN_FREE_MIN) * 60_000;
  const merged = mergeBusy(busy);
  const out: Interval[] = [];
  const first = DateTime.fromMillis(opts.from, { zone: opts.timeZone }).startOf("day");
  for (let d = 0; d < opts.days; d++) {
    const day = first.plus({ days: d });
    const [h0, h1] = day.weekday >= 6 ? SOCIAL_HOURS.weekend : SOCIAL_HOURS.weekday;
    let start = day.set({ hour: h0 }).toMillis();
    const end = day.set({ hour: h1 }).toMillis();
    if (now > start) start = Math.ceil(now / 1_800_000) * 1_800_000;
    if (start >= end) continue;
    let cursor = start;
    for (const b of merged) {
      if (b.end <= cursor || b.start >= end) continue;
      if (b.start - cursor >= min) out.push({ start: cursor, end: Math.min(b.start, end) });
      // Free time after a busy block starts on the next quarter hour (5:15, not 5:10).
      cursor = Math.max(cursor, Math.ceil(b.end / 900_000) * 900_000);
      if (cursor >= end) break;
    }
    if (end - cursor >= min) out.push({ start: cursor, end });
  }
  return out;
}

/** True when the window [start, end) has no overlap with any busy block. */
export function isClear(w: Interval, busy: Interval[]): boolean {
  return !busy.some((b) => b.start < w.end && b.end > w.start);
}

/** "5 PM", "5:30 PM" */
function clock(t: DateTime): string {
  return t.minute === 0 ? t.toFormat("h a") : t.toFormat("h:mm a");
}

/** "Thu Dec 17, 5 to 9 PM" (no dashes in UI text). */
export function windowLabel(w: Interval, timeZone: string): string {
  const s = DateTime.fromMillis(w.start, { zone: timeZone });
  const e = DateTime.fromMillis(w.end, { zone: timeZone });
  const sameHalf = s.toFormat("a") === e.toFormat("a");
  const startText = sameHalf ? clock(s).replace(/ [AP]M$/, "") : clock(s);
  return `${s.toFormat("ccc LLL d")}, ${startText} to ${clock(e)}`;
}
