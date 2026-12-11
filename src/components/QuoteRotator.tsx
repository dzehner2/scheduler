"use client";
import { useEffect, useState } from "react";
import { isVideoId, QUOTES as ALL, type Quote } from "@/lib/quotes";

const EVERY_MS = 7000;

/**
 * VHS-style quote with a PLAY button for the real clip.
 * `only`: show just that clip's quote (no rotation). `quote`: show this one quote, even one outside
 * the rotation. `compact`: sized for a booking page side panel.
 */
export default function QuoteRotator({ only, quote, compact = false }: { only?: string; quote?: Quote; compact?: boolean } = {}) {
  const QUOTES = quote ? [quote] : ALL;
  const fixed = quote ? 0 : only ? QUOTES.findIndex((q) => q.clip.id === only) : -1;
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hover, setHover] = useState(false);
  // Nothing loads from YouTube until a visitor presses PLAY.
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    setI(fixed >= 0 ? fixed : Math.floor(Math.random() * QUOTES.length));
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) setPaused(true);
  }, []);

  useEffect(() => {
    if (paused || hover || playing || fixed >= 0) return;
    const t = setInterval(() => setI((n) => (n + 1) % QUOTES.length), EVERY_MS);
    return () => clearInterval(t);
  }, [paused, hover, playing]);

  const q = QUOTES[i];
  const canPlay = isVideoId(q.clip.id);
  const next = () => {
    setPlaying(false);
    setI((n) => (n + 1) % QUOTES.length);
  };

  return (
    <figure
      className={`quote vhs${playing ? " is-playing" : ""}${compact ? " quote-compact" : ""}`}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onFocus={() => setHover(true)}
      onBlur={() => setHover(false)}
    >
      <div className="vhs-label">
        {canPlay && !playing ? (
          <button type="button" className="vhs-play" onClick={() => setPlaying(true)} aria-label={`Play the clip: ${q.source}`}>
            PLAY &#9654;
          </button>
        ) : playing ? (
          <button type="button" className="vhs-play" onClick={() => setPlaying(false)} aria-label="Stop the clip">
            EJECT &#9167;
          </button>
        ) : (
          <span aria-hidden="true">PLAY &#9654;</span>
        )}
        <span aria-hidden="true">SP 0:{String(i * 7 + 12).padStart(2, "0")}</span>
      </div>

      {playing && canPlay ? (
        <div className="vhs-player">
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${q.clip.id}?autoplay=1&rel=0&playsinline=1`}
            title={`${q.source}: ${q.clip.title}`}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
          />
        </div>
      ) : (
        <blockquote key={i} className="quote-line vhs-in">
          &ldquo;{q.line}&rdquo;
        </blockquote>
      )}

      <figcaption className="quote-source">
        {q.source}
        {playing && (
          <>
            {" "}
            · Clip from {q.clip.channel} ·{" "}
            <a href={`https://www.youtube.com/watch?v=${q.clip.id}`} target="_blank" rel="noopener noreferrer">
              Watch on YouTube
            </a>
          </>
        )}
      </figcaption>
      <div className="quote-controls">
        {fixed < 0 && (
          <button type="button" className="linkbtn small" onClick={next}>
            Another one
          </button>
        )}
        {!playing && fixed < 0 && (
          <button type="button" className="linkbtn small" onClick={() => setPaused((p) => !p)} aria-pressed={paused}>
            {paused ? "Play" : "Pause"}
          </button>
        )}
      </div>
    </figure>
  );
}
