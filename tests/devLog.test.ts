import { describe, expect, it } from "vitest";
import { DEV_LOG, devKwh, devRequests, devTotals, entryKwh } from "../src/lib/devLog";
import { ASSUMPTIONS } from "../src/lib/footprint";
import { eighties, fmtCount } from "../src/lib/eighties";

describe("development energy log", () => {
  it("has one entry per update, in order, with real dates", () => {
    const prs = DEV_LOG.map((e) => e.pr);
    expect(new Set(prs).size).toBe(prs.length);
    expect([...prs].sort((a, b) => a - b)).toEqual(prs);
    for (const e of DEV_LOG) {
      expect(e.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(e.title.length).toBeGreaterThan(3);
      expect(e.title).not.toMatch(/—/); // no em dashes in UI text
    }
  });
  it("estimates bigger changes as more work, with a cap", () => {
    const small = { pr: 1, date: "2026-01-01", title: "x", linesChanged: 10, filesChanged: 1, builds: 1 };
    const big = { ...small, linesChanged: 4000, filesChanged: 40 };
    expect(devRequests(big)).toBeGreaterThan(devRequests(small));
    expect(devRequests({ ...big, linesChanged: 1e6 })).toBe(400);
    expect(entryKwh(big)).toBeGreaterThan(entryKwh(small));
  });
  it("feeds the footprint's building number, which only grows", () => {
    expect(ASSUMPTIONS.buildKwh).toBeCloseTo(devKwh(), 9);
    expect(devKwh(DEV_LOG)).toBeGreaterThan(devKwh(DEV_LOG.slice(0, -1)));
    expect(devTotals().updates).toBe(DEV_LOG.length);
  });
});

describe("1980s comparisons", () => {
  it("turns 1 kWh into era gear", () => {
    const e = Object.fromEntries(eighties(1).map((x) => [x.key, x.count]));
    expect(e.tv).toBeCloseTo(10, 5); // 100 W tube TV
    expect(e.vhs).toBeCloseTo(20, 5); // 50 Wh per two-hour tape
    expect(e.arcade).toBeCloseTo(133.33, 1); // 7.5 Wh per game
    expect(e.aa).toBeCloseTo(166.67, 1); // 6 Wh per pair
  });
  it("rounds in a friendly way", () => {
    expect(fmtCount(0.4)).toBe("less than 1");
    expect(fmtCount(3)).toBe("3");
    expect(fmtCount(3.46)).toBe("3.5");
    expect(fmtCount(1234.4)).toBe("1,234");
  });
});
