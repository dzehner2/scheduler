import { randomBytes } from "node:crypto";
import { busyTime, CalendarUnavailableError } from "./accounts";
import { db } from "./db";
import { freeWindows } from "./freeTime";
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
}

export interface Inviter {
  id: number;
  name: string;
}

/** A friendly name: display name, else the part of the email before the @. */
const nameOf = (display: string, email: string) => display.trim() || email.split("@")[0];

export async function phonebookSettings(userId: number): Promise<{ on: boolean; token: string | null }> {
  const sql = await db();
  const [s] = await sql<{ phonebook_on: boolean; phonebook_token: string | null }[]>`
    select phonebook_on, phonebook_token from user_settings where user_id = ${userId}`;
  return { on: !!s?.phonebook_on, token: s?.phonebook_token ?? null };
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
    { id: number; email: string; handle: string | null; display_name: string; phonebook_on: boolean; since: Date; slug: string | null; title: string | null }[]
  >`
    select u.id, u.email, u.handle, coalesce(s.display_name, '') as display_name, coalesce(s.phonebook_on, false) as phonebook_on,
      f.created_at as since, e.slug, e.title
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
