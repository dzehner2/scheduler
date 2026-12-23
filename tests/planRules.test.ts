import { describe, expect, it } from "vitest";
import { canAdd, canUse, draftsLeft, FEATURE_NOTE, foundingOpen, foundingSpotsLeft, isPlan, isPlusFeature, limitsFor, newPlusFeatures, PRICES, type PlanState } from "@/lib/planRules";

const free: PlanState = { plan: "free", isOwner: false, enforced: true };
const off: PlanState = { plan: "free", isOwner: false, enforced: false };
const plus: PlanState = { plan: "plus", isOwner: false, enforced: true };
const founding: PlanState = { plan: "founding", isOwner: false, enforced: true };
const owner: PlanState = { plan: "free", isOwner: true, enforced: true };
const none = { branded: false, payment: false, group: false };

describe("plan rules", () => {
  it("uses the approved prices", () => {
    expect(PRICES).toMatchObject({ plusMonthly: 8, plusYearly: 60, foundingYearly: 40, foundingSpots: 100 });
  });

  it("limits Free to 2 calendars, 3 links and 5 draft batches once switched on", () => {
    expect(limitsFor(free)).toEqual({ calendars: 2, links: 3, aiDraftsPerMonth: 5 });
    expect(canAdd(free, "calendars", 1)).toBe(true);
    expect(canAdd(free, "calendars", 2)).toBe(false);
    expect(canAdd(free, "links", 2)).toBe(true);
    expect(canAdd(free, "links", 3)).toBe(false);
    expect(draftsLeft(free, 3)).toBe(2);
    expect(draftsLeft(free, 9)).toBe(0);
  });

  it("limits nobody while limits are off, and never the owner", () => {
    for (const s of [off, owner, plus, founding]) {
      expect(limitsFor(s)).toEqual({ calendars: null, links: null, aiDraftsPerMonth: null });
      expect(canAdd(s, "calendars", 50)).toBe(true);
      expect(canAdd(s, "links", 50)).toBe(true);
      expect(draftsLeft(s, 100)).toBeNull();
      expect(canUse(s, "vibes")).toBe(true);
    }
    expect(canUse(free, "vibes")).toBe(false);
  });

  it("blocks only Plus link features that a Free save newly turns on", () => {
    expect(newPlusFeatures(free, { branded: true, payment: true, group: true }, null)).toEqual(["branding", "payments", "group"]);
    expect(newPlusFeatures(free, { branded: true, payment: false, group: false }, { branded: true, payment: false, group: false })).toEqual([]);
    expect(newPlusFeatures(free, { branded: false, payment: true, group: false }, none)).toEqual(["payments"]);
    expect(newPlusFeatures(plus, { branded: true, payment: true, group: true }, null)).toEqual([]);
    expect(newPlusFeatures(off, { branded: true, payment: true, group: true }, null)).toEqual([]);
  });

  it("checks plan names and features", () => {
    expect(isPlan("plus")).toBe(true);
    expect(isPlan("gold")).toBe(false);
    expect(isPlusFeature("links")).toBe(true);
    expect(isPlusFeature("toString")).toBe(false);
    expect(isPlusFeature(undefined)).toBe(false);
  });

  it("writes upgrade notes without dashes", () => {
    for (const note of Object.values(FEATURE_NOTE)) expect(note).not.toMatch(/\u2014|\u2013/);
  });
});

describe("founding spots", () => {
  it("counts down from 100 and never goes below zero", () => {
    expect(foundingSpotsLeft(0)).toBe(100);
    expect(foundingSpotsLeft(37)).toBe(63);
    expect(foundingSpotsLeft(120)).toBe(0);
  });

  it("closes when the spots run out or after March 19, 2027 Pacific time", () => {
    const before = new Date("2027-01-15T12:00:00Z");
    expect(foundingOpen(10, before)).toBe(true);
    expect(foundingOpen(100, before)).toBe(false);
    expect(foundingOpen(10, new Date("2027-03-20T06:59:00Z"))).toBe(true); // 11:59 pm on March 19 in Oregon
    expect(foundingOpen(10, new Date("2027-03-20T07:00:00Z"))).toBe(false);
  });
});
