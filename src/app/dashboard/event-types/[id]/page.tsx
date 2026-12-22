import Link from "next/link";
import UpgradeNote from "@/components/UpgradeNote";
import { canAdd } from "@/lib/planRules";
import { planState, planUsage } from "@/lib/plans";
import SubmitButton from "@/components/SubmitButton";
import { DateTime } from "luxon";
import { notFound } from "next/navigation";
import BrandFields from "@/components/BrandFields";
import ConfirmButton from "@/components/ConfirmButton";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { isPrimaryOwner } from "@/lib/users";
import { getEventType, getSettings, type EventType } from "@/lib/eventTypes";
import { deleteEventType, saveEventType } from "../../actions";

function enabledTouches(t: EventType): string[] {
  return [
    t.personal_mood && "mood check-in",
    t.personal_common && "common ground",
    t.personal_note.trim() && "welcome note",
    t.personal_goal && "meeting goal",
    t.personal_walk && "walk-and-talk",
    t.personal_quote && "movie moment",
  ].filter(Boolean) as string[];
}
const onCount = (t: EventType) => enabledTouches(t).length;
const onNames = (t: EventType) => enabledTouches(t).join(", ");

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

const DEFAULTS: Omit<EventType, "id" | "user_id"> = {
  slug: "",
  title: "",
  description: "",
  duration_min: 30,
  buffer_before_min: 0,
  buffer_after_min: 10,
  min_notice_min: 60,
  max_days_ahead: 30,
  slot_interval_min: 30,
  daily_cap: null,
  weekly_hours: Object.fromEntries([1, 2, 3, 4, 5].map((d) => [d, [{ start: "09:00", end: "17:00" }]])),
  location_type: "meet",
  location_detail: "",
  active: true,
  theme: "playdate",
  brand_name: "",
  brand_primary: "",
  brand_dark: "",
  brand_bg: "",
  brand_logo_url: "",
  booking_account_id: null,
  booking_calendar_id: null,
  extra_calendars: [],
  ask_feeling: false,
  personal_mood: false,
  personal_common: false,
  common_prompt: "",
  common_host_answer: "",
  personal_note: "",
  personal_goal: false,
  personal_walk: false,
  personal_quote: "",
  personalized: false,
  prep_label: "",
  prep_url: "",
  prep_note: "",
  payment_url: "",
  payment_label: "",
  payment_url_after: "",
  payment_label_after: "",
  payment_switch_at: null,
  payment_recurring: false,
  kind: "one_on_one",
  group_start: null,
  capacity: null,
};

