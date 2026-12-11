import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { currentUser } from "@/lib/session";
import { bugText, cleanPage, MAX_REPORTS_PER_DAY, MAX_SCREENSHOT_BYTES, sniffImage } from "@/lib/bugReports";

export async function POST(req: NextRequest) {
  const me = await currentUser();
  if (!me) return NextResponse.json({ error: "Please sign in to report a bug." }, { status: 401 });
  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "Invalid request" }, { status: 400 });

  const text = bugText(form.get("description"));
  if (typeof text !== "string") return NextResponse.json(text, { status: 400 });

  let shot: Buffer | null = null;
  let shotType: string | null = null;
  const file = form.get("screenshot");
  if (file && typeof file !== "string" && file.size > 0) {
    if (file.size > MAX_SCREENSHOT_BYTES) {
      return NextResponse.json({ error: "That screenshot is too big. Try a smaller one (under 3 MB)." }, { status: 400 });
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    shotType = sniffImage(bytes);
    if (!shotType) return NextResponse.json({ error: "Screenshots need to be PNG, JPEG or WebP images." }, { status: 400 });
    shot = Buffer.from(bytes);
  }

  const sql = await db();
  const [{ count }] = await sql<{ count: number }[]>`
    select count(*)::int as count from bug_reports where user_id = ${me.id} and created_at > now() - interval '1 day'`;
  if (count >= MAX_REPORTS_PER_DAY) {
    return NextResponse.json({ error: "That's a lot of bugs for one day. Thanks! Try again tomorrow." }, { status: 429 });
  }
  const [row] = await sql<{ id: number }[]>`
    insert into bug_reports (user_id, email, page, description, screenshot, screenshot_type, user_agent)
    values (${me.id}, ${me.email}, ${cleanPage(form.get("page"))}, ${text}, ${shot}, ${shotType},
            ${(req.headers.get("user-agent") ?? "").slice(0, 300)})
    returning id`;
  return NextResponse.json({ ok: true, id: row.id });
}
