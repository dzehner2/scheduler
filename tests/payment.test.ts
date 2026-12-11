import { describe, expect, it } from "vitest";
import { paymentFor, personalizePaymentUrl } from "../src/lib/eventTypes";

const link = {
  payment_url: "https://buy.stripe.com/launch250",
  payment_label: "$250",
  payment_url_after: "https://buy.stripe.com/regular400",
  payment_label_after: "$400",
  payment_switch_at: new Date("2026-12-11T08:00:00Z"), // Dec 11, midnight Pacific
};

describe("payment links", () => {
  it("uses the launch price before the switch date and the regular price after", () => {
    expect(paymentFor(link, new Date("2026-12-10T23:59:00-08:00"))?.label).toBe("$250");
    expect(paymentFor(link, new Date("2026-12-11T00:00:00-08:00"))?.label).toBe("$400");
  });
  it("keeps the base link when no later link is set", () => {
    expect(paymentFor({ ...link, payment_url_after: "" }, new Date("2027-01-01"))?.url).toBe(link.payment_url);
  });
  it("returns nothing when there is no payment link", () => {
    expect(paymentFor({ ...link, payment_url: "", payment_switch_at: null })).toBeNull();
  });
  it("pre-fills the guest's email and tags the booking on Stripe links only", () => {
    const u = new URL(personalizePaymentUrl(link.payment_url, "pat@x.test", "b-123"));
    expect(u.searchParams.get("prefilled_email")).toBe("pat@x.test");
    expect(u.searchParams.get("client_reference_id")).toBe("b-123");
    expect(personalizePaymentUrl("https://pay.example.com/x", "pat@x.test", "b")).toBe("https://pay.example.com/x");
  });
  it("marks subscription links on auto pay", () => {
    expect(paymentFor(link)?.recurring).toBe(false);
    expect(paymentFor({ ...link, payment_recurring: true })?.recurring).toBe(true);
  });
});
