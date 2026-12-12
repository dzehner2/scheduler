import { NextResponse, type NextRequest } from "next/server";
import { safeEqual } from "@/lib/crypto";
import { emailEnabled, sendWeeklyNotes } from "@/lib/weeklyNote";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Monday morning run (see vercel.json). Vercel sends CRON_SECRET as a bearer token. */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: "CRON_SECRET is not set" }, { status: 503 });
  if (!safeEqual(req.headers.get("authorization") ?? "", `Bearer ${secret}`)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!emailEnabled()) return NextResponse.json({ skipped: "Email is not set up (RESEND_API_KEY)" });
  return NextResponse.json(await sendWeeklyNotes());
}
