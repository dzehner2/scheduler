import { DateTime } from "luxon";
import type { Interval } from "./slots";

/**
 * Tom, the Landline operator: a built-in listing in everyone's Phone Book, so new
 * people can try free times, the group finder and nudges before their friends join.
 * Not a real account; the calendar is a fixed weekly pattern.
 */
export const OPERATOR = {
  key: "tom",
  name: "Tom",
  title: "Your Landline operator",
  number: "Dial 0",
} as const;

/** Tom's regular week: [weekday 1 to 7, start hour, end hour] busy blocks (in your time zone). */
const OPERATOR_WEEK: [number, number, number][] = [
  [2, 18, 20], // Tuesday bowling league
  [4, 17, 18.5], // Thursday switchboard shift runs late
  [6, 12, 15], // Saturday afternoon roller rink
  [7, 10, 12], // Sunday brunch
];

/** Tom's busy blocks from `from` for `days` days. Same every week, so it's easy to follow. */
export function operatorBusy(from: number, days: number, timeZone: string): Interval[] {
  const first = DateTime.fromMillis(from, { zone: timeZone }).startOf("day");
  const out: Interval[] = [];
  for (let d = 0; d <= days; d++) {
    const day = first.plus({ days: d });
    for (const [wd, h0, h1] of OPERATOR_WEEK) {
      if (day.weekday !== wd) continue;
      out.push({
        start: day.plus({ minutes: h0 * 60 }).toMillis(),
        end: day.plus({ minutes: h1 * 60 }).toMillis(),
      });
    }
  }
  return out;
}

/** Weeks since you "last caught up" with Tom, for the practice nudge. */
export const OPERATOR_PRACTICE_WEEKS = 5;
