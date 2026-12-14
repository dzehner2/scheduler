import { busyTime } from "./accounts";
import { db } from "./db";
import { getSettings, type EventType } from "./eventTypes";
import { rulesWithPass, type LandingContext } from "./landing";
import { generateSlots } from "./slots";

/**
 * Open start times (epoch ms) for a booking link between `start` and `end`,
 * checked against every calendar that counts. Throws CalendarUnavailableError
 * when any calendar can't be read (fail closed).
 */
export async function availableSlots(t: EventType, start: number, end: number, ctx: LandingContext | null = null): Promise<number[]> {
  const settings = await getSettings(t.user_id);
  const now = Date.now();
  const from = Math.max(start, now);
  if (from >= end) return [];
  const busy = await busyTime(t.user_id, from - 24 * 3600_000, end + 24 * 3600_000);
  const sql = await db();
  const same = await sql<{ start_at: Date }[]>`
    select start_at from bookings where status = 'confirmed' and event_type_id = ${t.id}
      and start_at >= ${new Date(from - 24 * 3600_000)} and start_at < ${new Date(end + 24 * 3600_000)}`;
  return generateSlots({
    rules: rulesWithPass(t, ctx),
    timeZone: settings.time_zone,
    rangeStart: from,
    rangeEnd: end,
    now,
    busy,
    sameTypeBookingStarts: same.map((s) => s.start_at.getTime()),
  });
}
