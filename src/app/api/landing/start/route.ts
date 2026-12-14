import { NextResponse, type NextRequest } from "next/server";
import { getLandingPageBySlug, LandingError, startFromLanding } from "@/lib/landing";
import { recordUsage } from "@/lib/usage";

// A guest finished a landing page: send them to the right booking link.
export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  const handle = body.u ? String(body.u) : null;
  const page = await getLandingPageBySlug(handle, String(body.page ?? ""));
  if (!page || !page.active) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await recordUsage(page.user_id, "api");
  try {
    const out = await startFromLanding(page, handle, {
      picks: Array.isArray(body.picks) ? body.picks.map(String) : [],
      timeZone: String(body.timeZone ?? ""),
      cleared: body.cleared === true,
      passcode: String(body.passcode ?? "").slice(0, 100),
    });
    return NextResponse.json(out);
  } catch (err) {
    if (err instanceof LandingError) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("Landing page start failed", err);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
