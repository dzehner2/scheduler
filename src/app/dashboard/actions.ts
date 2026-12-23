"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { addFriend, FriendLimitError, INVITE_COOKIE, inviterFor, markCaughtUp, MAX_FRIENDS, newInviteToken, removeFriend, setCadence, setHideOperator, setSharing, setWeeklyNote, snoozeNudge } from "@/lib/phonebook";
import { validCadence } from "@/lib/overdue";
import { buildWeeklyNote, emailEnabled, sendEmail } from "@/lib/weeklyNote";
import { DateTime } from "luxon";
import { redirect } from "next/navigation";
import { ownsAccount, syncCalendars } from "@/lib/accounts";
import { cancelBooking, getBooking } from "@/lib/booking";
import { db } from "@/lib/db";
import { getSettings, isHex, RESERVED_SLUGS } from "@/lib/eventTypes";
import { slugInUse } from "@/lib/landing";
import { FlowError, MAX_INTRO, validateFlow } from "@/lib/landingFlow";
import { endSession, requireAdmin, requireUser } from "@/lib/session";
import { validHandle } from "@/lib/users";
import { customId, isVibe, matchVibe } from "@/lib/vibes";
import { addUserVibe, designVibe, dreamUpVibe as dreamUp } from "@/lib/vibeDesigner";
import { loadDesign } from "@/lib/vibeResolve";
import { todayFor } from "@/lib/checkins";
import { isScale } from "@/lib/wellbeing";
import { MAX_ANSWER, MAX_NOTE } from "@/lib/personalize";
import { QUOTES } from "@/lib/quotes";

/** Only "rotate" or a clip id from our verified list can be stored. */
const safeQuote = (v: string) => (v === "rotate" || QUOTES.some((q) => q.clip.id === v) ? v : "rotate");
import { parseHHMM, type WeeklyHours } from "@/lib/slots";
import { canAdd, canUse, foundingOpen, isPlan, newPlusFeatures, type PlusFeature } from "@/lib/planRules";
import { foundingTaken, markPlusInterest, planState, planUsage, setPlansEnforced, setUserPlan } from "@/lib/plans";

const int = (v: FormDataEntryValue | null, min: number, max: number, label: string): number => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw new Error(`${label} must be a whole number from ${min} to ${max}.`);
  return n;
};


class LimitError extends Error {
  constructor(public feature: PlusFeature) {
    super(feature);
  }
}

// ---------- Calendars and settings ----------

export async function toggleCalendar(form: FormData) {
  const me = await requireUser();
  const sql = await db();
  await sql`
    update calendars set check_conflicts = ${form.get("checked") === "1"}
    where account_id = ${Number(form.get("accountId"))} and google_id = ${String(form.get("googleId"))}
      and account_id in (select id from accounts where user_id = ${me.id})`;
  revalidatePath("/dashboard", "layout");
}

export async function saveSettings(form: FormData) {
  const me = await requireUser();
  const sql = await db();
  const tz = String(form.get("time_zone") ?? "");
  if (!Intl.supportedValuesOf("timeZone").includes(tz) && tz !== "UTC") {
    redirect("/dashboard/calendars?error=Unknown+time+zone");
  }
  const [accountId, ...rest] = String(form.get("booking_calendar") ?? "").split("|");
  const calendarId = rest.join("|");
  const [cal] = await sql<{ access_role: string }[]>`
    select c.access_role from calendars c join accounts a on a.id = c.account_id
    where c.account_id = ${Number(accountId)} and c.google_id = ${calendarId} and a.user_id = ${me.id}`;
  if (!cal || !["owner", "writer"].includes(cal.access_role)) {
    redirect("/dashboard/calendars?error=Pick+a+booking+calendar+you+can+edit");
  }
  const name = String(form.get("display_name") ?? "").trim().slice(0, 120);
  await sql`
    insert into user_settings (user_id, display_name, time_zone, booking_account_id, booking_calendar_id)
    values (${me.id}, ${name}, ${tz}, ${Number(accountId)}, ${calendarId})
    on conflict (user_id) do update set display_name = excluded.display_name, time_zone = excluded.time_zone,
      booking_account_id = excluded.booking_account_id, booking_calendar_id = excluded.booking_calendar_id`;
  revalidatePath("/dashboard", "layout");
  redirect("/dashboard/calendars?saved=1");
}

