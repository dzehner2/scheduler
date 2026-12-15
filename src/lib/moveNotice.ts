import { DateTime } from "luxon";
import { config } from "./config";
import { db } from "./db";
import { getSettings } from "./eventTypes";
import { emailEnabled, sendEmail } from "./weeklyNote";
import type { BookingRow } from "./booking";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** The note a host gets when a guest moves a meeting. */
export function moveNotice(p: { guest: string; title: string; from: Date; to: Date; zone: string; dashboardUrl: string }) {
  const f = (d: Date) => DateTime.fromJSDate(d, { zone: p.zone }).toFormat("cccc, LLLL d 'at' h:mm a");
  const subject = `${p.guest} moved ${p.title} to ${DateTime.fromJSDate(p.to, { zone: p.zone }).toFormat("ccc LLL d, h:mm a")}`;
  const text = `${p.guest} moved ${p.title}.\n\nWas: ${f(p.from)}\nNow: ${f(p.to)}\n\nYour calendar already shows the new time. Nothing else to do.\n\n${p.dashboardUrl}`;
  const html = `<p>${esc(p.guest)} moved <strong>${esc(p.title)}</strong>.</p><p>Was: <s>${esc(f(p.from))}</s><br>Now: <strong>${esc(f(p.to))}</strong></p><p>Your calendar already shows the new time. Nothing else to do.</p><p><a href="${esc(p.dashboardUrl)}">Open your bookings</a></p>`;
  return { subject, text, html };
}

/** Best effort: tell the host when a guest moves a meeting. Never fails the move. */
export async function notifyHostOfMove(b: BookingRow): Promise<void> {
  if (!emailEnabled() || !b.previous_start_at) return;
  try {
    const sql = await db();
    const [u] = await sql<{ email: string }[]>`select email from users where id = ${b.user_id}`;
    if (!u) return;
    const { time_zone } = await getSettings(b.user_id);
    await sendEmail({
      to: u.email,
      ...moveNotice({ guest: b.guest_name, title: b.event_title, from: b.previous_start_at, to: b.start_at, zone: time_zone, dashboardUrl: `${config.appUrl}/dashboard` }),
    });
  } catch (err) {
    console.error("Could not email the host about a move", err);
  }
}
