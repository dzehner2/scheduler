import { DateTime } from "luxon";
import SubmitButton from "@/components/SubmitButton";
import { db } from "@/lib/db";
import { getSettings } from "@/lib/eventTypes";
import { requireAdmin } from "@/lib/session";
import { setBugStatus } from "../actions";

interface Row {
  id: number;
  email: string;
  page: string;
  description: string;
  has_shot: boolean;
  user_agent: string;
  status: string;
  created_at: Date;
}

export default async function Bugs({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const { show } = await searchParams;
  const me = await requireAdmin();
  const sql = await db();
  const { time_zone } = await getSettings(me.id);
  const all = show === "all";
  const rows = await sql<Row[]>`
    select id, email, page, description, screenshot is not null as has_shot, user_agent, status, created_at
    from bug_reports ${all ? sql`` : sql`where status = 'open'`}
    order by created_at desc limit 200`;
  const [{ open }] = await sql<{ open: number }[]>`select count(*)::int as open from bug_reports where status = 'open'`;

  return (
    <>
      <h1>Bug reports</h1>
      <p className="muted small">
        {open} open. Reports come from the Report a bug button.{" "}
        {all ? <a href="/dashboard/bugs">Show open only</a> : <a href="/dashboard/bugs?show=all">Show busted ones too</a>}
      </p>
      {rows.length === 0 && <div className="card"><p className="muted" style={{ margin: 0 }}>No bugs. Quiet night at the firehouse.</p></div>}
      <div className="stack">
        {rows.map((r) => (
          <article key={r.id} className={`card bug-card${r.status === "busted" ? " busted" : ""}`}>
            <div className="row" style={{ justifyContent: "space-between" }}>
              <strong>#{r.id} {r.status === "busted" && <span className="badge ok">Busted</span>}</strong>
              <span className="small muted">
                {DateTime.fromJSDate(r.created_at, { zone: time_zone }).toFormat("LLL d, h:mm a")} · {r.email}
                {r.page && <> · <code>{r.page}</code></>}
              </span>
            </div>
            <p className="bug-text">{r.description}</p>
            {r.has_shot && (
              <a href={`/api/bug-report/${r.id}`} target="_blank" rel="noopener noreferrer" className="bug-shot">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/bug-report/${r.id}`} alt={`Screenshot for bug report ${r.id}`} loading="lazy" />
              </a>
            )}
            <div className="row" style={{ justifyContent: "space-between" }}>
              <span className="small muted">{r.user_agent}</span>
              <form action={setBugStatus}>
                <input type="hidden" name="id" value={r.id} />
                <input type="hidden" name="status" value={r.status === "busted" ? "open" : "busted"} />
                <SubmitButton className={r.status === "busted" ? "btn secondary small" : "btn small"} pending="Saving...">
                  {r.status === "busted" ? "Reopen" : "Mark busted"}
                </SubmitButton>
              </form>
            </div>
          </article>
        ))}
      </div>
    </>
  );
}
