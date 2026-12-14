"use client";
import { useEffect, useMemo, useState } from "react";
import { differentClock, hoursLabel, type PublicAfterHours, type PublicFlow } from "@/lib/landingFlow";

interface Props {
  handle: string | null;
  slug: string;
  title: string;
  intro: string;
  hostName: string;
  hostZone: string;
  flow: PublicFlow;
}

type Stage = "question" | "zone" | "late";

export default function LandingWalk(p: Props) {
  const host = p.hostName || "your host";
  const byId = useMemo(() => new Map(p.flow.questions.map((q) => [q.id, q])), [p.flow]);
  const [picks, setPicks] = useState<string[]>([]);
  const [stage, setStage] = useState<Stage>("question");
  const [zone, setZone] = useState("UTC");
  const [zones, setZones] = useState<string[]>([]);
  const [cleared, setCleared] = useState(false);
  const [passcode, setPasscode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setZone(Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
    setZones(Intl.supportedValuesOf("timeZone"));
  }, []);

  // Where the guest's answers lead so far.
  const path = useMemo(() => {
    let q = byId.get(p.flow.start);
    let end: { afterHours: PublicAfterHours } | null = null;
    const answered: { q: string; a: string }[] = [];
    for (const id of picks) {
      const o = q?.options.find((x) => x.id === id);
      if (!q || !o) break;
      answered.push({ q: q.text, a: o.label });
      if (o.next.type === "link") {
        end = { afterHours: o.next.afterHours };
        q = undefined;
        break;
      }
      q = byId.get(o.next.id);
    }
    return { current: q, end, answered };
  }, [picks, byId, p.flow.start]);

  const ah = path.end?.afterHours;
  const lateOffered = !!ah?.enabled && (!ah.otherZoneOnly || differentClock(zone, p.hostZone));

  async function go() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/landing/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ u: p.handle, page: p.slug, picks, timeZone: zone, cleared: lateOffered && cleared, passcode }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Something went wrong.");
      window.location.assign(body.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
      setBusy(false);
    }
  }

  function pick(id: string) {
    const q = path.current!;
    const o = q.options.find((x) => x.id === id)!;
    setPicks([...picks, id]);
    setError(null);
    if (o.next.type === "link") {
      const a = o.next.afterHours;
      if (p.flow.askTimeZone) setStage("zone");
      else if (a.enabled && (!a.otherZoneOnly || differentClock(zone, p.hostZone))) setStage("late");
      else setStage("zone"); // a quick confirm screen; avoids a surprise jump
    }
  }

  function back() {
    setError(null);
    if (stage === "late" && p.flow.askTimeZone) return setStage("zone");
    setStage("question");
    setPicks(picks.slice(0, -1));
  }

  const step = picks.length + 1;

  return (
    <div className="card landing enter">
      <div className="landing-head">
        {p.hostName && <div className="muted">{p.hostName}</div>}
        <h1>{p.title}</h1>
        {p.intro && picks.length === 0 && <p className="landing-intro">{p.intro}</p>}
      </div>

      {path.answered.length > 0 && (
        <ol className="landing-trail" aria-label="Your answers">
          {path.answered.map((x, i) => (
            <li key={i}>
              <span className="muted small">{x.q}</span> <strong>{x.a}</strong>
            </li>
          ))}
        </ol>
      )}

      {error && <div className="alert error">{error}</div>}

      {stage === "question" && path.current && (
        <fieldset className="landing-q enter" key={path.current.id}>
          <legend>
            <span className="landing-step">Question {step}</span>
            {path.current.text}
          </legend>
          <div className="landing-options">
            {path.current.options.map((o) => (
              <button key={o.id} type="button" className="landing-option" onClick={() => pick(o.id)}>
                {o.label}
              </button>
            ))}
          </div>
          {picks.length > 0 && (
            <button type="button" className="linkbtn" onClick={back}>
              Back
            </button>
          )}
        </fieldset>
      )}

      {stage === "zone" && path.end && (
        <div className="landing-q enter">
          {p.flow.askTimeZone ? (
            <>
              <label htmlFor="lp-tz" className="landing-label">What time zone are you in?</label>
              <select id="lp-tz" value={zone} onChange={(e) => setZone(e.target.value)} style={{ maxWidth: 340 }}>
                {(zones.includes(zone) ? zones : [zone, ...zones]).map((z) => <option key={z}>{z}</option>)}
              </select>
              <div className="hint">We guessed it from your device. Times will show in this zone.</div>
            </>
          ) : (
            <p className="landing-label">Thanks. Next, pick a time that works.</p>
          )}
          <div className="row" style={{ marginTop: 16 }}>
            <button type="button" className="linkbtn" onClick={back}>Back</button>
            <button type="button" className="btn" disabled={busy} onClick={() => (lateOffered ? setStage("late") : go())}>
              {busy ? "Dialing..." : lateOffered ? "Next" : "See times"}
            </button>
          </div>
        </div>
      )}

      {stage === "late" && ah && (
        <div className="landing-q enter">
          <p className="landing-label">Need an early or late time?</p>
          <p className="small">
            {host}&apos;s regular hours may not suit your clock. If you&apos;ve already cleared it with {host}, you can see
            times from {hoursLabel(ah)} {host}&apos;s time ({p.hostZone.replace(/_/g, " ")}).
          </p>
          <label className="row" style={{ fontWeight: 400, gap: 8 }}>
            <input type="checkbox" checked={cleared} onChange={(e) => setCleared(e.target.checked)} />
            I&apos;ve cleared an early or late time with {host}
          </label>
          {cleared && ah.hasPasscode && (
            <div style={{ marginTop: 10 }}>
              <label htmlFor="lp-code">The code {host} gave you</label>
              <input id="lp-code" type="text" value={passcode} maxLength={40} autoComplete="off" onChange={(e) => setPasscode(e.target.value)} style={{ maxWidth: 240 }} />
            </div>
          )}
          <div className="row" style={{ marginTop: 16 }}>
            <button type="button" className="linkbtn" onClick={back}>Back</button>
            <button type="button" className="btn" disabled={busy || (cleared && ah.hasPasscode && !passcode.trim())} onClick={go}>
              {busy ? "Dialing..." : "See times"}
            </button>
          </div>
          {!cleared && <div className="hint">Leave it unticked to see {host}&apos;s regular hours.</div>}
        </div>
      )}
    </div>
  );
}
