"use client";
import { useRef, useState } from "react";

interface AiParams {
  eventTypeId: number;
  occasion: string;
  tone: string;
  to: string;
  count: number;
  skip: number;
}

/**
 * The drafted invitation: editable, with copy and open-in-app buttons. When AI is on,
 * Claude can write three more takes to choose from. Landline never sends anything.
 */
export default function InviteDraft({ initial, subject, ai }: { initial: string; subject: string; ai?: AiParams | null }) {
  const [text, setText] = useState(initial);
  const [copied, setCopied] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [upgrade, setUpgrade] = useState(false);
  const [drafts, setDrafts] = useState<{ label: string; text: string }[]>([]);
  const box = useRef<HTMLTextAreaElement>(null);

  const writeMore = async () => {
    if (!ai) return;
    setBusy(true);
    setError("");
    setUpgrade(false);
    try {
      const res = await fetch("/api/invite-draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...ai, note }),
      });
      const data = await res.json().catch(() => ({}));
      setUpgrade(!!data.upgrade);
      if (!res.ok || !Array.isArray(data.drafts)) setError(data.error || "Couldn't write drafts just now. Try again in a minute.");
      else setDrafts(data.drafts);
    } catch {
      setError("Couldn't reach Landline. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack invite-draft">
      <label htmlFor="invite-text">Your invitation (edit anything)</label>
      <textarea id="invite-text" ref={box} value={text} onChange={(e) => setText(e.target.value)} rows={Math.min(14, text.split("\n").length + 2)} />
      <div className="row">
        <button
          type="button"
          className="btn"
          onClick={async () => {
            await navigator.clipboard.writeText(text);
            setCopied(true);
            setTimeout(() => setCopied(false), 1800);
          }}
        >
          {copied ? "Copied!" : "Copy invitation"}
        </button>
        <a className="btn secondary small" href={`sms:?&body=${encodeURIComponent(text)}`}>Open in Messages</a>
        <a className="btn secondary small" href={`mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`}>Open in email</a>
      </div>
      <p className="hint" aria-live="polite">
        Landline never sends anything. You paste it into a text, email or DM yourself.
      </p>

      {ai && (
        <div className="ai-drafts stack">
          <h3>Want more options?</h3>
          <div>
            <label htmlFor="invite-note">Anything to mention? (optional)</label>
            <input
              id="invite-note"
              type="text"
              maxLength={200}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="For example: congrats on the new job, or my treat"
              autoComplete="off"
            />
          </div>
          <div className="row">
            <button type="button" className="btn secondary" onClick={writeMore} disabled={busy}>
              {busy ? "Writing..." : drafts.length ? "Write 3 different ones" : "Write 3 more with Claude"}
            </button>
          </div>
          {error && (
            <div className="alert error small" role="alert">
              {error}
              {upgrade && (
                <>
                  {" "}
                  <a href="/pricing">See Plus</a>
                </>
              )}
            </div>
          )}
          {drafts.length > 0 && (
            <ul className="ai-draft-list" aria-live="polite">
              {drafts.map((d, i) => (
                <li key={`${i}-${d.text.slice(0, 20)}`} className="ai-draft">
                  <strong className="small">{d.label}</strong>
                  <p className="ai-draft-text">{d.text}</p>
                  <button
                    type="button"
                    className="btn small"
                    onClick={() => {
                      setText(d.text);
                      box.current?.scrollIntoView({ behavior: "smooth", block: "center" });
                      box.current?.focus();
                    }}
                  >
                    Use this one
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="hint">
            Claude writes these from the plan, tone, first name, days and note above, which are sent to Anthropic for
            that. The link is always your real booking link. Read it over before you send it.
          </p>
        </div>
      )}
    </div>
  );
}
