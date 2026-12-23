import SubmitButton from "@/components/SubmitButton";
import { DateTime } from "luxon";
import ConfirmButton from "@/components/ConfirmButton";
import { db } from "@/lib/db";
import { getSettings } from "@/lib/eventTypes";
import { requireAdmin } from "@/lib/session";
import { signupLimit } from "@/lib/users";
import { sourceLabel } from "@/lib/signupSource";
import { PLAN_LABEL, PLANS, PRICES } from "@/lib/planRules";
import { foundingTaken, plansEnforced } from "@/lib/plans";
import { removeUser, savePlanSettings, saveSignupLimit, saveUserPlan } from "../actions";

interface Row {
  id: number;
  email: string;
  handle: string | null;
  role: string;
  created_at: Date;
  signup_source: string | null;
  plan: string;
  plus_interest_at: Date | null;
  links: number;
  bookings: number;
}

export default async function Users({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string }> }) {
  const { error, saved } = await searchParams;
  const me = await requireAdmin();
  const sql = await db();
  const { time_zone } = await getSettings(me.id);
  const limit = await signupLimit();
  const enforced = await plansEnforced();
  const founders = await foundingTaken();
  const rows = await sql<Row[]>`
    select u.id, u.email, u.handle, u.role, u.created_at, u.signup_source, u.plan, u.plus_interest_at,
      (select count(*)::int from event_types e where e.user_id = u.id) as links,
      (select count(*)::int from bookings b where b.user_id = u.id and b.status = 'confirmed') as bookings
    from users u order by (u.role = 'admin') desc, u.created_at`;
  const regular = rows.filter((r) => r.role === "user").length;
  const fromGuests = rows.filter((r) => r.role === "user" && r.signup_source === "guest").length;
  const wantPlus = rows.filter((r) => r.role === "user" && r.plus_interest_at).length;

  return (
    <>
      <h1>Users</h1>
      <p className="muted small">
        {regular} of {limit} sign-up spots used. You only see each person&apos;s email and counts here, never their
        calendars or bookings.
      </p>
      <p className="small" data-testid="guest-hosts">
        <strong>{fromGuests}</strong> of {regular} {regular === 1 ? "person" : "people"} signed up after booking a time
        with someone (the Make your own Landline button on the booking confirmation).
      </p>
      {error && <div className="alert error">{error}</div>}
      {saved && <div className="alert ok">Saved.</div>}

      <div className="card" style={{ padding: 0, overflowX: "auto" }} tabIndex={0} role="region" aria-label="Users">
        <table>
          <thead>
            <tr>
              <th>Person</th>
              <th>Address</th>
              <th>Links</th>
              <th>Upcoming and past bookings</th>
              <th>Joined</th>
              <th>Came from</th>
              <th>Plan</th>
              <th><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>
                  {r.email}
                  {r.role === "admin" && (
                    <>
                      {" "}
                      <span className="badge ok">Owner</span>
                    </>
                  )}
                </td>
                <td className="small">{r.handle ? `/${r.handle}` : "site root"}</td>
                <td>{r.links}</td>
                <td>{r.bookings}</td>
                <td className="small" style={{ whiteSpace: "nowrap" }}>
                  {DateTime.fromJSDate(r.created_at, { zone: time_zone }).toFormat("LLL d, yyyy")}
                </td>
                <td className="small">{sourceLabel(r.signup_source) ?? ""}</td>
                <td className="small">
                  {r.role === "admin" ? (
                    "Owner"
                  ) : (
                    <form action={saveUserPlan} className="row" style={{ gap: 6, flexWrap: "nowrap" }}>
                      <input type="hidden" name="id" value={r.id} />
                      <select name="plan" defaultValue={r.plan} aria-label={`Plan for ${r.email}`}>
                        {PLANS.map((p) => (
                          <option key={p} value={p}>
                            {PLAN_LABEL[p]}
                          </option>
                        ))}
                      </select>
                      <SubmitButton className="btn secondary small">Set</SubmitButton>
                    </form>
                  )}
                  {r.plus_interest_at && <div className="muted">Wants Plus</div>}
                </td>
                <td style={{ textAlign: "right" }}>
                  {r.role === "user" && (
                    <form action={removeUser}>
                      <input type="hidden" name="id" value={r.id} />
                      <ConfirmButton message={`Remove ${r.email}? Their links stop working and their Landline data is deleted. Events already on their Google Calendar stay.`}>
                        Remove
                      </ConfirmButton>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <form className="card stack" action={savePlanSettings}>
        <h2>Plan limits</h2>
        <p className="muted small">
          Off until paid plans open. When on, people on Free get 2 calendar accounts, 3 booking links and 5 batches of
          AI drafts a month, and Plus features are locked. Links that already use a Plus feature keep working. You are
          never limited. Founding members: {founders} of {PRICES.foundingSpots}, open until {PRICES.foundingEnds}. {wantPlus} {wantPlus === 1 ? "person has" : "people have"} asked to hear when Plus opens.
        </p>
        <label className="row" style={{ gap: 8 }}>
          <input type="checkbox" name="enforced" defaultChecked={enforced} /> Turn on Free plan limits
        </label>
        <div>
          <SubmitButton className="btn secondary small" pending="Saving...">Save</SubmitButton>
        </div>
      </form>

      <form className="card stack" action={saveSignupLimit}>
        <h2>Open sign-up spots</h2>
        <p className="muted small">
          How many people can sign up without the waitlist. You and other owners do not count. Google allows up to 100
          people on an unverified app.
        </p>
        <div className="row" style={{ flexWrap: "nowrap" }}>
          <input name="signup_limit" type="number" min={0} max={100} defaultValue={limit} style={{ width: 120 }} aria-label="Open spots" />
          <SubmitButton className="btn secondary small" pending="Saving...">Save</SubmitButton>
        </div>
      </form>
    </>
  );
}
