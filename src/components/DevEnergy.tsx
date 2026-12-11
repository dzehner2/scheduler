import { DateTime } from "luxon";
import EightiesMeter from "@/components/EightiesMeter";
import { DEV_LOG, devTotals, entryKwh } from "@/lib/devLog";
import { fmtKg, fmtKwh, footprintOf } from "@/lib/footprint";

/** The energy used to build Landline, updated with every shipped update. */
export default function DevEnergy({ recent = 6 }: { recent?: number }) {
  const t = devTotals();
  const f = footprintOf(t.kwh);
  const last = DateTime.fromISO(t.lastDate).toFormat("LLL d, yyyy");
  const latest = [...DEV_LOG].reverse().slice(0, recent);
  return (
    <div className="card stack">
      <h2>Building Landline</h2>
      <p className="small muted" style={{ margin: 0 }}>
        The energy used to develop the app with an AI coding assistant, plus builds and test runs. It grows with every
        update we ship. Last update: {last}.
      </p>
      <div className="stats">
        <div className="stat">
          <span className="stat-num">{fmtKwh(t.kwh)}</span>
          <span className="stat-label">estimated energy so far</span>
        </div>
        <div className="stat">
          <span className="stat-num">{fmtKg(f.kgCo2)}</span>
          <span className="stat-label">estimated CO2e</span>
        </div>
        <div className="stat">
          <span className="stat-num">{t.updates}</span>
          <span className="stat-label">updates shipped</span>
        </div>
      </div>
      <EightiesMeter kwh={t.kwh} title="Building it, in 1980s money" />
      <details className="dev-log">
        <summary>Latest updates</summary>
        <table className="small">
          <tbody>
            {latest.map((e) => (
              <tr key={e.pr}>
                <td style={{ whiteSpace: "nowrap" }}>{DateTime.fromISO(e.date).toFormat("LLL d")}</td>
                <td>{e.title}</td>
                <td style={{ whiteSpace: "nowrap", textAlign: "right" }}>{fmtKwh(entryKwh(e))}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="small muted" style={{ margin: "6px 0 0" }}>
          About {t.requests.toLocaleString("en-US")} AI requests and {t.builds} builds in total.
        </p>
      </details>
    </div>
  );
}
