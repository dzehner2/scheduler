import { config } from "./config";
import { decrypt, encrypt } from "./crypto";
import { db } from "./db";
import * as google from "./google";
import type { Interval } from "./slots";

export interface AccountRow {
  id: number;
  user_id: number;
  email: string;
  refresh_token: string;
  access_token: string | null;
  access_expires_at: Date | null;
  status: string;
  last_error: string | null;
}

export class CalendarUnavailableError extends Error {}

/** Save (or update) a Google account after the OAuth callback, then sync its calendar list. */
export async function saveAccount(userId: number, email: string, tokens: google.TokenResponse): Promise<number> {
  const sql = await db();
  const secret = config.appSecret;
  const expires = new Date(Date.now() + tokens.expires_in * 1000);
  const access = encrypt(tokens.access_token, secret);

  let id: number;
  if (tokens.refresh_token) {
    const refresh = encrypt(tokens.refresh_token, secret);
    const [row] = await sql<{ id: number }[]>`
      insert into accounts (user_id, email, refresh_token, access_token, access_expires_at)
      values (${userId}, ${email}, ${refresh}, ${access}, ${expires})
      on conflict (user_id, email) do update set
        refresh_token = excluded.refresh_token, access_token = excluded.access_token,
        access_expires_at = excluded.access_expires_at, status = 'ok', last_error = null
      returning id`;
    id = row.id;
  } else {
    const [row] = await sql<{ id: number }[]>`
      update accounts set access_token = ${access}, access_expires_at = ${expires}, status = 'ok', last_error = null
      where user_id = ${userId} and email = ${email} returning id`;
    if (!row) throw new Error("Google did not return a refresh token. Remove the app's access in your Google account settings and try again.");
    id = row.id;
  }

  await syncCalendars(id);

  // First account connected becomes the booking calendar (its primary calendar).
  await sql`
    insert into user_settings (user_id, booking_account_id, booking_calendar_id) values (${userId}, ${id}, ${email})
    on conflict (user_id) do update set booking_account_id = excluded.booking_account_id,
      booking_calendar_id = excluded.booking_calendar_id
    where user_settings.booking_account_id is null`;
  return id;
}

async function markError(id: number, message: string) {
  const sql = await db();
  await sql`update accounts set status = 'error', last_error = ${message} where id = ${id}`;
}

/** True if the Google account belongs to this Landline user. */
export async function ownsAccount(userId: number, accountId: number): Promise<boolean> {
  const sql = await db();
  const [r] = await sql`select 1 from accounts where id = ${accountId} and user_id = ${userId}`;
  return !!r;
}

/** Valid access token for an account, refreshing it if needed. */
export async function accessToken(accountId: number): Promise<string> {
  const sql = await db();
  const [acct] = await sql<AccountRow[]>`select * from accounts where id = ${accountId}`;
  if (!acct) throw new CalendarUnavailableError(`Account ${accountId} not found`);
  const secret = config.appSecret;

  if (acct.access_token && acct.access_expires_at && acct.access_expires_at.getTime() > Date.now() + 60_000) {
    return decrypt(acct.access_token, secret);
  }
  try {
    const t = await google.refreshAccessToken(decrypt(acct.refresh_token, secret));
    const expires = new Date(Date.now() + t.expires_in * 1000);
    await sql`
      update accounts set access_token = ${encrypt(t.access_token, secret)}, access_expires_at = ${expires},
        status = 'ok', last_error = null
      where id = ${accountId}`;
    return t.access_token;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (err instanceof google.GoogleError && (err.code === "invalid_grant" || err.status === 400 || err.status === 401)) {
      await markError(accountId, `Google access expired or was revoked. Reconnect ${acct.email}. (${msg})`);
    }
    throw new CalendarUnavailableError(`Could not refresh access for ${acct.email}: ${msg}`);
  }
}

export async function syncCalendars(accountId: number): Promise<void> {
  const sql = await db();
  const token = await accessToken(accountId);
  const cals = await google.listCalendars(token);
  const existing = new Set(
    (await sql<{ google_id: string }[]>`select google_id from calendars where account_id = ${accountId}`).map((r) => r.google_id),
  );
  for (const c of cals) {
    const name = c.summaryOverride || c.summary;
    // New calendars you own or edit count as busy by default. Subscribed calendars
    // (holidays, other people's shared calendars) start unchecked.
    const defaultCheck = c.primary === true || c.accessRole === "owner" || c.accessRole === "writer";
    if (existing.has(c.id)) {
      await sql`
        update calendars set summary = ${name}, color = ${c.backgroundColor ?? null}, access_role = ${c.accessRole}
        where account_id = ${accountId} and google_id = ${c.id}`;
    } else {
      await sql`
        insert into calendars (account_id, google_id, summary, color, access_role, check_conflicts)
        values (${accountId}, ${c.id}, ${name}, ${c.backgroundColor ?? null}, ${c.accessRole}, ${defaultCheck})`;
    }
  }
  const ids = cals.map((c) => c.id);
  await sql`delete from calendars where account_id = ${accountId} and not (google_id = any(${ids}))`;
}

