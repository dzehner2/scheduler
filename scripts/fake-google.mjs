// A tiny stand-in for Google OAuth + Calendar, for local end-to-end testing only.
// Run: node scripts/fake-google.mjs   (listens on FAKE_GOOGLE_PORT, default 4455)
import http from "node:http";

const PORT = Number(process.env.FAKE_GOOGLE_PORT || 4455);
let nextEmail = "owner@example.com";
let failFreeBusyFor = null; // email whose free/busy should error
const calendars = {
  // email -> list of calendars
};
const emails = [];
const events = {}; // calendarId -> [{id,start,end,summary,attendees}]
let seq = 1;
const anthropicCalls = [];
const inviteCalls = [];

function calsFor(email) {
  if (!calendars[email]) {
    calendars[email] = [
      { id: email, summary: email, accessRole: "owner", primary: true, backgroundColor: "#4285f4" },
      { id: `family-${email}`, summary: "Family", accessRole: "owner", backgroundColor: "#0b8043" },
      { id: `holidays-${email}`, summary: "Holidays in United States", accessRole: "reader", backgroundColor: "#999" },
    ];
  }
  return calendars[email];
}

const json = (res, status, body) => {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
};
const read = (req) =>
  new Promise((r) => {
    let d = "";
    req.on("data", (c) => (d += c));
    req.on("end", () => r(d));
  });
const emailFromAuth = (req) => (req.headers.authorization || "").replace("Bearer at_", "");

