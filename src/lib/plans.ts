import { db } from "./db";
import { isPlan, type Plan, type PlanState } from "./planRules";

/** Current plan rules for one user. */
export async function planState(userId: number): Promise<PlanState> {
  const sql = await db();
  const [row] = await sql<{ plan: string; role: string; enforced: boolean }[]>`
    select u.plan, u.role, coalesce(s.plans_enforced, false) as enforced
    from users u left join settings s on s.id = 1 where u.id = ${userId}`;
  return {
    plan: row && isPlan(row.plan) ? row.plan : "free",
    isOwner: row?.role === "admin",
    enforced: !!row?.enforced,
  };
}

export async function plansEnforced(): Promise<boolean> {
  const sql = await db();
  const [row] = await sql<{ enforced: boolean }[]>`select plans_enforced as enforced from settings where id = 1`;
  return !!row?.enforced;
}

export async function setPlansEnforced(on: boolean): Promise<void> {
  const sql = await db();
  await sql`update settings set plans_enforced = ${on} where id = 1`;
}

export async function setUserPlan(userId: number, plan: Plan): Promise<void> {
  const sql = await db();
  await sql`update users set plan = ${plan} where id = ${userId}`;
}

/** How many founding spots are taken. */
export async function foundingTaken(): Promise<number> {
  const sql = await db();
  const [row] = await sql<{ n: number }[]>`select count(*)::int as n from users where plan = 'founding'`;
  return row?.n ?? 0;
}

export async function markPlusInterest(userId: number): Promise<void> {
  const sql = await db();
  await sql`update users set plus_interest_at = coalesce(plus_interest_at, now()) where id = ${userId}`;
}

export interface PlanUsage {
  calendars: number;
  links: number;
  draftsThisMonth: number;
}

export async function planUsage(userId: number, timeZone = "UTC"): Promise<PlanUsage> {
  const sql = await db();
  const [r] = await sql<PlanUsage[]>`
    select
      (select count(*)::int from accounts where user_id = ${userId}) as calendars,
      (select count(*)::int from event_types where user_id = ${userId}) as links,
      (select coalesce(sum(invites), 0)::int from ai_usage_daily
        where user_id = ${userId} and day >= date_trunc('month', (now() at time zone ${timeZone}))::date) as "draftsThisMonth"`;
  return r;
}

export async function hasAccount(userId: number, email: string): Promise<boolean> {
  const sql = await db();
  const rows = await sql`select 1 from accounts where user_id = ${userId} and email = ${email.toLowerCase()}`;
  return rows.length > 0;
}
