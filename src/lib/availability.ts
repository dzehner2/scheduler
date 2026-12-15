import { busyTime } from "./accounts";
import { db } from "./db";
import { getSettings, type EventType } from "./eventTypes";
import { rulesWithPass, type LandingContext } from "./landing";
import { generateSlots } from "./slots";
import { bookingEventIds, rulesForMove, type BookingRow } from "./booking";

/**
 * Open start times (epoch ms) for a booking link between `start` and `end`,
 * checked against every calendar that counts. Throws CalendarUnavailableError
 * when any calendar can't be read (fail closed).
 */
export async function availableSlots(
  t: EventType,
  start: number,
  end: number,
  ctx: LandingContext | null = null,
  /** A booking being moved: its own time doesn't count as busy, and its current start is left out. */
  moving: BookingRow | null = null,
): Promise<number[]> {
  const settings = await getSettings(t.user_id);
  const now = Date.now();
  const from = Math.max(start, now);
  if (from >= end) return [];
  const busy = await busyTime(t.user_id, from - 24 * 3600_000, end + 24 * 3600_000, moving ? { bookingId: moving.id, eventIds: bookingEventIds(moving) } : undefined);
  const sql = await db();
  const same = await sql<{ start_at: Date }[]>`
    select start_at from bookings where status = 'confirmed' and event_type_id = ${t.id} and id::text <> ${moving?.id ?? ""}
      and start_at >= ${new Date(from - 24 * 3600_000)} and start_at < ${new Date(end + 24 * 3600_000)}`;
  const slots = generateSlots({
    rules: moving ? rulesForMove(t, moving) : rulesWithPass(t, ctx),
    timeZone: settings.time_zone,
    rangeStart: from,
    rangeEnd: end,
    now,
    busy,
    sameTypeBookingStarts: same.map((s) => s.start_at.getTime()),
  });
  return moving ? slots.filter((s) => s !== moving.start_at.getTime()) : slots;
}
