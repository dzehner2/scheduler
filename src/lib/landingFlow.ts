// Landing page flows: a few multiple choice questions that send a guest to the
// right booking link. Pure functions only, so the editor (client) and the
// server share one set of rules.
import type { WeeklyHours } from "./slots";

export const MAX_QUESTIONS = 10;
export const MAX_OPTIONS = 8;
export const MAX_LABEL = 80;
export const MAX_QUESTION = 160;
export const MAX_INTRO = 1000;
export const MAX_PASSCODE = 40;

/** Early or late times a guest can unlock on one path. Hours are the host's local time. */
export interface AfterHours {
  enabled: boolean;
  /** Earliest start, "HH:MM". */
  start: string;
  /** Latest end, "HH:MM". */
  end: string;
  /** Only offer it to guests whose clock is not the host's (different UTC offset right now). */
  otherZoneOnly: boolean;
  /** Optional code the host shares when they agree. Empty means the checkbox alone is enough. */
  passcode: string;
}

export type Next = { type: "question"; id: string } | { type: "link"; eventTypeId: number; afterHours: AfterHours };

export interface FlowOption {
  id: string;
  label: string;
  next: Next;
}

export interface FlowQuestion {
  id: string;
  text: string;
  options: FlowOption[];
}

export interface Flow {
  /** Id of the first question. */
  start: string;
  /** Ask the guest's time zone before showing times. */
  askTimeZone: boolean;
  questions: FlowQuestion[];
}

/** What the public page gets: the same flow with any passcode replaced by a flag. */
export type PublicAfterHours = Omit<AfterHours, "passcode"> & { hasPasscode: boolean };
export type PublicNext = { type: "question"; id: string } | { type: "link"; eventTypeId: number; afterHours: PublicAfterHours };
export interface PublicFlow {
  start: string;
  askTimeZone: boolean;
  questions: { id: string; text: string; options: { id: string; label: string; next: PublicNext }[] }[];
}

export const NO_AFTER_HOURS: AfterHours = { enabled: false, start: "07:00", end: "21:00", otherZoneOnly: true, passcode: "" };

export class FlowError extends Error {}

const ID_RE = /^[a-z0-9]{1,12}$/;
const HHMM_RE = /^([01]\d|2[0-4]):([0-5]\d)$/;

export function newId(): string {
  return Math.random().toString(36).slice(2, 10) || "x";
}

const minutes = (v: string) => {
  const [h, m] = v.split(":").map(Number);
  return h * 60 + m;
};

function cleanAfterHours(v: unknown): AfterHours {
  const a = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const enabled = a.enabled === true;
  const start = String(a.start ?? NO_AFTER_HOURS.start);
  const end = String(a.end ?? NO_AFTER_HOURS.end);
  const passcode = String(a.passcode ?? "").trim();
  if (enabled) {
    if (!HHMM_RE.test(start) || !HHMM_RE.test(end) || minutes(start) > 24 * 60 || minutes(end) > 24 * 60) {
      throw new FlowError("Early and late hours need times like 07:00 and 21:00.");
    }
    if (minutes(end) <= minutes(start)) throw new FlowError("The latest end time must be after the earliest start time.");
    if (passcode.length > MAX_PASSCODE) throw new FlowError(`Codes can be up to ${MAX_PASSCODE} characters.`);
  }
  return {
    enabled,
    start: HHMM_RE.test(start) ? start : NO_AFTER_HOURS.start,
    end: HHMM_RE.test(end) ? end : NO_AFTER_HOURS.end,
    otherZoneOnly: a.otherZoneOnly !== false,
    passcode: enabled ? passcode : "",
  };
}

/**
 * Check and tidy a flow from the editor. `linkIds` are the booking links the
 * owner may send people to. Throws FlowError with a message for the owner.
 */
