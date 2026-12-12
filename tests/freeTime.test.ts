import { describe, expect, it } from "vitest";
import { DateTime } from "luxon";
import { freeWindows, isClear, mergeBusy, windowLabel } from "../src/lib/freeTime";

const TZ = "America/Los_Angeles";
// Thursday Dec 17, 2026, 9 AM local
const thu = DateTime.fromISO("2026-12-17T09:00", { zone: TZ });
const at = (iso: string) => DateTime.fromISO(iso, { zone: TZ }).toMillis();
const labels = (ws: { start: number; end: number }[]) => ws.map((w) => windowLabel(w, TZ));

describe("freeWindows", () => {
  it("offers weekday evenings and weekend days when nothing is busy", () => {
    const w = freeWindows([], { timeZone: TZ, from: thu.toMillis(), days: 3 });
    expect(labels(w)).toEqual(["Thu Dec 17, 5 to 9 PM", "Fri Dec 18, 5 to 9 PM", "Sat Dec 19, 10 AM to 9 PM"]);
  });

  it("takes out busy time and drops stretches under an hour", () => {
    const busy = [
      { start: at("2026-12-17T18:00"), end: at("2026-12-17T19:30") },
      { start: at("2026-12-17T20:15"), end: at("2026-12-17T22:00") },
    ];
    const w = freeWindows(busy, { timeZone: TZ, from: thu.toMillis(), days: 1 });
    // 5 to 6 stays; 7:30 to 8:15 is only 45 minutes
    expect(labels(w)).toEqual(["Thu Dec 17, 5 to 6 PM"]);
  });

  it("starts at the next half hour when the evening has already begun", () => {
    const now = at("2026-12-17T17:10");
    const w = freeWindows([], { timeZone: TZ, from: now, now, days: 1 });
    expect(labels(w)).toEqual(["Thu Dec 17, 5:30 to 9 PM"]);
  });

  it("skips a day that is over", () => {
    const now = at("2026-12-17T20:30");
    const w = freeWindows([], { timeZone: TZ, from: now, now, days: 2 });
    expect(labels(w)).toEqual(["Fri Dec 18, 5 to 9 PM"]);
  });

  it("returns nothing for a fully booked evening", () => {
    const busy = [{ start: at("2026-12-17T16:00"), end: at("2026-12-17T23:00") }];
    expect(freeWindows(busy, { timeZone: TZ, from: thu.toMillis(), days: 1 })).toEqual([]);
  });

  it("finds a time everyone is free when busy blocks from several people are combined", () => {
    const me = [{ start: at("2026-12-19T10:00"), end: at("2026-12-19T13:00") }];
    const friend = [{ start: at("2026-12-19T15:00"), end: at("2026-12-19T21:00") }];
    const w = freeWindows([...me, ...friend], { timeZone: TZ, from: at("2026-12-19T08:00"), days: 1 });
    expect(labels(w)).toEqual(["Sat Dec 19, 1 to 3 PM"]);
  });
});

it("starts free time after a busy block on the next quarter hour", () => {
  const busy = [{ start: at("2026-12-17T16:00"), end: at("2026-12-17T17:10") }];
  expect(labels(freeWindows(busy, { timeZone: TZ, from: thu.toMillis(), days: 1 }))).toEqual(["Thu Dec 17, 5:15 to 9 PM"]);
});

describe("helpers", () => {
  it("merges overlapping busy blocks", () => {
    expect(mergeBusy([{ start: 5, end: 8 }, { start: 1, end: 3 }, { start: 2, end: 6 }])).toEqual([{ start: 1, end: 8 }]);
  });
  it("checks whether a window is clear", () => {
    expect(isClear({ start: 10, end: 20 }, [{ start: 20, end: 30 }])).toBe(true);
    expect(isClear({ start: 10, end: 20 }, [{ start: 19, end: 30 }])).toBe(false);
  });
  it("labels windows without dashes", () => {
    const l = windowLabel({ start: at("2026-12-19T10:00"), end: at("2026-12-19T14:30") }, TZ);
    expect(l).toBe("Sat Dec 19, 10 AM to 2:30 PM");
    expect(l).not.toMatch(/[–—-]/);
  });
});
