import { randomBytes } from "node:crypto";
import { busyTime, CalendarUnavailableError } from "./accounts";
import { db } from "./db";
import { freeWindows } from "./freeTime";
import { DEFAULT_CADENCE, firstShared, nudgeText, overdueStatus, SNOOZE_DAYS, type OverdueStatus } from "./overdue";
import { OPERATOR, OPERATOR_PRACTICE_WEEKS, operatorBusy } from "./operator";
import type { Interval } from "./slots";
import { isPrimaryOwner, linkPath } from "./users";

/** Days of free time the Phone Book shows. */
export const PHONEBOOK_DAYS = 7;
/** Most friends one person can have, to keep calendar reads in check. */
export const MAX_FRIENDS = 100;
export const INVITE_COOKIE = "pb_invite";
export const TOKEN_RE = /^[A-Za-z0-9_-]{20,40}$/;

export interface Friend {
  id: number;
  name: string;
  sharing: boolean;
  /** The friend's public booking link ("their landline"), if they have one. */
  link: string | null;
  linkTitle: string | null;
  since: Date;
  lastSeenAt: Date | null;
  cadenceWeeks: number;
  snoozeUntil: Date | null;
}

export interface Inviter {
  id: number;
  name: string;
}

/** A friendly name: display name, else the part of the email before the @. */
const nameOf = (display: string, email: string) => display.trim() || email.split("@")[0];

export interface PhonebookSettings {
  on: boolean;
  token: string | null;
  weeklyNote: boolean;
  hideOperator: boolean;
}

export async function phonebookSettings(userId: number): Promise<PhonebookSettings> {
  const sql = await db();
  const [s] = await sql<{ phonebook_on: boolean; phonebook_token: string | null; weekly_note: boolean; hide_operator: boolean }[]>`
    select phonebook_on, phonebook_token, weekly_note, hide_operator from user_settings where user_id = ${userId}`;
  return {
    on: !!s?.phonebook_on,
    token: s?.phonebook_token ?? null,
    weeklyNote: s?.weekly_note ?? true,
    hideOperator: !!s?.hide_operator,
  };
}

export async function setWeeklyNote(userId: number, on: boolean): Promise<void> {
  const sql = await db();
  await sql`update user_settings set weekly_note = ${on} where user_id = ${userId}`;
}

export async function setHideOperator(userId: number, hide: boolean): Promise<void> {
  const sql = await db();
  await sql`update user_settings set hide_operator = ${hide} where user_id = ${userId}`;
}

/** How often to nudge about one friend (weeks; 0 = never). Only changes your side. */
export async function setCadence(userId: number, friendId: number, weeks: number): Promise<void> {
  const sql = await db();
  await sql`update friendships set cadence_weeks = ${weeks} where user_id = ${userId} and friend_id = ${friendId}`;
}

/** "We caught up": counts as a plan today and clears any snooze. */
export async function markCaughtUp(userId: number, friendId: number): Promise<void> {
  const sql = await db();
  await sql`update friendships set last_seen_at = now(), snooze_until = null where user_id = ${userId} and friend_id = ${friendId}`;
}

export async function snoozeNudge(userId: number, friendId: number): Promise<void> {
  const sql = await db();
  await sql`update friendships set snooze_until = now() + make_interval(days => ${SNOOZE_DAYS}) where user_id = ${userId} and friend_id = ${friendId}`;
}

/**
 * Bookings between you and each friend, either way round (a friend booked your link, or you
 * booked theirs), matched on any email either person signs in or connects with.
 */
export async function planHistory(userId: number): Promise<Map<number, { last: Date | null; next: Date | null }>> {
  const sql = await db();
  const rows = await sql<{ friend_id: number; last_plan: Date | null; next_plan: Date | null }[]>`
    select f.friend_id,
      max(b.start_at) filter (where b.start_at <= now()) as last_plan,
      min(b.start_at) filter (where b.start_at > now()) as next_plan
    from friendships f
    join bookings b on b.status = 'confirmed' and (
      (b.user_id = f.user_id and lower(b.guest_email) in (
        select lower(email) from users where id = f.friend_id union select lower(email) from accounts where user_id = f.friend_id))
      or (b.user_id = f.friend_id and lower(b.guest_email) in (
        select lower(email) from users where id = f.user_id union select lower(email) from accounts where user_id = f.user_id)))
    where f.user_id = ${userId}
    group by f.friend_id`;
  return new Map(rows.map((r) => [r.friend_id, { last: r.last_plan, next: r.next_plan }]));
}

