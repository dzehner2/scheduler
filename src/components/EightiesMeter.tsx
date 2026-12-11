import { eighties, fmtCount } from "@/lib/eighties";

/** "That's about the same as..." in 1980s terms. */
export default function EightiesMeter({ kwh, title = "In 1980s money" }: { kwh: number; title?: string }) {
  return (
    <section className="eighties" aria-label={title}>
      <div className="eighties-head">
        <span className="eighties-title">{title}</span>
        <span className="small">That&apos;s about the same energy as...</span>
      </div>
      <ul className="eighties-grid">
        {eighties(kwh).map((e) => (
          <li key={e.key} className={`eighties-tile eighties-${e.key}`}>
            <span className="eighties-num">{fmtCount(e.count)}</span>
            <span className="eighties-label">{e.label}</span>
            <span className="eighties-basis">Estimate: {e.basis}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
