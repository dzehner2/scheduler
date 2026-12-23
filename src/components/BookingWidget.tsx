"use client";
import { GUEST_SIGNUP_HREF } from "@/lib/signupSource";
import { DateTime } from "luxon";
import { useCallback, useEffect, useMemo, useState } from "react";
import { FEELINGS, GUEST_TIPS, type Feeling } from "@/lib/wellbeing";
import { MAX_ANSWER, MAX_GOAL, sameAnswer } from "@/lib/personalize";
import QuoteRotator from "@/components/QuoteRotator";
import { AUTOPAY_QUOTE } from "@/lib/quotes";
import { joinDays } from "@/lib/invite";
import FoundingBadge from "./FoundingBadge";

interface Props {
  /** null for the primary owner's root links */
  handle: string | null;
  slug: string;
  title: string;
  description: string;
  hostName: string;
  founding?: boolean;
  durationMin: number;
  location: string;
  needsPhone: boolean;
  maxDaysAhead: number;
  branded?: boolean;
  brandName?: string;
  logoUrl?: string;
  vibeCopy?: { tagline: string; pick: string; done: string };
  /** Show the optional feeling question (on by default). */
  askFeeling?: boolean;
  /** Personal touches turned on by the link owner. */
  /** Group session: one fixed time with limited seats. */
  group?: { start: string; seatsLeft: number; capacity: number } | null;
  /** Days (YYYY-MM-DD) the host named in an invitation; the calendar opens on them. */
  suggestedDays?: string[];
  /** Pass from a landing page (answers, and maybe early or late times). */
  lp?: string;
  /** When early and late times are unlocked, e.g. "7 AM to 9 PM Dan's time". */
  lateHours?: string;
  /** Time zone the guest chose on the landing page. */
  initialZone?: string;
  /** "Before we meet": an optional link from the host. */
  prep?: { label: string; url: string; note: string } | null;
  personal?: {
    note: string;
    common: { prompt: string; hostAnswer: string } | null;
    goal: boolean;
    walk: boolean;
    /** Movie moment: "rotate", a clip id, or "" for off. */
    quote?: string;
  };
}

const BASE_COPY = {
  loading: "Ringing the calendar...",
  empty: "Nobody's home this week. Try the next one.",
  details: "Who's calling?",
  submit: "Lock it in",
  submitting: "Dialing...",
  doneNote: "See you then. A calendar invitation is on its way to your inbox.",
};
const BRAND_COPY = {
  pick: "Select a date and time",
  loading: "Checking availability...",
  empty: "No open times this week. Try the next week.",
  details: "Your details",
  submit: "Confirm booking",
  submitting: "Booking...",
  done: "You are booked.",
  doneNote: "A calendar invitation is on its way to your inbox.",
};

type Step = "pick" | "form" | "done";

/** Split a day's slots into Morning, Afternoon and Evening in the guest's time zone. */
function groupByPartOfDay(slots: string[], zone: string): { label: string; slots: string[] }[] {
  const groups = [
    { label: "Morning", slots: [] as string[] },
    { label: "Afternoon", slots: [] as string[] },
    { label: "Evening", slots: [] as string[] },
  ];
  for (const s of slots) {
    const h = DateTime.fromISO(s, { zone }).hour;
    groups[h < 12 ? 0 : h < 17 ? 1 : 2].slots.push(s);
  }
  return groups.filter((g) => g.slots.length);
}