export async function setSharing(userId: number, on: boolean): Promise<void> {
  const sql = await db();
  await sql`update user_settings set phonebook_on = ${on} where user_id = ${userId}`;
}

/** Make (or replace, which turns off the old one) the user's invite link token. */
export async function newInviteToken(userId: number): Promise<string> {
  const sql = await db();
  const token = randomBytes(18).toString("base64url");
  await sql`update user_settings set phonebook_token = ${token} where user_id = ${userId}`;
  return token;
}

export async function inviterFor(token: string): Promise<Inviter | null> {
  if (!TOKEN_RE.test(token)) return null;
  const sql = await db();
  const [u] = await sql<{ id: number; email: string; display_name: string }[]>`
    select u.id, u.email, s.display_name from user_settings s join users u on u.id = s.user_id
    where s.phonebook_token = ${token}`;
  return u ? { id: u.id, name: nameOf(u.display_name, u.email) } : null;
}

export async function areFriends(a: number, b: number): Promise<boolean> {
  const sql = await db();
  const [r] = await sql`select 1 from friendships where user_id = ${a} and friend_id = ${b}`;
  return !!r;
}

export class FriendLimitError extends Error {}

/** Adds each person to the other's Phone Book. */
export async function addFriend(a: number, b: number): Promise<void> {
  if (a === b) return;
  const sql = await db();
  await sql.begin(async (tx) => {
    const counts = await tx<{ user_id: number; n: number }[]>`
      select user_id, count(*)::int as n from friendships where user_id in (${a}, ${b}) group by user_id`;
    if (counts.some((c) => c.n >= MAX_FRIENDS)) throw new FriendLimitError();
    await tx`insert into friendships (user_id, friend_id) values (${a}, ${b}), (${b}, ${a}) on conflict do nothing`;
  });
}

/** Takes each person out of the other's Phone Book. */
export async function removeFriend(a: number, b: number): Promise<void> {
  const sql = await db();
  await sql`delete from friendships where (user_id = ${a} and friend_id = ${b}) or (user_id = ${b} and friend_id = ${a})`;
}

/** The user's friends, A to Z, each with their first active one-on-one booking link. */
export async function listFriends(userId: number): Promise<Friend[]> {
  const sql = await db();
  const rows = await sql<
    {
      id: number; email: string; handle: string | null; display_name: string; phonebook_on: boolean; since: Date; slug: string | null; title: string | null;
      last_seen_at: Date | null; cadence_weeks: number; snooze_until: Date | null;
    }[]
  >`
    select u.id, u.email, u.handle, coalesce(s.display_name, '') as display_name, coalesce(s.phonebook_on, false) as phonebook_on,
      f.created_at as since, f.last_seen_at, f.cadence_weeks, f.snooze_until, e.slug, e.title
    from friendships f
    join users u on u.id = f.friend_id
    left join user_settings s on s.user_id = u.id
    left join lateral (
      select slug, title from event_types where user_id = u.id and active and kind = 'one_on_one' order by created_at limit 1
    ) e on true
    where f.user_id = ${userId}`;
  return rows
    .map((r) => ({
      id: r.id,
      name: nameOf(r.display_name, r.email),
      sharing: r.phonebook_on,
      link: r.slug ? linkPath(isPrimaryOwner(r) ? null : r.handle, r.slug) : null,
      linkTitle: r.title,
      since: r.since,
      lastSeenAt: r.last_seen_at,
      cadenceWeeks: r.cadence_weeks ?? DEFAULT_CADENCE,
      snoozeUntil: r.snooze_until,
    }))
    .sort((x, y) => x.name.localeCompare(y.name, "en", { sensitivity: "base" }));
}

export type FreeResult = { ok: true; busy: Interval[]; free: Interval[] } | { ok: false; reason: "private" | "unavailable" };

/**
 * A person's busy blocks and free social-hour windows for the coming days, shown in `timeZone`.
 * Only works for people who turned sharing on (or yourself). Never returns event details:
 * busyTime only yields start and end times.
 */
export async function freeFor(
  userId: number,
  opts: { sharing: boolean; timeZone: string; now?: number },
): Promise<FreeResult> {
  if (!opts.sharing) return { ok: false, reason: "private" };
  const now = opts.now ?? Date.now();
  const end = now + (PHONEBOOK_DAYS + 1) * 86_400_000;
  try {
    const busy = await busyTime(userId, now, end);
    return { ok: true, busy, free: freeWindows(busy, { timeZone: opts.timeZone, from: now, days: PHONEBOOK_DAYS, now }) };
  } catch (err) {
    if (err instanceof CalendarUnavailableError) return { ok: false, reason: "unavailable" };
    throw err;
  }
}

