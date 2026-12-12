"use client";
import { useEffect, useRef, useState } from "react";
import SubmitButton from "@/components/SubmitButton";
import { saveVibe } from "@/app/dashboard/actions";
import { FONTS, specStyle } from "@/lib/vibeKit";
import type { ResolvedVibe } from "@/lib/vibeResolve";
import { vibeClassName, VIBES, VIBE_IDS } from "@/lib/vibes";

interface Option {
  key: string;
  name: string;
  blurb: string;
  swatch: string[];
  font?: string;
  tagline: string;
  madeForYou: boolean;
  className: string;
  style: Record<string, string>;
}

/**
 * Radio grid of vibes with swatches and font samples. Works without JavaScript.
 * With JavaScript, choosing a vibe previews it live: colors, background graphics and fonts
 * change across the page before it is saved.
 */
export default function VibePicker({
  current,
  customs = [],
  initial,
  next,
  button = "Save vibe",
}: {
  current: string;
  /** The user's own AI-designed vibes, newest first. */
  customs?: ResolvedVibe[];
  /** Start out previewing this vibe (for example one just designed) instead of the saved one. */
  initial?: string;
  next?: string;
  button?: string;
}) {
  const options: Option[] = [
    ...customs.map((c) => ({ key: c.key, name: c.name, blurb: c.blurb, tagline: c.tagline, swatch: c.swatch, font: c.style["--display"], madeForYou: true, className: c.className, style: c.style })),
    ...VIBE_IDS.map((id) => {
      const v = VIBES[id];
      return {
        key: id as string,
        name: v.name,
        blurb: v.blurb,
        tagline: v.tagline,
        swatch: v.swatch,
        font: v.spec ? FONTS[v.spec.font].css : undefined,
        madeForYou: false,
        className: vibeClassName(id),
        style: v.spec ? specStyle(v.spec) : {},
      };
    }),
  ];

  const start = initial && options.some((o) => o.key === initial) ? initial : current;
  const [picked, setPicked] = useState(start);
  const saved = useRef<{ el: HTMLElement; className: string; style: string } | null>(null);

  // Remember the page's saved look so leaving without saving puts it back.
  useEffect(() => {
    const el = document.querySelector<HTMLElement>("[data-vibe-root]");
    if (el) saved.current = { el, className: el.className, style: el.getAttribute("style") ?? "" };
    if (start !== current) preview(start);
    return () => {
      const s = saved.current;
      if (s) {
        s.el.className = s.className;
        s.el.setAttribute("style", s.style);
      }
    };
  }, []);

  const preview = (key: string) => {
    setPicked(key);
    const s = saved.current;
    const o = options.find((x) => x.key === key);
    if (!s || !o) return;
    s.el.className = `vibe-page ${o.className}`;
    s.el.removeAttribute("style");
    for (const [k, v] of Object.entries(o.style)) s.el.style.setProperty(k, v);
  };

  const pickedOption = options.find((o) => o.key === picked);
  const pickedName = pickedOption?.name;
  const pickedTagline = pickedOption?.tagline;

  return (
    <form
      action={saveVibe}
      className="stack"
      onSubmit={() => {
        // Keep the previewed look once saved, instead of snapping back on unmount.
        saved.current = null;
      }}
    >
      {next && <input type="hidden" name="next" value={next} />}
      <div className="vibe-backdrop" aria-hidden="true">
        <div className="vibe-backdrop-card">
          <strong>{pickedName}</strong>
          <span className="small">{pickedTagline}</span>
        </div>
      </div>
      <div className="vibe-grid" role="radiogroup" aria-label="Page vibe">
        {options.map((o) => (
          <label key={o.key} className={`vibe-option${o.madeForYou ? " made-for-you" : ""}`}>
            <input type="radio" name="vibe" value={o.key} defaultChecked={o.key === start} onChange={() => preview(o.key)} />
            {o.madeForYou && <span className="badge ok">Made for you</span>}
            <span className="vibe-swatch" aria-hidden="true">
              {o.swatch.map((c, i) => (
                <i key={`${c}${i}`} style={{ background: c }} />
              ))}
            </span>
            <strong style={o.font ? { fontFamily: o.font, fontWeight: 400 } : undefined}>{o.name}</strong>
            <span className="small muted">{o.blurb}</span>
          </label>
        ))}
      </div>
      <div className="row vibe-save">
        <SubmitButton pending="Saving...">{button}</SubmitButton>
        <span className="small muted" aria-live="polite">
          {picked !== current && pickedName ? `Previewing ${pickedName}. Save to keep it.` : ""}
        </span>
      </div>
    </form>
  );
}
