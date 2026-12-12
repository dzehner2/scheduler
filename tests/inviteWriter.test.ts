import { describe, expect, it } from "vitest";
import { cleanDraft, MAX_DRAFT } from "../src/lib/inviteWriter";

const LINK = "https://ringlandline.com/coffee?days=2026-12-17,2026-12-19";

describe("cleanDraft", () => {
  it("swaps the link token for the real booking link", () => {
    expect(cleanDraft("Coffee soon? Pick a time: [LINK]", LINK)).toBe(`Coffee soon? Pick a time: ${LINK}`);
  });

  it("keeps only one link, drops made-up URLs and stray tokens", () => {
    const out = cleanDraft("Pick here: https://evil.example/phish [LINK] [LINK] {link}", LINK)!;
    expect(out).not.toContain("evil.example");
    expect(out.split(LINK).length - 1).toBe(1);
    expect(out).not.toContain("[LINK]");
  });

  it("appends the link when the draft forgot it", () => {
    expect(cleanDraft("Ring ring, coffee is calling.", LINK)).toBe(`Ring ring, coffee is calling.\n\n${LINK}`);
  });

  it("removes em dashes and emoji", () => {
    const out = cleanDraft("Coffee soon — I'm free Thursday ☕️ [LINK] \u{1F389}", LINK)!;
    expect(out).toBe(`Coffee soon, I'm free Thursday ${LINK}`);
    expect(out).not.toMatch(/[—–\p{Extended_Pictographic}]/u);
  });

  it("rejects empty or overlong drafts", () => {
    expect(cleanDraft("  [LINK] \u{1F600} ", LINK)).toBeNull();
    expect(cleanDraft("", LINK)).toBeNull();
    expect(cleanDraft("a".repeat(MAX_DRAFT + 10), LINK)).toBeNull();
  });

  it("tidies spacing and blank lines", () => {
    expect(cleanDraft("Hey Sam !\n\n\n\nPick a time:   [LINK]", LINK)).toBe(`Hey Sam!\n\nPick a time: ${LINK}`);
  });
});