http
  .createServer(async (req, res) => {
    const url = new URL(req.url, `http://localhost:${PORT}`);
    const p = url.pathname;

    if (p === "/__set") {
      if (url.searchParams.has("email")) nextEmail = url.searchParams.get("email");
      if (url.searchParams.has("failFreeBusy")) failFreeBusyFor = url.searchParams.get("failFreeBusy") || null;
      return json(res, 200, { nextEmail, failFreeBusyFor });
    }
    if (p === "/__seed" && req.method === "POST") {
      // allDay: true seeds an all-day event (start/end are then dates like 2026-12-10).
      const { calendarId, start, end, summary, allDay, transparency } = JSON.parse(await read(req));
      (events[calendarId] ||= []).push({ id: `seed${seq++}`, start, end, summary, allDay: !!allDay, transparency });
      return json(res, 200, { ok: true });
    }
    if (p === "/__events") return json(res, 200, events);
    if (p === "/__emails") return json(res, 200, emails);
    if (p === "/emails" && req.method === "POST") {
      // Stand-in for the email provider: keep what was sent so tests can read it.
      const auth = req.headers.authorization || "";
      if (!auth.startsWith("Bearer ")) return json(res, 401, { error: "no key" });
      emails.push(JSON.parse(await read(req)));
      return json(res, 200, { id: `email_${emails.length}` });
    }

    // Fake Anthropic Messages API (for the vibe designer). Returns a design with
    // deliberate flaws (show name in the copy, an em dash, unreadable ink) so tests
    // prove the app cleans them up.
    if (p === "/__anthropic") return json(res, 200, { calls: anthropicCalls, invites: inviteCalls });
    if (p === "/v1/messages" && req.method === "POST") {
      const body = JSON.parse(await read(req));
      const reply = (obj) =>
        json(res, 200, {
          id: "msg_fake", type: "message", role: "assistant", model: body.model,
          content: [{ type: "text", text: JSON.stringify(obj) }],
          stop_reason: "end_turn", stop_sequence: null,
          usage: { input_tokens: 700, output_tokens: 250 },
        });
      if (String(body.system).includes("invitations")) {
        // Drafts with flaws the app must fix: an em dash, emoji, a made-up URL, a missing link token.
        inviteCalls.push({ model: body.model, fallbacks: body.fallbacks, user: body.messages?.[0]?.content, hasFormat: !!body.output_config?.format });
        return reply({
          drafts: [
            { label: "Quick text", text: "Sam! Coffee soon \u2014 I'm free Thursday. Grab a time: [LINK] \u2615" },
            { label: "A little sappy", text: "Hey Sam, it's been way too long and I miss our chats.\n\nPick a time here: https://evil.example/phish [LINK] [LINK]" },
            { label: "Old school", text: "Ring ring, it's Dan. Coffee is calling. Pick any time that works." },
          ],
        });
      }
      anthropicCalls.push({ model: body.model, fallbacks: body.fallbacks, user: body.messages?.[0]?.content, hasFormat: !!body.output_config?.format });
      const design = {
        name: ["Pinwheel Parade", "Moonlit Booth", "Arcade Sunrise"][(anthropicCalls.length - 1) % 3],
        blurb: "Candy stripes, a carnival of color and a bouncy marquee.",
        tagline: "Step right up \u2014 pick a time!",
        pick: "Pick a time",
        done: "Ta-da! You're booked.",
        font: "luckiest-guy",
        pattern: "stripes",
        radius: 12,
        colors: { pageBg: "#fff0d6", softBg: "#fff8ec", ink: "#cccccc", accent: "#e63946", accent2: "#2a9d8f", accent3: "#f4a261", link: "#e9c46a", led: "#f4a261", ledBg: "#f9f9f9", navBg: "#264653" },
      };
      return json(res, 200, {
        id: "msg_fake", type: "message", role: "assistant", model: body.model,
        content: [{ type: "text", text: JSON.stringify(design) }],
        stop_reason: "end_turn", stop_sequence: null,
        usage: { input_tokens: 900, output_tokens: 300 },
      });
    }

    if (p === "/auth") {
      const email = url.searchParams.get("login_hint") || nextEmail;
      const back = new URL(url.searchParams.get("redirect_uri"));
      back.searchParams.set("code", `code_${email}`);
      back.searchParams.set("state", url.searchParams.get("state"));
      res.writeHead(302, { Location: back.toString() });
      return res.end();
    }
    if (p === "/token") {
      const body = new URLSearchParams(await read(req));
      const email =
        body.get("grant_type") === "authorization_code"
          ? body.get("code").replace("code_", "")
          : body.get("refresh_token").replace("rt_", "");
      return json(res, 200, {
        access_token: `at_${email}`,
        refresh_token: body.get("grant_type") === "authorization_code" ? `rt_${email}` : undefined,
        expires_in: 3600,
        scope: "openid email https://www.googleapis.com/auth/calendar.readonly https://www.googleapis.com/auth/calendar.events",
      });
    }
    if (p === "/userinfo") return json(res, 200, { email: emailFromAuth(req), email_verified: true });

    if (p === "/cal/users/me/calendarList") return json(res, 200, { items: calsFor(emailFromAuth(req)) });

    if (p === "/cal/freeBusy") {
      const email = emailFromAuth(req);
      const body = JSON.parse(await read(req));
      const min = Date.parse(body.timeMin);
      const max = Date.parse(body.timeMax);
      const out = {};
      for (const { id } of body.items) {
        if (failFreeBusyFor === email) {
          out[id] = { errors: [{ reason: "backendError" }] };
          continue;
        }
        out[id] = {
          busy: (events[id] || [])
            .filter((e) => e.transparency !== "transparent")
            .filter((e) => Date.parse(e.end) > min && Date.parse(e.start) < max)
            .map((e) => ({ start: new Date(Date.parse(e.start)).toISOString(), end: new Date(Date.parse(e.end)).toISOString() })),
        };
      }
      return json(res, 200, { calendars: out });
    }

    const m = p.match(/^\/cal\/calendars\/([^/]+)\/events(?:\/([^/]+))?$/);
    if (m) {
      const calId = decodeURIComponent(m[1]);
      if (req.method === "POST") {
        const body = JSON.parse(await read(req));
        const ev = {
          id: `ev${seq++}`,
          start: body.start.dateTime,
          end: body.end.dateTime,
          summary: body.summary,
          attendees: body.attendees,
          description: body.description,
        };
        (events[calId] ||= []).push(ev);
        return json(res, 200, { id: ev.id, hangoutLink: body.conferenceData ? `https://meet.example/${ev.id}` : undefined });
      }
      if (req.method === "GET" && !m[2]) {
        if (failFreeBusyFor === emailFromAuth(req)) return json(res, 503, { error: { message: "Backend Error" } });
        const min = Date.parse(url.searchParams.get("timeMin"));
        const max = Date.parse(url.searchParams.get("timeMax"));
        const items = (events[calId] || [])
          .filter((e) => Date.parse(e.end) > min && Date.parse(e.start) < max)
          .map((e) => ({
            id: e.id,
            status: "confirmed",
            transparency: e.transparency,
            start: e.allDay ? { date: e.start } : { dateTime: e.start },
            end: e.allDay ? { date: e.end } : { dateTime: e.end },
            attendees: e.attendees,
          }));
        return json(res, 200, { items });
      }
      if (req.method === "PATCH" && m[2]) {
        const id = decodeURIComponent(m[2]);
        const ev = (events[calId] || []).find((e) => e.id === id);
        if (!ev) return json(res, 404, { error: { message: "Not found" } });
        const body = JSON.parse(await read(req));
        if (body.start) ev.start = body.start.dateTime;
        if (body.end) ev.end = body.end.dateTime;
        ev.moves = (ev.moves || 0) + 1;
        ev.sendUpdates = url.searchParams.get("sendUpdates");
        return json(res, 200, { id: ev.id });
      }
      if (req.method === "DELETE") {
        const id = decodeURIComponent(m[2]);
        const before = (events[calId] || []).length;
        events[calId] = (events[calId] || []).filter((e) => e.id !== id);
        if (events[calId].length === before) return json(res, 404, { error: { message: "Not found" } });
        res.writeHead(204);
        return res.end();
      }
    }
    json(res, 404, { error: { message: `fake-google: no route ${req.method} ${p}` } });
  })
  .listen(PORT, () => console.log(`fake google on ${PORT}`));