export async function refreshCalendars(form: FormData) {
  const me = await requireUser();
  const accountId = Number(form.get("accountId"));
  if (!(await ownsAccount(me.id, accountId))) return;
  try {
    await syncCalendars(accountId);
  } catch (err) {
    redirect(`/dashboard/calendars?error=${encodeURIComponent(err instanceof Error ? err.message : "Refresh failed")}`);
  }
  revalidatePath("/dashboard", "layout");
}

export async function disconnectAccount(form: FormData) {
  const me = await requireUser();
  const sql = await db();
  const id = Number(form.get("accountId"));
  if (!(await ownsAccount(me.id, id))) return;
  const [s] = await sql<{ booking_account_id: number | null }[]>`select booking_account_id from user_settings where user_id = ${me.id}`;
  if (s?.booking_account_id === id) {
    redirect("/dashboard/calendars?error=That+account+holds+your+booking+calendar.+Pick+a+different+booking+calendar+first.");
  }
  const links = await sql<{ title: string }[]>`select title from event_types where booking_account_id = ${id} and user_id = ${me.id}`;
  if (links.length) {
    const names = links.map((l) => l.title).join(", ");
    redirect(`/dashboard/calendars?error=${encodeURIComponent(`That account holds the booking calendar for: ${names}. Change those links first.`)}`);
  }
  await sql`delete from accounts where id = ${id} and user_id = ${me.id}`;
  revalidatePath("/dashboard", "layout");
}

// ---------- Booking links (event types) ----------

