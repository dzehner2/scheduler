"use client";
import { DateTime } from "luxon";
import { useCallback, useEffect, useMemo, useState } from "react";

interface Props {
  id: string;
  token: string;
  title: string;
  start: string;
  cancelled: boolean;
  past: boolean;
  rebookPath: string | null;
  branded?: boolean;
  payment?: { url: string; label: string; recurring?: boolean } | null;
  /** Set when this booking can be moved to a new time. */
  move?: { handle: string | null; slug: string; durationMin: number; maxDaysAhead: number; openNow?: boolean } | null;
  /** Why it can't be moved, when it can't. */
  moveNote?: string | null;
  /** The person looking is the host (signed in), not the guest. */
  isHost?: boolean;
  guestName?: string;
  hostName?: string;
  /** Where it was before the last move. */
  previousStart?: string | null;
}

export default function ManageBooking(p: Props) {
  const [zone, setZone] = useState("UTC");
  const [zones, setZones] = useState<string[]>([]);
  const [cancelled, setCancelled] = useState(p.cancelled);
  const [start, setStart] = useState(p.start);
  const [movedFrom, setMovedFrom] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setZone(Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
    setZones(Intl.supportedValuesOf("timeZone"));
    if (p.move?.openNow) setPicking(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function cancel(thenRebook: boolean) {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/cancel", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: p.id, token: p.token }),
    });
    setBusy(false);
    if (!res.ok) {
      setError((await res.json().catch(() => ({}))).error || "Could not cancel.");
      return;
    }
    setCancelled(true);
    if (thenRebook && p.rebookPath) window.location.href = p.rebookPath;
  }

  const fmt = (iso: string) => DateTime.fromISO(iso, { zone }).toFormat("cccc, LLLL d, h:mm a");
  const other = p.isHost ? p.guestName || "your guest" : p.hostName || "your host";
  const live = !cancelled && !p.past;

  return (
    <div className="card stack" style={{ marginTop: 48 }}>
      <h1>{p.title}</h1>
      <p className="manage-when">
        <strong>{fmt(start)}</strong> ({zone})
      </p>
      {movedFrom && (
        <div className="alert ok">
          Moved from {fmt(movedFrom)}. The calendar invite updated on its own, with the same details and link.{" "}
          {p.isHost ? `${other} gets an email from Google with the new time.` : `${other}'s calendar has the new time too.`}
        </div>
      )}
      {!movedFrom && p.previousStart && live && <p className="small muted">Moved here from {fmt(p.previousStart)}.</p>}
      {error && <div className="alert error">{error}</div>}
      {p.payment && live && (
        <div className="pay-box">
          <strong>Payment{p.payment.label ? ` (${p.payment.label})` : ""}</strong>
          <p className="small" style={{ margin: "4px 0 10px" }}>
            {p.payment.recurring
              ? "This is a subscription on auto pay. If you haven't started it yet, you can do it here."
              : "If you haven't paid yet, you can do it here."}
          </p>
          <a className="btn" href={p.payment.url} target="_blank" rel="noopener noreferrer">
            Pay{p.payment.label ? ` ${p.payment.label}` : ""}
          </a>
        </div>
      )}
      {cancelled ? (
        <>
          <div className="alert info">This meeting is cancelled.</div>
          {p.rebookPath && <a className="btn" href={p.rebookPath}>Book a new time</a>}
        </>
      ) : p.past ? (
        <p className="muted">This meeting has already happened.</p>
      ) : picking && p.move ? (
        <MovePicker
          isHost={!!p.isHost}
          id={p.id}
          token={p.token}
          current={start}
          move={p.move}
          zone={zone}
          zones={zones}
          setZone={setZone}
          other={other}
          onCancel={() => setPicking(false)}
          onMoved={(next) => {
            setMovedFrom(start);
            setStart(next);
            setPicking(false);
          }}
        />
      ) : (
        <>
          <div className="row">
            {p.move ? (
              <button className="btn" disabled={busy} onClick={() => { setPicking(true); setError(null); setMovedFrom(null); }}>
                {movedFrom ? "Pick a different time" : "Reschedule"}
              </button>
            ) : (
              p.rebookPath && (
                <button className="btn secondary" disabled={busy} onClick={() => cancel(true)}>
                  Cancel and book again
                </button>
              )
            )}
            <button className="btn danger" disabled={busy} onClick={() => cancel(false)}>
              Cancel meeting
            </button>
          </div>
          {p.move ? (
            <p className="small muted">
              Rescheduling keeps this meeting and moves it. Nothing is cancelled, and {other} gets the new time.
            </p>
          ) : (
            p.moveNote && <p className="small muted">{p.moveNote}</p>
          )}
        </>
      )}
    </div>
  );
}