/** Your own name for greetings: display name, else the part of the email before the @. */
export async function displayNameFor(userId: number): Promise<string> {
  const sql = await db();
  const [u] = await sql<{ email: string; display_name: string | null }[]>`
    select u.email, s.display_name from users u left join user_settings s on s.user_id = u.id where u.id = ${userId}`;
  return u ? nameOf(u.display_name ?? "", u.email) : "there";
}

export interface FriendView {
  friend: Friend;
  free: FreeResult;
  lastPlan: Date | null;
  nextPlan: Date | null;
  status: OverdueStatus;
}

export interface Nudge {
  /** Friend id, or "tom" for the practice nudge from the operator. */
  key: number | "tom";
  name: string;
  text: string;
  /** The first time you're both free, if both calendars could be read. */
  shared: Interval | null;
  link: string | null;
  practice: boolean;
}

export interface PhonebookView {
  settings: PhonebookSettings;
  own: FreeResult;
  friends: FriendView[];
  nudges: Nudge[];
  /** Tom the operator, unless hung up on. */
  operator: { busy: Interval[]; free: Interval[] } | null;
}

/**
 * Everything the Phone Book page and the weekly note show: each friend's free times,
 * plan history, overdue nudges, and Tom. Reads every calendar once, in parallel.
 */
export async function phonebookView(userId: number, timeZone: string, now = Date.now()): Promise<PhonebookView> {
  const [settings, friends, history] = await Promise.all([phonebookSettings(userId), listFriends(userId), planHistory(userId)]);
  const [own, ...theirs] = await Promise.all([
    freeFor(userId, { sharing: true, timeZone, now }),
    ...friends.map((f) => freeFor(f.id, { sharing: f.sharing, timeZone, now })),
  ]);
  const mine = own.ok ? own.busy : null;
  const views: FriendView[] = friends.map((f, i) => {
    const h = history.get(f.id);
    const lastPlan = [h?.last ?? null, f.lastSeenAt].filter((d): d is Date => !!d).sort((a, b) => b.getTime() - a.getTime())[0] ?? null;
    const status = overdueStatus({
      lastPlan,
      connectedAt: f.since,
      cadenceWeeks: f.cadenceWeeks,
      snoozeUntil: f.snoozeUntil,
      upcoming: h?.next ?? null,
      now,
    });
    return { friend: f, free: theirs[i], lastPlan, nextPlan: h?.next ?? null, status };
  });

  const nudges: Nudge[] = views
    .filter((v) => v.status.overdue)
    .sort((a, b) => b.status.weeks - a.status.weeks)
    .map((v) => ({
      key: v.friend.id,
      name: v.friend.name,
      text: nudgeText(v.friend.name, v.status),
      shared: v.free.ok ? firstShared(v.free.free, mine) : null,
      link: v.friend.link,
      practice: false,
    }));

  let operator: PhonebookView["operator"] = null;
  if (!settings.hideOperator) {
    const busy = operatorBusy(now, PHONEBOOK_DAYS, timeZone);
    operator = { busy, free: freeWindows(busy, { timeZone, from: now, days: PHONEBOOK_DAYS, now }) };
    // Until real friends join, Tom shows what a nudge looks like.
    if (friends.length === 0) {
      nudges.push({
        key: "tom",
        name: OPERATOR.name,
        text: nudgeText(OPERATOR.name, { overdue: true, weeks: OPERATOR_PRACTICE_WEEKS, neverMet: false }),
        shared: firstShared(operator.free, mine),
        link: null,
        practice: true,
      });
    }
  }
  return { settings, own, friends: views, nudges, operator };
}

/** Overdue count for the dashboard banner. Uses plan history only, no calendar reads. */
export async function overdueCount(userId: number, now = Date.now()): Promise<number> {
  const [friends, history] = await Promise.all([listFriends(userId), planHistory(userId)]);
  return friends.filter((f) => {
    const h = history.get(f.id);
    const lastPlan = [h?.last ?? null, f.lastSeenAt].filter((d): d is Date => !!d).sort((a, b) => b.getTime() - a.getTime())[0] ?? null;
    return overdueStatus({ lastPlan, connectedAt: f.since, cadenceWeeks: f.cadenceWeeks, snoozeUntil: f.snoozeUntil, upcoming: h?.next ?? null, now }).overdue;
  }).length;
}