export async function saveEventType(form: FormData) {
  const me = await requireUser();
  const sql = await db();
  const id = form.get("id") ? Number(form.get("id")) : null;
  const back = `/dashboard/event-types/${id ?? "new"}`;

  let newId: number | null = null;
  let values;
  try {
    const title = String(form.get("title") ?? "").trim();
    if (!title || title.length > 120) throw new Error("Please give the booking link a name.");
    const slug = String(form.get("slug") ?? "").trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9-]{1,48}$/.test(slug) || RESERVED_SLUGS.has(slug)) {
      throw new Error("The link address can use lowercase letters, numbers and dashes (2 to 49 characters).");
    }
    const weekly: WeeklyHours = {};
    for (let d = 1 as 1 | 2 | 3 | 4 | 5 | 6 | 7; d <= 7; d++) {
      if (form.get(`day_${d}_on`) !== "on") continue;
      const start = String(form.get(`day_${d}_start`) ?? "");
      const end = String(form.get(`day_${d}_end`) ?? "");
      const s = parseHHMM(start);
      const e = parseHHMM(end);
      if (e.hour * 60 + e.minute <= s.hour * 60 + s.minute) throw new Error("Each day's end time must be after its start time.");
      weekly[d] = [{ start, end }];
    }
    const kind = form.get("kind") === "group" ? "group" : "one_on_one";
    if (kind === "one_on_one" && Object.keys(weekly).length === 0) throw new Error("Choose at least one day you are available.");
    const { time_zone: tz } = await getSettings(me.id);
    let group_start: Date | null = null;
    let capacity: number | null = null;
    if (kind === "group") {
      const local = DateTime.fromISO(String(form.get("group_start") ?? ""), { zone: tz });
      if (!local.isValid) throw new Error("Pick the date and time of the group session.");
      group_start = local.toJSDate();
      capacity = int(form.get("capacity"), 1, 100, "Seats");
    }
    const httpsUrl = (key: string, label: string) => {
      const v = String(form.get(key) ?? "").trim();
      if (!v) return "";
      if (!/^https:\/\/\S+$/.test(v) || v.length > 500) throw new Error(`${label} must start with https://`);
      return v;
    };
    const payment_url = httpsUrl("payment_url", "The payment link");
    const payment_url_after = httpsUrl("payment_url_after", "The later payment link");
    const switchRaw = String(form.get("payment_switch_at") ?? "").trim();
    let payment_switch_at: Date | null = null;
    if (switchRaw) {
      const d = DateTime.fromISO(switchRaw, { zone: tz }).startOf("day");
      if (!d.isValid) throw new Error("The price change date is not valid.");
      if (!payment_url_after) throw new Error("Add the payment link to use after the price change.");
      payment_switch_at = d.toJSDate();
    }
    const prep_url = httpsUrl("prep_url", "The before-we-meet link");
    const prep = {
      prep_url,
      prep_label: String(form.get("prep_label") ?? "").trim().slice(0, 60),
      prep_note: String(form.get("prep_note") ?? "").trim().slice(0, 200),
    };
    if (await slugInUse(me.id, slug, { eventTypeId: id ?? 0 })) throw new Error("You already have a booking link or landing page at that address.");
    const payment = {
      payment_url,
      payment_label: String(form.get("payment_label") ?? "").trim().slice(0, 20),
      payment_url_after,
      payment_label_after: String(form.get("payment_label_after") ?? "").trim().slice(0, 20),
      payment_switch_at,
      payment_recurring: !!payment_url && form.get("payment_recurring") === "on",
    };
    const location_type = String(form.get("location_type"));
    if (!["meet", "phone", "in_person", "custom"].includes(location_type)) throw new Error("Choose a location.");
    const capRaw = String(form.get("daily_cap") ?? "").trim();
    const theme = form.get("theme") === "brand" ? "brand" : "playdate";
    const color = (key: string, label: string) => {
      const v = String(form.get(key) ?? "").trim();
      if (theme === "brand" && !isHex(v)) throw new Error(`${label} must be a color like #117A4F.`);
      return isHex(v) ? v.toUpperCase() : "";
    };
    const logo = String(form.get("brand_logo_url") ?? "").trim();
    if (logo && (!/^https:\/\/\S+$/.test(logo) || logo.length > 500)) {
      throw new Error("The logo address must start with https://");
    }
    const target = String(form.get("booking_calendar") ?? "");
    let booking_account_id: number | null = null;
    let booking_calendar_id: string | null = null;
    if (target) {
      const [acct, ...rest] = target.split("|");
      const [cal] = await sql<{ access_role: string }[]>`
        select c.access_role from calendars c join accounts a on a.id = c.account_id
        where c.account_id = ${Number(acct)} and c.google_id = ${rest.join("|")} and a.user_id = ${me.id}`;
      if (!cal || !["owner", "writer"].includes(cal.access_role)) throw new Error("Pick a booking calendar you can edit.");
      booking_account_id = Number(acct);
      booking_calendar_id = rest.join("|");
    }
    // Extra calendars for silent copies: must be this user's own editable calendars.
    const extraKeys = [...new Set(form.getAll("extra_calendar").map(String))].slice(0, 10);
    const extra_calendars: { account_id: number; calendar_id: string }[] = [];
    for (const key of extraKeys) {
      const [acct, ...rest] = key.split("|");
      const calId = rest.join("|");
      const [ok] = await sql`
        select 1 from calendars c join accounts a on a.id = c.account_id
        where c.account_id = ${Number(acct)} and c.google_id = ${calId} and a.user_id = ${me.id}
          and c.access_role in ('owner', 'writer')`;
      if (!ok) throw new Error("Pick extra calendars you can edit.");
      if (Number(acct) === booking_account_id && calId === booking_calendar_id) continue;
      extra_calendars.push({ account_id: Number(acct), calendar_id: calId });
    }
    const brand = {
      theme,
      brand_name: String(form.get("brand_name") ?? "").trim().slice(0, 120),
      brand_primary: color("brand_primary", "Main color"),
      brand_dark: color("brand_dark", "Text color"),
      brand_bg: color("brand_bg", "Background color"),
      brand_logo_url: logo,
    };

    values = {
      title,
      slug,
      description: String(form.get("description") ?? "").trim().slice(0, 2000),
      duration_min: int(form.get("duration_min"), 5, 480, "Duration"),
      buffer_before_min: int(form.get("buffer_before_min"), 0, 240, "Buffer before"),
      buffer_after_min: int(form.get("buffer_after_min"), 0, 240, "Buffer after"),
      min_notice_min: Math.round(Number(form.get("min_notice_hours")) * 60),
      max_days_ahead: int(form.get("max_days_ahead"), 1, 365, "Days ahead"),
      slot_interval_min: int(form.get("slot_interval_min"), 5, 240, "Start time interval"),
      daily_cap: capRaw === "" ? null : int(capRaw, 1, 50, "Daily limit"),
      weekly_hours: sql.json(weekly as never),
      location_type,
      location_detail: String(form.get("location_detail") ?? "").trim().slice(0, 500),
      active: form.get("active") === "on",
      ...brand,
      booking_account_id,
      booking_calendar_id,
      extra_calendars: sql.json(extra_calendars as never),
      ...payment,
      ...prep,
      kind,
      group_start,
      capacity,
    };
    if (!Number.isFinite(values.min_notice_min) || values.min_notice_min < 0 || values.min_notice_min > 60 * 24 * 30) {
      throw new Error("Minimum notice must be between 0 and 720 hours.");
    }
    // Plan limits: a new link past the Free allowance, or a Plus feature newly switched on.
    const plan = await planState(me.id);
    if (!id && !canAdd(plan, "links", (await planUsage(me.id)).links)) throw new LimitError("links");
    const [old] = id
      ? await sql<{ theme: string; payment_url: string; kind: string }[]>`
          select theme, payment_url, kind from event_types where id = ${id} and user_id = ${me.id}`
      : [];
    const blocked = newPlusFeatures(
      plan,
      { branded: theme === "brand", payment: !!payment_url || !!payment_url_after, group: kind === "group" },
      old ? { branded: old.theme === "brand", payment: !!old.payment_url, group: old.kind === "group" } : null,
    );
    if (blocked.length) throw new LimitError(blocked[0]);
  } catch (err) {
    if (err instanceof LimitError) redirect(`${back}?limit=${err.feature}`);
    redirect(`${back}?error=${encodeURIComponent(err instanceof Error ? err.message : "Invalid input")}`);
  }

  try {
    if (id) {
      const updated = await sql`update event_types set ${sql(values)} where id = ${id} and user_id = ${me.id}`;
      if (updated.count === 0) throw new Error("not found");
    } else {
      const [created] = await sql<{ id: number }[]>`insert into event_types ${sql({ ...values, user_id: me.id })} returning id`;
      newId = created.id;
    }
  } catch (err) {
    const code = (err as { code?: string }).code;
    const msg = code === "23505" ? "You already have a booking link at that address." : "Could not save.";
    redirect(`${back}?error=${encodeURIComponent(msg)}`);
  }
  revalidatePath("/dashboard/event-types");
  // New links go straight to the "Make it personal" step.
  redirect(newId ? `/dashboard/event-types/${newId}/personalize?new=1` : "/dashboard/event-types?saved=1");
}

