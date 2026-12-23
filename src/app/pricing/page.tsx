import type { Metadata } from "next";
import Link from "next/link";
import Footer from "@/components/Footer";
import Logo from "@/components/Logo";
import { wantPlus } from "@/app/dashboard/actions";
import FoundingBadge from "@/components/FoundingBadge";
import { FREE_LIMITS, foundingOpen, foundingSpotsLeft, PLAN_LABEL, PRICES } from "@/lib/planRules";
import { foundingTaken, planState, plansEnforced } from "@/lib/plans";
import { currentUser } from "@/lib/session";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Plans and prices | Landline" };

export default async function Pricing({ searchParams }: { searchParams: Promise<{ interest?: string }> }) {
  const { interest } = await searchParams;
  const me = await currentUser();
  const state = me ? await planState(me.id) : null;
  const enforced = await plansEnforced();
  const taken = await foundingTaken();
  const left = foundingSpotsLeft(taken);
  const open = foundingOpen(taken);

  return (
    <>
      <main className="container">
        <div className="card stack enter" style={{ marginTop: 40 }}>
          <Logo />
          <h1 style={{ marginTop: 12 }}>Plans and prices</h1>
          <p className="lead">The free plan stays free. Plus is for people who book a lot, or book for work.</p>
          {!enforced && (
            <p className="small muted">Paid plans open in February 2027. Until then, everything is unlocked for everyone.</p>
          )}
          {interest && <div className="alert ok">Thanks. You will hear when Plus opens. Nothing has been charged.</div>}

          <div className="plans">
            <div className="plan">
              <h2>Free</h2>
              <p className="plan-price">$0</p>
              <ul>
                <li>{FREE_LIMITS.calendars} calendar accounts checked</li>
                <li>{FREE_LIMITS.links} booking links</li>
                <li>The Phone Book, with unlimited friends</li>
                <li>Every built-in vibe and personal touch</li>
                <li>{FREE_LIMITS.aiDraftsPerMonth} batches of AI invitation drafts a month</li>
              </ul>
            </div>
            <div className="plan plan-main">
              <h2>Plus</h2>
              <p className="plan-price">
                ${PRICES.plusYearly}
                <span className="small"> a year</span>
              </p>
              <p className="small muted" style={{ marginTop: -8 }}>or ${PRICES.plusMonthly} a month</p>
              <ul>
                <li>Every calendar account you have</li>
                <li>Unlimited booking links</li>
                <li>Dream up new vibes with AI</li>
                <li>AI invitation drafts every day</li>
                <li>Company branding, payment links and group sessions</li>
                <li>No Landline credit on your pages</li>
              </ul>
            </div>
            <div className="plan">
              <h2>{PLAN_LABEL.founding}</h2>
              <p className="plan-price">
                ${PRICES.foundingYearly}
                <span className="small"> a year</span>
              </p>
              <p className="small muted" style={{ marginTop: -8 }}>
                First {PRICES.foundingSpots} people, until {PRICES.foundingEnds}
              </p>
              <p className="plan-spots" data-testid="founding-spots">
                {open
                  ? `${left} of ${PRICES.foundingSpots} spots left`
                  : left === 0
                    ? "All founding spots are taken"
                    : "Founding closed on " + PRICES.foundingEnds}
              </p>
              <ul>
                <li>Everything in Plus</li>
                <li>Your price stays the same for as long as you stay</li>
                <li>
                  A badge on your booking pages: <FoundingBadge />
                </li>
              </ul>
            </div>
          </div>

          {me && state && !state.isOwner && state.plan === "free" && !interest && (
            <form action={wantPlus}>
              <button className="btn">Tell me when Plus opens</button>
            </form>
          )}
          {!me && (
            <div>
              <Link className="btn" href="/signup">
                Start free
              </Link>
            </div>
          )}
          <p className="small muted">
            Cancel anytime and keep Plus until the end of what you paid for. Full refund within 14 days of a first
            payment. Details are in the <Link href="/terms">terms</Link>.
          </p>
        </div>
      </main>
      <Footer />
    </>
  );
}
