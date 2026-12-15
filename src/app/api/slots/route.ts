import { NextResponse, type NextRequest } from "next/server";
import { CalendarUnavailableError } from "@/lib/accounts";
import { availableSlots } from "@/lib/availability";
import { getEventTypeBySlug } from "@/lib/eventTypes";
import { readPass } from "@/lib/landing";
import { getBooking, moveBlocker, tokenMatches } from "@/lib/booking";
import { recordUsage } from "@/lib/usage";

export const dynamic = "force-dynamic";

const MAX_RANGE = 35 * 24 * 3600_000;

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const t = await getEventTypeBySlug(q.get("u") || null, q.get("type") ?? "");
  if (!t || !t.active) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const start = Date.parse(q.get("start") ?? "");
  const end = Date.parse(q.get("end") ?? "");
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || end - start > MAX_RANGE) {
    return NextResponse.json({ error: "Invalid range" }, { status: 400 });
  }

  await recordUsage(t.user_id, "api");
  if (Math.max(start, Date.now()) >= end) return NextResponse.json({ slots: [] });

  try {
    // Moving a booking: ?move=<booking id>&t=<its manage token>
    let moving = null;
    if (q.get("move")) {
      const b = await getBooking(q.get("move")!);
      if (!b || !tokenMatches(b, q.get("t")) || b.event_type_id !== t.id) return NextResponse.json({ error: "Not found" }, { status: 404 });
      const blocked = moveBlocker(b, t);
      if (blocked) return NextResponse.json({ error: blocked }, { status: 409 });
      moving = b;
    }
    const slots = await availableSlots(t, start, end, moving ? null : await readPass(q.get("lp"), t), moving);
    return NextResponse.json(
      { slots: slots.map((s) => new Date(s).toISOString()) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    console.error("Availability check failed", err);
    const status = err instanceof CalendarUnavailableError ? 503 : 500;
    const error =
      t.theme === "brand"
        ? "Availability is temporarily unavailable. Please try again later."
        : "Can't get through to the calendar right now. Please try again in a bit.";
    return NextResponse.json({ error }, { status });
  }
}