export async function deleteEventType(form: FormData) {
  const me = await requireUser();
  const sql = await db();
  await sql`delete from event_types where id = ${Number(form.get("id"))} and user_id = ${me.id}`;
  revalidatePath("/dashboard/event-types");
  redirect("/dashboard/event-types");
}

// ---------- Bookings ----------

export async function cancelBookingAction(form: FormData) {
  const me = await requireUser();
  const b = await getBooking(String(form.get("id")));
  if (b && b.user_id === me.id) {
    try {
      await cancelBooking(b);
    } catch (err) {
      redirect(`/dashboard?error=${encodeURIComponent(err instanceof Error ? err.message : "Cancel failed")}`);
    }
  }
  revalidatePath("/dashboard");
}

// ---------- Waitlist ----------

export async function removeWaitlistEntry(form: FormData) {
  await requireAdmin();
  const sql = await db();
  await sql`delete from waitlist where id = ${Number(form.get("id"))}`;
  revalidatePath("/dashboard/waitlist");
}

// ---------- Your address (handle) ----------

export async function saveHandle(form: FormData) {
  const me = await requireUser();
  const handle = String(form.get("handle") ?? "").trim().toLowerCase();
  if (!validHandle(handle)) {
    redirect("/dashboard/calendars?error=" + encodeURIComponent("Your address can use lowercase letters, numbers and dashes (2 to 31 characters)."));
  }
  const sql = await db();
  try {
    await sql`update users set handle = ${handle} where id = ${me.id}`;
  } catch {
    redirect("/dashboard/calendars?error=" + encodeURIComponent("That address is taken. Try another."));
  }
  revalidatePath("/dashboard", "layout");
  redirect("/dashboard/calendars?saved=1");
}

