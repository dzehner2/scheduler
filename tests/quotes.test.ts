import { describe, expect, it } from "vitest";
import { isVideoId, QUOTES } from "../src/lib/quotes";

describe("quotes", () => {
  it("every quote has a well-formed, unique official clip", () => {
    const ids = QUOTES.map((q) => q.clip.id);
    expect(ids.every(isVideoId)).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);
    for (const q of QUOTES) expect(q.clip.channel.length).toBeGreaterThan(2);
  });
  it("rejects anything that is not a video id", () => {
    expect(isVideoId("abc")).toBe(false);
    expect(isVideoId("javascript:x")).toBe(false);
  });
  it("has no em dashes", () => {
    expect(JSON.stringify(QUOTES)).not.toContain("—");
  });
});