export function validateFlow(input: unknown, linkIds: number[]): Flow {
  const f = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const rawQs = Array.isArray(f.questions) ? f.questions : [];
  if (rawQs.length === 0) throw new FlowError("Add at least one question.");
  if (rawQs.length > MAX_QUESTIONS) throw new FlowError(`A landing page can have up to ${MAX_QUESTIONS} questions.`);
  const allowed = new Set(linkIds);
  const ids = new Set<string>();
  const questions: FlowQuestion[] = rawQs.map((rq) => {
    const q = (rq && typeof rq === "object" ? rq : {}) as Record<string, unknown>;
    const id = String(q.id ?? "");
    if (!ID_RE.test(id) || ids.has(id)) throw new FlowError("Something went wrong with a question. Please reload and try again.");
    ids.add(id);
    const text = String(q.text ?? "").trim();
    if (!text) throw new FlowError("Every question needs some words.");
    if (text.length > MAX_QUESTION) throw new FlowError(`Questions can be up to ${MAX_QUESTION} characters.`);
    const rawOpts = Array.isArray(q.options) ? q.options : [];
    if (rawOpts.length < 1) throw new FlowError(`"${text}" needs at least one answer.`);
    if (rawOpts.length > MAX_OPTIONS) throw new FlowError(`A question can have up to ${MAX_OPTIONS} answers.`);
    const optIds = new Set<string>();
    const options: FlowOption[] = rawOpts.map((ro) => {
      const o = (ro && typeof ro === "object" ? ro : {}) as Record<string, unknown>;
      const oid = String(o.id ?? "");
      if (!ID_RE.test(oid) || optIds.has(oid)) throw new FlowError("Something went wrong with an answer. Please reload and try again.");
      optIds.add(oid);
      const label = String(o.label ?? "").trim();
      if (!label) throw new FlowError(`Every answer to "${text}" needs a label.`);
      if (label.length > MAX_LABEL) throw new FlowError(`Answers can be up to ${MAX_LABEL} characters.`);
      const n = (o.next && typeof o.next === "object" ? o.next : {}) as Record<string, unknown>;
      let next: Next;
      if (n.type === "question") {
        next = { type: "question", id: String(n.id ?? "") };
      } else if (n.type === "link") {
        const eventTypeId = Number(n.eventTypeId);
        if (!allowed.has(eventTypeId)) throw new FlowError(`Pick a booking link for "${label}".`);
        next = { type: "link", eventTypeId, afterHours: cleanAfterHours(n.afterHours) };
      } else {
        throw new FlowError(`Choose where "${label}" goes.`);
      }
      return { id: oid, label, next };
    });
    return { id, text, options };
  });

  for (const q of questions) {
    for (const o of q.options) {
      if (o.next.type === "question" && !ids.has(o.next.id)) throw new FlowError(`Choose where "${o.label}" goes.`);
    }
  }
  const start = String(f.start ?? "");
  if (!ids.has(start)) throw new FlowError("Choose the first question.");

  // No loops: a guest must always reach a booking link.
  const byId = new Map(questions.map((q) => [q.id, q]));
  const state = new Map<string, 1 | 2>();
  const visit = (id: string) => {
    if (state.get(id) === 2) return;
    if (state.get(id) === 1) throw new FlowError("Two questions point at each other. Every path has to end at a booking link.");
    state.set(id, 1);
    for (const o of byId.get(id)!.options) if (o.next.type === "question") visit(o.next.id);
    state.set(id, 2);
  };
  visit(start);

  return { start, askTimeZone: f.askTimeZone === true, questions };
}

/** Questions a guest can actually reach from the first one. */
export function reachable(flow: Pick<Flow, "start" | "questions">): Set<string> {
  const byId = new Map(flow.questions.map((q) => [q.id, q]));
  const seen = new Set<string>();
  const stack = [flow.start];
  while (stack.length) {
    const id = stack.pop()!;
    if (seen.has(id) || !byId.has(id)) continue;
    seen.add(id);
    for (const o of byId.get(id)!.options) if (o.next.type === "question") stack.push(o.next.id);
  }
  return seen;
}

export function publicFlow(flow: Flow): PublicFlow {
  return {
    start: flow.start,
    askTimeZone: flow.askTimeZone,
    questions: flow.questions.map((q) => ({
      id: q.id,
      text: q.text,
      options: q.options.map((o) => ({
        id: o.id,
        label: o.label,
        next:
          o.next.type === "link"
            ? {
                type: "link",
                eventTypeId: o.next.eventTypeId,
                afterHours: {
                  enabled: o.next.afterHours.enabled,
                  start: o.next.afterHours.start,
                  end: o.next.afterHours.end,
                  otherZoneOnly: o.next.afterHours.otherZoneOnly,
                  hasPasscode: !!o.next.afterHours.passcode,
                },
              }
            : o.next,
      })),
    })),
  };
}

