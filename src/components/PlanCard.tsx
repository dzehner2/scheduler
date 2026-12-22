import Link from "next/link";
import { PLAN_LABEL, limitsFor, type PlanState } from "@/lib/planRules";
import type { PlanUsage } from "@/lib/plans";

function Meter({ label, used, cap }: { label: string; used: number; cap: number | null }) {
  const full = cap !== null && used >= cap;
  return (
    <div className="plan-meter">
      <div className="plan-meter-row">
        <span>{label}</span>
        <span className={full ? "plan-full" : "muted"}>{cap === null ? `${used}, no limit` : `${used} of ${cap}`}</span>
      </div>
      {cap !== null && (
        <div className="plan-bar" aria-hidden="true">
          <div style={{ width: `${Math.min(100, (used / cap) * 100)}%` }} className={full ? "plan-bar-full" : ""} />
        </div>
      )}
    </div>
  );
}

/** "Your plan" with what is used, on the settings page. */
export default function PlanCard({ state, usage }: { state: PlanState; usage: PlanUsage }) {
  const l = limitsFor(state);
  const name = state.isOwner ? "Owner" : PLAN_LABEL[state.plan];
  return (
    <div className="card stack plan-card" data-testid="plan-card">
      <div className="plan-head">
        <h2 style={{ margin: 0 }}>Your plan: {name}</h2>
        <Link href="/pricing" className="small">Plans and prices</Link>
      </div>
      {!state.enforced && !state.isOwner && state.plan === "free" && (
        <p className="small muted" style={{ margin: 0 }}>
          Everything is unlocked for now. Free limits start when paid plans open.
        </p>
      )}
      <Meter label="Calendar accounts" used={usage.calendars} cap={l.calendars} />
      <Meter label="Booking links" used={usage.links} cap={l.links} />
      <Meter label="AI invitation drafts this month" used={usage.draftsThisMonth} cap={l.aiDraftsPerMonth} />
    </div>
  );
}