function MovePicker({
  id,
  token,
  current,
  move,
  zone,
  zones,
  setZone,
  other,
  onCancel,
  onMoved,
  isHost,
}: {
  isHost: boolean;
  id: string;
  token: string;
  current: string;
  move: NonNullable<Props["move"]>;
  zone: string;
  zones: string[];
  setZone: (z: string) => void;
  other: string;
  onCancel: () => void;
  onMoved: (start: string) => void;
}) {
  const today = useMemo(() => DateTime.now().setZone(zone).startOf("day"), [zone]);
  // Open on the week of the current meeting (or this week), since most moves are a day or two either way.
  const [weekStart, setWeekStart] = useState<DateTime>(() => {
    const cur = DateTime.fromISO(current, { zone }).startOf("day");
    const back = cur.minus({ days: 3 });
    return back > today ? back : today;
  });
  const [slots, setSlots] = useState<string[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastDay = today.plus({ days: move.maxDaysAhead + 1 });

  const load = useCallback(
    async (ws: DateTime) => {
      setSlots(null);
      setLoadError(null);
      const q = new URLSearchParams({
        type: move.slug,
        start: ws.toUTC().toISO()!,
        end: ws.plus({ days: 7 }).toUTC().toISO()!,
        move: id,
        t: token,
      });
      if (move.handle) q.set("u", move.handle);
      try {
        const res = await fetch(`/api/slots?${q}`, { cache: "no-store" });
        const body = await res.json();
        if (!res.ok) throw new Error(body.error || "Could not load times.");
        setSlots(body.slots);
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : "Could not load times.");
        setSlots([]);
      }
    },
    [id, token, move.slug, move.handle],
  );
  useEffect(() => {
    load(weekStart);
  }, [weekStart, load]);

  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => weekStart.plus({ days: i })), [weekStart]);
  const byDay = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const s of slots ?? []) {
      const k = DateTime.fromISO(s, { zone }).toISODate()!;
      m.set(k, [...(m.get(k) ?? []), s]);
    }
    return m;
  }, [slots, zone]);
  useEffect(() => {
    if (!slots) return;
    const curDay = DateTime.fromISO(current, { zone }).toISODate()!;
    setDay((d) => (d && byDay.has(d) ? d : byDay.has(curDay) ? curDay : days.find((x) => byDay.has(x.toISODate()!))?.toISODate() ?? null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slots]);

  async function confirm() {
    if (!chosen) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/reschedule", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, token, start: chosen }),
      });
      const body = await res.json();
      if (!res.ok) {
        setError(body.error || "Could not move it.");
        if (res.status === 409) {
          setChosen(null);
          load(weekStart);
        }
        return;
      }
      onMoved(body.start);
    } catch {
      setError("Network error. Your meeting is unchanged. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  const fmtTime = (iso: string) => DateTime.fromISO(iso, { zone }).toFormat("h:mm a");
  const curKey = DateTime.fromISO(current, { zone }).toISODate();

  if (chosen) {
    return (
      <div className="move-confirm stack enter">
        <h2 style={{ margin: 0 }}>Move it here?</h2>
        <div className="move-diff">
          <span className="move-old">{DateTime.fromISO(current, { zone }).toFormat("ccc, LLL d, h:mm a")}</span>
          <span aria-hidden="true" className="move-arrow">to</span>
          <strong className="move-new">{DateTime.fromISO(chosen, { zone }).toFormat("ccc, LLL d, h:mm a")}</strong>
        </div>
        <p className="small muted" style={{ margin: 0 }}>
          {move.durationMin} min, {zone}. Same invite and link, just a new time.{" "}
          {isHost ? `${other} gets an email from Google with the new time.` : `${other} gets the new time too, and Google sends you the updated invite.`}
        </p>
        {error && <div className="alert error">{error}</div>}
        <div className="row">
          <button className="btn" disabled={saving} onClick={confirm}>
            {saving ? "Moving..." : "Move it"}
          </button>
          <button className="btn secondary" disabled={saving} onClick={() => setChosen(null)}>
            Back
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="move-pick stack enter">
      <div className="row spread">
        <h2 style={{ margin: 0 }}>Pick a new time</h2>
        <div className="row">
          <button className="btn secondary small" disabled={weekStart <= today} onClick={() => setWeekStart(weekStart.minus({ days: 7 }) < today ? today : weekStart.minus({ days: 7 }))}>
            Previous
          </button>
          <button className="btn secondary small" disabled={weekStart.plus({ days: 7 }) >= lastDay} onClick={() => setWeekStart(weekStart.plus({ days: 7 }))}>
            Next
          </button>
        </div>
      </div>
      {error && <div className="alert error">{error}</div>}
      <div className="month-label">{weekStart.toFormat("LLLL yyyy")}</div>
      <div className="days" key={weekStart.toISODate()}>
        {days.map((d) => {
          const k = d.toISODate()!;
          const has = byDay.has(k);
          return (
            <button
              key={k}
              className={`day${has ? " has" : ""}${day === k ? " sel" : ""}${k === curKey ? " current" : ""}`}
              disabled={!has}
              onClick={() => setDay(k)}
              aria-label={k === curKey ? `${d.toFormat("cccc, LLLL d")}, the current day` : undefined}
            >
              <small>{d.toFormat("ccc")}</small>
              {d.toFormat("d")}
              <small>{d.toFormat("LLL")}</small>
            </button>
          );
        })}
      </div>
      {slots === null && <p className="muted">Checking the calendar...</p>}
      {loadError && <div className="alert error">{loadError}</div>}
      {slots !== null && !loadError && byDay.size === 0 && <p className="muted">No open times this week. Try the next one.</p>}
      {day && byDay.get(day) && (
        <div>
          {partsOfDay(byDay.get(day)!, zone).map((g) => (
            <div className="time-group" key={g.label}>
              <div className="time-group-label">{g.label}</div>
              <div className="times">
                {g.slots.map((s) => (
                  <button key={s} className="time" onClick={() => setChosen(s)}>
                    {fmtTime(s)}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
      <div>
        <label htmlFor="move-tz" className="small">Time zone</label>
        <select id="move-tz" value={zone} onChange={(e) => setZone(e.target.value)} style={{ maxWidth: 320 }}>
          {(zones.includes(zone) ? zones : [zone, ...zones]).map((z) => <option key={z}>{z}</option>)}
        </select>
      </div>
      <div>
        <button className="linkbtn" onClick={onCancel}>Keep the current time</button>
      </div>
    </div>
  );
}

/** Morning, Afternoon and Evening, in the viewer's time zone. */
function partsOfDay(slots: string[], zone: string) {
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
