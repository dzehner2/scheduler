import type { Interval } from "./slots";

/** The few fields of a Google Calendar event that decide whether it blocks time. */
export interface CalendarEventLite {
  status?: string;
  transparency?: string;
  eventType?: string;
  start?: { date?: string; dateTime?: string };
  end?: { date?: string; dateTime?: string };
  attendees?: { self?: boolean; responseStatus?: string }[];
}

/**
 * Turns calendar events into busy time.
 *
 * Skipped, so they never block a booking link:
 * - all-day events (weather, birthdays, holidays, "practice day" reminders)
 * - events marked Free in Google Calendar
 * - cancelled events, and events the owner declined
 * - working-location and birthday entries
 *
 * Every timed event that is left counts as busy, including multi-day timed
 * events, out-of-office and focus time.
 */
export function busyFromEvents(items: CalendarEventLite[]): Interval[] {
  const out: Interval[] = [];
  for (const e of items) {
    if (e.status === "cancelled") continue;
    if (e.transparency === "transparent") continue;
    if (e.eventType === "workingLocation" || e.eventType === "birthday") continue;
    if (!e.start?.dateTime || !e.end?.dateTime) continue; // all-day
    if (e.attendees?.some((a) => a.self && a.responseStatus === "declined")) continue;
    const start = Date.parse(e.start.dateTime);
    const end = Date.parse(e.end.dateTime);
    if (Number.isFinite(start) && Number.isFinite(end) && end > start) out.push({ start, end });
  }
  return out;
}
