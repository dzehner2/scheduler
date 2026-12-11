import { describe, expect, it } from "vitest";
import { isVibe, matchVibe, VIBES, VIBE_IDS } from "../src/lib/vibes";

describe("matchVibe", () => {
  it("maps favorite shows to vibes", () => {
    expect(matchVibe("DarkWing Duck")).toBe("night-patrol");
    expect(matchVibe("Teenage Mutant Ninja Turtles")).toBe("saturday");
    expect(matchVibe("knight rider")).toBe("neon-drive");
    expect(matchVibe("Saved by the Bell!")).toBe("mall");
    expect(matchVibe("The Fresh Prince of Bel-Air")).toBe("block-party");
    expect(matchVibe("Full House")).toBe("sitcom");
    expect(matchVibe("The X-Files")).toBe("case-files");
    expect(matchVibe("Goosebumps")).toBe("creature-feature");
    expect(matchVibe("Miami Vice")).toBe("pastel-vice");
    expect(matchVibe("She-Ra: Princess of Power")).toBe("castle-quest");
    expect(matchVibe("Rugrats")).toBe("slime-time");
    expect(matchVibe("Baywatch")).toBe("beach-day");
    expect(matchVibe("Mister Rogers' Neighborhood")).toBe("neighborhood");
    expect(matchVibe("Bill Nye the Science Guy")).toBe("science-lab");
    expect(matchVibe("Captain N: The Game Master")).toBe("arcade");
    expect(matchVibe("Star Trek: The Next Generation")).toBe("space");
    expect(matchVibe("DuckTales")).toBe("saturday");
    expect(matchVibe("Cheers")).toBe("corner-pub");
    expect(matchVibe("cheers!")).toBe("corner-pub");
    expect(matchVibe("Garfield and Friends")).toBe("lazy-tabby");
  });
  it("returns null when nothing matches", () => {
    expect(matchVibe("Some obscure local show")).toBeNull();
    expect(matchVibe("")).toBeNull();
    expect(matchVibe(" ")).toBeNull();
  });
});

describe("vibe library", () => {
  it("has at least 16 vibes, each with a matching font, pattern and safe colors", async () => {
    const { contrast, safeColors, FONTS, PATTERNS } = await import("../src/lib/vibeKit");
    expect(VIBE_IDS.length).toBeGreaterThanOrEqual(16);
    for (const id of VIBE_IDS) {
      const s = VIBES[id].spec;
      if (!s) continue;
      expect(FONTS[s.font]).toBeTruthy();
      expect(PATTERNS[s.pattern]).toBeTruthy();
      const c = safeColors(s.colors);
      expect(contrast(c.ink, "#ffffff")).toBeGreaterThanOrEqual(7);
      expect(contrast(c.link, "#ffffff")).toBeGreaterThanOrEqual(4.5);
      expect(contrast(c.led, c.ledBg)).toBeGreaterThanOrEqual(4.5);
    }
  });
  it("keeps the active menu tab readable on every vibe's top bar", async () => {
    const { contrast, specStyle } = await import("../src/lib/vibeKit");
    for (const id of VIBE_IDS) {
      const s = VIBES[id].spec;
      if (!s) continue;
      const st = specStyle(s);
      expect(contrast(st["--nav-active"], st["--nav-bg"])).toBeGreaterThanOrEqual(4.5);
      expect(contrast(st["--nav-text"], st["--nav-bg"])).toBeGreaterThanOrEqual(4.5);
    }
  });
  it("keeps menu text and the active tab readable on the six original vibes", async () => {
    const { contrast } = await import("../src/lib/vibeKit");
    const { readFileSync } = await import("node:fs");
    const css = readFileSync("src/app/globals.css", "utf8");
    const root = css.match(/:root \{([\s\S]*?)\n\}/)![1];
    const val = (block: string, name: string) => block.match(new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`, "i"))?.[1];
    const blocks: [string, string][] = [["mall", root]];
    for (const m of css.matchAll(/\.(vibe-[a-z-]+) \{([\s\S]*?)\n\}/g)) if (m[2].includes("--nav-bg")) blocks.push([m[1], m[2]]);
    expect(blocks.length).toBeGreaterThanOrEqual(6);
    for (const [name, block] of blocks) {
      const bg = val(block, "nav-bg")!;
      const text = val(block, "nav-text") ?? val(block, "text")!;
      const active = val(block, "nav-active") ?? (block.includes("--nav-active: var(--purple)") ? val(root, "purple") : undefined);
      expect(active, name).toBeTruthy();
      expect(contrast(text, bg), `${name} menu text`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(active!, bg), `${name} active tab`).toBeGreaterThanOrEqual(4.5);
    }
  });
  it("never names a show, character or catchphrase in guest-facing copy", () => {
    const banned = /darkwing|duck|batman|turtle|knight rider|kitt|bel-air|saved by|trek|dangerous|cowabunga|truth is|it's alive|be my neighbor|be my visitor|cheers|everybody knows|norm|sam malone/i;
    for (const id of VIBE_IDS) {
      const v = VIBES[id];
      expect(`${v.tagline} ${v.pick} ${v.done} ${v.name}`).not.toMatch(banned);
    }
  });
  it("has no em dashes in any copy", () => {
    for (const id of VIBE_IDS) expect(JSON.stringify(VIBES[id])).not.toContain("—");
  });
  it("validates ids", () => {
    expect(isVibe("night-patrol")).toBe(true);
    expect(isVibe("<script>")).toBe(false);
  });
});
