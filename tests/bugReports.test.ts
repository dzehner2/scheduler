import { describe, expect, it } from "vitest";
import { bugText, cleanPage, sniffImage } from "../src/lib/bugReports";

describe("bug reports", () => {
  it("recognizes real image files by their bytes", () => {
    expect(sniffImage(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("image/png");
    expect(sniffImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffImage(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]))).toBe("image/webp");
    expect(sniffImage(new TextEncoder().encode("<svg onload=alert(1)>"))).toBeNull();
  });
  it("keeps only same-site page paths", () => {
    expect(cleanPage("/dashboard/calendars?x=1")).toBe("/dashboard/calendars?x=1");
    expect(cleanPage("//evil.test/x")).toBe("");
    expect(cleanPage("https://evil.test")).toBe("");
  });
  it("needs a short description and caps long ones", () => {
    expect(bugText("  hi ")).toEqual({ error: expect.any(String) });
    expect(bugText("The Save button does nothing")).toBe("The Save button does nothing");
    expect(bugText("x".repeat(4001))).toEqual({ error: expect.any(String) });
  });
});
