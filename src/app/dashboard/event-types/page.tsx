import Link from "next/link";
import UpgradeNote from "@/components/UpgradeNote";
import { canAdd } from "@/lib/planRules";
import { planState } from "@/lib/plans";
import CopyLink from "@/components/CopyLink";
import { config } from "@/lib/config";
import { db } from "@/lib/db";
import { getSettings, listEventTypes, locationLabel } from "@/lib/eventTypes";
import { DateTime } from "luxon";
import { requireUser } from "@/lib/session";
import { isPrimaryOwner, linkPath } from "@/lib/users";
import { listLandingPages } from "@/lib/landing";

export default async function EventTypes({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const { saved } = await searchParams;
  const me = await requireUser();
  const types = await listEventTypes(me.id);
  const canNew = canAdd(await planState(me.id), "links", types.length);
  const { time_zone: tz } = await getSettings(me.id);
  const sqlSeats = await db();
  const seatRows = await sqlSeats<{ event_type_id: number; n: number }[]>`
    select b.event_type_id, count(*)::int as n from bookings b join event_types e on e.id = b.event_type_id
    where e.user_id = ${me.id} and e.kind = 'group' and b.status = 'confirmed' and b.start_at = e.group_start
    group by b.event_type_id`;
  const seatsTaken = new Map(seatRows.map((r) => [r.event_type_id, r.n]));
  const handle = isPrimaryOwner(me) ? null : me.handle;
  const landings = await listLandingPages(me.id);
  const linkTitle = new Map(types.map((t) => [t.id, t.title]));
  const sql = await db();
  const cals = await sql<{ account_id: number; google_id: string; summary: string; email: string }[]>`
    select c.account_id, c.google_id, c.summary, a.email from calendars c join accounts a on a.id = c.account_id
    where a.user_id = ${me.id}`;
  const calName = (accountId: number | null, calendarId: string | null) => {
    if (!accountId || !calendarId) return null;
    const c = cals.find((x) => x.account_id === accountId && x.google_id === calendarId);
    return c ? `${c.summary} (${c.email})` : "a calendar that is no longer connected";
  };
  return (
    <>
      <div className="row spread" style={{ marginBottom: 16 }}>
        <h1>Booking links</h1>
        {canNew && (
          <Link className="btn" href="/dashboard/event-types/new">
            New booking link
          </Link>
        )}
      </div>
      {!canNew && <UpgradeNote feature="links" />}
      {saved && <div className="alert ok">Saved.</div>}
      {types.length === 0 && (
        <div className="card muted">Create your first booking link, for example a 30 minute intro call.</div>
      )}
      {types.map((t) => {
        const url = `${config.appUrl}${linkPath(handle, t.slug)}`;
        return (
          <div className="card row spread" key={t.id}>
            <div>
              <div className="row">
                <h2 style={{ margin: 0 }}>{t.title}</h2>
                {!t.active && <span className="badge">Off</span>}
              </div>
              <div className="muted small">
                {t.duration_min} min, {locationLabel(t)}
                {t.daily_cap ? `, max ${t.daily_cap} per day` : ""}
                {t.theme === "brand" && t.brand_name ? `, ${t.brand_name} branding` : ""}
                {t.kind === "group" && t.group_start
                  ? `, group session ${DateTime.fromJSDate(new Date(t.group_start), { zone: tz }).toFormat("ccc LLL d, h:mm a")}, ${seatsTaken.get(t.id) ?? 0} of ${t.capacity} seats taken`
                  : ""}
                {t.payment_url ? `, payment ${t.payment_label || "link"}` : ""}
                {t.payment_switch_at && t.payment_url_after
                  ? ` then ${t.payment_label_after || "new link"} from ${DateTime.fromJSDate(new Date(t.payment_switch_at), { zone: tz }).toFormat("LLL d")}`
                  : ""}
              </div>
              {(t.extra_calendars ?? []).length > 0 && (
                <div className="muted small">
                  Copies on {(t.extra_calendars ?? []).map((x) => calName(x.account_id, x.calendar_id)).join(", ")}
                </div>
              )}
              {calName(t.booking_account_id, t.booking_calendar_id) && (
                <div className="muted small">Bookings go on {calName(t.booking_account_id, t.booking_calendar_id)}</div>
              )}
              <a className="small" href={linkPath(handle, t.slug)} target="_blank">
                {url}
              </a>
            </div>
            <div className="row">
              {t.active && t.kind !== "group" && (
                <Link className="btn small" href={`/dashboard/event-types/${t.id}/invite`}>
                  Write an invitation
                </Link>
              )}
              <CopyLink url={url} />
              <Link className="btn secondary small" href={`/dashboard/event-types/${t.id}/personalize`}>
                {t.personalized ? "Personal touches" : "Make it personal"}
              </Link>
              <Link className="btn secondary small" href={`/dashboard/event-types/${t.id}`}>
                Edit
              </Link>
            </div>
          </div>
        );
      })}
      <section className="landing-list">
        <div className="row spread" style={{ margin: "32px 0 8px" }}>
          <div>
            <h2 style={{ margin: 0 }}>Landing pages</h2>
            <p className="muted small" style={{ margin: "4px 0 0" }}>
              One address for people with different reasons to talk. A few quick questions send each guest to the right
              booking link.
            </p>
          </div>
          {types.length > 0 && (
            <Link className="btn secondary" href="/dashboard/event-types/landing/new">
              New landing page
            </Link>
          )}
        </div>
        {landings.length === 0 && (
          <div className="card muted small">
            No landing pages yet. Start one and it comes with a personal or professional question you can edit.
          </div>
        )}
        {landings.map((l) => {
          const url = `${config.appUrl}${linkPath(handle, l.slug)}`;
          const ends = [...new Set(l.flow.questions.flatMap((q) => q.options.flatMap((o) => (o.next.type === "link" ? [linkTitle.get(o.next.eventTypeId) ?? "a removed link"] : []))))];
          const late = l.flow.questions.some((q) => q.options.some((o) => o.next.type === "link" && o.next.afterHours.enabled));
          return (
            <div className="card row spread" key={`lp-${l.id}`}>
              <div>
                <div className="row">
                  <h3 style={{ margin: 0 }}>{l.title}</h3>
                  {!l.active && <span className="badge">Off</span>}
                </div>
                <div className="muted small">
                  {l.flow.questions.length} {l.flow.questions.length === 1 ? "question" : "questions"}, leads to {ends.join(", ")}
                  {late ? ", early or late times for people you have cleared" : ""}
                </div>
                <a className="small" href={linkPath(handle, l.slug)} target="_blank">
                  {url}
                </a>
              </div>
              <div className="row">
                <CopyLink url={url} />
                <Link className="btn secondary small" href={`/dashboard/event-types/landing/${l.id}`}>
                  Edit
                </Link>
              </div>
            </div>
          );
        })}
      </section>
    </>
  );
}
