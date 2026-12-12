import { CalendarUnavailableError } from "./accounts";
import { availableSlots } from "./availability";
import { config } from "./config";
import type { EventType } from "./eventTypes";
import { inviteLink, pickDays, type InviteDay } from "./invite";
import { isPrimaryOwner, linkPath } from "./users";

/** The open days an invitation offers, the link narrowed to them, and any note for the host. */
export async function inviteContext(
  me: { email: string; handle: string | null },
  t: EventType,
  timeZone: string,
  count: number,
  skip: number,
): Promise<{ days: InviteDay[]; link: string; problem: string | null }> {
  const base = `${config.appUrl}${linkPath(isPrimaryOwner(me) ? null : me.handle, t.slug)}`;
  let days: InviteDay[] = [];
  let problem: string | null = null;
  if (t.kind === "group") {
    problem = "Group sessions have one fixed time, so the invitation just shares the link.";
  } else {
    try {
      const now = Date.now();
      const slots = await availableSlots(t, now, now + 21 * 24 * 3600_000);
      days = pickDays(slots, timeZone, now, count, skip);
      if (!days.length) problem = skip ? "No more open days in the next three weeks. Try the first days again." : "No open times in the next three weeks, so the invitation just shares the link.";
    } catch (err) {
      problem =
        err instanceof CalendarUnavailableError
          ? "Can't read one of your calendars right now, so no days were picked. Reconnect it on the Calendars page."
          : "Couldn't check your calendars just now, so no days were picked.";
    }
  }
  return { days, link: inviteLink(base, days), problem };
}