export interface WalkResult {
  /** Question and answer, in order. */
  answers: { q: string; a: string }[];
  end: { eventTypeId: number; afterHours: AfterHours };
}

/** Follow a guest's answers (option ids) through the flow. Null if they do not lead to a booking link. */
export function walk(flow: Flow, picks: string[]): WalkResult | null {
  const byId = new Map(flow.questions.map((q) => [q.id, q]));
  let q = byId.get(flow.start);
  const answers: { q: string; a: string }[] = [];
  for (const pick of picks.slice(0, MAX_QUESTIONS)) {
    if (!q) return null;
    const o = q.options.find((x) => x.id === pick);
    if (!o) return null;
    answers.push({ q: q.text, a: o.label });
    if (o.next.type === "link") return { answers, end: { eventTypeId: o.next.eventTypeId, afterHours: o.next.afterHours } };
    q = byId.get(o.next.id);
  }
  return null;
}

/** True when two IANA zones are on different clocks at `at`. */
export function differentClock(a: string, b: string, at = new Date()): boolean {
  const offset = (zone: string) => {
    try {
      const parts = new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: "longOffset" }).formatToParts(at);
      return parts.find((p) => p.type === "timeZoneName")?.value ?? zone;
    } catch {
      return null;
    }
  };
  const oa = offset(a);
  const ob = offset(b);
  return oa !== null && ob !== null && oa !== ob;
}

export function validZone(z: string): boolean {
  if (!z || z.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: z });
    return true;
  } catch {
    return false;
  }
}

/**
 * The link's weekly hours, stretched to cover early and late times on every
 * day the link is already open. Days that are off stay off.
 */
export function widenHours(weekly: WeeklyHours, ah: { start: string; end: string }): WeeklyHours {
  const out: WeeklyHours = {};
  for (const [k, wins] of Object.entries(weekly) as [string, { start: string; end: string }[]][]) {
    if (!wins?.length) continue;
    const s = Math.min(minutes(ah.start), ...wins.map((w) => minutes(w.start)));
    const e = Math.max(minutes(ah.end), ...wins.map((w) => minutes(w.end)));
    const fmt = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
    out[Number(k) as 1] = [{ start: fmt(s), end: fmt(e) }];
  }
  return out;
}

/** "7 AM to 9 PM" */
export function hoursLabel(ah: { start: string; end: string }): string {
  const one = (v: string) => {
    const m = minutes(v);
    const h = Math.floor(m / 60) % 24;
    const min = m % 60;
    const ap = h < 12 ? "AM" : "PM";
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return min ? `${h12}:${String(min).padStart(2, "0")} ${ap}` : `${h12} ${ap}`;
  };
  return `${one(ah.start)} to ${one(ah.end)}`;
}

/**
 * The starter flow: personal or professional, which company, then booking.
 * Every answer starts on `linkId`; the owner points each one at the right link.
 */
export function personalProfessionalTemplate(linkId: number, companies: string[]): Flow {
  const link = (afterHours: AfterHours = NO_AFTER_HOURS): Next => ({ type: "link", eventTypeId: linkId, afterHours });
  const names = companies.length ? companies : ["My company"];
  return {
    start: "q1",
    askTimeZone: true,
    questions: [
      {
        id: "q1",
        text: "Are we connecting personally or professionally?",
        options: [
          { id: "personal", label: "Personally", next: link({ ...NO_AFTER_HOURS, enabled: true }) },
          { id: "work", label: "Professionally", next: { type: "question", id: "q2" } },
        ],
      },
      {
        id: "q2",
        text: "Which company would you like to talk about?",
        options: [
          ...names.slice(0, MAX_OPTIONS - 1).map((label, i) => ({ id: `c${i + 1}`, label, next: link() })),
          { id: "other", label: "Something else", next: link() },
        ],
      },
    ],
  };
}

/** The companies the primary owner works with, for their starter page. Editable after. */
export const OWNER_COMPANIES = ["Bear Cavalry Paints", "PYTHON Fasteners", "CedarStone Design & Build"];
