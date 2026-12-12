/** Pure rendering of the Monday "who's free this week" note (no dashes, no emoji). */

export interface NoteData {
  greetingName: string;
  phonebookUrl: string;
  unsubscribeUrl: string;
  timeZone: string;
  nudges: { name: string; text: string; shared: string | null; link: string | null }[];
  friends: { name: string; windows: { label: string; both: boolean }[]; more: number; link: string | null }[];
  unlisted: string[];
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

export function renderWeeklyNote(d: NoteData): { subject: string; text: string; html: string } {
  const bothCount = d.friends.reduce((n, f) => n + f.windows.filter((w) => w.both).length, 0);
  const subject =
    d.nudges.length > 0
      ? `Who's free this week, and ${d.nudges.length === 1 ? `${d.nudges[0].name} is` : `${d.nudges.length} friends are`} overdue`
      : bothCount > 0
        ? `Who's free this week: ${bothCount} ${bothCount === 1 ? "time works" : "times work"} for you too`
        : "Who's free this week";

  const t: string[] = [`Hi ${d.greetingName},`, "", "Here's who's free in your Phone Book this week.", ""];
  if (d.nudges.length) {
    t.push("OVERDUE");
    for (const n of d.nudges) t.push(`${n.text}${n.shared ? ` You're both free ${n.shared}.` : ""}${n.link ? ` Ring them: ${n.link}` : ""}`);
    t.push("");
  }
  if (d.friends.length) {
    t.push("WHO'S FREE");
    for (const f of d.friends) {
      t.push(f.name.toUpperCase());
      for (const w of f.windows) t.push(`  ${w.label}${w.both ? " (you're free too)" : ""}`);
      if (f.more) t.push(`  and ${f.more} more`);
    }
    t.push("");
  }
  if (d.unlisted.length) t.push(`Unlisted this week: ${d.unlisted.join(", ")}.`, "");
  t.push(`Open your Phone Book: ${d.phonebookUrl}`, `Times shown in ${d.timeZone}.`, "", `Turn off this weekly note: ${d.unsubscribeUrl}`);

  const ink = "#1d1238";
  const h: string[] = [];
  h.push(`<div style="font-family:Arial,Helvetica,sans-serif;color:${ink};max-width:560px;margin:0 auto;padding:16px">`);
  h.push(`<div style="background:#ffe066;border:3px solid ${ink};border-radius:8px;padding:14px 18px">`);
  h.push(`<div style="font-size:11px;font-weight:bold;letter-spacing:2px;text-transform:uppercase">Landline directory</div>`);
  h.push(`<div style="font-size:24px;font-weight:bold">Who's free this week</div></div>`);
  h.push(`<p>Hi ${esc(d.greetingName)}, here's who's free in your Phone Book this week.</p>`);
  if (d.nudges.length) {
    h.push(`<h2 style="font-size:16px;margin:20px 0 8px">Overdue</h2>`);
    for (const n of d.nudges) {
      h.push(`<div style="border:2px solid ${ink};border-radius:8px;padding:10px 12px;margin:0 0 8px;background:#fff">`);
      h.push(`<div>${esc(n.text)}</div>`);
      if (n.shared) h.push(`<div style="color:#007a6e;font-weight:bold">You're both free ${esc(n.shared)}.</div>`);
      if (n.link) h.push(`<a href="${esc(n.link)}" style="color:#6b2fd6;font-weight:bold">Ring ${esc(n.name)}</a>`);
      h.push(`</div>`);
    }
  }
  if (d.friends.length) {
    h.push(`<h2 style="font-size:16px;margin:20px 0 8px">Who's free</h2>`);
    h.push(`<div style="background:#fffbe6;border:2px solid ${ink};border-radius:8px;padding:6px 14px">`);
    for (const f of d.friends) {
      h.push(`<div style="padding:8px 0;border-bottom:1px dotted #c9bd85">`);
      h.push(`<div style="font-weight:bold;text-transform:uppercase;letter-spacing:1px">${esc(f.name)}${f.link ? ` <a href="${esc(f.link)}" style="color:#6b2fd6;font-size:13px;text-transform:none;letter-spacing:0">Ring</a>` : ""}</div>`);
      for (const w of f.windows) {
        h.push(`<div style="font-size:14px${w.both ? ";font-weight:bold" : ""}">${esc(w.label)}${w.both ? ` <span style="color:#007a6e;font-size:12px">You're free too</span>` : ""}</div>`);
      }
      if (f.more) h.push(`<div style="font-size:13px;color:#5d5275">and ${f.more} more</div>`);
      h.push(`</div>`);
    }
    h.push(`</div>`);
  }
  if (d.unlisted.length) h.push(`<p style="font-size:13px;color:#5d5275">Unlisted this week: ${esc(d.unlisted.join(", "))}.</p>`);
  h.push(`<p><a href="${esc(d.phonebookUrl)}" style="display:inline-block;background:#6b2fd6;color:#fff;font-weight:bold;padding:10px 16px;border-radius:6px;text-decoration:none">Open your Phone Book</a></p>`);
  h.push(`<p style="font-size:12px;color:#5d5275">Times shown in ${esc(d.timeZone)}. Friends see open times only, never what's on anyone's calendar.<br>`);
  h.push(`<a href="${esc(d.unsubscribeUrl)}" style="color:#5d5275">Turn off this weekly note</a></p></div>`);
  return { subject, text: t.join("\n"), html: h.join("") };
}
