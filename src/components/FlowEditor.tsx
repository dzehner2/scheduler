"use client";
import { useMemo, useState } from "react";
import {
  hoursLabel,
  MAX_LABEL,
  MAX_OPTIONS,
  MAX_PASSCODE,
  MAX_QUESTION,
  MAX_QUESTIONS,
  newId,
  NO_AFTER_HOURS,
  reachable,
  type AfterHours,
  type Flow,
  type FlowOption,
  type FlowQuestion,
  type Next,
} from "@/lib/landingFlow";

interface LinkChoice {
  id: number;
  title: string;
  active: boolean;
}

/** Builds the questions for a landing page. Sends the result as JSON in a hidden "flow" field. */
export default function FlowEditor({ initial, links, hostName, hostZone }: { initial: Flow; links: LinkChoice[]; hostName: string; hostZone: string }) {
  const [flow, setFlow] = useState<Flow>(initial);
  const firstLink = links.find((l) => l.active)?.id ?? links[0].id;
  const linkName = (id: number) => links.find((l) => l.id === id)?.title ?? "a removed link";
  const num = (id: string) => flow.questions.findIndex((q) => q.id === id) + 1;
  const live = useMemo(() => reachable(flow), [flow]);

  const updateQ = (qid: string, fn: (q: FlowQuestion) => FlowQuestion) =>
    setFlow((f) => ({ ...f, questions: f.questions.map((q) => (q.id === qid ? fn(q) : q)) }));
  const updateO = (qid: string, oid: string, fn: (o: FlowOption) => FlowOption) =>
    updateQ(qid, (q) => ({ ...q, options: q.options.map((o) => (o.id === oid ? fn(o) : o)) }));
  const linkNext = (eventTypeId = firstLink, afterHours: AfterHours = NO_AFTER_HOURS): Next => ({ type: "link", eventTypeId, afterHours });

  function addQuestion() {
    const id = newId();
    setFlow((f) => ({ ...f, questions: [...f.questions, { id, text: "", options: [{ id: newId(), label: "", next: linkNext() }] }] }));
  }
  function removeQuestion(qid: string) {
    setFlow((f) => {
      const questions = f.questions
        .filter((q) => q.id !== qid)
        .map((q) => ({ ...q, options: q.options.map((o) => (o.next.type === "question" && o.next.id === qid ? { ...o, next: linkNext() } : o)) }));
      return { ...f, questions, start: f.start === qid ? questions[0]?.id ?? "" : f.start };
    });
  }
  function setGoesTo(qid: string, oid: string, value: string) {
    updateO(qid, oid, (o) => {
      if (value.startsWith("q:")) return { ...o, next: { type: "question", id: value.slice(2) } };
      const eventTypeId = Number(value.slice(2));
      return { ...o, next: linkNext(eventTypeId, o.next.type === "link" ? o.next.afterHours : NO_AFTER_HOURS) };
    });
  }
  const setAh = (qid: string, oid: string, patch: Partial<AfterHours>) =>
    updateO(qid, oid, (o) => (o.next.type === "link" ? { ...o, next: { ...o.next, afterHours: { ...o.next.afterHours, ...patch } } } : o));

  return (
    <>
      <input type="hidden" name="flow" value={JSON.stringify(flow)} />
      <div className="card stack">
        <h2 style={{ margin: 0 }}>Questions</h2>
        <p className="small muted" style={{ margin: 0 }}>
          Each answer either asks another question or opens one of your booking links.
        </p>
        {flow.questions.map((q, qi) => (
          <fieldset key={q.id} className={`flow-q${live.has(q.id) ? "" : " unused"}`}>
            <legend>
              Question {qi + 1}
              {flow.start === q.id ? <span className="badge">First</span> : null}
              {!live.has(q.id) && <span className="badge">Not reached yet</span>}
            </legend>
            <label htmlFor={`q-${q.id}`} className="sr-only">Question {qi + 1}</label>
            <input
              id={`q-${q.id}`}
              type="text"
              value={q.text}
              maxLength={MAX_QUESTION}
              placeholder="What would you like to ask?"
              onChange={(e) => updateQ(q.id, (x) => ({ ...x, text: e.target.value }))}
            />
            <div className="flow-options">
              {q.options.map((o) => (
                <div key={o.id} className="flow-option">
                  <div className="flow-option-row">
                    <input
                      type="text"
                      aria-label="Answer"
                      value={o.label}
                      maxLength={MAX_LABEL}
                      placeholder="An answer"
                      onChange={(e) => updateO(q.id, o.id, (x) => ({ ...x, label: e.target.value }))}
                    />
                    <span className="flow-arrow" aria-hidden="true">to</span>
                    <select
                      aria-label={`Where "${o.label || "this answer"}" goes`}
                      value={o.next.type === "question" ? `q:${o.next.id}` : `l:${o.next.eventTypeId}`}
                      onChange={(e) => setGoesTo(q.id, o.id, e.target.value)}
                    >
                      <optgroup label="Book">
                        {links.map((l) => (
                          <option key={l.id} value={`l:${l.id}`}>
                            {l.title}
                            {l.active ? "" : " (off)"}
                          </option>
                        ))}
                      </optgroup>
                      {flow.questions.length > 1 && (
                        <optgroup label="Ask">
                          {flow.questions
                            .filter((x) => x.id !== q.id)
                            .map((x) => (
                              <option key={x.id} value={`q:${x.id}`}>
                                Question {num(x.id)}
                                {x.text ? `: ${x.text.slice(0, 40)}` : ""}
                              </option>
                            ))}
                        </optgroup>
                      )}
                    </select>
                    {q.options.length > 1 && (
                      <button
                        type="button"
                        className="linkbtn small"
                        onClick={() => updateQ(q.id, (x) => ({ ...x, options: x.options.filter((y) => y.id !== o.id) }))}
                      >
                        Remove
                      </button>
                    )}
                  </div>
                  {o.next.type === "link" && (
                    <div className="flow-late">
                      <label className="row" style={{ fontWeight: 400 }}>
                        <input type="checkbox" checked={o.next.afterHours.enabled} onChange={(e) => setAh(q.id, o.id, { enabled: e.target.checked })} />
                        Let guests who have cleared it with me book early or late
                      </label>
                      {o.next.afterHours.enabled && (
                        <div className="flow-late-fields">
                          <div className="row">
                            <label className="small">
                              From
                              <input type="time" value={o.next.afterHours.start} onChange={(e) => setAh(q.id, o.id, { start: e.target.value })} />
                            </label>
                            <label className="small">
                              until
                              <input type="time" value={o.next.afterHours.end} onChange={(e) => setAh(q.id, o.id, { end: e.target.value })} />
                            </label>
                            <span className="small muted">your time ({hostZone.replace(/_/g, " ")})</span>
                          </div>
                          <label className="row small" style={{ fontWeight: 400 }}>
                            <input
                              type="checkbox"
                              checked={o.next.afterHours.otherZoneOnly}
                              onChange={(e) => setAh(q.id, o.id, { otherZoneOnly: e.target.checked })}
                            />
                            Only for guests in a different time zone from me
                          </label>
                          <label className="small">
                            Code to give people when you agree (optional)
                            <input
                              type="text"
                              value={o.next.afterHours.passcode}
                              maxLength={MAX_PASSCODE}
                              autoComplete="off"
                              placeholder="Leave empty to trust the checkbox"
                              onChange={(e) => setAh(q.id, o.id, { passcode: e.target.value })}
                              style={{ maxWidth: 260 }}
                            />
                          </label>
                          <div className="hint">
                            Guests tick &quot;I&apos;ve cleared an early or late time with {hostName}&quot;
                            {o.next.afterHours.passcode ? " and enter the code" : ""}. Then your hours stretch to{" "}
                            {hoursLabel(o.next.afterHours)} on the days this link is open. Your calendar still blocks busy
                            times.
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
            <div className="row">
              {q.options.length < MAX_OPTIONS && (
                <button
                  type="button"
                  className="btn secondary small"
                  onClick={() => updateQ(q.id, (x) => ({ ...x, options: [...x.options, { id: newId(), label: "", next: linkNext() }] }))}
                >
                  Add an answer
                </button>
              )}
              {flow.start !== q.id && (
                <button type="button" className="linkbtn small" onClick={() => setFlow((f) => ({ ...f, start: q.id }))}>
                  Ask this first
                </button>
              )}
              {flow.questions.length > 1 && (
                <button type="button" className="linkbtn small" onClick={() => removeQuestion(q.id)}>
                  Delete question
                </button>
              )}
            </div>
          </fieldset>
        ))}
        <div className="row">
          {flow.questions.length < MAX_QUESTIONS && (
            <button type="button" className="btn secondary small" onClick={addQuestion}>
              Add a question
            </button>
          )}
        </div>
        <label className="row" style={{ fontWeight: 400 }}>
          <input type="checkbox" checked={flow.askTimeZone} onChange={(e) => setFlow((f) => ({ ...f, askTimeZone: e.target.checked }))} />
          Ask what time zone they are in before showing times
        </label>
      </div>

      <div className="card stack">
        <h2 style={{ margin: 0 }}>How it flows</h2>
        <div className="flowchart" aria-label="Flow chart of your questions">
          <Branch flow={flow} qid={flow.start} seen={[]} linkName={linkName} num={num} />
        </div>
      </div>
    </>
  );
}

function Branch({ flow, qid, seen, linkName, num }: { flow: Flow; qid: string; seen: string[]; linkName: (id: number) => string; num: (id: string) => number }) {
  const q = flow.questions.find((x) => x.id === qid);
  if (!q) return null;
  if (seen.includes(qid)) return <div className="fc-node fc-warn">Loops back to question {num(qid)}. Point it at a booking link instead.</div>;
  return (
    <div className="fc-q">
      <div className="fc-node">
        <span className="fc-num">{num(q.id)}</span> {q.text || "(no question yet)"}
      </div>
      <ul className="fc-branches">
        {q.options.map((o) => (
          <li key={o.id}>
            <span className="fc-answer">{o.label || "(answer)"}</span>
            {o.next.type === "question" ? (
              <Branch flow={flow} qid={o.next.id} seen={[...seen, qid]} linkName={linkName} num={num} />
            ) : (
              <div className="fc-node fc-end">
                Book: {linkName(o.next.eventTypeId)}
                {o.next.afterHours.enabled && (
                  <span className="fc-late">
                    {" "}
                    + early or late ({hoursLabel(o.next.afterHours)}){o.next.afterHours.passcode ? ", with code" : ""}
                  </span>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
