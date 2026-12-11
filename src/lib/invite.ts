import { DateTime } from "luxon";

/**
 * Invitation-first sharing: instead of a bare booking link, Landline drafts a
 * short message that names a few real open days, like a person would text it.
 * Pure functions only, so the wording and day picking are unit tested.
 * Landline never sends the message; the host copies it.
 */

export const OCCASIONS = [
  { id: "beer", label: "A beer", opener: "We're overdue for a beer." },
  { id: "coffee", label: "Coffee", opener: "It's been too long. Let's grab a coffee." },
  { id: "lunch", label: "Lunch", opener: "Let's get lunch on the calendar." },
  { id: "walk", label: "A walk", opener: "Want to go for a walk and catch up?" },
  { id: "call", label: "A catch-up call", opener: "I'd love to catch up on a call." },
  { id: "intro", label: "Follow-up after meeting", opener: "Great meeting you. I'd love to keep the conversation going." },
  { id: "hangout", label: "Just hang out", opener: "We should hang out." },
] as const;
export type OccasionId = (typeof OCCASIONS)[number]["id"];

export const TONES = [
  { id: "friendly", label: "Friendly text", hint: "Warm and simple" },
  { id: "landline", label: "Ring ring", hint: "Like calling on the house phone" },
  { id: "short", label: "Short and sweet", hint: "One line" },
  { id: "work", label: "Warm but professional", hint: "For clients and new contacts" },
  { id: "gloves", label: "Typed with boxing gloves", hint: "A goofy lo-fi email, all lowercase" },
] as const;
export type ToneId = (typeof TONES)[number]["id"];

export const isOccasion = (v: unknown): v is OccasionId => OCCASIONS.some((o) => o.id === v);
export const isTone = (v: unknown): v is ToneId => TONES.some((t) => t.id === v);

export interface InviteDay {
  /** Local date in the host's time zone, YYYY-MM-DD. */
  date: string;
  /** How the message names it: "tomorrow afternoon", "Thursday", "Tuesday, Dec 22". */
  label: string;
}

/** Morning, afternoon or evening if every open time that day falls in one; otherwise "". */
function partOfDay(slots: number[], zone: string): "" | "morning" | "afternoon" | "evening" {
  const parts = new Set(
    slots.map((s) => {
      const h = DateTime.fromMillis(s, { zone }).hour;
      return h < 12 ? "morning" : h < 17 ? "afternoon" : "evening";
    }),
  );
  return parts.size === 1 ? ([...parts][0] as "morning" | "afternoon" | "evening") : "";
}

export function dayLabel(date: string, slots: number[], zone: string, now: number): string {
  const today = DateTime.fromMillis(now, { zone }).startOf("day");
  const d = DateTime.fromISO(date, { zone }).startOf("day");
  const diff = Math.round(d.diff(today, "days").days);
  const part = partOfDay(slots, zone);
  if (diff === 0) return part === "evening" ? "tonight" : part ? `this ${part}` : "today";
  if (diff === 1) return part ? `tomorrow ${part}` : "tomorrow";
  const name = diff < 7 ? d.toFormat("cccc") : d.toFormat("cccc, LLL d");
  return part ? `${name} ${part}` : name;
}

/**
 * Pick up to `count` days with open times, starting tomorrow, spread out (at least two days apart
 * when possible) so the guest gets a real choice. `skip` moves past the first
 * days for a "show me different days" option.
 */
