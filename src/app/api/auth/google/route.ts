import { NextResponse, type NextRequest } from "next/server";
import { config } from "@/lib/config";
import { randomToken, sign } from "@/lib/crypto";
import { authUrl } from "@/lib/google";
import { currentUser } from "@/lib/session";
import { INVITE_COOKIE, TOKEN_RE } from "@/lib/phonebook";
import { SOURCE_COOKIE, cleanSource } from "@/lib/signupSource";

export async function GET(req: NextRequest) {
  const m = req.nextUrl.searchParams.get("mode");
  const mode = m === "connect" || m === "signup" ? m : "login";
  if (mode === "connect" && !(await currentUser())) {
    return NextResponse.redirect(`${config.appUrl}/login`);
  }
  const nonce = randomToken();
  const res = NextResponse.redirect(authUrl(nonce, req.nextUrl.searchParams.get("hint") ?? undefined));
  res.cookies.set("sched_oauth", sign({ nonce, mode }, config.appSecret, 600), {
    httpOnly: true,
    secure: config.appUrl.startsWith("https://"),
    sameSite: "lax",
    path: "/",
    maxAge: 600,
  });
  // Came from a friend's Phone Book link: remember it so they can add that friend after signing in.
  const invite = req.nextUrl.searchParams.get("invite");
  if (invite && TOKEN_RE.test(invite) && mode !== "connect") {
    res.cookies.set(INVITE_COOKIE, invite, {
      httpOnly: true,
      secure: config.appUrl.startsWith("https://"),
      sameSite: "lax",
      path: "/",
      maxAge: 86_400,
    });
  }
  // Came from a "Make your own Landline" button: remember it so the new account can be counted.
  const ref = cleanSource(req.nextUrl.searchParams.get("ref"));
  if (ref && mode === "signup") {
    res.cookies.set(SOURCE_COOKIE, ref, {
      httpOnly: true,
      secure: config.appUrl.startsWith("https://"),
      sameSite: "lax",
      path: "/",
      maxAge: 3_600,
    });
  }
  return res;
}