// ---------- Users (admin) ----------

export async function saveSignupLimit(form: FormData) {
  await requireAdmin();
  const n = Number(form.get("signup_limit"));
  if (!Number.isInteger(n) || n < 0 || n > 100) {
    redirect("/dashboard/users?error=" + encodeURIComponent("Open spots must be a whole number from 0 to 100."));
  }
  const sql = await db();
  await sql`update settings set signup_limit = ${n} where id = 1`;
  revalidatePath("/dashboard/users");
  redirect("/dashboard/users?saved=1");
}

export async function removeUser(form: FormData) {
  const me = await requireAdmin();
  const id = Number(form.get("id"));
  const sql = await db();
  // Owners (admins) cannot be removed here; only regular users.
  await sql`delete from users where id = ${id} and role = 'user' and id <> ${me.id}`;
  revalidatePath("/dashboard/users");
}

export async function deleteMyAccount() {
  const me = await requireUser();
  if (me.role === "admin") redirect("/dashboard/calendars?error=" + encodeURIComponent("Owners cannot delete their account here."));
  const sql = await db();
  await sql`delete from users where id = ${me.id} and role = 'user'`;
  await endSession();
  redirect("/");
}

// ---------- Vibe ----------

export async function saveFavoriteShow(form: FormData) {
  const me = await requireUser();
  const show = String(form.get("favorite_show") ?? "").trim().slice(0, 120);
  if (!show) redirect("/dashboard/welcome?error=" + encodeURIComponent("Tell us a show, any show."));
  // A built-in vibe if one fits; otherwise design a new one for this show.
  const matched = matchVibe(show);
  let vibe: string = matched ?? "mall";
  let outcome = matched ? "match" : "nomatch";
  if (!matched) {
    const designId = await designVibe(show, me.id);
    if (designId) {
      vibe = `custom:${designId}`;
      outcome = "designed";
    }
  }
  const sql = await db();
  await sql`
    insert into user_settings (user_id, favorite_show, vibe, custom_vibe)
    values (${me.id}, ${show}, ${vibe}, ${outcome === "designed" ? vibe : ""})
    on conflict (user_id) do update set favorite_show = excluded.favorite_show, vibe = excluded.vibe,
      custom_vibe = case when excluded.custom_vibe <> '' then excluded.custom_vibe else user_settings.custom_vibe end`;
  if (outcome === "designed") await addUserVibe(me.id, customId(vibe)!);
  revalidatePath("/", "layout");
  redirect(`/dashboard/welcome?step=vibe&outcome=${outcome}`);
}

export async function saveVibe(form: FormData) {
  const me = await requireUser();
  const vibe = String(form.get("vibe") ?? "");
  const cid = customId(vibe);
  const sql = await db();
  if (cid) {
    // Only the user's own designed vibes can be picked this way.
    const [own] = await sql`select 1 from user_vibes where user_id = ${me.id} and design_id = ${cid}`;
    if (!own || !(await loadDesign(cid))) {
      redirect("/dashboard/calendars?error=" + encodeURIComponent("Pick one of the vibes."));
    }
  } else if (!isVibe(vibe)) {
    redirect("/dashboard/calendars?error=" + encodeURIComponent("Pick one of the vibes."));
  }
  await sql`
    insert into user_settings (user_id, vibe) values (${me.id}, ${vibe})
    on conflict (user_id) do update set vibe = excluded.vibe`;
  revalidatePath("/", "layout");
  redirect(String(form.get("next") ?? "") === "welcome" ? "/dashboard/calendars?welcome=1" : "/dashboard/calendars?saved=1");
}

