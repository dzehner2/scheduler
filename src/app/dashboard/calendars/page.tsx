import SubmitButton from "@/components/SubmitButton";
import PlanCard from "@/components/PlanCard";
import UpgradeNote from "@/components/UpgradeNote";
import { canAdd } from "@/lib/planRules";
import { planState, planUsage } from "@/lib/plans";
import { db } from "@/lib/db";
import { config } from "@/lib/config";
import { getSettings } from "@/lib/eventTypes";
import { requireUser } from "@/lib/session";
import { isPrimaryOwner } from "@/lib/users";
import { resolveVibe, userVibes } from "@/lib/vibeResolve";
import { designerEnabled, MAX_IDEA, MAX_NEW_PER_DAY } from "@/lib/vibeDesigner";
import VibePicker from "@/components/VibePicker";
import ConfirmButton from "@/components/ConfirmButton";
import { deleteMyAccount, disconnectAccount, dreamUpVibe, refreshCalendars, saveHandle, saveSettings, toggleCalendar } from "../actions";

interface Row {
  account_id: number;
  email: string;
  status: string;
  last_error: string | null;
  google_id: string | null;
  summary: string | null;
  color: string | null;
  access_role: string | null;
  check_conflicts: boolean | null;
}

export default async function Calendars({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; saved?: string; connected?: string; welcome?: string; newvibe?: string; vibeerror?: string; limit?: string }>;
}) {
  const { error, saved, connected, welcome, newvibe, vibeerror, limit } = await searchParams;
  const me = await requireUser();
  const atRoot = isPrimaryOwner(me);
  const sql = await db();
  const settings = await getSettings(me.id);
  const [plan, usage] = await Promise.all([planState(me.id), planUsage(me.id, settings.time_zone)]);
  const canConnect = canAdd(plan, "calendars", usage.calendars);
  const rows = await sql<Row[]>`
    select a.id as account_id, a.email, a.status, a.last_error, c.google_id, c.summary, c.color, c.access_role, c.check_conflicts
    from accounts a left join calendars c on c.account_id = a.id
    where a.user_id = ${me.id}
    order by a.created_at, a.email, (c.google_id = a.email) desc, c.summary`;

  const accounts = new Map<number, { email: string; status: string; last_error: string | null; cals: Row[] }>();
  for (const r of rows) {
    const a = accounts.get(r.account_id) ?? { email: r.email, status: r.status, last_error: r.last_error, cals: [] };
    if (r.google_id) a.cals.push(r);
    accounts.set(r.account_id, a);
  }
  const writable = rows.filter((r) => r.google_id && (r.access_role === "owner" || r.access_role === "writer"));
  const zones = Intl.supportedValuesOf("timeZone");

  const mine = await userVibes(me.id);
  const currentVibe = (await resolveVibe(settings.vibe)).key;
  const fresh = newvibe ? mine.find((v) => v.key === newvibe) ?? null : null;

  return (
    <>
      <h1>Calendars and settings</h1>
      {welcome && (
        <div className="alert ok">
          Welcome to Landline! Three quick steps: check which calendars count as busy, add your name and time zone
          below, then create your first booking link under Booking links.
        </div>
      )}
      <p className="muted">
        Every checked calendar, on every connected account, is treated as busy. Times are only offered when all of
        them are free.
      </p>
      {error && <div className="alert error">{error}</div>}
      {limit !== "vibes" && <UpgradeNote feature={limit} />}
      {saved && <div className="alert ok">Settings saved.</div>}
      {connected && <div className="alert ok">Connected {connected}.</div>}

      {[...accounts].map(([id, a]) => (
        <div className="card" key={id}>
          <div className="row spread" style={{ marginBottom: 12 }}>
            <div className="row">
              <h2 style={{ margin: 0 }}>{a.email}</h2>
              {a.status === "ok" ? <span className="badge ok">Connected</span> : <span className="badge error">Reconnect needed</span>}
            </div>
            <div className="row">
              {a.status !== "ok" && (
                <a className="btn small" href={`/api/auth/google?mode=connect&hint=${encodeURIComponent(a.email)}`}>
                  Reconnect
                </a>
              )}
              <form action={refreshCalendars}>
                <input type="hidden" name="accountId" value={id} />
                <SubmitButton className="btn secondary small" pending="Refreshing...">Refresh list</SubmitButton>
              </form>
              <form action={disconnectAccount}>
                <input type="hidden" name="accountId" value={id} />
                <ConfirmButton message={`Disconnect ${a.email}? Its calendars will no longer be checked.`}>Disconnect</ConfirmButton>
              </form>
            </div>
          </div>
          {a.last_error && a.status !== "ok" && <div className="alert error small">{a.last_error}</div>}
          <table>
            <tbody>
              {a.cals.map((c) => (
                <tr key={c.google_id}>
                  <td style={{ width: 24 }}>
                    <span className="swatch" style={{ background: c.color ?? "#999" }} />
                  </td>
                  <td>
                    {c.summary}
                    {c.access_role === "freeBusyReader" || c.access_role === "reader" ? (
                      <span className="small muted"> (shared with you)</span>
                    ) : null}
                  </td>
                  <td style={{ textAlign: "right" }}>
                    <form action={toggleCalendar} className="row" style={{ justifyContent: "flex-end" }}>
                      <input type="hidden" name="accountId" value={id} />
                      <input type="hidden" name="googleId" value={c.google_id!} />
                      <input type="hidden" name="checked" value={c.check_conflicts ? "0" : "1"} />
                      <span className={c.check_conflicts ? "badge ok" : "badge"}>
                        {c.check_conflicts ? "Checked for conflicts" : "Ignored"}
                      </span>
                      <SubmitButton className="btn secondary small" pending="Saving...">{c.check_conflicts ? "Ignore" : "Check"}</SubmitButton>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}

      <div className="card">
        <h2>Connect another Google account</h2>
        <p className="muted">
          Add each Google account whose calendars should block your availability, for example a work account and a
          personal account. You will be asked to choose the account at Google.
        </p>
        {canConnect ? (
          <a className="btn" href="/api/auth/google?mode=connect">
            Connect a Google account
          </a>
        ) : (
          <UpgradeNote feature="calendars" />
        )}
      </div>

      <PlanCard state={plan} usage={usage} />

      {!atRoot && (
        <form className="card stack" action={saveHandle}>
          <h2>Your Landline address</h2>
          <p className="muted small">
            Your booking links start with this. Changing it breaks links you have already shared.
          </p>
          <div className="row" style={{ flexWrap: "nowrap" }}>
            <span className="muted small" style={{ whiteSpace: "nowrap" }}>{config.appUrl.replace(/^https?:\/\//, "")}/</span>
            <input name="handle" type="text" defaultValue={me.handle ?? ""} pattern="[a-z0-9][a-z0-9\-]{1,30}" required aria-label="Your address" />
            <SubmitButton className="btn secondary small" pending="Saving...">Save</SubmitButton>
          </div>
        </form>
      )}

      <div className="card stack" id="vibe">
        <h2>Your vibe</h2>
        <p className="muted small">
          {settings.favorite_show ? (
            <>
              Favorite show: {settings.favorite_show}. <a href="/dashboard/welcome">Change</a>
            </>
          ) : (
            <a href="/dashboard/welcome">Tell us your favorite &apos;80s or &apos;90s show</a>
          )}
          {" "}Applies to your Landline-style links and this dashboard. Company-branded links keep their branding.
        </p>
        {vibeerror && <div className="alert error">{vibeerror}</div>}
        {limit === "vibes" && <UpgradeNote feature="vibes" />}
        {fresh && <div className="alert ok">New vibe: <strong>{fresh.name}</strong>. It&apos;s previewing now. Save to keep it, or pick another.</div>}
        <VibePicker key={newvibe ?? "vibes"} current={currentVibe} customs={mine} initial={fresh?.key} />
        {designerEnabled() && (
          <form action={dreamUpVibe} className="dream-vibe stack">
            <label htmlFor="idea">Dream up a new vibe</label>
            <div className="row">
              <input id="idea" name="idea" type="text" maxLength={MAX_IDEA} required placeholder="A show, a decade, a mood, anything. For example: rainy night diner" autoComplete="off" />
              <SubmitButton className="btn secondary" pending="Designing...">Design it</SubmitButton>
            </div>
            <div className="hint">Claude designs an original look from your idea. Ask for the same idea again for a fresh take. Up to {MAX_NEW_PER_DAY} a day.</div>
          </form>
        )}
      </div>

      <form className="card stack" action={saveSettings}>
        <h2>Settings</h2>
        <div className="grid2">
          <div>
            <label htmlFor="display_name">Your name on the booking page</label>
            <input id="display_name" name="display_name" type="text" defaultValue={settings.display_name} />
          </div>
          <div>
            <label htmlFor="time_zone">Your time zone</label>
            <select id="time_zone" name="time_zone" defaultValue={settings.time_zone}>
              {zones.map((z) => (
                <option key={z}>{z}</option>
              ))}
            </select>
            <div className="hint">Your working hours are read in this time zone. Guests see times in their own.</div>
          </div>
        </div>
        <div>
          <label htmlFor="booking_calendar">Put new bookings on</label>
          <select
            id="booking_calendar"
            name="booking_calendar"
            defaultValue={`${settings.booking_account_id}|${settings.booking_calendar_id}`}
          >
            {writable.map((c) => (
              <option key={`${c.account_id}|${c.google_id}`} value={`${c.account_id}|${c.google_id}`}>
                {c.summary} ({c.email})
              </option>
            ))}
          </select>
          <div className="hint">
            The invite to your guest comes from this calendar. It is always checked for conflicts.
          </div>
        </div>
        <div>
          <SubmitButton pending="Saving...">Save settings</SubmitButton>
        </div>
      </form>
      {me.role === "user" && (
        <form className="card stack" action={deleteMyAccount}>
          <h2>Delete my Landline account</h2>
          <p className="muted small">
            Removes your connected Google accounts, booking links and booking records from Landline. Events already on
            your Google Calendar stay there.
          </p>
          <div>
            <ConfirmButton message="Delete your Landline account? This cannot be undone.">Delete my account</ConfirmButton>
          </div>
        </form>
      )}
    </>
  );
}
