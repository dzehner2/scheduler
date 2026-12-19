import { describe, expect, it } from "vitest";
import { GUEST_SIGNUP_HREF, cleanSource, sourceLabel } from "@/lib/signupSource";

describe("signup source", () => {
  it("accepts only known tags", () => {
    expect(cleanSource("guest")).toBe("guest");
    expect(cleanSource(" GUEST ")).toBe("guest");
    expect(cleanSource("partner")).toBeNull();
    expect(cleanSource("constructor")).toBeNull();
    expect(cleanSource("__proto__")).toBeNull();
    expect(cleanSource("")).toBeNull();
    expect(cleanSource(null)).toBeNull();
    expect(cleanSource(undefined)).toBeNull();
  });
  it("labels sources for the admin table", () => {
    expect(sourceLabel("guest")).toBe("Booked with someone first");
    expect(sourceLabel(null)).toBeNull();
    expect(sourceLabel("x")).toBeNull();
  });
  it("tags the confirmation button link", () => {
    expect(GUEST_SIGNUP_HREF).toBe("/signup?ref=guest");
  });
});