/** "Dream up a vibe": Claude designs a new look from any idea and adds it to the picker, ready to preview. */
export async function dreamUpVibe(form: FormData) {
  const me = await requireUser();
  if (!canUse(await planState(me.id), "vibes")) redirect("/dashboard/calendars?limit=vibes#vibe");
  const result = await dreamUp(String(form.get("idea") ?? ""), me.id);
  if ("error" in result) redirect("/dashboard/calendars?vibeerror=" + encodeURIComponent(result.error) + "#vibe");
  revalidatePath("/dashboard", "layout");
  redirect(`/dashboard/calendars?newvibe=custom:${result.id}#vibe`);
}

// ---------- Daily check-in (private to each user) ----------

export async function saveCheckIn(form: FormData) {
  const me = await requireUser();
  const day = await todayFor(me.id);
  const sql = await db();
  const back = String(form.get("back") ?? "/dashboard");
  const safeBack = back.startsWith("/dashboard") ? back : "/dashboard";
  if (form.get("skip") === "1") {
    await sql`
      insert into user_checkins (user_id, day, skipped) values (${me.id}, ${day}, true)
      on conflict (user_id, day) do update set skipped = true, energy = null, stress = null, mood = null`;
  } else {
    const [energy, stress, mood] = ["energy", "stress", "mood"].map((k) => Number(form.get(k)));
    if (![energy, stress, mood].every(isScale)) redirect(`${safeBack}?error=${encodeURIComponent("Pick an answer for all three questions.")}`);
    await sql`
      insert into user_checkins (user_id, day, energy, stress, mood) values (${me.id}, ${day}, ${energy}, ${stress}, ${mood})
      on conflict (user_id, day) do update set energy = excluded.energy, stress = excluded.stress, mood = excluded.mood, skipped = false`;
  }
  // Keep only the last 30 days.
  await sql`delete from user_checkins where user_id = ${me.id} and day < ${day}::date - 30`;
  revalidatePath("/dashboard", "layout");
  redirect(safeBack === "/dashboard" ? "/dashboard?checkin=1" : safeBack);
}

export async function redoCheckIn() {
  const me = await requireUser();
  const sql = await db();
  await sql`delete from user_checkins where user_id = ${me.id} and day = ${await todayFor(me.id)}`;
  revalidatePath("/dashboard", "layout");
  redirect("/dashboard");
}

// ---------- Personal touches ----------

export async function savePersonal(form: FormData) {
  const me = await requireUser();
  const id = Number(form.get("id"));
  const on = (k: string) => form.get(k) === "on";
  const picked = String(form.get("common_prompt") ?? "").trim();
  const prompt = String(form.get("common_prompt_custom") ?? "").trim() || (picked === "__custom" ? "" : picked);
  const values = {
    personal_mood: on("personal_mood"),
    personal_common: on("personal_common"),
    common_prompt: prompt.slice(0, 80),
    common_host_answer: String(form.get("common_host_answer") ?? "").trim().slice(0, MAX_ANSWER),
    personal_note: on("personal_note_on") ? String(form.get("personal_note") ?? "").trim().slice(0, MAX_NOTE) : "",
    personal_goal: on("personal_goal"),
    personal_walk: on("personal_walk"),
    personal_quote: on("personal_quote_on") ? safeQuote(String(form.get("personal_quote") ?? "rotate")) : "",
    personalized: true,
  };
  if (values.personal_common && (!values.common_prompt || !values.common_host_answer)) {
    redirect(`/dashboard/event-types/${id}/personalize?error=${encodeURIComponent("For common ground, pick a topic and add your own answer.")}`);
  }
  const sql = await db();
  await sql`update event_types set ${sql(values)} where id = ${id} and user_id = ${me.id}`;
  revalidatePath("/dashboard/event-types");
  redirect("/dashboard/event-types?saved=1");
}

export async function setBugStatus(form: FormData) {
  await requireAdmin();
  const id = Number(form.get("id"));
  const status = form.get("status") === "busted" ? "busted" : "open";
  const sql = await db();
  await sql`update bug_reports set status = ${status} where id = ${id}`;
  revalidatePath("/dashboard/bugs");
}

// ---------- The Phone Book ----------

