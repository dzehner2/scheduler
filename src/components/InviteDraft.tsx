"use client";
import { useState } from "react";

/** The drafted invitation: editable, with copy and open-in-app buttons. Landline never sends it. */
export default function InviteDraft({ initial, subject }: { initial: string; subject: string }) {
  const [text, setText] = useState(initial);
  const [copied, setCopied] = useState(false);
  return (
    <div className="stack invite-draft">
      <label htmlFor="invite-text">Your invitation (edit anything)</label>
      <textarea id="invite-text" value={text} onChange={(e) => setText(e.target.value)} rows={Math.min(14, text.split("\n").length + 2)} />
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
    </div>
  );
}
