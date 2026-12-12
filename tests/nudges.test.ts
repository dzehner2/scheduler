import { describe, expect, it } from "vitest";
import { DateTime } from "luxon";
import { firstShared, lastPlanLabel, nudgeText, overdueStatus } from "../src/lib/overdue";
import { OPERATOR, operatorBusy } from "../src/lib/operator";
import { renderWeeklyNote } from "../src/lib/weeklyNoteRender";

const DAY = 86_400_000;
const now = Date.parse("2026-12-17T20:00:00Z");
const daysAgo = (n: number) => new Date(now - n * DAY);
const base = { lastPlan: null, connectedAt: daysAgo(3), cadenceWeeks: 4, snoozeUntil: null, upcoming: null, now };

describe("overdue nudges", () => {
  it("is not overdue before the gap is up", () => {
    expect(overdueStatus({ ...base, lastPlan: daysAgo(20) }).overdue).toBe(false);
  });
  it("is overdue once the gap since the last plan is up", () => {
    const s = overdueStatus({ ...base, lastPlan: daysAgo(36) });
    expect(s).toEqual({ overdue: true, weeks: 5, neverMet: false });
    expect(nudgeText("Sam", s)).toBe("You haven't seen Sam in 5 weeks.");
  });
  it("counts from the day you connected when there's never been a plan", () => {
    const s = overdueStatus({ ...base, connectedAt: daysAgo(30) });
    expect(s.overdue).toBe(true);
    expect(nudgeText("Sam", s)).toBe("You and Sam haven't made a plan since you connected 4 weeks ago.");
  });
  it("stays quiet with a plan coming up, a snooze, or nudges turned off", () => {
    const old = { ...base, lastPlan: daysAgo(60) };
    expect(overdueStatus({ ...old, upcoming: daysAgo(-2) }).overdue).toBe(false);
    expect(overdueStatus({ ...old, snoozeUntil: daysAgo(-5) }).overdue).toBe(false);
    expect(overdueStatus({ ...old, snoozeUntil: daysAgo(1) }).overdue).toBe(true);
    expect(overdueStatus({ ...old, cadenceWeeks: 0 }).overdue).toBe(false);
  });
  it("labels the last plan", () => {
    expect(lastPlanLabel(null, "UTC")).toBe("No plans yet");
    expect(lastPlanLabel(new Date("2026-11-03T12:00:00Z"), "UTC")).toBe("Last plan Nov 3");
  });
  it("finds the first window you're free for too", () => {
    const windows = [{ start: 0, end: 10 }, { start: 20, end: 30 }];
    expect(firstShared(windows, [{ start: 5, end: 8 }])).toEqual({ start: 20, end: 30 });
    expect(firstShared(windows, null)).toBeNull();
  });
});

describe("Tom the operator", () => {
  it("is called Tom and is busy on the same evenings every week", () => {
    expect(OPERATOR.name).toBe("Tom");
    const tz = "America/Los_Angeles";
    const mon = DateTime.fromISO("2026-12-14T08:00", { zone: tz }).toMillis();
    const busy = operatorBusy(mon, 7, tz).map((b) => DateTime.fromMillis(b.start, { zone: tz }).toFormat("ccc HH:mm"));
    expect(busy).toEqual(["Tue 18:00", "Thu 17:00", "Sat 12:00", "Sun 10:00"]);
    expect(operatorBusy(mon + 7 * DAY, 7, tz)).toHaveLength(4);
  });
});

describe("weekly note", () => {
  const data = {
    greetingName: "Dan <script>",
    phonebookUrl: "https://ringlandline.com/dashboard/phonebook",
    unsubscribeUrl: "https://ringlandline.com/phonebook/unsubscribe?t=abc",
    timeZone: "America/Los_Angeles",
    nudges: [{ name: "Sam", text: "You haven't seen Sam in 5 weeks.", shared: "Thu Dec 17, 5 to 9 PM", link: "https://ringlandline.com/sam/intro" }],
    friends: [{ name: "Lee", windows: [{ label: "Fri Dec 18, 5 to 9 PM", both: true }], more: 2, link: null }],
    unlisted: ["Pat"],
  };
  it("leads with who's overdue and includes times and the off switch", () => {
    const n = renderWeeklyNote(data);
    expect(n.subject).toBe("Who's free this week, and Sam is overdue");
    expect(n.text).toContain("You're both free Thu Dec 17, 5 to 9 PM.");
    expect(n.text).toContain("Fri Dec 18, 5 to 9 PM (you're free too)");
    expect(n.text).toContain("Unlisted this week: Pat.");
    expect(n.text).toContain("Turn off this weekly note: https://ringlandline.com/phonebook/unsubscribe?t=abc");
  });
  it("escapes names in the HTML and uses no dashes", () => {
    const n = renderWeeklyNote(data);
    expect(n.html).not.toContain("<script>");
    expect(n.html).toContain("Dan &lt;script&gt;");
    expect(`${n.subject}${n.text}`).not.toMatch(/[–—]/);
  });
  it("counts shared times in the subject when nobody is overdue", () => {
    expect(renderWeeklyNote({ ...data, nudges: [] }).subject).toBe("Who's free this week: 1 time works for you too");
  });
});