/**
 * Busy time from every calendar marked "check for conflicts", on every
 * connected account, plus every booking calendar (default and per link) and confirmed bookings stored
 * here. All-day events and events marked Free don't count. Fails closed: if any calendar cannot be read, this throws.
 */
/** Leave out one booking (and its calendar events) when checking a new time for it. */
export interface BusyExclude {
  bookingId: string;
  eventIds: string[];
}

export async function busyTime(userId: number, start: number, end: number, exclude?: BusyExclude): Promise<Interval[]> {
  const skip = exclude ? new Set(exclude.eventIds) : undefined;
  const sql = await db();
  const rows = await sql<{ account_id: number; google_id: string; access_role: string | null }[]>`
    select c.account_id, c.google_id, c.access_role from calendars c join accounts a on a.id = c.account_id
      where c.check_conflicts and a.user_id = ${userId}
    union
    select s.booking_account_id, s.booking_calendar_id, bc.access_role from user_settings s
      join accounts a on a.id = s.booking_account_id and a.user_id = ${userId}
      left join calendars bc on bc.account_id = s.booking_account_id and bc.google_id = s.booking_calendar_id
      where s.user_id = ${userId} and s.booking_calendar_id is not null
    union
    select e.booking_account_id, e.booking_calendar_id, c.access_role from event_types e
      join calendars c on c.account_id = e.booking_account_id and c.google_id = e.booking_calendar_id
      join accounts a on a.id = c.account_id and a.user_id = ${userId}
      where e.active and e.user_id = ${userId}`;
  if (rows.length === 0) throw new CalendarUnavailableError("No calendars are connected yet.");

  const broken = await sql<{ email: string }[]>`
    select distinct a.email from accounts a
    join calendars c on c.account_id = a.id and c.check_conflicts
    where a.status <> 'ok' and a.user_id = ${userId}`;
  if (broken.length) {
    throw new CalendarUnavailableError(`Reconnect required for: ${broken.map((b) => b.email).join(", ")}`);
  }

  const byAccount = new Map<number, Map<string, string | null>>();
  for (const r of rows) {
    const cals = byAccount.get(r.account_id) ?? new Map<string, string | null>();
    // The same calendar can come back twice (conflict check and booking calendar).
    if (!cals.has(r.google_id) || r.access_role) cals.set(r.google_id, r.access_role);
    byAccount.set(r.account_id, cals);
  }

  const results = await Promise.all(
    [...byAccount].map(async ([accountId, cals]) => {
      try {
        const token = await accessToken(accountId);
        // Calendars we can read events on: skip all-day and Free events.
        // Calendars shared as "free/busy only" can't be read that way, so use Google's busy blocks.
        const readable = [...cals].filter(([, role]) => role !== "freeBusyReader").map(([id]) => id);
        const busyOnly = [...cals].filter(([, role]) => role === "freeBusyReader").map(([id]) => id);
        const parts = await Promise.all([
          ...readable.map((id) => google.eventBusy(token, id, start, end, skip)),
          busyOnly.length ? google.freeBusy(token, busyOnly, start, end) : Promise.resolve([]),
        ]);
        return parts.flat();
      } catch (err) {
        if (err instanceof CalendarUnavailableError) throw err;
        throw new CalendarUnavailableError(err instanceof Error ? err.message : String(err));
      }
    }),
  );

  const booked = await sql<{ block_start_at: Date; block_end_at: Date }[]>`
    select block_start_at, block_end_at from bookings
    where status = 'confirmed' and user_id = ${userId} and id::text <> ${exclude?.bookingId ?? ""}
      and block_end_at > ${new Date(start)} and block_start_at < ${new Date(end)}`;

  // Group sessions block the host's time on every other link, even before anyone books.
  const groups = await sql<{ group_start: Date; duration_min: number; buffer_before_min: number; buffer_after_min: number }[]>`
    select group_start, duration_min, buffer_before_min, buffer_after_min from event_types
    where user_id = ${userId} and active and kind = 'group' and group_start is not null
      and group_start < ${new Date(end)} and group_start + (duration_min || ' minutes')::interval > ${new Date(start)}`;

  return [
    ...results.flat(),
    ...groups.map((g) => ({
      start: g.group_start.getTime() - g.buffer_before_min * 60_000,
      end: g.group_start.getTime() + (g.duration_min + g.buffer_after_min) * 60_000,
    })),
    ...booked.map((b) => ({ start: b.block_start_at.getTime(), end: b.block_end_at.getTime() })),
  ];
}
