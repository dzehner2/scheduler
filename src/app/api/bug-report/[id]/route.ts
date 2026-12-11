import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { currentUser } from "@/lib/session";

/** A bug report's screenshot. Admins only. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const me = await currentUser();
  if (!me || me.role !== "admin") return new NextResponse("Not found", { status: 404 });
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1) return new NextResponse("Not found", { status: 404 });
  const sql = await db();
  const [r] = await sql<{ screenshot: Buffer | null; screenshot_type: string | null }[]>`
    select screenshot, screenshot_type from bug_reports where id = ${id}`;
  if (!r?.screenshot || !r.screenshot_type) return new NextResponse("Not found", { status: 404 });
  return new NextResponse(new Uint8Array(r.screenshot), {
    headers: {
      "Content-Type": r.screenshot_type,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
