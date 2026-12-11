import { describe, expect, it } from "vitest";
import { DateTime } from "luxon";
import { buildInvitation, dayLabel, inviteLink, joinDays, parseSuggestedDays, pickDays } from "../src/lib/invite";

const Z = "America/Los_Angeles";
// Friday Dec 11, 2026, 9:00 AM Pacific
const NOW = DateTime.fromISO("2026-12-11T09:00", { zone: Z }).toMillis();
const at = (iso: string) => DateTime.fromISO(iso, { zone: Z }).toMillis();

describe("invitation-first sharing", () => {
  it("names days the way a person would", () => {
    expect(dayLabel("2026-12-11", [at("2026-12-11T14:00")], Z, NOW)).toBe("this afternoon");
    expect(dayLabel("2026-12-11", [at("2026-12-11T19:00")], Z, NOW)).toBe("tonight");
    expect(dayLabel("2026-12-12", [at("2026-12-12T10:00"), at("2026-12-12T15:00")], Z, NOW)).toBe("tomorrow");
    expect(dayLabel("2026-12-17", [at("2026-12-17T09:00"), at("2026-12-17T10:00")], Z, NOW)).toBe("Thursday morning");
    expect(dayLabel("2026-12-22", [at("2026-12-22T09:00"), at("2026-12-22T15:00")], Z, NOW)).toBe("Tuesday, Dec 22");
  });

  it("picks spread-out days, and different ones on request", () => {
    const slots = ["2026-12-14T09:00", "2026-12-15T09:00", "2026-12-16T09:00", "2026-12-17T09:00", "2026-12-18T09:00", "2026-12-21T09:00"].map(at);
    expect(pickDays(slots, Z, NOW, 2).map((d) => d.date)).toEqual(["2026-12-14", "2026-12-16"]);
    expect(pickDays(slots, Z, NOW, 3).map((d) => d.date)).toEqual(["2026-12-14", "2026-12-16", "2026-12-18"]);
    expect(pickDays(slots, Z, NOW, 2, 1).map((d) => d.date)).toEqual(["2026-12-16", "2026-12-18"]);
    // Falls back to back-to-back days when that's all there is
    expect(pickDays([at("2026-12-14T09:00"), at("2026-12-15T09:00")], Z, NOW, 2).map((d) => d.date)).toEqual(["2026-12-14", "2026-12-15"]);
    expect(pickDays([], Z, NOW, 2)).toEqual([]);
    // Never offers today
    expect(pickDays([at("2026-12-11T15:00"), at("2026-12-12T10:00")], Z, NOW, 2).map((d) => d.date)).toEqual(["2026-12-12"]);
  });

  it("joins days and builds a narrowed link", () => {
    expect(joinDays(["Thursday"])).toBe("Thursday");
    expect(joinDays(["Thursday", "Saturday"])).toBe("Thursday or Saturday");
    expect(joinDays(["Thursday", "Friday", "Saturday"])).toBe("Thursday, Friday or Saturday");
    expect(inviteLink("https://ringlandline.com/intro", [{ date: "2026-12-17", label: "" }, { date: "2026-12-19", label: "" }])).toBe(
      "https://ringlandline.com/intro?days=2026-12-17,2026-12-19",
    );
  });

  it("only trusts well-formed suggested days", () => {
    expect(parseSuggestedDays("2026-12-19,2026-12-17,nope,2026-13-40")).toEqual(["2026-12-17", "2026-12-19"]);
    expect(parseSuggestedDays(undefined)).toEqual([]);
  });

  it("writes the invitation in each tone", () => {
    const base = {
      occasion: "beer" as const,
      hostName: "Dan Zehner",
      guestName: "Sam Lee",
      days: [{ date: "2026-12-17", label: "Thursday" }, { date: "2026-12-19", label: "Saturday" }],
      link: "https://ringlandline.com/intro?days=2026-12-17,2026-12-19",
    };
    const friendly = buildInvitation({ ...base, tone: "friendly" });
    expect(friendly).toContain("Hey Sam! We're overdue for a beer. I'm free Thursday or Saturday. Let's make it happen.");
    expect(friendly).toContain(base.link);
    expect(buildInvitation({ ...base, tone: "short" })).toBe(`We're overdue for a beer. Free Thursday or Saturday? ${base.link}`);
    expect(buildInvitation({ ...base, tone: "landline" })).toMatch(/^Ring ring! Sam, it's Dan\./);
    expect(buildInvitation({ ...base, tone: "work" })).toMatch(/^Hi Sam,[\s\S]*Looking forward to it,\nDan$/);
    const gloves = buildInvitation({ ...base, tone: "gloves" });
    expect(gloves).toMatch(/^dear sam,/);
    expect(gloves).toContain("free thursday or saturday");
    const words = gloves.replace(base.link, "");
    expect(words).toBe(words.toLowerCase());
    for (const tone of ["friendly", "landline", "short", "work", "gloves"] as const) {
      const msg = buildInvitation({ ...base, tone, guestName: "" });
      expect(msg).toContain(base.link);
      expect(msg).not.toMatch(/undefined|null/);
    }
  });

  it("never names a show or character in the templates", () => {
    const all = (["friendly", "landline", "short", "work", "gloves"] as const)
      .map((tone) => buildInvitation({ occasion: "coffee", tone, hostName: "Dan", days: [], link: "x" }))
      .join(" ");
    expect(all).not.toMatch(/strong ?bad|homestar|trogdor|cheat/i);
  });
});