export default function BookingWidget(p: Props) {
  const v = p.vibeCopy ?? { tagline: "", pick: "Pick a time", done: "You are booked." };
  const C = p.branded ? BRAND_COPY : { ...BASE_COPY, pick: v.pick, done: v.done };
  const [zone, setZone] = useState<string>("UTC");
  const [zones, setZones] = useState<string[]>([]);
  const [weekStart, setWeekStart] = useState<DateTime | null>(null);
  const [slots, setSlots] = useState<string[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [slot, setSlot] = useState<string | null>(null);
  const [step, setStep] = useState<Step>("pick");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [result, setResult] = useState<{ id: string; token: string; payment?: { url: string; label: string; recurring?: boolean } | null } | null>(null);
  const [checkedOut, setCheckedOut] = useState(false);
  const [commonAnswer, setCommonAnswer] = useState("");
  const host = p.hostName || "your host";
  const [autoAdvance, setAutoAdvance] = useState(6);
  // Stays in this browser only: never stored or sent to the server.
  const [feeling, setFeeling] = useState<Feeling | null>(null);
  const tip = feeling ? GUEST_TIPS[feeling] : null;
  const hasExtras = Boolean(
    p.prep || p.personal?.note || p.description || p.personal?.quote || p.personal?.common || p.personal?.walk || p.personal?.goal || p.askFeeling === true,
  );

  // Detect the guest's time zone on the client only.
  useEffect(() => {
    const z = p.initialZone || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    setZone(z);
    setZones(Intl.supportedValuesOf("timeZone"));
    const todayZ = DateTime.now().setZone(z).startOf("day");
    const firstSuggested = (p.suggestedDays ?? []).map((d) => DateTime.fromISO(d, { zone: z })).find((d) => d.isValid && d >= todayZ);
    setWeekStart(firstSuggested && firstSuggested.diff(todayZ, "days").days < 7 ? todayZ : firstSuggested ?? todayZ);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const today = useMemo(() => DateTime.now().setZone(zone).startOf("day"), [zone]);
  const lastDay = today.plus({ days: p.maxDaysAhead + 1 });

  const load = useCallback(async (start: DateTime) => {
    setSlots(null);
    setLoadError(null);
    const end = start.plus({ days: 7 });
    try {
      const res = await fetch(
        `/api/slots?${p.handle ? `u=${encodeURIComponent(p.handle)}&` : ""}type=${encodeURIComponent(p.slug)}${p.lp ? `&lp=${encodeURIComponent(p.lp)}` : ""}&start=${encodeURIComponent(start.toUTC().toISO()!)}&end=${encodeURIComponent(end.toUTC().toISO()!)}`,
        { cache: "no-store" },
      );
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Could not load times.");
      setSlots(body.slots);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Could not load times.");
      setSlots([]);
    }
  }, [p.slug, p.handle, p.lp]);

  useEffect(() => {
    if (weekStart && !p.group) load(weekStart);
  }, [weekStart, load]);

  const days = useMemo(() => {
    if (!weekStart) return [];
    return Array.from({ length: 7 }, (_, i) => weekStart.plus({ days: i }));
  }, [weekStart]);

  const byDay = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const s of slots ?? []) {
      const key = DateTime.fromISO(s, { zone }).toISODate()!;
      m.set(key, [...(m.get(key) ?? []), s]);
    }
    return m;
  }, [slots, zone]);

  // Pick the first day with times, or jump ahead a week if this week is empty.
  useEffect(() => {
    if (!slots || !weekStart) return;
    const suggested = new Set(p.suggestedDays ?? []);
    const first =
      days.find((d) => suggested.has(d.toISODate()!) && byDay.has(d.toISODate()!)) ?? days.find((d) => byDay.has(d.toISODate()!));
    if (first) {
      setDay((cur) => (cur && byDay.has(cur) ? cur : first.toISODate()));
    } else if (!loadError && autoAdvance > 0 && weekStart.plus({ days: 7 }) < lastDay) {
      setAutoAdvance((n) => n - 1);
      setWeekStart(weekStart.plus({ days: 7 }));
    } else {
      setDay(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slots]);

  const suggestedSet = useMemo(() => new Set(p.suggestedDays ?? []), [p.suggestedDays]);
  const suggestedList = p.suggestedDays ?? [];
  const suggestedLabel = (d: string) => {
    const dt = DateTime.fromISO(d, { zone });
    return dt.diff(today, "days").days < 7 ? dt.toFormat("cccc") : dt.toFormat("ccc, LLL d");
  };
  const shownDays = new Set(days.map((d) => d.toISODate()!));
  const shownSuggested = suggestedList.filter((d) => shownDays.has(d));
  const suggestedText =
    suggestedList.length === 0 || slots === null
      ? null
      : `${host} suggested ${joinDays(suggestedList.map(suggestedLabel))}. ` +
        (shownSuggested.some((d) => byDay.has(d))
          ? "Look for the dot, or pick any open time."
          : shownSuggested.length
            ? "Those days just filled up, but here are other open times."
            : "Use Next to get there, or pick any open time.");
  const canPrev = weekStart ? weekStart > today : false;
  const canNext = weekStart ? weekStart.plus({ days: 7 }) < lastDay : false;
  const fmtTime = (iso: string) => DateTime.fromISO(iso, { zone }).toFormat("h:mm a");
  const fmtFull = (iso: string) => DateTime.fromISO(iso, { zone }).toFormat("cccc, LLLL d, h:mm a");

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitting(true);
    setFormError(null);
    const f = new FormData(e.currentTarget);
    try {
      const res = await fetch("/api/book", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...Object.fromEntries(f), walkOk: f.get("walkOk") === "1", u: p.handle, type: p.slug, start: slot, lp: p.lp }),
      });
      const body = await res.json();
      if (!res.ok) {
        setFormError(body.error || "Could not book.");
        if (res.status === 409 && weekStart) {
          setStep("pick");
          setSlot(null);
          load(weekStart);
        }
        return;
      }
      setResult(body);
      setStep("done");
    } catch {
      setFormError("Network error. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="card booking">
      <div className="info info-head enter">
        {p.branded &&
          (p.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="brand-logo" src={p.logoUrl} alt={p.brandName || ""} />
          ) : p.brandName ? (
            <div className="brand-name">{p.brandName}</div>
          ) : null)}
        {(p.hostName || p.founding) && (
          <div className="host-line">
            {p.hostName && <span className="muted">{p.hostName}</span>}
            {p.founding && <FoundingBadge />}
          </div>
        )}
        <h1>{p.title}</h1>
        <div className="ticket-meta">
          <span className="stamp">{p.durationMin} min</span>
          <span className="where">{p.location}</span>
        </div>
        {!p.branded && <p className="tagline">{v.tagline}</p>}
        {slot && step !== "pick" && <p className="picked-time"><strong>{fmtFull(slot)}</strong></p>}
      </div>

      <div className="pick">
        {step === "pick" && p.group && (
          <div className="stack enter group-pick">
            <h2 style={{ margin: 0 }}>{p.branded ? "Reserve your seat" : C.pick}</h2>
            {formError && <div className="alert error">{formError}</div>}
            <div className="group-when">
              <div className="group-date">{DateTime.fromISO(p.group.start, { zone }).toFormat("cccc, LLLL d")}</div>
              <div className="group-time">
                {DateTime.fromISO(p.group.start, { zone }).toFormat("h:mm a")} ({zone})
              </div>
            </div>
            {p.group.seatsLeft > 0 ? (
              <>
                <div className="spots">
                  <span className="spots-count">{p.group.seatsLeft}</span>
                  <span>
                    of {p.group.capacity} {p.group.capacity === 1 ? "seat" : "seats"} left
                  </span>
                </div>
                <div>
                  <button className="btn big" onClick={() => { setSlot(p.group!.start); setStep("form"); setFormError(null); }}>
                    Reserve a seat
                  </button>
                </div>
              </>
            ) : (
              <div className="alert info">This session is full or has already happened.</div>
            )}
          </div>
        )}
        {step === "pick" && !p.group && (
          <>
            <div className="row spread" style={{ marginBottom: 12 }}>
              <h2 style={{ margin: 0 }}>{C.pick}</h2>
              <div className="row">
                <button className="btn secondary small" disabled={!canPrev} onClick={() => weekStart && setWeekStart(weekStart.minus({ days: 7 }))}>
                  Previous
                </button>
                <button className="btn secondary small" disabled={!canNext} onClick={() => { setAutoAdvance(0); if (weekStart) setWeekStart(weekStart.plus({ days: 7 })); }}>
                  Next
                </button>
              </div>
            </div>
            {formError && <div className="alert error">{formError}</div>}
            {suggestedText && <p className="suggested-note">{suggestedText}</p>}
            {p.lateHours && <p className="suggested-note">Early and late times are open for you: {p.lateHours}.</p>}
            {weekStart && <div className="month-label">{weekStart.toFormat("LLLL yyyy")}</div>}
            <div className="days enter-each" key={weekStart?.toISODate() ?? "wk"}>
              {days.map((d) => {
                const key = d.toISODate()!;
                const has = byDay.has(key);
                return (
                  <button
                    key={key}
                    className={`day${has ? " has" : ""}${day === key ? " sel" : ""}${has && suggestedSet.has(key) ? " suggested" : ""}`}
                    disabled={!has}
                    onClick={() => setDay(key)}
                    aria-label={has && suggestedSet.has(key) ? `${d.toFormat("cccc, LLLL d")}, suggested by ${host}` : undefined}
                  >
                    <small>{d.toFormat("ccc")}</small>
                    {d.toFormat("d")}
                    <small>{d.toFormat("LLL")}</small>
                  </button>
                );
              })}
            </div>
            {slots === null && <p className="muted">{C.loading}</p>}
            {loadError && <div className="alert error">{loadError}</div>}
            {slots !== null && !loadError && byDay.size === 0 && <p className="muted">{C.empty}</p>}
            {day && byDay.get(day) && (
              <div key={day}>
                {groupByPartOfDay(byDay.get(day)!, zone).map((g) => (
                  <div className="time-group" key={g.label}>
                    <div className="time-group-label">{g.label}</div>
                    <div className="times enter-each">
                      {g.slots.map((s) => (
                        <button key={s} className="time" onClick={() => { setSlot(s); setStep("form"); setFormError(null); }}>
                          {fmtTime(s)}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
            <div style={{ marginTop: 20 }}>
              <label htmlFor="tz" className="small">Time zone</label>
              <select id="tz" value={zone} onChange={(e) => setZone(e.target.value)} style={{ maxWidth: 320 }}>
                {(zones.includes(zone) ? zones : [zone, ...zones]).map((z) => <option key={z}>{z}</option>)}
              </select>
            </div>
          </>
        )}

        {step === "form" && slot && (
          <form onSubmit={submit} className="stack enter">
            <button type="button" className="linkbtn" onClick={() => setStep("pick")}>Back</button>
            <h2>{C.details}</h2>
            {formError && <div className="alert error">{formError}</div>}
            <div>
              <label htmlFor="name">Name</label>
              <input id="name" name="name" type="text" required maxLength={120} autoComplete="name" />
            </div>
            <div>
              <label htmlFor="email">Email</label>
              <input id="email" name="email" type="email" required maxLength={200} autoComplete="email" />
              <div className="hint">The calendar invite is sent here.</div>
            </div>
            {p.needsPhone && (
              <div>
                <label htmlFor="phone">Phone number</label>
                <input id="phone" name="phone" type="tel" required autoComplete="tel" />
              </div>
            )}
            {p.personal?.goal && (
              <div>
                <label htmlFor="meeting_goal">What would make this time great for you? (optional)</label>
                <textarea id="meeting_goal" name="meetingGoal" maxLength={MAX_GOAL} style={{ minHeight: 64 }} />
              </div>
            )}
            {p.personal?.common && (
              <div className="common">
                <div className="common-host">
                  {host}&apos;s {p.personal.common.prompt.toLowerCase()}: <strong>{p.personal.common.hostAnswer}</strong>
                </div>
                <label htmlFor="common_answer">What&apos;s yours? (optional)</label>
                <input
                  id="common_answer"
                  name="commonAnswer"
                  type="text"
                  maxLength={MAX_ANSWER}
                  value={commonAnswer}
                  onChange={(e) => setCommonAnswer(e.target.value)}
                />
                {sameAnswer(commonAnswer, p.personal.common.hostAnswer) && (
                  <div className="common-match">Same pick! That&apos;s a great start.</div>
                )}
              </div>
            )}
            {p.personal?.walk && (
              <label className="row" style={{ fontWeight: 400, gap: 8 }}>
                <input type="checkbox" name="walkOk" value="1" /> I&apos;m up for making this a walking call
              </label>
            )}
            <div>
              <label htmlFor="notes">Anything to share before we meet? (optional)</label>
              <textarea id="notes" name="notes" maxLength={2000} />
            </div>
            <div className="hp" aria-hidden="true">
              <label htmlFor="website">Website</label>
              <input id="website" name="website" type="text" tabIndex={-1} autoComplete="off" />
            </div>
            <div>
              <button className="btn" disabled={submitting}>{submitting ? C.submitting : C.submit}</button>
            </div>
          </form>
        )}

        {step === "done" && slot && result && (
          <div className="stack enter">
            <div className="alert ok big">{C.done}</div>
            <p>
              <strong>{p.title}</strong>
              <br />
              {fmtFull(slot)} ({zone})
            </p>
            <p className="muted">{C.doneNote}</p>
            {result.payment && (
              <div className="pay-box">
                <strong>One more step: payment{result.payment.label ? ` (${result.payment.label})` : ""}</strong>
                <p className="small" style={{ margin: "4px 0 10px" }}>
                  Your {p.group ? "seat is" : "time is"} held. Paying completes your booking. The link is in your
                  calendar invite too.
                  {result.payment.recurring && " This is a subscription on auto pay, so it renews on its own."}
                </p>
                <a
                  className="btn"
                  href={result.payment.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setCheckedOut(true)}
                >
                  {result.payment.recurring ? "Start auto pay" : "Pay"}
                  {result.payment.label ? ` ${result.payment.label}` : ""}
                </a>
                {result.payment.recurring && checkedOut && (
                  <div className="autopay enter">
                    <p className="small" style={{ margin: "12px 0 6px" }}>
                      Checkout opened in a new tab. Once it&apos;s done, you can set it and forget it.
                    </p>
                    <QuoteRotator quote={AUTOPAY_QUOTE} compact />
                  </div>
                )}
              </div>
            )}
            {p.prep && (
              <div className="prep-box">
                <strong>Before we meet</strong>
                {p.prep.note && <p className="small" style={{ margin: "4px 0 8px" }}>{p.prep.note}</p>}
                <a className="btn secondary small" href={p.prep.url} target="_blank" rel="noopener noreferrer">
                  {p.prep.label || "Open the link"}
                </a>
              </div>
            )}
            <p className="small">
              Need to change it? <a href={`/booking/${result.id}?t=${result.token}`}>Cancel or reschedule</a>
            </p>
            {!p.branded && (
              <div className="own-box">
                <strong>That was easy, right?</strong>
                <p className="small" style={{ margin: "4px 0 8px" }}>
                  Get a link like this for your own plans. It checks every calendar you have and only shows free times.
                </p>
                <a className="btn secondary small" href={GUEST_SIGNUP_HREF}>
                  Make your own Landline
                </a>
              </div>
            )}
          </div>
        )}
      </div>

      {hasExtras && (
      <div className="info info-extras">
        {p.personal?.note && (
          <blockquote className="host-note">
            {p.personal.note}
            {p.hostName && <span className="host-note-by">{p.hostName}</span>}
          </blockquote>
        )}
        {p.description && <p style={{ whiteSpace: "pre-wrap" }}>{p.description}</p>}
        {p.prep && (
          <div className="touch-preview prep-preview">
            <span className="touch-preview-label">Before we meet</span>
            {p.prep.note && <span className="small">{p.prep.note}</span>}
            <a className="small" href={p.prep.url} target="_blank" rel="noopener noreferrer">{p.prep.label || p.prep.url}</a>
          </div>
        )}
        {p.personal?.quote && <QuoteRotator compact only={p.personal.quote === "rotate" ? undefined : p.personal.quote} />}
        {p.personal?.common && (
          <div className="touch-preview common-preview">
            <span className="touch-preview-label">{host}&apos;s {p.personal.common.prompt.toLowerCase()}</span>
            <strong>{p.personal.common.hostAnswer}</strong>
            <span className="small muted">Share yours when you book.</span>
          </div>
        )}
        {(p.personal?.walk || p.personal?.goal) && (
          <ul className="touch-hints">
            {p.personal.walk && <li>Walking call welcome: tick the box when you book.</li>}
            {p.personal.goal && <li>You&apos;ll get to say what would make this time great.</li>}
          </ul>
        )}
        {p.askFeeling === true && (
        <div className="feel">
          <div className="feel-q" id="feel-q">How are you feeling today?</div>
          <div className="feel-options" role="radiogroup" aria-labelledby="feel-q">
            {FEELINGS.map((f) => (
              <button
                key={f.id}
                type="button"
                role="radio"
                aria-checked={feeling === f.id}
                className={`feel-chip${feeling === f.id ? " on" : ""}`}
                onClick={() => setFeeling(feeling === f.id ? null : f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>
          {tip && (
            <div className="feel-tip" aria-live="polite">
              <p>{tip.text}</p>
            </div>
          )}
          <p className="feel-note">Just for you. Your answer stays on this screen and is never saved or shared.</p>
        </div>
        )}
      </div>
      )}
    </div>
  );
}
