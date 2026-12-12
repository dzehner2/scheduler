import { DateTime } from "luxon";
import { config } from "./config";
import { sign, verify } from "./crypto";
import { db } from "./db";
import { getSettings } from "./eventTypes";
import { isClear, windowLabel } from "./freeTime";
import { displayNameFor, phonebookView } from "./phonebook";
import { renderWeeklyNote, type NoteData } from "./weeklyNoteRender";

/** Windows listed per friend in the email. */
const NOTE_WINDOWS = 3;
/** Friends listed in the email (nudges are always listed). */
const NOTE_FRIENDS = 12;

/** Email is sent through Resend when RESEND_API_KEY is set. */
export const emailEnabled = () => !!process.env.RESEND_API_KEY;
const emailFrom = () => process.env.EMAIL_FROM || "Landline <phonebook@ringlandline.com>";

export function unsubscribeToken(userId: number): string {
  return sign({ u: userId, p: "weekly" }, config.appSecret, 120 * 86_400);
}

export function userFromUnsubscribe(token: string | undefined): number | null {
  const d = verify<{ u: number; p: string }>(token, config.appSecret);
  return d && d.p === "weekly" && Number.isInteger(d.u) ? d.u : null;
}

export const unsubscribeUrl = (userId: number) =>
  `${config.appUrl}/phonebook/unsubscribe?t=${encodeURIComponent(unsubscribeToken(userId))}`;

/** The week a note belongs to: the Monday (UTC) on or before `now`. */
export function noteWeek(now: number): string {
  return DateTime.fromMillis(now, { zone: "utc" }).startOf("week").toISODate()!;
}

/**
 * This week's note for one person, or null when there's nothing to say
 * (no real friends yet). Tom the operator is never emailed about.
 */
export async function buildWeeklyNote(userId: number, now = Date.now()) {
  const { time_zone } = await getSettings(userId);
  const view = await phonebookView(userId, time_zone, now);
  if (view.friends.length === 0) return null;
  const abs = (link: string | null) => (link ? `${config.appUrl}${link}` : null);
  const mine = view.own.ok ? view.own.busy : null;
  const data: NoteData = {
    greetingName: await displayNameFor(userId),
    phonebookUrl: `${config.appUrl}/dashboard/phonebook`,
    unsubscribeUrl: unsubscribeUrl(userId),
    timeZone: time_zone,
    nudges: view.nudges
      .filter((n) => !n.practice)
      .map((n) => ({ name: n.name, text: n.text, shared: n.shared ? windowLabel(n.shared, time_zone) : null, link: abs(n.link) })),
    friends: view.friends
      .filter((v) => v.free.ok && v.free.free.length > 0)
      .slice(0, NOTE_FRIENDS)
      .map((v) => {
        const free = v.free.ok ? v.free.free : [];
        return {
          name: v.friend.name,
          link: abs(v.friend.link),
          windows: free.slice(0, NOTE_WINDOWS).map((w) => ({ label: windowLabel(w, time_zone), both: !!mine && isClear(w, mine) })),
          more: Math.max(0, free.length - NOTE_WINDOWS),
        };
      }),
    unlisted: view.friends.filter((v) => !v.free.ok && v.free.reason === "private").map((v) => v.friend.name),
  };
  if (data.nudges.length === 0 && data.friends.length === 0) return null;
  return { ...renderWeeklyNote(data), data };
}

export async function sendEmail(msg: { to: string; subject: string; text: string; html: string; headers?: Record<string, string> }): Promise<void> {
  const url = process.env.RESEND_API_URL || "https://api.resend.com/emails";
  const res = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: emailFrom(), to: [msg.to], subject: msg.subject, text: msg.text, html: msg.html, headers: msg.headers }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`Email provider returned ${res.status}: ${(await res.text()).slice(0, 200)}`);
}

/** Sends one person's note (once per week). Returns what happened. */
export async function sendWeeklyNoteTo(userId: number, email: string, now = Date.now()): Promise<"sent" | "skipped" | "already"> {
  const sql = await db();
  const week = noteWeek(now);
  const [claimed] = await sql`insert into weekly_notes (user_id, week) values (${userId}, ${week}) on conflict do nothing returning 1`;
  if (!claimed) return "already";
  try {
    const note = await buildWeeklyNote(userId, now);
    if (!note) {
      await sql`delete from weekly_notes where user_id = ${userId} and week = ${week}`;
      return "skipped";
    }
    const unsub = unsubscribeUrl(userId);
    await sendEmail({
      to: email,
      subject: note.subject,
      text: note.text,
      html: note.html,
      headers: {
        "List-Unsubscribe": `<${unsub.replace("/phonebook/unsubscribe", "/api/weekly-note/unsubscribe")}>`,
        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
      },
    });
    return "sent";
  } catch (err) {
    // Let the next run try again.
    await sql`delete from weekly_notes where user_id = ${userId} and week = ${week}`;
    throw err;
  }
}

/** The Monday run: everyone with the note turned on. */
export async function sendWeeklyNotes(now = Date.now()) {
  const sql = await db();
  const people = await sql<{ id: number; email: string }[]>`
    select u.id, u.email from users u join user_settings s on s.user_id = u.id
    where s.weekly_note and exists (select 1 from friendships f where f.user_id = u.id)
    order by u.id`;
  const result = { sent: 0, skipped: 0, already: 0, failed: 0 };
  for (const p of people) {
    try {
      result[await sendWeeklyNoteTo(p.id, p.email, now)]++;
    } catch (err) {
      result.failed++;
      console.error("Weekly note failed for user", p.id, err instanceof Error ? err.message : err);
    }
  }
  return result;
}
