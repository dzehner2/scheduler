import { describe, expect, it } from "vitest";
import { busyFromEvents } from "../src/lib/busyEvents";

const timed = (start: string, end: string, extra = {}) => ({
  start: { dateTime: start },
  end: { dateTime: end },
  ...extra,
});

describe("busyFromEvents", () => {
  it("counts a normal timed event as busy", () => {
    expect(busyFromEvents([timed("2026-12-10T11:00:00-08:00", "2026-12-10T12:00:00-08:00")])).toEqual([
      { start: Date.parse("2026-12-10T19:00:00Z"), end: Date.parse("2026-12-10T20:00:00Z") },
    ]);
  });

  it("ignores all-day events, like a daily weather entry", () => {
    expect(
      busyFromEvents([{ summary: "PM Light Rain", start: { date: "2026-12-10" }, end: { date: "2026-12-11" } } as never]),
    ).toEqual([]);
  });

  it("ignores events marked Free, cancelled, or declined", () => {
    const s = "2026-12-10T13:00:00-08:00";
    const e = "2026-12-10T14:00:00-08:00";
    expect(
      busyFromEvents([
        timed(s, e, { transparency: "transparent" }),
        timed(s, e, { status: "cancelled" }),
        timed(s, e, { attendees: [{ self: true, responseStatus: "declined" }] }),
        timed(s, e, { eventType: "workingLocation" }),
      ]),
    ).toEqual([]);
  });

  it("still counts out-of-office, focus time, accepted invites and multi-day timed events", () => {
    const got = busyFromEvents([
      timed("2026-12-10T09:00:00-08:00", "2026-12-10T10:00:00-08:00", { eventType: "outOfOffice" }),
      timed("2026-12-10T10:00:00-08:00", "2026-12-10T11:00:00-08:00", { eventType: "focusTime" }),
      timed("2026-12-10T15:00:00-08:00", "2026-12-10T16:00:00-08:00", {
        attendees: [{ self: true, responseStatus: "accepted" }, { responseStatus: "declined" }],
      }),
      timed("2026-12-20T08:00:00-08:00", "2026-12-23T18:00:00-08:00"),
    ]);
    expect(got).toHaveLength(4);
  });
});
