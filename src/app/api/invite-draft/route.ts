import { NextResponse, type NextRequest } from "next/server";
import { getEventType, getSettings } from "@/lib/eventTypes";
import { buildInvitation, isOccasion, isTone } from "@/lib/invite";
import { inviteContext } from "@/lib/inviteContext";
import { MAX_NOTE, writeInvitations } from "@/lib/inviteWriter";
import { currentUser } from "@/lib/session";
import { planState, planUsage } from "@/lib/plans";
import { draftsLeft, FEATURE_NOTE } from "@/lib/planRules";

/** Three extra invitation drafts written by Claude. Signed-in hosts only; returns text, sends nothing. */
export async function POST(req: NextRequest) {
  const me = await currentUser();
  if (!me) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid request" }, { status: 400 });

  const t = await getEventType(Number(body.eventTypeId), me.id);
  if (!t) return NextResponse.json({ error: "That booking link wasn't found." }, { status: 404 });
  const occasion = isOccasion(body.occasion) ? body.occasion : "coffee";
  const tone = isTone(body.tone) ? body.tone : "friendly";
  const to = String(body.to ?? "").slice(0, 60);
  const note = String(body.note ?? "").slice(0, MAX_NOTE);
  const count = Number(body.count) === 3 ? 3 : 2;
  const skip = Math.min(10, Math.max(0, Number(body.skip) || 0));

  const settings = await getSettings(me.id);
  const [plan, usage] = await Promise.all([planState(me.id), planUsage(me.id, settings.time_zone)]);
  if (draftsLeft(plan, usage.draftsThisMonth) === 0) {
    return NextResponse.json({ error: FEATURE_NOTE["ai-drafts"], upgrade: true }, { status: 402 });
  }
  const { days, link } = await inviteContext(me, t, settings.time_zone, count, skip);
  const template = buildInvitation({ occasion, tone, hostName: settings.display_name, guestName: to, days, link });
  const result = await writeInvitations({ occasion, tone, hostName: settings.display_name, guestName: to, days, link, note, template }, me.id);
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json(result);
}
