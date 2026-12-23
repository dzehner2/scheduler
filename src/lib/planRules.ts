/**
 * Plan rules: what Free, Plus and Founding include. Pure, no DB, so it is easy to test.
 * Prices live here too so the pricing page and any upgrade prompt quote the same numbers.
 */

export type Plan = "free" | "plus" | "founding";
export const PLANS: Plan[] = ["free", "plus", "founding"];

export const PRICES = {
  plusMonthly: 8,
  plusYearly: 60,
  foundingYearly: 40,
  foundingSpots: 100,
  foundingEnds: "March 19, 2027",
} as const;

/** Founding closes at the end of March 19, 2027, Pacific time (PDT), or when the spots run out. */
export const FOUNDING_CLOSES_AT = new Date("2027-03-20T07:00:00Z");

export const foundingSpotsLeft = (taken: number) => Math.max(0, PRICES.foundingSpots - taken);

/** Can one more person become a founding member? */
export const foundingOpen = (taken: number, now: Date = new Date()) =>
  foundingSpotsLeft(taken) > 0 && now.getTime() < FOUNDING_CLOSES_AT.getTime();

export const PLAN_LABEL: Record<Plan, string> = { free: "Free", plus: "Plus", founding: "Founding member" };

export interface Limits {
  calendars: number | null; // null = unlimited
  links: number | null;
  aiDraftsPerMonth: number | null; // Plus still has the daily cap in inviteWriter
}

export const FREE_LIMITS: Limits = { calendars: 2, links: 3, aiDraftsPerMonth: 5 };
const UNLIMITED: Limits = { calendars: null, links: null, aiDraftsPerMonth: null };

/** Features only on Plus (and Founding). */
export type PlusFeature = "calendars" | "links" | "ai-drafts" | "vibes" | "branding" | "payments" | "group";

export const FEATURE_NOTE: Record<PlusFeature, string> = {
  calendars: `Free includes ${FREE_LIMITS.calendars} calendar accounts. Plus checks as many as you have.`,
  links: `Free includes ${FREE_LIMITS.links} booking links. Plus has no limit.`,
  "ai-drafts": `Free includes ${FREE_LIMITS.aiDraftsPerMonth} batches of AI drafts a month. Plus writes more every day.`,
  vibes: "Dreaming up new vibes is part of Plus. Every built-in vibe stays free.",
  branding: "Company branding is part of Plus.",
  payments: "Payment links are part of Plus.",
  group: "Group sessions are part of Plus.",
};

export const isPlan = (p: unknown): p is Plan => typeof p === "string" && (PLANS as string[]).includes(p);

/**
 * The rules that apply to someone right now. Owners are never limited, and until
 * limits are switched on (when paid plans open) everyone gets everything.
 */
export interface PlanState {
  plan: Plan;
  isOwner: boolean;
  enforced: boolean;
}

export const unlimited = (s: PlanState) => s.isOwner || !s.enforced || s.plan !== "free";

export function limitsFor(s: PlanState): Limits {
  return unlimited(s) ? UNLIMITED : FREE_LIMITS;
}

/** May they add one more, when they already have `count`? */
export function canAdd(s: PlanState, what: "calendars" | "links", count: number): boolean {
  const cap = limitsFor(s)[what];
  return cap === null || count < cap;
}

export function canUse(s: PlanState, _feature: "vibes" | "branding" | "payments" | "group"): boolean {
  return unlimited(s);
}

/** AI draft batches left this month, or null for no monthly cap. */
export function draftsLeft(s: PlanState, usedThisMonth: number): number | null {
  const cap = limitsFor(s).aiDraftsPerMonth;
  return cap === null ? null : Math.max(0, cap - usedThisMonth);
}

/**
 * Which Plus-only link features this save would newly turn on. Features a link already
 * had stay as they are, so nobody's live page breaks when limits switch on.
 */
export function newPlusFeatures(
  s: PlanState,
  next: { branded: boolean; payment: boolean; group: boolean },
  before: { branded: boolean; payment: boolean; group: boolean } | null,
): ("branding" | "payments" | "group")[] {
  if (unlimited(s)) return [];
  const out: ("branding" | "payments" | "group")[] = [];
  if (next.branded && !before?.branded) out.push("branding");
  if (next.payment && !before?.payment) out.push("payments");
  if (next.group && !before?.group) out.push("group");
  return out;
}

export const isPlusFeature = (f: unknown): f is PlusFeature =>
  typeof f === "string" && Object.prototype.hasOwnProperty.call(FEATURE_NOTE, f);
