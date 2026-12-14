import { describe, expect, it } from "vitest";
import {
  differentClock,
  FlowError,
  hoursLabel,
  NO_AFTER_HOURS,
  OWNER_COMPANIES,
  personalProfessionalTemplate,
  publicFlow,
  reachable,
  validateFlow,
  walk,
  widenHours,
  type Flow,
} from "@/lib/landingFlow";
import { generateSlots } from "@/lib/slots";

const tmpl = () => personalProfessionalTemplate(7, OWNER_COMPANIES);

describe("landing page flows", () => {
  it("the starter template is valid and asks personal or professional first", () => {
    const f = validateFlow(tmpl(), [7]);
    expect(f.questions[0].text).toMatch(/personally or professionally/);
    expect(f.questions[1].options.map((o) => o.label)).toEqual([...OWNER_COMPANIES, "Something else"]);
    expect(f.askTimeZone).toBe(true);
    const personal = f.questions[0].options[0].next;
    expect(personal.type === "link" && personal.afterHours.enabled).toBe(true);
  });

  it("rejects booking links the owner does not have", () => {
    expect(() => validateFlow(tmpl(), [8])).toThrow(FlowError);
  });

  it("rejects loops", () => {
    const f = tmpl();
    f.questions[1].options[0].next = { type: "question", id: "q1" };
    expect(() => validateFlow(f, [7])).toThrow(/point at each other/);
  });

  it("rejects empty text, missing targets and bad hours", () => {
    const a = tmpl();
    a.questions[0].text = " ";
    expect(() => validateFlow(a, [7])).toThrow(/needs some words/);
    const b = tmpl();
    b.questions[0].options[1].next = { type: "question", id: "nope" };
    expect(() => validateFlow(b, [7])).toThrow(/Choose where/);
    const c = tmpl();
    c.questions[0].options[0].next = { type: "link", eventTypeId: 7, afterHours: { ...NO_AFTER_HOURS, enabled: true, start: "21:00", end: "07:00" } };
    expect(() => validateFlow(c, [7])).toThrow(/after the earliest/);
  });

  it("drops a passcode when early and late times are off, and never shows it publicly", () => {
    const f = tmpl();
    f.questions[0].options[0].next = { type: "link", eventTypeId: 7, afterHours: { ...NO_AFTER_HOURS, enabled: true, passcode: "beans" } };
    f.questions[1].options[0].next = { type: "link", eventTypeId: 7, afterHours: { ...NO_AFTER_HOURS, enabled: false, passcode: "x" } };
    const v = validateFlow(f, [7]);
    const off = v.questions[1].options[0].next;
    expect(off.type === "link" && off.afterHours.passcode).toBe("");
    const pub = JSON.stringify(publicFlow(v));
    expect(pub).not.toContain("beans");
    expect(pub).toContain('"hasPasscode":true');
  });

  it("walks answers to a booking link and records them", () => {
    const f = validateFlow(tmpl(), [7]);
    const r = walk(f, ["work", "c1"]);
    expect(r?.answers).toEqual([
      { q: "Are we connecting personally or professionally?", a: "Professionally" },
      { q: "Which company would you like to talk about?", a: "Bear Cavalry Paints" },
    ]);
    expect(r?.end.afterHours.enabled).toBe(false);
    expect(walk(f, ["personal"])?.end.afterHours.enabled).toBe(true);
    expect(walk(f, ["work"])).toBeNull();
    expect(walk(f, ["bogus"])).toBeNull();
  });

  it("knows which questions are reachable", () => {
    const f: Flow = { ...tmpl(), questions: [...tmpl().questions, { id: "q3", text: "Spare", options: [{ id: "a", label: "A", next: { type: "link", eventTypeId: 7, afterHours: NO_AFTER_HOURS } }] }] };
    expect([...reachable(f)].sort()).toEqual(["q1", "q2"]);
  });
});

describe("early and late hours", () => {
  it("stretches open days only", () => {
    const w = widenHours({ 1: [{ start: "09:00", end: "17:00" }], 3: [{ start: "06:30", end: "12:00" }] }, { start: "07:00", end: "21:00" });
    expect(w).toEqual({ 1: [{ start: "07:00", end: "21:00" }], 3: [{ start: "06:30", end: "21:00" }] });
  });

  it("adds evening slots that regular hours do not have", () => {
    const base = {
      durationMin: 30, bufferBeforeMin: 0, bufferAfterMin: 0, minNoticeMin: 0, maxDaysAhead: 30, slotIntervalMin: 60, dailyCap: null,
      weeklyHours: { 2: [{ start: "09:00", end: "17:00" }] },
    };
    const tz = "America/Los_Angeles";
    const day = Date.parse("2026-12-15T08:00:00Z"); // Tue 00:00 Pacific
    const q = { timeZone: tz, rangeStart: day, rangeEnd: day + 24 * 3600_000, now: day - 1, busy: [], sameTypeBookingStarts: [] };
    const plain = generateSlots({ ...q, rules: base });
    const late = generateSlots({ ...q, rules: { ...base, weeklyHours: widenHours(base.weeklyHours, { start: "07:00", end: "21:00" }) } });
    expect(plain.length).toBe(8);
    expect(late.length).toBe(14);
    expect(new Date(late[late.length - 1]).toISOString()).toBe("2026-12-16T04:00:00.000Z"); // 8 PM Pacific
  });

  it("compares clocks, not zone names", () => {
    const at = new Date("2026-12-15T12:00:00Z");
    expect(differentClock("US/Pacific", "America/Los_Angeles", at)).toBe(false);
    expect(differentClock("Europe/London", "America/Los_Angeles", at)).toBe(true);
    expect(differentClock("Not/AZone", "America/Los_Angeles", at)).toBe(false);
  });

  it("labels hours plainly", () => {
    expect(hoursLabel({ start: "07:00", end: "21:30" })).toBe("7 AM to 9:30 PM");
    expect(hoursLabel({ start: "00:00", end: "12:00" })).toBe("12 AM to 12 PM");
  });
});