export async function setPhonebookSharing(form: FormData) {
  const me = await requireUser();
  await setSharing(me.id, form.get("on") === "1");
  revalidatePath("/dashboard/phonebook");
  redirect(`/dashboard/phonebook?sharing=${form.get("on") === "1" ? "on" : "off"}`);
}

export async function makePhonebookLink() {
  const me = await requireUser();
  await newInviteToken(me.id);
  revalidatePath("/dashboard/phonebook");
  redirect("/dashboard/phonebook?newlink=1#invite");
}

async function clearInvite() {
  (await cookies()).delete(INVITE_COOKIE);
}

export async function acceptPhonebookInvite(form: FormData) {
  const me = await requireUser();
  const token = String(form.get("token") ?? "");
  await clearInvite();
  const inviter = await inviterFor(token);
  if (!inviter) redirect("/dashboard/phonebook?pberror=" + encodeURIComponent("That Phone Book link has expired. Ask your friend for a new one."));
  if (inviter.id === me.id) redirect("/dashboard/phonebook?pberror=" + encodeURIComponent("That's your own Phone Book link. Send it to a friend."));
  try {
    await addFriend(me.id, inviter.id);
  } catch (err) {
    if (err instanceof FriendLimitError) {
      redirect("/dashboard/phonebook?pberror=" + encodeURIComponent(`A Phone Book holds up to ${MAX_FRIENDS} friends for now.`));
    }
    throw err;
  }
  if (form.get("share") === "1") await setSharing(me.id, true);
  revalidatePath("/dashboard/phonebook");
  redirect(`/dashboard/phonebook?added=${encodeURIComponent(inviter.name)}`);
}

export async function declinePhonebookInvite() {
  await requireUser();
  await clearInvite();
  redirect("/dashboard/phonebook");
}

export async function removePhonebookFriend(form: FormData) {
  const me = await requireUser();
  const id = Number(form.get("friendId"));
  if (Number.isInteger(id)) await removeFriend(me.id, id);
  revalidatePath("/dashboard/phonebook");
  redirect("/dashboard/phonebook?removed=1");
}

// ---------- Overdue nudges, the weekly note and the operator ----------

const friendIdFrom = (form: FormData) => {
  const id = Number(form.get("friendId"));
  return Number.isInteger(id) && id > 0 ? id : null;
};

export async function setNudgeCadence(form: FormData) {
  const me = await requireUser();
  const id = friendIdFrom(form);
  const weeks = Number(form.get("weeks"));
  if (id && validCadence(weeks)) await setCadence(me.id, id, weeks);
  revalidatePath("/dashboard/phonebook");
  redirect("/dashboard/phonebook?saved=nudge");
}

export async function caughtUp(form: FormData) {
  const me = await requireUser();
  const id = friendIdFrom(form);
  if (id) await markCaughtUp(me.id, id);
  revalidatePath("/dashboard", "layout");
  redirect("/dashboard/phonebook?caughtup=1");
}

export async function snoozeFriend(form: FormData) {
  const me = await requireUser();
  const id = friendIdFrom(form);
  if (id) await snoozeNudge(me.id, id);
  revalidatePath("/dashboard", "layout");
  redirect("/dashboard/phonebook?snoozed=1");
}

export async function setWeeklyNoteAction(form: FormData) {
  const me = await requireUser();
  const on = form.get("on") === "1";
  await setWeeklyNote(me.id, on);
  revalidatePath("/dashboard/phonebook");
  redirect(`/dashboard/phonebook?weekly=${on ? "on" : "off"}#weekly`);
}

export async function setOperatorShown(form: FormData) {
  const me = await requireUser();
  const show = form.get("show") === "1";
  await setHideOperator(me.id, !show);
  revalidatePath("/dashboard/phonebook");
  redirect(`/dashboard/phonebook?operator=${show ? "back" : "gone"}`);
}

