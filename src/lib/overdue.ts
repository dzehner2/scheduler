import { DateTime } from "luxon";
import type { Interval } from "./slots";

/** Nudge choices in weeks; 0 means never nudge. */
export const CADENCES = [2, 4, 8, 0] as const;
export const DEFAULT_CADENCE = 4;
export const SNOOZE_DAYS = 14;
const WEEK = 7 * 86_400_000;

export const cadenceLabel = (w: number) => (w === 0 ? "Never" : `Every ${w} weeks`);
export const validCadence = (w: number) => (CADENCES as readonly number[]).includes(w);

export interface OverdueInput {
  /** Latest plan in the past: a booking between you, or a "we caught up" tap. */
  lastPlan: Date | null;
  /** When you became friends. */
  connectedAt: Date;
  cadenceWeeks: number;
  snoozeUntil: Date | null;
  /** A plan already on the calendar. */
  upcoming: Date | null;
  now: number;
}

export interface OverdueStatus {
  overdue: boolean;
  /** Whole weeks since the last plan (or since connecting, if none). */
  weeks: number;
  neverMet: boolean;
}

export function overdueStatus(i: OverdueInput): OverdueStatus {
  const basis = (i.lastPlan ?? i.connectedAt).getTime();
  const weeks = Math.max(0, Math.floor((i.now - basis) / WEEK));
  const snoozed = !!i.snoozeUntil && i.snoozeUntil.getTime() > i.now;
  const overdue = i.cadenceWeeks > 0 && !i.upcoming && !snoozed && i.now - basis >= i.cadenceWeeks * WEEK;
  return { overdue, weeks, neverMet: !i.lastPlan };
}

/** The nudge sentence, no dashes. */
export function nudgeText(name: string, s: OverdueStatus): string {
  const w = `${s.weeks} ${s.weeks === 1 ? "week" : "weeks"}`;
  return s.neverMet
    ? `You and ${name} haven't made a plan since you connected ${w} ago.`
    : `You haven't seen ${name} in ${w}.`;
}

/** "Last plan Nov 3" / "No plans yet" */
export function lastPlanLabel(lastPlan: Date | null, timeZone: string): string {
  return lastPlan ? `Last plan ${DateTime.fromJSDate(lastPlan, { zone: timeZone }).toFormat("LLL d")}` : "No plans yet";
}

/** First window that is also clear on your calendar. */
export function firstShared(windows: Interval[], mine: Interval[] | null): Interval | null {
  if (!mine) return null;
  return windows.find((w) => !mine.some((b) => b.start < w.end && b.end > w.start)) ?? null;
}
