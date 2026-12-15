import { describe, expect, it } from "vitest";
import { MAX_MOVES, moveBlocker, rulesForMove, type BookingRow } from "@/lib/booking";
import type { EventType } from "@/lib/eventTypes";
import { moveNotice } from "@/lib/moveNotice";

const now = Date.parse("2026-12-15T12:00:00Z");
const type = {
  id: 1, active: true, kind: "one_on_one", duration_min: 30, buffer_before_min: 0, buffer_after_min: 0, min_notice_min: 0,
  max_days_ahead: 30, slot_interval_min: 30, daily_cap: null, weekly_hours: { 1: [{ start: "09:00", end: "17:00" }] },
} as unknown as EventType;
const booking = (over: Partial<BookingRow> = {}) =>
  ({
    id: "b", status: "confirmed", start_at: new Date(now + 86_400_000), reschedule_count: 0,
    google_event_id: "ev1", account_id: 1, calendar_id: "cal", late_window: null, extra_events: [], ...over,
  }) as BookingRow;

describe("moving a booking", () => {
  it("allows a confirmed, upcoming one-on-one booking", () => {
    expect(moveBlocker(booking(), type, now)).toBeNull();
  });

  it("says why when it can't move", () => {
    expect(moveBlocker(booking({ status: "cancelled" }), type, now)).toMatch(/cancelled/);
    expect(moveBlocker(booking({ start_at: new Date(now - 1) }), type, now)).toMatch(/already started/);
    expect(moveBlocker(booking(), { ...type, active: false }, now)).toMatch(/turned off/);
    expect(moveBlocker(booking(), null, now)).toMatch(/turned off/);
    expect(moveBlocker(booking(), { ...type, kind: "group" }, now)).toMatch(/one set time/);
    expect(moveBlocker(booking({ reschedule_count: MAX_MOVES }), type, now)).toMatch(/moved a few times/);
    expect(moveBlocker(booking({ google_event_id: null }), type, now)).toMatch(/can't be moved/);
  });

  it("keeps early and late hours the guest unlocked", () => {
    expect(rulesForMove(type, booking()).weeklyHours).toEqual({ 1: [{ start: "09:00", end: "17:00" }] });
    expect(rulesForMove(type, booking({ late_window: { start: "07:00", end: "21:00" } })).weeklyHours).toEqual({ 1: [{ start: "07:00", end: "21:00" }] });
  });
});

describe("the host's move email", () => {
  it("says who moved what, from and to, in the host's time zone", () => {
    const n = moveNotice({
      guest: "Alex <b>",
      title: "Virtual coffee",
      from: new Date("2026-12-17T09:00:00Z"),
      to: new Date("2026-12-18T17:30:00Z"),
      zone: "America/Los_Angeles",
      dashboardUrl: "https://ringlandline.com/dashboard",
    });
    expect(n.subject).toBe("Alex <b> moved Virtual coffee to Fri Dec 18, 9:30 AM");
    expect(n.text).toContain("Was: Thursday, December 17 at 1:00 AM");
    expect(n.html).toContain("Alex &lt;b&gt;");
    expect(n.subject + n.text).not.toMatch(/—/);
  });
});
