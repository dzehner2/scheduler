import { NextResponse, type NextRequest } from "next/server";
import { CalendarUnavailableError } from "@/lib/accounts";
import { BookingError, getBooking, rescheduleBooking, tokenMatches } from "@/lib/booking";
import { getEventType } from "@/lib/eventTypes";
import { currentUser } from "@/lib/session";
import { recordUsage } from "@/lib/usage";
import { notifyHostOfMove } from "@/lib/moveNotice";

// Move a booking to a new time. Anyone with the booking's manage link can do it (guest or host).
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { id?: string; token?: string; start?: string };
  const b = body.id ? await getBooking(String(body.id)) : null;
  if (!b || !tokenMatches(b, body.token)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const t = b.event_type_id ? await getEventType(b.event_type_id) : null;
  const start = Date.parse(String(body.start ?? ""));
  if (!t || !Number.isFinite(start)) return NextResponse.json({ error: "Invalid time" }, { status: 400 });
  await recordUsage(b.user_id, "api");
  const me = await currentUser().catch(() => null);
  try {
    const by = me?.id === b.user_id ? "host" : "guest";
    const moved = await rescheduleBooking(b, t, start, by);
    if (by === "guest") await notifyHostOfMove(moved);
    return NextResponse.json({ ok: true, start: moved.start_at.toISOString() });
  } catch (err) {
    if (err instanceof BookingError) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("Reschedule failed", err);
    const msg =
      err instanceof CalendarUnavailableError
        ? "We could not check the calendar right now. Your meeting is unchanged. Please try again later."
        : "Something went wrong, so your meeting is unchanged. Please try again.";
    return NextResponse.json({ error: msg }, { status: 503 });
  }
}
