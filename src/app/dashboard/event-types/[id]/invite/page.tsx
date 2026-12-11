import Link from "next/link";
import { notFound } from "next/navigation";
import InviteDraft from "@/components/InviteDraft";
import { CalendarUnavailableError } from "@/lib/accounts";
import { availableSlots } from "@/lib/availability";
import { config } from "@/lib/config";
import { getEventType, getSettings } from "@/lib/eventTypes";
import {
  OCCASIONS,
  TONES,
  buildInvitation,
  inviteLink,
  isOccasion,
  isTone,
  pickDays,
  type InviteDay,
} from "@/lib/invite";
import { requireUser } from "@/lib/session";
import { isPrimaryOwner, linkPath } from "@/lib/users";

type SP = { occasion?: string; tone?: string; to?: string; count?: string; skip?: string };

export default async function Invite({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SP> }) {
  const { id } = await params;
  const sp = await searchParams;
  const me = await requireUser();
  const t = await getEventType(Number(id), me.id);
  if (!t) notFound();
  const settings = await getSettings(me.id);

  const occasion = isOccasion(sp.occasion) ? sp.occasion : "coffee";
  const tone = isTone(sp.tone) ? sp.tone : "friendly";
  const to = (sp.to ?? "").slice(0, 60);
  const count = sp.count === "3" ? 3 : 2;
  const skip = Math.min(10, Math.max(0, Number(sp.skip) || 0));
  const base = `${config.appUrl}${linkPath(isPrimaryOwner(me) ? null : me.handle, t.slug)}`;

  let days: InviteDay[] = [];
  let problem: string | null = null;
  if (t.kind === "group") {
    problem = "Group sessions have one fixed time, so the invitation just shares the link.";
  } else {
    try {
      const now = Date.now();
      const slots = await availableSlots(t, now, now + 21 * 24 * 3600_000);
      days = pickDays(slots, settings.time_zone, now, count, skip);
      if (!days.length) problem = skip ? "No more open days in the next three weeks. Try the first days again." : "No open times in the next three weeks, so the invitation just shares the link.";
    } catch (err) {
      problem =
        err instanceof CalendarUnavailableError
          ? "Can't read one of your calendars right now, so no days were picked. Reconnect it on the Calendars page."
          : "Couldn't check your calendars just now, so no days were picked.";
    }
  }
  const message = buildInvitation({ occasion, tone, hostName: settings.display_name, guestName: to, days, link: inviteLink(base, days) });
  const keep = (extra: Partial<SP>) =>
    `?${new URLSearchParams({ occasion, tone, to, count: String(count), skip: String(skip), ...extra }).toString()}`;

  return (
    <>
      <p className="small"><Link className="tap-link" href="/dashboard/event-types">Back to booking links</Link></p>
      <h1>Write an invitation</h1>
      <p className="muted">
        For <strong>{t.title}</strong>. Landline checks your calendars, picks a few open days and writes it the way you&apos;d
        text a friend. The link opens straight to those days.
      </p>
      <div className="invite-grid">
        <form className="card stack" method="get">
          <div>
            <label htmlFor="to">Who&apos;s it for? (optional)</label>
            <input id="to" name="to" type="text" maxLength={60} defaultValue={to} placeholder="First name, for example Sam" autoComplete="off" />
          </div>
          <div>
            <label htmlFor="occasion">What&apos;s the plan?</label>
            <select id="occasion" name="occasion" defaultValue={occasion}>
              {OCCASIONS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
            </select>
          </div>
          <fieldset className="tone-pick">
            <legend>How should it sound?</legend>
            {TONES.map((x) => (
              <label key={x.id} className="tone-option">
                <input type="radio" name="tone" value={x.id} defaultChecked={x.id === tone} />
                <span><strong>{x.label}</strong><span className="small muted"> {x.hint}</span></span>
              </label>
            ))}
          </fieldset>
          <div>
            <label htmlFor="count">How many days to offer?</label>
            <select id="count" name="count" defaultValue={String(count)}>
              <option value="2">2 days</option>
              <option value="3">3 days</option>
            </select>
          </div>
          <div><button className="btn">Write it</button></div>
        </form>
        <div className="card stack">
          {problem && <div className="alert info">{problem}</div>}
          {days.length > 0 && (
            <div className="row spread">
              <p className="small muted" style={{ margin: 0 }}>
                Offering {days.map((d) => d.label).join(", ")}.
              </p>
              <Link className="tap-link small" href={keep({ skip: String(skip + 1) })}>Different days</Link>
            </div>
          )}
          <InviteDraft key={message} initial={message} subject={OCCASIONS.find((o) => o.id === occasion)!.label} />
        </div>
      </div>
    </>
  );
}
