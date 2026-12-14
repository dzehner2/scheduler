import { config } from "./config";
import { safeEqual, sign, verify } from "./crypto";
import { db } from "./db";
import { getEventTypeBySlug, getSettings, rulesFor, type EventType } from "./eventTypes";
import { differentClock, validZone, walk, widenHours, type Flow } from "./landingFlow";
import { linkPath } from "./users";

export interface LandingPage {
  id: number;
  user_id: number;
  slug: string;
  title: string;
  intro: string;
  flow: Flow;
  active: boolean;
  created_at: Date;
}

/** How long a "see times" pass from a landing page lasts. */
const PASS_TTL = 6 * 3600;
// Its own signing secret, so a pass can never stand in for a login cookie.
const passSecret = () => `${config.appSecret}:landing-pass`;

export async function listLandingPages(userId: number): Promise<LandingPage[]> {
  const sql = await db();
  return sql<LandingPage[]>`select * from landing_pages where user_id = ${userId} order by active desc, title`;
}

export async function getLandingPage(id: number, userId: number): Promise<LandingPage | null> {
  if (!Number.isInteger(id)) return null;
  const sql = await db();
  const [p] = await sql<LandingPage[]>`select * from landing_pages where id = ${id} and user_id = ${userId}`;
  return p ?? null;
}

/** A public landing page; `handle` null means the primary owner's, at the site root. */
export async function getLandingPageBySlug(handle: string | null, slug: string): Promise<(LandingPage & { owner_handle: string | null }) | null> {
  const sql = await db();
  const [p] = handle
    ? await sql<(LandingPage & { owner_handle: string | null })[]>`
        select l.*, u.handle as owner_handle from landing_pages l join users u on u.id = l.user_id
        where u.handle = ${handle} and l.slug = ${slug}`
    : await sql<(LandingPage & { owner_handle: string | null })[]>`
        select l.*, u.handle as owner_handle from landing_pages l join users u on u.id = l.user_id
        where u.email = ${config.ownerEmails[0] ?? ""} and l.slug = ${slug}`;
  return p ?? null;
}

/** The landing page at an address, if no active booking link is there (links come first). */
export async function landingAt(handle: string | null, slug: string) {
  const t = await getEventTypeBySlug(handle, slug);
  if (t?.active) return null;
  const page = await getLandingPageBySlug(handle, slug);
  return page?.active ? page : null;
}

/** Booking links and landing pages share one set of addresses per person. */
export async function slugInUse(userId: number, slug: string, except: { landingId?: number; eventTypeId?: number } = {}) {
  const sql = await db();
  const [a] = await sql`select 1 from event_types where user_id = ${userId} and slug = ${slug} and id <> ${except.eventTypeId ?? 0}`;
  const [b] = await sql`select 1 from landing_pages where user_id = ${userId} and slug = ${slug} and id <> ${except.landingId ?? 0}`;
  return !!(a || b);
}

interface Pass {
  k: "lp";
  /** landing page id */
  p: number;
  /** booking link id */
  e: number;
  /** early and late hours, when unlocked */
  ah: { start: string; end: string } | null;
  /** answers */
  a: { q: string; a: string }[];
  /** guest's time zone */
  z: string;
}

export class LandingError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

export interface StartInput {
  picks: string[];
  timeZone: string;
  /** The guest ticked "I've cleared an early or late time". */
  cleared: boolean;
  passcode: string;
}

/**
 * Follow the guest's answers and hand back the booking link address with a
 * signed pass. Early and late times are only unlocked when this path allows
 * them, the guest is on another clock (if required), ticked the box, and gave
 * the right code (if one is set).
 */
export async function startFromLanding(page: LandingPage, handle: string | null, input: StartInput): Promise<{ url: string; afterHours: boolean }> {
  if (!page.active) throw new LandingError("This page is turned off.", 404);
  const result = walk(page.flow, input.picks.map(String));
  if (!result) throw new LandingError("Please answer each question.");
  const sql = await db();
  const [t] = await sql<{ slug: string; active: boolean }[]>`
    select slug, active from event_types where id = ${result.end.eventTypeId} and user_id = ${page.user_id}`;
  if (!t?.active) throw new LandingError("That booking link is not available right now.", 404);

  const zone = validZone(input.timeZone) ? input.timeZone : "";
  const { time_zone: hostZone } = await getSettings(page.user_id);
  const ah = result.end.afterHours;
  let unlocked = false;
  if (ah.enabled && input.cleared && zone && (!ah.otherZoneOnly || differentClock(zone, hostZone))) {
    if (ah.passcode) {
      const given = String(input.passcode ?? "").trim();
      if (!given || !safeEqual(given.toLowerCase(), ah.passcode.toLowerCase())) {
        throw new LandingError("That code does not match. Check with your host, or leave the box unticked to see regular times.");
      }
    }
    unlocked = true;
  }
  const pass: Pass = {
    k: "lp",
    p: page.id,
    e: result.end.eventTypeId,
    ah: unlocked ? { start: ah.start, end: ah.end } : null,
    a: result.answers,
    z: zone,
  };
  const token = sign(pass, passSecret(), PASS_TTL);
  return { url: `${linkPath(handle, t.slug)}?lp=${encodeURIComponent(token)}`, afterHours: unlocked };
}

export interface LandingContext {
  pageId: number;
  pageTitle: string;
  afterHours: { start: string; end: string } | null;
  answers: { q: string; a: string }[];
  zone: string;
}

/** Check a pass for this booking link. Null when missing, expired, or for another link. */
export async function readPass(token: string | null | undefined, t: Pick<EventType, "id" | "user_id">): Promise<LandingContext | null> {
  if (!token || token.length > 6000) return null;
  const pass = verify<Pass>(token, passSecret());
  if (!pass || pass.k !== "lp" || pass.e !== t.id) return null;
  const sql = await db();
  const [page] = await sql<{ title: string; active: boolean }[]>`
    select title, active from landing_pages where id = ${pass.p} and user_id = ${t.user_id}`;
  if (!page?.active) return null;
  return {
    pageId: pass.p,
    pageTitle: page.title,
    afterHours: pass.ah,
    answers: Array.isArray(pass.a) ? pass.a.slice(0, 10).map((x) => ({ q: String(x.q).slice(0, 160), a: String(x.a).slice(0, 80) })) : [],
    zone: validZone(pass.z) ? pass.z : "",
  };
}

/** Slot rules for a link, with early and late hours added when a pass unlocked them. */
export function rulesWithPass(t: EventType, ctx: LandingContext | null) {
  const rules = rulesFor(t);
  return ctx?.afterHours ? { ...rules, weeklyHours: widenHours(rules.weeklyHours, ctx.afterHours) } : rules;
}