export async function sendMyWeeklyNote() {
  const me = await requireUser();
  if (!emailEnabled()) redirect("/dashboard/phonebook/weekly-note");
  const note = await buildWeeklyNote(me.id);
  if (!note) redirect("/dashboard/phonebook/weekly-note");
  try {
    await sendEmail({ to: me.email, subject: note.subject, text: note.text, html: note.html });
  } catch (err) {
    console.error("Test weekly note failed", err);
    redirect("/dashboard/phonebook/weekly-note?error=" + encodeURIComponent("The email didn't go out. Check the email settings and try again."));
  }
  redirect("/dashboard/phonebook/weekly-note?sent=1");
}

// ---------- Landing pages ----------

export async function saveLandingPage(form: FormData) {
  const me = await requireUser();
  const sql = await db();
  const id = form.get("id") ? Number(form.get("id")) : null;
  const back = `/dashboard/event-types/landing/${id ?? "new"}`;
  let values;
  try {
    const title = String(form.get("title") ?? "").trim();
    if (!title || title.length > 120) throw new Error("Please give the page a name.");
    const slug = String(form.get("slug") ?? "").trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9-]{1,48}$/.test(slug) || RESERVED_SLUGS.has(slug)) {
      throw new Error("The page address can use lowercase letters, numbers and dashes (2 to 49 characters).");
    }
    if (await slugInUse(me.id, slug, { landingId: id ?? 0 })) throw new Error("You already have a booking link or landing page at that address.");
    const intro = String(form.get("intro") ?? "").trim();
    if (intro.length > MAX_INTRO) throw new Error(`The intro can be up to ${MAX_INTRO} characters.`);
    let raw: unknown;
    try {
      raw = JSON.parse(String(form.get("flow") ?? ""));
    } catch {
      throw new Error("Something went wrong with the questions. Please reload and try again.");
    }
    const links = await sql<{ id: number }[]>`select id from event_types where user_id = ${me.id}`;
    const flow = validateFlow(raw, links.map((l) => l.id));
    values = { title, slug, intro, flow: sql.json(flow as never), active: form.get("active") === "on" };
  } catch (err) {
    const msg = err instanceof FlowError || err instanceof Error ? err.message : "Invalid input";
    redirect(`${back}?error=${encodeURIComponent(msg)}`);
  }
  try {
    if (id) {
      const updated = await sql`update landing_pages set ${sql(values)} where id = ${id} and user_id = ${me.id}`;
      if (updated.count === 0) throw new Error("not found");
    } else {
      await sql`insert into landing_pages ${sql({ ...values, user_id: me.id })}`;
    }
  } catch (err) {
    const code = (err as { code?: string }).code;
    redirect(`${back}?error=${encodeURIComponent(code === "23505" ? "You already have a page at that address." : "Could not save.")}`);
  }
  revalidatePath("/dashboard/event-types");
  redirect("/dashboard/event-types?saved=1");
}

export async function deleteLandingPage(form: FormData) {
  const me = await requireUser();
  const sql = await db();
  await sql`delete from landing_pages where id = ${Number(form.get("id"))} and user_id = ${me.id}`;
  revalidatePath("/dashboard/event-types");
  redirect("/dashboard/event-types");
}

// ---------- Plans (owner only) ----------

export async function savePlanSettings(form: FormData) {
  await requireAdmin();
  await setPlansEnforced(form.get("enforced") === "on");
  revalidatePath("/dashboard", "layout");
  redirect("/dashboard/users?saved=1");
}

export async function saveUserPlan(form: FormData) {
  await requireAdmin();
  const plan = String(form.get("plan") ?? "");
  if (!isPlan(plan)) redirect("/dashboard/users?error=" + encodeURIComponent("Pick a plan."));
  const id = Number(form.get("id"));
  if (plan === "founding" && (await planState(id)).plan !== "founding" && !foundingOpen(await foundingTaken())) {
    redirect("/dashboard/users?error=" + encodeURIComponent("Founding is closed: the spots are taken or the deadline has passed."));
  }
  await setUserPlan(id, plan);
  revalidatePath("/dashboard/users");
  redirect("/dashboard/users?saved=1");
}

/** "Tell me when Plus opens": records interest only; nothing is charged or sent. */
export async function wantPlus() {
  const me = await requireUser();
  await markPlusInterest(me.id);
  redirect("/pricing?interest=1");
}