export function pickDays(slots: number[], zone: string, now: number, count = 2, skip = 0): InviteDay[] {
  // Start from tomorrow: today's times may be gone by the time a friend reads the message.
  const today = DateTime.fromMillis(now, { zone }).toISODate()!;
  const byDay = new Map<string, number[]>();
  for (const s of [...slots].sort((a, b) => a - b)) {
    const key = DateTime.fromMillis(s, { zone }).toISODate()!;
    if (key <= today) continue;
    byDay.set(key, [...(byDay.get(key) ?? []), s]);
  }
  const days = [...byDay.keys()].slice(Math.max(0, skip) * Math.max(1, count));
  const chosen: string[] = [];
  for (const d of days) {
    if (chosen.length >= count) break;
    const last = chosen[chosen.length - 1];
    if (!last || DateTime.fromISO(d).diff(DateTime.fromISO(last), "days").days >= 2) chosen.push(d);
  }
  for (const d of days) {
    if (chosen.length >= count) break;
    if (!chosen.includes(d)) chosen.push(d);
  }
  return chosen.sort().map((date) => ({ date, label: dayLabel(date, byDay.get(date)!, zone, now) }));
}

/** "Thursday", "Thursday or Saturday", "Thursday, Friday or Saturday". */
export function joinDays(labels: string[]): string {
  if (labels.length <= 1) return labels[0] ?? "";
  return `${labels.slice(0, -1).join(", ")} or ${labels[labels.length - 1]}`;
}

/** The booking link, narrowed to the days the message names. */
export function inviteLink(baseUrl: string, days: InviteDay[]): string {
  return days.length ? `${baseUrl}?days=${days.map((d) => d.date).join(",")}` : baseUrl;
}

/** Parse ?days= from a booking page URL: valid YYYY-MM-DD dates only, at most 5. */
export function parseSuggestedDays(raw: string | string[] | undefined): string[] {
  const v = Array.isArray(raw) ? raw[0] : raw;
  if (!v) return [];
  return [...new Set(v.split(","))]
    .map((d) => d.trim())
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && DateTime.fromISO(d).isValid)
    .sort()
    .slice(0, 5);
}

export interface InviteInput {
  occasion: OccasionId;
  tone: ToneId;
  hostName: string;
  guestName?: string;
  days: InviteDay[];
  link: string;
}

const firstName = (n: string) => n.trim().split(/\s+/)[0] ?? "";
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Draft the invitation text. */
export function buildInvitation(i: InviteInput): string {
  const opener = OCCASIONS.find((o) => o.id === i.occasion)!.opener;
  const guest = firstName(i.guestName ?? "");
  const host = firstName(i.hostName) || "Me";
  const when = joinDays(i.days.map((d) => d.label));
  const hasDays = i.days.length > 0;
  switch (i.tone) {
    case "landline":
      return [
        `Ring ring! ${guest ? `${guest}, it's ${host}.` : `It's ${host}.`} ${opener}`,
        hasDays ? `I'm free ${when}. Grab a time and I'll be there:` : "Grab a time and I'll be there:",
        i.link,
      ].join("\n");
    case "short":
      return hasDays ? `${opener} Free ${when}? ${i.link}` : `${opener} ${i.link}`;
    case "work":
      return [
        `${guest ? `Hi ${guest},` : "Hi,"}`,
        "",
        `${opener} ${hasDays ? `I have time ${when}. ` : ""}Pick whatever works best for you here: ${i.link}`,
        "",
        "Looking forward to it,",
        host,
      ].join("\n");
    case "gloves":
      return [
        `dear ${guest ? guest.toLowerCase() : "buddy"},`,
        "",
        `ok so i'm typing this with my boxing gloves on, which means it's important. ${opener.toLowerCase()}`,
        "",
        hasDays
          ? `my calendar says i'm free ${when.toLowerCase()}. those are your options. pick one before i lose interest and delete this email.`
          : "pick a time before i lose interest and delete this email.",
        "",
        i.link,
        "",
        "yours in awesomeness,",
        host.toLowerCase(),
      ].join("\n");
    case "friendly":
    default:
      return [
        `${guest ? `Hey ${guest}!` : "Hey!"} ${opener}${hasDays ? ` I'm free ${when}.` : ""} Let's make it happen.`,
        "",
        `${cap(hasDays ? "pick a time that works" : "pick any time that works")}: ${i.link}`,
      ].join("\n");
  }
}
