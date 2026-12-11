"use client";
import { useEffect, useRef, useState } from "react";

type Phase = "closed" | "ringing" | "form" | "sending" | "busted";
const MAX_SIDE = 1600;

/** A bug inside a "no" sign. Original artwork. */
function BugBadge({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" className="bug-badge">
      <circle cx="24" cy="24" r="21" fill="#fff" stroke="#e11d2e" strokeWidth="5" />
      <g fill="#1d1238">
        <ellipse cx="24" cy="27" rx="7" ry="9" />
        <circle cx="24" cy="16" r="4.5" />
      </g>
      <g stroke="#1d1238" strokeWidth="2.2" strokeLinecap="round" fill="none">
        <path d="M17 22 l-6 -3 M17 28 h-7 M17 33 l-6 3 M31 22 l6 -3 M31 28 h7 M31 33 l6 3 M22 12 l-3 -5 M26 12 l3 -5" />
      </g>
      <path d="M10 10 L38 38" stroke="#e11d2e" strokeWidth="5" strokeLinecap="round" />
    </svg>
  );
}

/** Shrink big screenshots in the browser so uploads stay small and fast. */
async function shrink(file: File): Promise<Blob> {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error("Screenshots need to be PNG, JPEG or WebP images.");
  const img = await createImageBitmap(file).catch(() => null);
  if (!img) return file;
  const scale = Math.min(1, MAX_SIDE / Math.max(img.width, img.height));
  if (scale === 1 && file.size < 1_500_000) return file;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
  return await new Promise<Blob>((res) => canvas.toBlob((b) => res(b ?? file), "image/jpeg", 0.85));
}

/** Floating "Report a bug" button: rings the bug hotline, takes a note and a screenshot. */
export default function BugReport() {
  const [phase, setPhase] = useState<Phase>("closed");
  const [text, setText] = useState("");
  const [shot, setShot] = useState<Blob | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const reset = () => {
    setText("");
    setShot(null);
    setPreview(null);
    setError(null);
  };

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (phase === "closed") {
      if (d.open) d.close();
      return;
    }
    if (!d.open) d.showModal();
    if (phase === "ringing") {
      const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      const t = setTimeout(() => setPhase("form"), reduce ? 300 : 1600);
      return () => clearTimeout(t);
    }
  }, [phase]);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const take = async (file: File | null | undefined) => {
    if (!file) return;
    setError(null);
    try {
      const b = await shrink(file);
      setShot(b);
      setPreview(URL.createObjectURL(b));
    } catch (e) {
      setError(e instanceof Error ? e.message : "That file didn't work.");
    }
  };

  const onPaste = (e: React.ClipboardEvent) => {
    const item = Array.from(e.clipboardData.items).find((i) => i.type.startsWith("image/"));
    if (item) {
      e.preventDefault();
      take(item.getAsFile());
    }
  };

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setPhase("sending");
    const fd = new FormData();
    fd.set("description", text);
    fd.set("page", window.location.pathname + window.location.search);
    if (shot) fd.set("screenshot", shot, shot.type === "image/jpeg" ? "screenshot.jpg" : "screenshot");
    try {
      const res = await fetch("/api/bug-report", { method: "POST", body: fd });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Something went wrong. Try again?");
      reset();
      setPhase("busted");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Try again?");
      setPhase("form");
    }
  };

  const close = () => setPhase("closed");

  return (
    <>
      <button type="button" className="bug-fab" onClick={() => setPhase("ringing")}>
        <BugBadge size={26} />
        <span>Report a bug</span>
      </button>

      <dialog ref={dialog} className="bug-dialog" onClose={close} onPaste={onPaste} aria-labelledby="bug-title">
        {phase === "ringing" && (
          <div className="bug-ringing" role="status">
            <div className="bug-phone" aria-hidden="true">&#9742;</div>
            <p className="bug-ring-text">Ring ring...</p>
            <p className="small muted">Calling the Bug Busters hotline</p>
          </div>
        )}

        {(phase === "form" || phase === "sending") && (
          <form className="stack" onSubmit={send}>
            <div className="bug-head">
              <BugBadge size={44} />
              <div>
                <h2 id="bug-title" style={{ margin: 0 }}>Bug Busters hotline</h2>
                <p className="small muted" style={{ margin: 0 }}>We&apos;re ready to believe you. What did you see?</p>
              </div>
            </div>
            <div>
              <label htmlFor="bug-text">What happened?</label>
              <textarea
                id="bug-text"
                rows={4}
                maxLength={4000}
                required
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="I pressed Save and the page went blank..."
                autoFocus
              />
            </div>
            <div
              className={`bug-drop${dragging ? " dragging" : ""}`}
              onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => { e.preventDefault(); setDragging(false); take(e.dataTransfer.files[0]); }}
            >
              {preview ? (
                <div className="bug-preview">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={preview} alt="Your screenshot" />
                  <button type="button" className="linkbtn small" onClick={() => { setShot(null); setPreview(null); }}>
                    Remove screenshot
                  </button>
                </div>
              ) : (
                <>
                  <p style={{ margin: 0 }}><strong>Screenshot (optional)</strong></p>
                  <p className="small muted" style={{ margin: "2px 0 8px" }}>Paste it here, drop it in, or pick a file.</p>
                  <button type="button" className="btn secondary small" onClick={() => fileInput.current?.click()}>
                    Choose a screenshot
                  </button>
                </>
              )}
              <input
                ref={fileInput}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                hidden
                onChange={(e) => { take(e.target.files?.[0]); e.target.value = ""; }}
              />
            </div>
            {error && <div className="alert error" role="alert">{error}</div>}
            <p className="small muted" style={{ margin: 0 }}>
              We also note which page you were on. Only the Landline team sees reports.
            </p>
            <div className="row">
              <button type="submit" className="btn" disabled={phase === "sending"} aria-busy={phase === "sending"}>
                {phase === "sending" ? "Trapping it..." : "Send it to the team"}
              </button>
              <button type="button" className="btn secondary" onClick={close}>Hang up</button>
            </div>
          </form>
        )}

        {phase === "busted" && (
          <div className="bug-busted" role="status">
            <div className="bug-stamp"><BugBadge size={88} /></div>
            <h2 id="bug-title">Bug busted!</h2>
            <p className="muted">Thanks for the call. It&apos;s in the trap, and we&apos;ll take it from here.</p>
            <button type="button" className="btn" onClick={close} autoFocus>Back to work</button>
          </div>
        )}
      </dialog>
    </>
  );
}
