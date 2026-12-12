import { NextResponse, type NextRequest } from "next/server";
import { config } from "@/lib/config";
import { setWeeklyNote } from "@/lib/phonebook";
import { userFromUnsubscribe } from "@/lib/weeklyNote";

/**
 * Turns off the weekly note. Mail apps post here directly ("one-click unsubscribe");
 * the button on /phonebook/unsubscribe posts here too and is sent back to a thank-you.
 */
export async function POST(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("t") ?? undefined;
  const userId = userFromUnsubscribe(token);
  const body = await req.text().catch(() => "");
  const oneClick = body.includes("List-Unsubscribe=One-Click");
  if (!userId) {
    return oneClick
      ? NextResponse.json({ error: "Link expired" }, { status: 400 })
      : NextResponse.redirect(new URL("/phonebook/unsubscribe?expired=1", config.appUrl), 303);
  }
  await setWeeklyNote(userId, false);
  return oneClick
    ? new NextResponse("Unsubscribed", { status: 200 })
    : NextResponse.redirect(new URL("/phonebook/unsubscribe?done=1", config.appUrl), 303);
}