export default async function EditEventType({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; limit?: string }>;
}) {
  const { id } = await params;
  const { error, limit } = await searchParams;
  const me = await requireUser();
  const existing = id === "new" ? null : await getEventType(Number(id), me.id);
  if (id !== "new" && !existing) notFound();
  const t = existing ?? { ...DEFAULTS, id: 0, user_id: me.id };
  const plan = await planState(me.id);
  if (!existing && !canAdd(plan, "links", (await planUsage(me.id)).links)) {
    return (
      <>
        <h1>New booking link</h1>
        <UpgradeNote feature="links" />
        <p>
          <Link href="/dashboard/event-types">Back to your booking links</Link>
        </p>
      </>
    );
  }
  const sql = await db();
  const settings = await getSettings(me.id);
  const groupLocal = t.group_start ? DateTime.fromJSDate(new Date(t.group_start), { zone: settings.time_zone }).toFormat("yyyy-LL-dd'T'HH:mm") : "";
  const switchLocal = t.payment_switch_at ? DateTime.fromJSDate(new Date(t.payment_switch_at), { zone: settings.time_zone }).toISODate()! : "";
  const writable = await sql<{ account_id: number; google_id: string; summary: string; email: string }[]>`
    select c.account_id, c.google_id, c.summary, a.email from calendars c join accounts a on a.id = c.account_id
    where c.access_role in ('owner', 'writer') and a.user_id = ${me.id} order by a.created_at, (c.google_id = a.email) desc, c.summary`;
  const def = writable.find((c) => c.account_id === settings.booking_account_id && c.google_id === settings.booking_calendar_id);
  const current = t.booking_account_id && t.booking_calendar_id ? `${t.booking_account_id}|${t.booking_calendar_id}` : "";
  const currentMissing = current && !writable.some((c) => `${c.account_id}|${c.google_id}` === current);

  return (
    <>
      <h1>{existing ? "Edit booking link" : "New booking link"}</h1>
      {error && <div className="alert error">{error}</div>}
      <UpgradeNote feature={limit} />
      <form action={saveEventType} className="stack link-form">
        {existing && <input type="hidden" name="id" value={existing.id} />}
        <div className="card stack">
          <div className="grid2">
            <div>
              <label htmlFor="title">Name</label>
              <input id="title" name="title" type="text" required defaultValue={t.title} placeholder="Intro call" />
            </div>
            <div>
              <label htmlFor="slug">Link address</label>
              <input id="slug" name="slug" type="text" required defaultValue={t.slug} placeholder="intro" pattern="[a-z0-9][a-z0-9\-]{1,48}" />
              <div className="hint">Lowercase letters, numbers and dashes. Your link becomes {isPrimaryOwner(me) ? "" : `${me.handle}/`}intro</div>
            </div>
          </div>
          <div>
            <label htmlFor="description">Description for guests</label>
            <textarea id="description" name="description" defaultValue={t.description} />
          </div>
          <div className="grid2">
            <div>
              <label htmlFor="duration_min">Length (minutes)</label>
              <input id="duration_min" name="duration_min" type="number" min={5} max={480} defaultValue={t.duration_min} />
            </div>
            <div>
              <label htmlFor="location_type">Where</label>
              <select id="location_type" name="location_type" defaultValue={t.location_type}>
                <option value="meet">Google Meet (link added automatically)</option>
                <option value="phone">Phone call (guest gives their number)</option>
                <option value="in_person">In person</option>
                <option value="custom">Other (describe below)</option>
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="location_detail">Address or details</label>
            <input id="location_detail" name="location_detail" type="text" defaultValue={t.location_detail} />
            <div className="hint">Used for In person and Other.</div>
          </div>
          <div>
            <label htmlFor="booking_calendar">Put bookings on</label>
            <select id="booking_calendar" name="booking_calendar" defaultValue={currentMissing ? "" : current}>
              <option value="">Default: {def ? `${def.summary} (${def.email})` : "set in Calendars and settings"}</option>
              {writable.map((c) => (
                <option key={`${c.account_id}|${c.google_id}`} value={`${c.account_id}|${c.google_id}`}>
                  {c.summary} ({c.email})
                </option>
              ))}
            </select>
            <div className="hint">
              The guest&apos;s invite comes from this calendar&apos;s Google account. It is always checked for conflicts.
            </div>
            <fieldset className="extras">
              <legend>Also add bookings to</legend>
              <div className="hint" style={{ marginTop: 0, marginBottom: 6 }}>
                Each booking also shows up on these calendars as a copy. Your guest only gets one invite, from the
                calendar above.
              </div>
              {writable.map((c) => {
                const key = `${c.account_id}|${c.google_id}`;
                const on = (t.extra_calendars ?? []).some((x) => `${x.account_id}|${x.calendar_id}` === key);
                return (
                  <label key={key} className="row" style={{ fontWeight: 400, margin: "4px 0", gap: 8 }}>
                    <input type="checkbox" name="extra_calendar" value={key} defaultChecked={on} />
                    {c.summary} ({c.email})
                  </label>
                );
              })}
            </fieldset>
            {currentMissing && (
              <div className="alert error small" style={{ marginTop: 8 }}>
                The calendar this link used is no longer connected, so bookings are going on the default. Pick one and save.
              </div>
            )}
          </div>
          <label className="row" style={{ fontWeight: 400 }}>
            <input type="checkbox" name="active" defaultChecked={t.active} /> Link is on (guests can book)
          </label>
        </div>

        {existing && (
          <div className="card stack personal-cta">
            <div className="row spread">
              <div>
                <h2 style={{ marginBottom: 4 }}>Personal touches</h2>
                <p className="small muted" style={{ margin: 0 }}>
                  {onCount(existing) > 0
                    ? `${onCount(existing)} on: ${onNames(existing)}.`
                    : "None yet. Add a mood check-in, common ground, a welcome note and more."}
                </p>
              </div>
              <a className="btn" href={`/dashboard/event-types/${existing.id}/personalize`}>
                {onCount(existing) > 0 ? "Edit personal touches" : "Make it personal"}
              </a>
            </div>
          </div>
        )}

        <div className="card stack">
          <h2>Session type</h2>
          <div>
            <label htmlFor="kind">Type</label>
            <select id="kind" name="kind" defaultValue={t.kind ?? "one_on_one"}>
              <option value="one_on_one">One-on-one (guests pick from your weekly hours)</option>
              <option value="group">Group session (one date and time, limited seats)</option>
            </select>
          </div>
          <div className="group-fields grid2">
            <div>
              <label htmlFor="group_start">Date and time ({settings.time_zone})</label>
              <input id="group_start" name="group_start" type="datetime-local" defaultValue={groupLocal} />
            </div>
            <div>
              <label htmlFor="capacity">Seats</label>
              <input id="capacity" name="capacity" type="number" min={1} max={100} defaultValue={t.capacity ?? 6} />
              <div className="hint">Booking closes when every seat is taken. Each guest gets their own invite.</div>
            </div>
          </div>
        </div>

        <div className="card stack">
          <h2>Payment (optional)</h2>
          <p className="small muted" style={{ margin: 0 }}>
            Paste a Stripe payment link. After booking, guests see a Pay button and the link is in their calendar
            invite. Their email is pre-filled and the payment is tagged with the booking.
          </p>
          <div className="grid2">
            <div>
              <label htmlFor="payment_url">Payment link</label>
              <input id="payment_url" name="payment_url" type="text" defaultValue={t.payment_url} placeholder="https://buy.stripe.com/..." />
            </div>
            <div>
              <label htmlFor="payment_label">Price shown</label>
              <input id="payment_label" name="payment_label" type="text" maxLength={20} defaultValue={t.payment_label} placeholder="$250" />
            </div>
            <label className="row" style={{ fontWeight: 400, gridColumn: "1 / -1" }}>
              <input type="checkbox" name="payment_recurring" defaultChecked={t.payment_recurring} /> This is a
              subscription on auto pay (guests get a set-it-and-forget-it moment when they check out)
            </label>
            <div>
              <label htmlFor="payment_switch_at">Price changes on (optional)</label>
              <input id="payment_switch_at" name="payment_switch_at" type="date" defaultValue={switchLocal} />
              <div className="hint">From the start of this day in {settings.time_zone}, the link below is used instead.</div>
            </div>
            <div />
            <div>
              <label htmlFor="payment_url_after">Payment link from then on</label>
              <input id="payment_url_after" name="payment_url_after" type="text" defaultValue={t.payment_url_after} placeholder="https://buy.stripe.com/..." />
            </div>
            <div>
              <label htmlFor="payment_label_after">Price shown from then on</label>
              <input id="payment_label_after" name="payment_label_after" type="text" maxLength={20} defaultValue={t.payment_label_after} placeholder="$400" />
            </div>
          </div>
        </div>

        <div className="card stack">
          <h2>Before we meet (optional)</h2>
          <p className="small muted" style={{ margin: 0 }}>
            A link to share with guests ahead of time, like a place to buy coffee beans to brew before a virtual
            coffee. It shows on the booking page, after they book, and in the calendar invite.
          </p>
          <div className="grid2">
            <div>
              <label htmlFor="prep_label">Button text</label>
              <input id="prep_label" name="prep_label" type="text" maxLength={60} defaultValue={t.prep_label} placeholder="Pick up some beans" />
            </div>
            <div>
              <label htmlFor="prep_url">Link</label>
              <input id="prep_url" name="prep_url" type="text" defaultValue={t.prep_url} placeholder="https://..." />
            </div>
            <div style={{ gridColumn: "1 / -1" }}>
              <label htmlFor="prep_note">A short note (optional)</label>
              <input id="prep_note" name="prep_note" type="text" maxLength={200} defaultValue={t.prep_note} placeholder="Grab a bag from my favorite roaster so we can sip the same thing." />
            </div>
          </div>
        </div>

        <div className="card stack weekly">
          <h2>When you are available</h2>
          <p className="muted small">
            Hours in your time zone. Anything on a checked calendar inside these hours still blocks the time.
          </p>
          {DAYS.map((name, i) => {
            const d = (i + 1) as 1;
            const w = t.weekly_hours[d]?.[0];
            return (
              <div className="row" key={d}>
                <label className="row" style={{ width: 140, margin: 0, fontWeight: 400 }}>
                  <input type="checkbox" name={`day_${d}_on`} defaultChecked={!!w} /> {name}
                </label>
                <input type="time" name={`day_${d}_start`} defaultValue={w?.start ?? "09:00"} style={{ width: 130 }} aria-label={`${name} start`} />
                <span className="muted">to</span>
                <input type="time" name={`day_${d}_end`} defaultValue={w?.end ?? "17:00"} style={{ width: 130 }} aria-label={`${name} end`} />
              </div>
            );
          })}
        </div>

        <div className="card stack">
          <h2>Limits</h2>
          <div className="grid2">
            <div>
              <label htmlFor="buffer_before_min">Buffer before (minutes)</label>
              <input id="buffer_before_min" name="buffer_before_min" type="number" min={0} max={240} defaultValue={t.buffer_before_min} />
            </div>
            <div>
              <label htmlFor="buffer_after_min">Buffer after (minutes)</label>
              <input id="buffer_after_min" name="buffer_after_min" type="number" min={0} max={240} defaultValue={t.buffer_after_min} />
            </div>
            <div>
              <label htmlFor="min_notice_hours">Minimum notice (hours)</label>
              <input id="min_notice_hours" name="min_notice_hours" type="number" min={0} max={720} step="0.5" defaultValue={t.min_notice_min / 60} />
            </div>
            <div>
              <label htmlFor="max_days_ahead">How far ahead guests can book (days)</label>
              <input id="max_days_ahead" name="max_days_ahead" type="number" min={1} max={365} defaultValue={t.max_days_ahead} />
            </div>
            <div>
              <label htmlFor="slot_interval_min">Offer start times every (minutes)</label>
              <input id="slot_interval_min" name="slot_interval_min" type="number" min={5} max={240} defaultValue={t.slot_interval_min} />
            </div>
            <div>
              <label htmlFor="daily_cap">Max bookings per day</label>
              <input id="daily_cap" name="daily_cap" type="number" min={1} max={50} defaultValue={t.daily_cap ?? ""} placeholder="No limit" />
            </div>
          </div>
        </div>

        <BrandFields
          initial={{
            theme: t.theme,
            name: t.brand_name,
            primary: t.brand_primary,
            dark: t.brand_dark,
            bg: t.brand_bg,
            logoUrl: t.brand_logo_url,
          }}
        />

        <div className="row spread">
          <SubmitButton pending="Saving...">Save</SubmitButton>
        </div>
      </form>
      {existing && (
        <form action={deleteEventType} style={{ marginTop: 24 }}>
          <input type="hidden" name="id" value={existing.id} />
          <ConfirmButton message="Delete this booking link? Existing bookings stay on your calendar.">Delete booking link</ConfirmButton>
        </form>
      )}
    </>
  );
}
