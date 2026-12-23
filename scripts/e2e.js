// End-to-end test against a running app + scripts/fake-google.mjs and an EMPTY database.
// Needs Playwright with Chromium installed. Run: node scripts/e2e.js
const { chromium } = require("playwright");
const { DateTime } = require("luxon");

const APP = "http://localhost:3000";
const FAKE = "http://localhost:4455";
const OUT = process.env.E2E_OUT || require("node:os").tmpdir();
const TZ = "America/Los_Angeles";
let failures = 0;
const check = (cond, msg) => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${msg}`);
  if (!cond) failures++;
};
const set = (q) => fetch(`${FAKE}/__set?${q}`);

(async () => {
  const browser = await chromium.launch();
  const owner = await browser.newPage({ viewport: { width: 1200, height: 900 } });

  // 1. Owner signs in
  await set("email=dan@work.test");
  await owner.goto(`${APP}/login`);
  await owner.click("text=Sign in with Google");
  await owner.waitForURL(/\/dashboard\/welcome/);
  check(true, "owner signs in with Google and is asked their favorite show first");

  // Wrong account is refused
  const intruder = await browser.newPage();
  await set("email=someone@else.test");
  await intruder.goto(`${APP}/api/auth/google?mode=login`);
  check((await intruder.textContent("body")).includes("no Landline account"), "Google account without a Landline account is refused");

  // 2. Calendars page; connect a second account
  await owner.goto(`${APP}/dashboard/calendars`);
  const page1 = await owner.textContent("body");
  check(page1.includes("dan@work.test") && page1.includes("Family"), "first account calendars listed");
  await set("email=dan@personal.test");
  await owner.click("text=Connect a Google account");
  await owner.waitForURL(/connected=/);
  const page2 = await owner.textContent("body");
  check(page2.includes("Connected dan@personal.test"), "second Google account connected");
  const ignored = await owner.locator("tr", { hasText: "Holidays" }).first().textContent();
  check(ignored.includes("Ignored"), "subscribed holiday calendar starts ignored");

  await owner.fill("#display_name", "Dan");
  await owner.selectOption("#time_zone", TZ);
  await owner.click("text=Save settings");
  await owner.waitForURL(/saved=1/);
  await owner.screenshot({ path: `${OUT}/shot-calendars.png`, fullPage: true });

  // 3. Create a booking link
  await owner.goto(`${APP}/dashboard/event-types/new`);
  await owner.fill("#title", "Intro call");
  await owner.fill("#slug", "intro");
  await owner.fill("#description", "A quick call to see if we are a fit.");
  await owner.fill("#daily_cap", "3");
  await owner.click("button:has-text('Save')");
  await owner.waitForURL(/personalize\?new=1/);
  const pz = await owner.textContent("body");
  check(pz.includes("Make it personal") && pz.includes("Your link is ready"), "creating a link opens the Make it personal screen");
  check((await owner.locator(".touch-toggle:checked").count()) === 0, "every personal touch starts off (opt-in)");
  check(pz.includes("Why it works") && /Oppezzo|Byrne|Fiske/.test(pz), "owner screen explains the research");
  await owner.check("input[name=personal_mood]", { force: true });
  await owner.check("input[name=personal_common]", { force: true });
  await owner.selectOption("#common_prompt", "Favorite sports team");
  await owner.fill("#common_host_answer", "Seattle Seahawks");
  await owner.check("input[name=personal_note_on]", { force: true });
  await owner.fill("#personal_note", "Hi! Looking forward to it. Bring your questions.");
  await owner.check("input[name=personal_goal]", { force: true });
  await owner.check("input[name=personal_walk]", { force: true });
  await owner.locator(".touch:has(input[name=personal_quote_on]) .touch-switch").click(); // real click on the switch
  await owner.selectOption("#personal_quote", "6xZif3WmG7I");
  await owner.screenshot({ path: `${OUT}/shot-personalize.png`, fullPage: true });
  await owner.click("button:has-text('Save personal touches')");
  await owner.waitForURL(/event-types\?saved=1/);
  check((await owner.textContent("body")).includes("/intro"), "booking link created");

  // 3b. A second link with CedarStone branding
  await owner.goto(`${APP}/dashboard/event-types/new`);
  await owner.fill("#title", "Site walk");
  await owner.fill("#slug", "cedarstone");
  await owner.fill("#description", "Walk the site and talk through options.");
  await owner.selectOption("#theme", "brand");
  await owner.click("button:has-text('CedarStone')");
  check((await owner.inputValue("#brand_primary")) === "#117A4F", "CedarStone preset fills brand colors");
  await owner.selectOption("#booking_calendar", { label: "Family (dan@personal.test)" });
  await owner.check("input[name=extra_calendar][value='1|dan@work.test']");
  await owner.click("button:has-text('Save')");
  await owner.waitForURL(/personalize\?new=1/);
  await owner.click("text=Skip for now");
  await owner.waitForURL(/event-types$/);
  check((await owner.locator("a:has-text('Make it personal')").count()) >= 1, "links without personal touches get an obvious nudge");
  const cs = await browser.newPage({ viewport: { width: 1100, height: 760 } });
  await cs.goto(`${APP}/cedarstone`);
  await cs.waitForSelector(".day");
  const csText = await cs.textContent("body");
  check(csText.includes("CedarStone Design & Build"), "branded page shows company name");
  check(!/landline|busy signal|rewind|Landline/i.test(csText), "branded page has no Landline 80s wording");
  check((await cs.locator(".feel").count()) === 0, "feeling question is off for a link where it was turned off");
  check(!csText.includes("\u2014"), "branded page has no em dashes");
  const bg = await cs.evaluate(() => getComputedStyle(document.querySelector(".theme-brand")).backgroundColor);
  check(bg === "rgb(242, 246, 242)", `branded page background is CedarStone light (${bg})`);
  check(/CedarStone/.test(await cs.title()), "branded page title includes company");
  await cs.waitForSelector(".time", { timeout: 15000 }).catch(() => {});
  await cs.screenshot({ path: `${OUT}/shot-cedarstone.png` });
  const pd = await browser.newPage();
  await pd.goto(`${APP}/intro`);
  check((await pd.textContent("body")).includes("landline"), "other links keep the Landline look");

  // 4. Seed conflicts on two different accounts, a week out (Monday)
  let mon = DateTime.now().setZone(TZ).startOf("day").plus({ days: 3 });
  while (mon.weekday !== 1) mon = mon.plus({ days: 1 });
  const t = (hm) => mon.set({ hour: +hm.split(":")[0], minute: +hm.split(":")[1] });
  const seed = (calendarId, s, e, summary) =>
    fetch(`${FAKE}/__seed`, {
      method: "POST",
      body: JSON.stringify({ calendarId, start: t(s).toISO(), end: t(e).toISO(), summary }),
    });
  await seed("dan@work.test", "10:00", "11:00", "Work meeting");
  await seed("family-dan@personal.test", "13:00", "14:00", "Dentist");
  await seed("holidays-dan@work.test", "00:00", "23:59", "Ignored holiday");

  const slotsFor = async () => {
    const r = await fetch(
      `${APP}/api/slots?type=intro&start=${encodeURIComponent(mon.toUTC().toISO())}&end=${encodeURIComponent(mon.plus({ days: 1 }).toUTC().toISO())}`,
    );
    return { status: r.status, body: await r.json() };
  };
  const local = (iso) => DateTime.fromISO(iso, { zone: TZ }).toFormat("HH:mm");
  const { body } = await slotsFor();
  const times = body.slots.map(local);
  console.log("      Monday slots:", times.join(" "));
  check(times.includes("09:00"), "9:00 open");
  check(!times.includes("09:30"), "9:30 blocked (10 min buffer runs into 10:00 work meeting)");
  check(!times.includes("10:00") && !times.includes("10:30"), "work calendar meeting blocks 10:00-11:00");
  check(times.includes("11:00"), "11:00 open");
  check(!times.includes("12:30") && !times.includes("13:00") && !times.includes("13:30"), "personal Family calendar blocks around 13:00-14:00");
  check(times.includes("14:00"), "14:00 open");
  check(times.length > 0, "ignored holiday calendar does not block the day");

  // 4b. All-day events (a daily weather entry) and events marked Free don't block
  await fetch(`${FAKE}/__seed`, {
    method: "POST",
    body: JSON.stringify({ calendarId: "dan@work.test", start: mon.toISODate(), end: mon.plus({ days: 1 }).toISODate(), summary: "PM Light Rain, high of 47F", allDay: true }),
  });
  await fetch(`${FAKE}/__seed`, {
    method: "POST",
    body: JSON.stringify({ calendarId: "dan@work.test", start: t("15:00").toISO(), end: t("16:00").toISO(), summary: "FYI only", transparency: "transparent" }),
  });
  const allDayTimes = (await slotsFor()).body.slots.map(local);
  check(allDayTimes.includes("09:00") && allDayTimes.includes("14:00"), "an all-day weather event does not block the day");
  check(allDayTimes.includes("15:00"), "an event marked Free does not block its time");
  check(!allDayTimes.includes("10:00") && !allDayTimes.includes("13:00"), "timed events still block with an all-day event present");

  // 4c. Invitation-first sharing: a drafted message that names real open days, and a link that opens on them
  await owner.goto(`${APP}/dashboard/event-types`);
  await owner.locator(".card:has(h2:text-is('Intro call')) a:has-text('Write an invitation')").click();
  await owner.waitForURL(/\/invite/);
  await owner.fill("#to", "Sam Lee");
  await owner.selectOption("#occasion", "beer");
  await owner.check("input[name=tone][value=friendly]");
  await owner.click("button:has-text('Write it')");
  await owner.waitForURL(/occasion=beer/);
  const invite = await owner.inputValue("#invite-text");
  check(invite.startsWith("Hey Sam! We're overdue for a beer. I'm free ") && invite.includes("Let's make it happen."), "invitation reads like a text from a friend");
  const inviteUrl = (invite.match(/https?:\/\/\S+/) || [""])[0];
  check(/\/intro\?days=\d{4}-\d{2}-\d{2},\d{4}-\d{2}-\d{2}$/.test(inviteUrl), "invitation link carries the two offered days");
  check((await owner.textContent("body")).includes("Landline never sends anything"), "invitation page says Landline never sends it");
  await owner.waitForTimeout(1500);
  await owner.screenshot({ path: `${OUT}/shot-invite.png`, fullPage: true });
  await owner.check("input[name=tone][value=gloves]");
  await owner.click("button:has-text('Write it')");
  await owner.waitForURL(/tone=gloves/);
  const gloves = await owner.inputValue("#invite-text");
  check(gloves.startsWith("dear sam,") && gloves.includes("boxing gloves"), "boxing-gloves email template is offered");
  check(!/strong ?bad|homestar/i.test(gloves), "the email template never names the cartoon");
  // AI drafts: Claude writes three more takes; the app keeps only the real link and strips em dashes and emoji
  await owner.fill("#invite-note", "my treat");
  await owner.click("button:has-text('Write 3 more with Claude')");
  await owner.waitForSelector(".ai-draft", { timeout: 30000 });
  const aiTexts = await owner.locator(".ai-draft-text").allTextContents();
  check(aiTexts.length === 3, `Claude writes three extra drafts (${aiTexts.length})`);
  check(aiTexts.every((t) => t.split(inviteUrl).length === 2 && (t.match(/https?:\/\//g) || []).length === 1), "every AI draft carries the real booking link exactly once");
  check(aiTexts.every((t) => !/evil\.example|\[LINK\]/i.test(t)), "made-up links and leftover placeholders are removed");
  check(aiTexts.every((t) => !/[\u2014\u2013\p{Extended_Pictographic}]/u.test(t)), "AI drafts have no em dashes or emoji");
  const inv = (await (await fetch(`${FAKE}/__anthropic`)).json()).invites;
  check(inv.length === 1 && inv[0].model === "claude-opus-5-5" && inv[0].fallbacks === "default" && inv[0].hasFormat, "invitation writer calls Claude Opus 5.5 with structured output and refusal fallback");
  check(/<note>my treat<\/note>/.test(inv[0].user) && inv[0].user.includes("[LINK]") && !inv[0].user.includes(inviteUrl), "the note goes as data, and Claude never sees the real link");
  await owner.locator(".ai-draft").nth(2).locator("button:has-text('Use this one')").click();
  check((await owner.inputValue("#invite-text")) === aiTexts[2], "'Use this one' puts the draft in the editor");
  await owner.waitForTimeout(500);
  await owner.screenshot({ path: `${OUT}/shot-invite-ai.png`, fullPage: true });
  const sugDays = new URL(inviteUrl).searchParams.get("days").split(",");
  const invGuest = await browser.newPage({ viewport: { width: 1100, height: 800 } });
  await invGuest.goto(`${APP}/intro?days=${sugDays.join(",")}`);
  await invGuest.waitForSelector(".suggested-note");
  check((await invGuest.textContent(".suggested-note")).startsWith("Dan suggested"), "guest sees which days the host suggested");
  check((await invGuest.locator(".day.suggested").count()) >= 1, "suggested days are marked on the calendar");
  check((await invGuest.locator(".day.sel.suggested").count()) === 1, "the calendar opens on a suggested day");
  await invGuest.waitForTimeout(1500);
  await invGuest.screenshot({ path: `${OUT}/shot-invite-guest.png` });
  await invGuest.close();

  // 5. Guest books in their own time zone (New York)
  const guestCtx = await browser.newContext({ timezoneId: "America/New_York", viewport: { width: 1100, height: 800 } });
  const guest = await guestCtx.newPage();
  await guest.goto(`${APP}/intro`);
  await guest.waitForSelector(".day.has");
  // Navigate to the seeded Monday's week if needed
  for (let i = 0; i < 4; i++) {
    const btn = guest.locator(`.day.has:has-text("${mon.toFormat("d")}"):has-text("${mon.toFormat("LLL")}")`);
    if (await btn.count()) {
      await btn.first().click();
      break;
    }
    await guest.click("text=Next");
    await guest.waitForTimeout(600);
  }
  // Guest feeling question: tip appears, and the answer is never sent anywhere
  const sentBodies = [];
  guest.on("request", (r) => { if (r.method() === "POST") sentBodies.push(r.postData() || ""); });
  check((await guest.locator(".feel").count()) === 1, "feeling question shows on links where it is on");
  check((await guest.textContent(".host-note")).includes("Looking forward to it"), "host's welcome note shows on the booking page");
  check((await guest.textContent(".common-preview")).includes("Seattle Seahawks"), "common ground shows up front, before picking a time");
  check((await guest.textContent(".touch-hints")).includes("Walking call welcome") && (await guest.textContent(".touch-hints")).includes("what would make this time great"), "walk-and-talk and meeting goal are previewed up front");
  check((await guest.textContent(".info .quote-line")).includes("E.T. phone home") && (await guest.locator(".info .quote >> text=Another one").count()) === 0, "movie moment shows the chosen quote on the booking page");
  check((await guest.locator(".info .vhs-play").count()) === 1, "movie moment has a PLAY button for the clip");
  await guest.click(".feel-chip:has-text('Stressed')");
  check((await guest.textContent(".feel-tip")).includes("slow breathing"), "guest picks a feeling and gets a science-backed tip");
  check(!(await guest.textContent(".feel-tip")).includes("Zaccaro"), "guest page keeps it friendly: no citations");
  await guest.screenshot({ path: `${OUT}/shot-booking.png` });
  const firstTime = await guest.locator(".time").first().textContent();
  check(firstTime.trim() === "12:00 PM", `guest in New York sees 9:00 Pacific as ${firstTime.trim()}`);
  await guest.locator(".time").first().click();
  await guest.fill("#name", "Riley Retailer");
  await guest.fill("#email", "riley@shop.test");
  await guest.fill("#notes", "Interested in stocking your line.");
  check((await guest.textContent("body")).includes("Seattle Seahawks"), "guest sees the host's common-ground pick");
  await guest.fill("#common_answer", "the Seattle Seahawks!");
  check((await guest.locator(".common-match").count()) === 1, "guest sees a 'same pick' moment when answers match");
  await guest.fill("#meeting_goal", "Find out if your paints fit our store");
  await guest.check("input[name=walkOk]");
  await guest.screenshot({ path: `${OUT}/shot-guest-personal.png` });
  await guest.click("text=Lock it in");
  await guest.waitForSelector("text=You're on the line!");
  const ownBtn = guest.locator(".own-box a:has-text('Make your own Landline')");
  check((await ownBtn.count()) === 1 && (await ownBtn.getAttribute("href")) === "/signup?ref=guest", "confirmation offers a tagged Make your own Landline button");
  await guest.waitForTimeout(1200);
  await guest.screenshot({ path: `${OUT}/shot-confirmed.png`, fullPage: true });
  check(true, "guest booking confirmed");
  check(sentBodies.length > 0 && !sentBodies.some((b) => /stressed|feel/i.test(b)), "guest's feeling is never sent to the server");

  const evs = await (await fetch(`${FAKE}/__events`)).json();
  const created = (evs["dan@work.test"] || []).find((e) => e.summary === "Intro call with Riley Retailer");
  check(!!created, "event created on booking calendar");
  check(created && created.attendees[0].email === "riley@shop.test", "guest added as attendee (Google sends the invite)");
  check(created && created.description.includes("/booking/"), "event description has cancel/reschedule link");
  check(created && created.description.includes("Find out if your paints fit our store") && created.description.includes("same as yours") && created.description.includes("walking call"), "guest's shared extras reach the host's calendar event");
  const after = (await slotsFor()).body.slots.map(local);
  check(!after.includes("09:00"), "booked 9:00 slot no longer offered");

  // 6. Two guests race for the same slot
  const raceSlot = (await slotsFor()).body.slots.find((s) => local(s) === "15:00");
  const book = (name) =>
    fetch(`${APP}/api/book`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "intro", start: raceSlot, name, email: `${name}@x.test` }),
    }).then((r) => r.status);
  const statuses = (await Promise.all([book("a"), book("b"), book("c")])).sort();
  check(JSON.stringify(statuses) === "[200,409,409]", `three simultaneous bookings for one slot -> ${statuses.join(",")}`);

  // 7. Daily cap (3): 9:00 and 15:00 booked, one more allowed then day closes
  const capSlot = (await slotsFor()).body.slots[0];
  const capStatus = await fetch(`${APP}/api/book`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type: "intro", start: capSlot, name: "d", email: "d@x.test" }),
  }).then((r) => r.status);
  check(capStatus === 200, "third booking of the day accepted");
  check((await slotsFor()).body.slots.length === 0, "daily cap of 3 closes the day");

  // 8. Fail closed when one account cannot be read
  await set("failFreeBusy=dan@personal.test");
  const broken = await fetch(
    `${APP}/api/slots?type=intro&start=${encodeURIComponent(mon.plus({ days: 1 }).toUTC().toISO())}&end=${encodeURIComponent(mon.plus({ days: 2 }).toUTC().toISO())}`,
  );
  check(broken.status === 503, `if any calendar cannot be checked, no times are offered (HTTP ${broken.status})`);
  await set("failFreeBusy=");

  // 9. Guest cancels via the manage link
  await guest.click("text=Cancel or reschedule");
  await guest.click("text=Cancel meeting");
  await guest.waitForSelector("text=This meeting is cancelled.");
  const evs2 = await (await fetch(`${FAKE}/__events`)).json();
  check(!(evs2["dan@work.test"] || []).some((e) => e.summary === "Intro call with Riley Retailer"), "cancel deletes the Google event");
  check((await slotsFor()).body.slots.map(local).includes("09:00"), "cancelled time is offered again");

  // 10. Bad cancel token is rejected
  const bad = await fetch(`${APP}/api/cancel`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: created ? "00000000-0000-0000-0000-000000000000" : "", token: "nope" }) });
  check(bad.status === 404, "cancel with wrong token rejected");

  await owner.goto(`${APP}/dashboard`);
  await owner.screenshot({ path: `${OUT}/shot-dashboard.png`, fullPage: true });
  check((await owner.textContent("body")).includes("Riley Retailer"), "dashboard lists bookings");
  check((await owner.textContent("body")).includes("In common:") && (await owner.textContent("body")).includes("Goal:"), "dashboard shows what the guest shared");

  // 10b. Per-link booking calendar: CedarStone bookings go on the second account
  const tue = mon.plus({ days: 1 });
  const tueSlots = async (type) => {
    const r = await fetch(`${APP}/api/slots?type=${type}&start=${encodeURIComponent(tue.toUTC().toISO())}&end=${encodeURIComponent(tue.plus({ days: 1 }).toUTC().toISO())}`);
    return (await r.json()).slots;
  };
  const csSlot = (await tueSlots("cedarstone"))[0];
  const csBook = await fetch(`${APP}/api/book`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type: "cedarstone", start: csSlot, name: "Casey Client", email: "casey@co.test" }),
  });
  check(csBook.status === 200, "CedarStone link booking accepted");
  const evs3 = await (await fetch(`${FAKE}/__events`)).json();
  check((evs3["family-dan@personal.test"] || []).some((e) => e.summary === "Site walk with Casey Client"), "CedarStone booking lands on the link's own calendar");
  const mainEv = (evs3["family-dan@personal.test"] || []).find((e) => e.summary === "Site walk with Casey Client");
  const copyEv = (evs3["dan@work.test"] || []).find((e) => e.summary === "Site walk with Casey Client");
  check(mainEv && mainEv.attendees.length === 1, "main calendar sends the guest's invite");
  check(copyEv && copyEv.attendees.length === 0, "a silent copy lands on the extra calendar (no second invite)");
  check(copyEv && copyEv.description.includes("Casey Client"), "copy includes the booking details");
  check(!(await tueSlots("intro")).includes(csSlot), "a CedarStone booking blocks that time on other links");
  await owner.goto(`${APP}/dashboard/event-types`);
  check((await owner.textContent("body")).includes("Bookings go on Family (dan@personal.test)"), "link list shows each link's booking calendar");
  check((await owner.textContent("body")).includes("Copies on dan@work.test (dan@work.test)"), "link list shows extra calendars");
  // Cancelling removes the booking and every copy
  const csInfo = await csBook.json();
  const csCancel = await fetch(`${APP}/api/cancel`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: csInfo.id, token: csInfo.token }) });
  const evs5 = await (await fetch(`${FAKE}/__events`)).json();
  check(csCancel.status === 200 && !Object.values(evs5).some((list) => list.some((e) => e.summary === "Site walk with Casey Client")), "cancelling removes the booking from every calendar");
  // Book it again so later checks have a CedarStone booking
  const csSlot2 = (await tueSlots("cedarstone"))[0];
  await fetch(`${APP}/api/book`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "cedarstone", start: csSlot2, name: "Casey Client", email: "casey@co.test" }) });
  await owner.goto(`${APP}/dashboard/calendars`);
  owner.once("dialog", (d) => d.accept());
  await owner.locator(".card", { hasText: "dan@personal.test" }).first().locator("button:has-text('Disconnect')").click();
  await owner.waitForURL(/error=/);
  check((await owner.textContent("body")).includes("Site walk"), "cannot disconnect an account a link books onto");

  // 10b2. Claude Power-Up: 1:1 link with a payment link that switches price, and a group session with seats
  await owner.goto(`${APP}/dashboard/event-types/new`);
  await owner.fill("#title", "Claude Power-Up (1:1)");
  await owner.fill("#slug", "power-up");
  await owner.fill("#duration_min", "90");
  await owner.fill("#payment_url", "https://buy.stripe.com/test_launch250");
  await owner.fill("#payment_label", "$250");
  await owner.fill("#payment_switch_at", DateTime.now().setZone(TZ).toISODate()); // switched already: today
  await owner.fill("#payment_url_after", "https://buy.stripe.com/test_regular400");
  await owner.fill("#payment_label_after", "$400");
  await owner.click("button:has-text('Save')");
  await owner.waitForURL(/personalize\?new=1/);
  await owner.click("text=Skip for now");
  await owner.waitForURL(/event-types$/);
  check((await owner.textContent("body")).includes("payment $250 then $400 from"), "link list shows the price and when it changes");
  const wed = mon.plus({ days: 9 });
  await owner.goto(`${APP}/dashboard/event-types/new`);
  await owner.fill("#title", "Group Power-Up");
  await owner.fill("#slug", "group-power-up");
  await owner.fill("#duration_min", "90");
  await owner.selectOption("#kind", "group");
  check(await owner.locator(".weekly").isHidden(), "group sessions hide the weekly hours");
  await owner.fill("#group_start", `${wed.toISODate()}T19:00`);
  await owner.fill("#capacity", "2");
  await owner.fill("#payment_url", "https://buy.stripe.com/test_seat79");
  await owner.fill("#payment_label", "$79");
  await owner.check("input[name=payment_recurring]");
  await owner.click("button:has-text('Save')");
  await owner.waitForURL(/personalize\?new=1/);
  await owner.click("text=Skip for now");
  await owner.waitForURL(/event-types$/);
  check((await owner.textContent("body")).includes("0 of 2 seats taken"), "link list shows seats taken");

  const gpCtx = await browser.newContext({ timezoneId: TZ, viewport: { width: 1100, height: 760 } });
  const gp = await gpCtx.newPage();
  await gp.goto(`${APP}/group-power-up`);
  await gp.waitForSelector(".group-pick");
  check((await gp.textContent(".group-pick")).includes("2") && (await gp.textContent(".group-pick")).includes("of 2 seats left"), "group page shows seats left");
  check((await gp.textContent(".group-date")).includes(wed.toFormat("LLLL d")), "group page shows the session date");
  await gp.screenshot({ path: `${OUT}/shot-group.png` });
  await gp.click("text=Reserve a seat");
  await gp.fill("#name", "Gina Group");
  await gp.fill("#email", "gina@g.test");
  await gp.click("button.btn:not(.secondary):not(.linkbtn) >> nth=-1");
  await gp.waitForSelector(".pay-box");
  const payHref = await gp.getAttribute(".pay-box a", "href");
  check(/buy\.stripe\.com\/test_seat79\?prefilled_email=gina%40g\.test&client_reference_id=[0-9a-f-]{36}/.test(payHref), `confirmation shows Pay $79 with email pre-filled and booking tagged`);
  check((await gp.textContent(".pay-box a.btn")).includes("Start auto pay"), "auto pay links say Start auto pay");
  check((await gp.locator(".autopay").count()) === 0, "set-it-and-forget-it clip waits for checkout");
  await gp.click(".pay-box a.btn", { modifiers: [] }).catch(() => {});
  await gp.waitForSelector(".autopay .quote-line");
  check((await gp.textContent(".autopay")).includes("Set it and forget it!"), "checking out on auto pay shows the set-it-and-forget-it clip");
  for (const pg of gpCtx.pages()) if (pg !== gp) await pg.close();
  await gp.waitForTimeout(1500);
  await gp.screenshot({ path: `${OUT}/shot-pay.png` });
  const gStart = new Date(wed.set({ hour: 19 }).toMillis()).toISOString();
  const seat = (name) => fetch(`${APP}/api/book`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "group-power-up", start: gStart, name, email: `${name}@g.test` }) });
  check((await seat("second")).status === 200, "second seat booked");
  const third = await seat("third");
  check(third.status === 409, "booking stops when every seat is taken");
  await gp.goto(`${APP}/group-power-up`);
  check((await gp.textContent("body")).includes("This session is full"), "full group session says so");
  const evsG = await (await fetch(`${FAKE}/__events`)).json();
  const groupEvents = Object.values(evsG).flat().filter((e) => (e.summary || "").startsWith("Group Power-Up with"));
  check(groupEvents.length === 2 && groupEvents.every((e) => e.attendees.length === 1), "each guest gets their own invite (no shared guest list)");
  check(groupEvents.every((e) => /Payment \(\$79\): https:\/\/buy\.stripe\.com/.test(e.description)), "invite includes the payment link");
  const wedSlots = await (await fetch(`${APP}/api/slots?type=intro&start=${encodeURIComponent(wed.toUTC().toISO())}&end=${encodeURIComponent(wed.plus({ days: 1 }).toUTC().toISO())}`)).json();
  check(!wedSlots.slots.map(local).includes("19:00") && !wedSlots.slots.map(local).includes("18:30"), "the group session blocks that time on other links");
  // 1:1 price switch: switch date is today, so new bookings get the $400 link
  const puSlots = (await (await fetch(`${APP}/api/slots?type=power-up&start=${encodeURIComponent(tue.toUTC().toISO())}&end=${encodeURIComponent(tue.plus({ days: 1 }).toUTC().toISO())}`)).json()).slots;
  const pu = await (await fetch(`${APP}/api/book`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "power-up", start: puSlots[puSlots.length - 1], name: "Paula", email: "paula@p.test" }) })).json();
  check(pu.payment && pu.payment.label === "$400" && pu.payment.url.includes("test_regular400"), "after the switch date, new bookings get the regular price link");

  // 10c. Owner answers the favorite-show question; the whole site takes on the vibe
  await owner.goto(`${APP}/dashboard/welcome`);
  await owner.fill("#favorite_show", "DarkWing Duck");
  await owner.click("text=Show me my vibe");
  await owner.waitForURL(/step=vibe/);
  check((await owner.textContent("body")).includes("Night Patrol"), "owner's favorite show maps to the Night Patrol vibe");
  await owner.click("text=Looks good, keep going");
  await owner.waitForURL(/calendars/);
  // Private daily check-in appears once the favorite show is answered
  await owner.goto(`${APP}/dashboard`);
  check((await owner.locator(".checkin").count()) === 1, "owner is asked the daily check-in");
  await owner.click(".checkin fieldset:has(legend:text('Energy')) .scale-dot:has-text('2')");
  await owner.click(".checkin fieldset:has(legend:text('Stress')) .scale-dot:has-text('5')");
  await owner.click(".checkin fieldset:has(legend:text('Mood')) .scale-dot:has-text('3')");
  await owner.click(".checkin button:has-text('Check in')");
  await owner.waitForURL(/checkin=1/);
  check((await owner.textContent("body")).includes("10 minute gap"), "check-in gives the owner a private tip");
  check((await owner.locator(".checkin").count()) === 0, "check-in is not asked again the same day");
  await owner.screenshot({ path: `${OUT}/shot-checkin-tip.png` });
  await owner.goto(`${APP}/dashboard/footprint`);
  const fp = await owner.textContent("body");
  check(/Wh|kWh/.test(fp) && fp.includes("Suggested donation") && fp.includes("One Tree Planted"), "owner sees their footprint and a suggested donation");
  check(fp.includes("Your share, in 1980s money") && fp.includes("tube TV") && fp.includes("arcade cabinet") && fp.includes("VHS"), "footprint explains the energy in 1980s terms");
  check(fp.includes("Building Landline") && fp.includes("updates shipped") && fp.includes("Building it, in 1980s money"), "footprint shows the running energy used to build Landline");
  check(!/\u2014/.test(fp), "footprint text has no em dashes");
  check((await owner.getAttribute("a:has-text('Donate to One Tree Planted')", "href")) === "https://onetreeplanted.org/", "donate button goes straight to One Tree Planted");
  await owner.waitForTimeout(1500);
  await owner.locator(".dev-log summary").click();
  await owner.screenshot({ path: `${OUT}/shot-footprint.png`, fullPage: true });
  const pubFp = await browser.newPage();
  const pubRes = await pubFp.goto(`${APP}/footprint`);
  check(pubRes.status() === 200 && (await pubFp.textContent("body")).includes("Our footprint"), "public footprint page shows app totals");
  check(!/dan@|riley|casey/i.test(await pubFp.textContent("body")), "public footprint page shows no personal details");

  const homeVibe = await browser.newPage();
  await homeVibe.goto(`${APP}/`);
  check((await homeVibe.getAttribute("body", "class")) === "vibe-night-patrol", "homepage uses the owner's vibe");
  check((await homeVibe.locator(".quote-line").count()) === 1, "homepage shows a rotating 80s quote");
  const q1 = await homeVibe.textContent(".quote-line");
  await homeVibe.click("text=Another one");
  check((await homeVibe.textContent(".quote-line")) !== q1, "quote changes on demand");
  // PLAY loads the real clip, and only then
  const ytRequests = [];
  homeVibe.on("request", (r) => { if (/youtube/.test(r.url())) ytRequests.push(r.url()); });
  check((await homeVibe.locator(".vhs-player iframe").count()) === 0 && ytRequests.length === 0, "nothing loads from YouTube before PLAY");
  await homeVibe.click(".vhs-play");
  const src = await homeVibe.getAttribute(".vhs-player iframe", "src");
  check(/^https:\/\/www\.youtube-nocookie\.com\/embed\/[A-Za-z0-9_-]{11}\?autoplay=1/.test(src || ""), `PLAY opens the clip in YouTube's privacy-enhanced player (${src})`);
  check((await homeVibe.textContent(".quote-source")).includes("Watch on YouTube"), "playing clip credits its channel with a link");
  await homeVibe.click("text=EJECT");
  check((await homeVibe.locator(".vhs-player").count()) === 0 && (await homeVibe.locator(".quote-line").count()) === 1, "EJECT stops the clip and shows the quote again");
  await homeVibe.screenshot({ path: `${OUT}/shot-home-night.png` });
  const introVibe = await browser.newPage({ viewport: { width: 1100, height: 760 } });
  await introVibe.goto(`${APP}/intro`);
  await introVibe.waitForSelector(".day");
  check(await introVibe.locator(".vibe-page.vibe-night-patrol").count() === 1, "owner's booking page uses Night Patrol");
  check(!/darkwing|duck/i.test(await introVibe.textContent("body")), "guest page never names the show");
  await introVibe.waitForSelector(".time", { timeout: 15000 }).catch(() => {});
  await introVibe.screenshot({ path: `${OUT}/shot-intro-night.png` });
  const csStill = await browser.newPage();
  await csStill.goto(`${APP}/cedarstone`);
  check(await csStill.locator(".theme-brand").count() === 1 && !/Signal|moment/i.test(await csStill.textContent("body")), "CedarStone link keeps its company branding");

  // 10d. A second person signs up (early spot) and gets a fully separate Landline
  await set("email=jordan@x.test");
  const jctx = await browser.newContext({ viewport: { width: 1200, height: 900 } });
  const jp = await jctx.newPage();
  await jp.goto(`${APP}/signup?ref=guest`);
  check((await jp.textContent("body")).includes("of 5 early spots left"), "sign-up page shows open early spots");
  check((await jp.locator("a:has-text('Sign up with Google')").getAttribute("href")).endsWith("mode=signup&ref=guest"), "sign-up button carries the guest tag");
  check((await jp.locator("text=Buy me a coffee").count()) === 0, "no coffee button for early sign-ups");
  await jp.click("text=Sign up with Google");
  await jp.waitForURL(/dashboard\/welcome/);
  check(true, "new user lands on the favorite-show question");
  // A show no built-in vibe fits: Landline designs a new one with Claude
  await jp.fill("#favorite_show", "Pinwheel Pals");
  await jp.click("text=Show me my vibe");
  await jp.waitForURL(/step=vibe&outcome=designed/, { timeout: 60000 });
  const designed = await jp.textContent("body");
  check(designed.includes("We made you a new vibe"), "unmatched show gets a brand-new designed vibe");
  check((await jp.locator(".vibe-option.made-for-you input:checked").count()) === 1, "the designed vibe shows as 'Made for you' and is selected");
  check((await jp.locator(".vibe-option").count()) >= 17, "picker offers 16 built-in vibes plus the custom one");
  const preview = jp.locator(".vibe-preview");
  check((await preview.count()) === 1 && /Luckiest/i.test(await preview.evaluate((el) => getComputedStyle(el.querySelector(".vibe-preview-title")).fontFamily)), "designed vibe uses the font chosen for the show");
  check(!/pinwheel/i.test(await preview.textContent()), "designed vibe never repeats the show's name");
  const calls = (await (await fetch(`${FAKE}/__anthropic`)).json()).calls;
  check(calls.length === 1 && calls[0].model === "claude-opus-5-5" && calls[0].fallbacks === "default" && calls[0].hasFormat, "designer calls Claude Opus 5.5 with structured output and refusal fallback");
  check(/<show>Pinwheel Pals<\/show>/.test(calls[0].user), "show name is passed as data inside tags");
  await jp.screenshot({ path: `${OUT}/shot-designed-vibe.png`, fullPage: true });
  await jp.click("text=Looks good, keep going");
  await jp.waitForURL(/welcome=1/);
  await jp.screenshot({ path: `${OUT}/shot-new-user-dashboard.png`, fullPage: true });
  const jcal = await jp.textContent("body");
  check(jcal.includes("jordan@x.test") && !jcal.includes("dan@work.test") && !jcal.includes("dan@personal.test"), "new user sees only their own Google accounts");
  await jp.goto(`${APP}/dashboard/event-types/new`);
  await jp.fill("#title", "Hangout");
  await jp.fill("#slug", "intro");
  await jp.click("button:has-text('Save')");
  await jp.waitForURL(/personalize\?new=1/);
  await jp.click("text=Skip for now");
  await jp.waitForURL(/event-types$/);
  const jlinks = await jp.innerText("main"); // visible text only
  check(jlinks.includes("/jordan/intro"), "new user's link lives at /jordan/intro (same name as owner's is fine)");
  check(!jlinks.includes("Site walk") && !jlinks.includes("Intro call"), "new user does not see the owner's links");
  await jp.goto(`${APP}/dashboard`);
  check(!(await jp.textContent("body")).includes("Riley") && !(await jp.textContent("body")).includes("Casey"), "new user does not see the owner's bookings");
  check(!(await jp.textContent("body")).includes("10 minute gap") && (await jp.locator(".checkin").count()) === 1, "new user gets their own check-in, never the owner's");
  for (const path of ["/dashboard/event-types/1", "/dashboard/users", "/dashboard/waitlist"]) {
    await jp.goto(`${APP}${path}`);
    check((await jp.textContent("body")).includes("Wrong number"), `new user is blocked from ${path}`);
  }
  check((await jp.evaluate(() => fetch("/api/waitlist/export").then((r) => r.status))) === 404, "new user cannot export the waitlist");
  // Raw HTML (including hidden page data) must never contain the owner's details
  const ownerData = ["Site walk", "Riley Retailer", "riley@shop.test", "Casey Client", "casey@co.test", "dan@work.test", "dan@personal.test", "Interested in stocking"];
  for (const path of ["/dashboard", "/dashboard/event-types", "/dashboard/calendars", "/dashboard/event-types/new", "/dashboard/welcome"]) {
    const html = await (await jp.request.get(`${APP}${path}`)).text();
    const hits = ownerData.filter((w) => html.includes(w));
    check(hits.length === 0, `no owner data in new user's raw ${path}${hits.length ? ` (found ${hits.join(", ")})` : ""}`);
  }
  // Availability is per person: Jordan's busy time does not block Dan, and vice versa
  await fetch(`${FAKE}/__seed`, { method: "POST", body: JSON.stringify({ calendarId: "jordan@x.test", start: tue.set({ hour: 11 }).toISO(), end: tue.set({ hour: 12 }).toISO(), summary: "Jordan busy" }) });
  const slotsU = async (u, type) => {
    const r = await fetch(`${APP}/api/slots?${u ? `u=${u}&` : ""}type=${type}&start=${encodeURIComponent(tue.toUTC().toISO())}&end=${encodeURIComponent(tue.plus({ days: 1 }).toUTC().toISO())}`);
    return (await r.json()).slots.map(local);
  };
  const danTue = await slotsU(null, "intro");
  const jorTue = await slotsU("jordan", "intro");
  check(danTue.includes("11:00") && !jorTue.includes("11:00"), "one user's busy calendar never blocks another user's page");
  check(jorTue.includes("09:00"), "owner's bookings do not block the new user's page");
  const jb = await fetch(`${APP}/api/book`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ u: "jordan", type: "intro", start: (await (await fetch(`${APP}/api/slots?u=jordan&type=intro&start=${encodeURIComponent(tue.toUTC().toISO())}&end=${encodeURIComponent(tue.plus({ days: 1 }).toUTC().toISO())}`)).json()).slots[0], name: "Sam Guest", email: "sam@g.test" }),
  });
  check(jb.status === 200, "guest can book the new user's link");
  const evs4 = await (await fetch(`${FAKE}/__events`)).json();
  check((evs4["jordan@x.test"] || []).some((e) => e.summary === "Hangout with Sam Guest"), "booking lands on the new user's own calendar");
  check(!Object.entries(evs4).some(([cal, list]) => !cal.includes("jordan") && list.some((e) => e.summary === "Hangout with Sam Guest")), "and on nobody else's calendar");
  await owner.goto(`${APP}/dashboard`);
  check(!(await owner.textContent("body")).includes("Sam Guest"), "owner does not see the new user's bookings");
  // 10d-2. The Phone Book: Dan and Jordan add each other and see free times, never event details
  await owner.goto(`${APP}/dashboard/phonebook`);
  check((await owner.textContent("body")).includes("Your Phone Book is empty"), "new Phone Book starts empty");
  check((await owner.locator(".badge", { hasText: "Unlisted" }).count()) === 1, "sharing is off until turned on");
  // Tom, the built-in operator, lets a brand-new Phone Book be tried right away
  check((await owner.locator(".pb-operator").count()) === 1 && (await owner.locator(".pb-operator .pb-time").count()) > 0, "Tom the operator is listed with free times");
  check((await owner.textContent(".pb-nudges")).includes("Practice nudge") && (await owner.textContent(".pb-nudges")).includes("You haven't seen Tom in 5 weeks"), "Tom shows a practice nudge before real friends join");
  await owner.click("text=Dial 0");
  await owner.waitForURL(/ring=tom/);
  check((await owner.textContent("body")).includes("Tom picks up"), "ringing Tom explains what ringing a friend does");
  await owner.goto(`${APP}/dashboard/phonebook?with=tom`);
  check((await owner.textContent(".pb-results")).includes("You and Tom are all free"), "group finder works with Tom");
  await owner.click("text=Hang up on Tom");
  await owner.waitForURL(/operator=gone/);
  check((await owner.locator(".pb-operator").count()) === 0 && (await owner.locator(".pb-nudge").count()) === 0, "hanging up removes Tom and the practice nudge");
  await owner.click("text=Bring back Tom the operator");
  await owner.waitForURL(/operator=back/);
  check((await owner.locator(".pb-operator").count()) === 1, "Tom can be brought back");
  await owner.goto(`${APP}/dashboard/phonebook/weekly-note`);
  check((await owner.textContent("body")).includes("Nothing to send yet"), "no weekly note until a real friend joins");
  await owner.goto(`${APP}/dashboard/phonebook`);
  await owner.click("text=Make my Phone Book link");
  await owner.waitForURL(/newlink=1/);
  const pbUrl = (await owner.textContent("code.pb-link")).trim();
  check(/\/phonebook\/[A-Za-z0-9_-]{20,}$/.test(pbUrl), "owner gets a Phone Book link");
  await owner.click("text=Share my free times with friends");
  await owner.waitForURL(/sharing=on/);
  const anonInvite = await fetch(pbUrl.replace(/^https?:\/\/[^/]+/, APP));
  const anonHtml = await anonInvite.text();
  check(anonInvite.status === 200 && /Dan(<!-- -->)? wants you in their Phone Book/.test(anonHtml), "invite link page names the friend for people not signed in");
  check(anonHtml.includes("invite="), "invite page signs people in with the invite remembered");
  check((await fetch(`${APP}/phonebook/not-a-real-token-123456789`)).status === 404, "unknown Phone Book link is not found");
  await jp.goto(pbUrl.replace(/^https?:\/\/[^/]+/, APP));
  await jp.waitForURL(/dashboard\/phonebook\?invite=/);
  check((await jp.textContent("body")).includes("Dan wants you in their Phone Book"), "signed-in friend is asked to add the inviter");
  await jp.click("button:has-text('Add Dan')");
  await jp.waitForURL(/added=/);
  check((await jp.textContent("body")).includes("Dan is in your Phone Book"), "friend accepts and both are listed");
  check((await jp.locator(".pb-entry", { hasText: "Dan" }).locator(".pb-time").count()) > 0, "friend sees Dan's free times (Dan shares)");
  check((await jp.locator(".pb-entry", { hasText: "Dan" }).locator("a.pb-number").getAttribute("href")) === "/intro", "Dan's entry rings his booking link");
  await owner.goto(`${APP}/dashboard/phonebook`);
  check((await owner.locator(".pb-entry", { hasText: "jordan" }).textContent()).includes("Unlisted"), "Dan sees Jordan as unlisted until Jordan shares");
  // Jordan turns sharing on and is busy one evening
  await jp.click("text=Share my free times with friends");
  await jp.waitForURL(/sharing=on/);
  let pbDay = DateTime.now().setZone(TZ).plus({ days: 1 }).startOf("day");
  while (pbDay.weekday >= 6) pbDay = pbDay.plus({ days: 1 });
  await fetch(`${FAKE}/__seed`, { method: "POST", body: JSON.stringify({ calendarId: "jordan@x.test", start: pbDay.set({ hour: 18 }).toISO(), end: pbDay.set({ hour: 20 }).toISO(), summary: "Secret dentist visit" }) });
  await owner.goto(`${APP}/dashboard/phonebook`);
  const jEntry = await owner.locator(".pb-entry", { hasText: "jordan" }).textContent();
  const dayLabel = pbDay.toFormat("ccc LLL d");
  check(jEntry.includes(`${dayLabel}, 5 to 6 PM`) && !jEntry.includes(`${dayLabel}, 5 to 9 PM`), "Jordan's busy evening is taken out of their free times");
  const pbHtml = await (await owner.request.get(`${APP}/dashboard/phonebook`)).text();
  check(!pbHtml.includes("Secret dentist") && !pbHtml.includes("Jordan busy") && !pbHtml.includes("Sam Guest"), "Phone Book never shows a friend's event names");
  const jordanId = await owner.locator(".pb-pick", { hasText: "jordan" }).locator("input").getAttribute("value");
  await owner.goto(`${APP}/dashboard/phonebook?with=${jordanId}`);
  check((await owner.textContent(".pb-results")).includes("are all free"), "group finder lists times everyone is free");
  await owner.screenshot({ path: `${OUT}/shot-phonebook.png`, fullPage: true });
  const pbPhone = await jctx.newPage();
  await pbPhone.setViewportSize({ width: 390, height: 844 });
  await pbPhone.goto(`${APP}/dashboard/phonebook`);
  await pbPhone.waitForTimeout(1200); // let the page finish sliding in
  check(!(await pbPhone.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)), "Phone Book fits a phone screen");
  await pbPhone.screenshot({ path: `${OUT}/shot-phonebook-phone.png`, fullPage: true });
  await pbPhone.close();
  // Overdue nudges: pretend Dan and Jordan connected five weeks ago with no plan since
  const pgLib = require("postgres");
  const pg = (pgLib.default || pgLib)(process.env.DATABASE_URL || "postgres://postgres@127.0.0.1:5433/scheduler");
  await pg`update friendships set created_at = now() - interval '5 weeks'`;
  await owner.goto(`${APP}/dashboard`);
  check((await owner.textContent("body")).includes("A friend is overdue for a catch up"), "dashboard flags an overdue friend");
  await owner.goto(`${APP}/dashboard/phonebook`);
  const nudgeBox = await owner.textContent(".pb-nudges");
  check(nudgeBox.includes("You and jordan haven't made a plan since you connected 5 weeks ago") && nudgeBox.includes("You're both free"), "overdue nudge names the friend and a time you're both free");
  check(!nudgeBox.includes("Practice nudge"), "Tom's practice nudge steps aside once a real friend is in");
  check((await owner.locator(".pb-entry", { hasText: "jordan" }).textContent()).includes("No plans yet"), "listing shows there's been no plan yet");
  // The weekly note: preview, the Monday run, no doubles, unsubscribe
  await owner.goto(`${APP}/dashboard/phonebook/weekly-note`);
  const notePreview = await owner.textContent("body");
  check(notePreview.includes("Who's free this week") && notePreview.includes("jordan") && !notePreview.includes("Secret dentist"), "weekly note preview lists friends' times, never event names");
  check((await fetch(`${APP}/api/cron/weekly-note`)).status === 401, "weekly run refuses callers without the secret");
  const run1 = await (await fetch(`${APP}/api/cron/weekly-note`, { headers: { Authorization: "Bearer testcron" } })).json();
  check(run1.sent === 2 && run1.failed === 0, `weekly run sends a note to both friends (${JSON.stringify(run1)})`);
  const run2 = await (await fetch(`${APP}/api/cron/weekly-note`, { headers: { Authorization: "Bearer testcron" } })).json();
  check(run2.sent === 0 && run2.already === 2, "running again the same week sends nothing new");
  const mails = await (await fetch(`${FAKE}/__emails`)).json();
  const danMail = mails.find((m) => m.to[0] === "dan@work.test");
  check(!!danMail && /overdue/.test(danMail.subject) && danMail.text.includes("jordan") && !danMail.text.includes("Secret dentist") && !/[\u2013\u2014]/.test(danMail.text), "Dan's note leads with the overdue friend and has no event names or dashes");
  check(danMail && danMail.headers["List-Unsubscribe-Post"] === "List-Unsubscribe=One-Click", "note supports one-click unsubscribe");
  const unsubUrl = danMail.text.match(/Turn off this weekly note: (\S+)/)[1].replace(/^https?:\/\/[^/]+/, APP);
  await owner.goto(unsubUrl);
  check((await owner.textContent("body")).includes("Turn off the weekly note?"), "unsubscribe link asks first (mail scanners can't turn it off)");
  await owner.click("button:has-text('Turn it off')");
  await owner.waitForURL(/done=1/);
  await owner.goto(`${APP}/dashboard/phonebook`);
  check((await owner.locator("#weekly .badge").textContent()) === "Off", "weekly note is off after unsubscribing");
  const jordanMail = mails.find((m) => m.to[0] === "jordan@x.test");
  const oneClick = await fetch(jordanMail.headers["List-Unsubscribe"].slice(1, -1).replace(/^https?:\/\/[^/]+/, APP), { method: "POST", body: "List-Unsubscribe=One-Click", headers: { "Content-Type": "application/x-www-form-urlencoded" } });
  check(oneClick.status === 200, "mail apps can unsubscribe in one click");
  // Catching up clears the nudge; the nudge gap can be changed per friend
  await owner.locator(".pb-nudge", { hasText: "jordan" }).locator("button:has-text('We caught up')").click();
  await owner.waitForURL(/caughtup=1/);
  check((await owner.locator(".pb-nudge").count()) === 0 && (await owner.locator(".pb-entry", { hasText: "jordan" }).textContent()).includes("Last plan"), "'We caught up' clears the nudge and counts as a plan");
  await owner.locator(".pb-entry", { hasText: "jordan" }).locator("select").selectOption("0");
  await owner.locator(".pb-entry", { hasText: "jordan" }).locator("button:has-text('Save')").click();
  await owner.waitForURL(/saved=nudge/);
  check((await owner.locator(".pb-entry", { hasText: "jordan" }).locator("select").inputValue()) === "0", "nudges can be turned off for one friend");
  await owner.screenshot({ path: `${OUT}/shot-phonebook-nudges.png`, fullPage: true });
  await pg.end();

  // Opening the same link again does not double-add; removing works both ways
  await jp.goto(pbUrl.replace(/^https?:\/\/[^/]+/, APP));
  check((await jp.textContent("body")).includes("already in your Phone Book"), "opening the link again says you're already friends");
  jp.once("dialog", (d) => d.accept());
  await jp.locator(".pb-entry", { hasText: "Dan" }).locator("button:has-text('Remove')").click();
  await jp.waitForURL(/removed=1/);
  await owner.goto(`${APP}/dashboard/phonebook`);
  check((await owner.textContent("body")).includes("Your Phone Book is empty"), "removing a friend takes both people out of each other's Phone Book");

  await owner.goto(`${APP}/dashboard/users`);
  const usersPage = await owner.textContent("body");
  check(usersPage.includes("jordan@x.test") && usersPage.includes("1 of 5 sign-up spots used"), "owner's Users page lists the new user");
  check((await owner.textContent("[data-testid=guest-hosts]")).replace(/\s+/g, " ").includes("1 of 1 person signed up after booking"), "Users page counts guests who became hosts");
  check(usersPage.includes("Booked with someone first"), "Users page shows where each person came from");
  const jpage = await browser.newPage();
  await jpage.goto(`${APP}/jordan/intro`);
  await jpage.waitForSelector(".day");
  check(await jpage.locator(".vibe-page.vibe-custom").count() === 1, "new user's public page uses their designed vibe");
  const ink = await jpage.evaluate(() => getComputedStyle(document.querySelector(".vibe-page")).getPropertyValue("--ink").trim());
  check(ink !== "#cccccc" && ink.length === 7, `unreadable colors from the design are fixed (ink ${ink})`);
  // Same show again (different wording): reuses the stored design, no second Claude call
  await jp.goto(`${APP}/dashboard/welcome`);
  await jp.fill("#favorite_show", "the pinwheel pals!");
  await jp.click("text=Show me my vibe");
  await jp.waitForURL(/outcome=designed/);
  check((await (await fetch(`${FAKE}/__anthropic`)).json()).calls.length === 1, "a show's design is reused, not regenerated");
  await jpage.waitForSelector(".time", { timeout: 15000 }).catch(() => {});
  await jpage.screenshot({ path: `${OUT}/shot-jordan-page.png` });
  // A bar sitcom gets the Corner Pub vibe (no Claude call needed)
  await jp.goto(`${APP}/dashboard/welcome`);
  await jp.fill("#favorite_show", "Cheers");
  await jp.click("text=Show me my vibe");
  await jp.waitForURL(/step=vibe/);
  check((await jp.textContent("body")).includes("Corner Pub"), "a bar sitcom maps to the Corner Pub vibe");
  check((await (await fetch(`${FAKE}/__anthropic`)).json()).calls.length === 1, "Corner Pub is built in, so no design is generated");
  await jp.click("text=Looks good, keep going");
  await jpage.goto(`${APP}/jordan/intro`);
  await jpage.waitForSelector(".day");
  check(await jpage.locator(".vibe-page.vibe-corner-pub").count() === 1, "booking page uses the Corner Pub vibe");
  const pubFont = await jpage.evaluate(() => getComputedStyle(document.querySelector("h1")).fontFamily);
  check(/Abril/i.test(pubFont), `Corner Pub headings use the tavern-sign font (${pubFont})`);
  check(!/cheers/i.test(await jpage.textContent("body")), "Corner Pub page never names the show");
  // Picking a vibe previews it live: background, graphics and colors change before saving
  await jp.goto(`${APP}/dashboard/calendars`);
  const rootBg = () => jp.evaluate(() => { const el = document.querySelector("[data-vibe-root]"); const cs = getComputedStyle(el); return { cls: el.className, color: cs.backgroundColor, image: cs.backgroundImage }; });
  const vBefore = await rootBg();
  check(vBefore.cls.includes("vibe-corner-pub") && vBefore.image.includes("svg"), "dashboard paints the user's own vibe background");
  await jp.click(".vibe-option:has-text('Lazy Tabby')");
  const vAfter = await rootBg();
  check(vAfter.cls.includes("vibe-lazy-tabby") && vAfter.color !== vBefore.color && vAfter.image !== vBefore.image, "picking a vibe changes the background and graphics right away");
  check((await jp.textContent(".vibe-save")).includes("Previewing Lazy Tabby"), "picker says the new vibe is a preview until saved");
  check(await jp.evaluate(() => getComputedStyle(document.querySelector('.vibe-backdrop')).backgroundImage.includes('svg')), "picker shows the booking page backdrop for the picked vibe");
  await jp.waitForTimeout(600);
  await jp.screenshot({ path: `${OUT}/shot-vibe-preview.png` });
  await jp.evaluate(() => window.scrollTo(0, 0));
  await jp.waitForTimeout(300);
  await jp.screenshot({ path: `${OUT}/shot-vibe-preview-top.png` });
  await jp.click(".vibe-option:has-text('Night Drive')");
  check((await rootBg()).cls.includes("vibe-neon-drive"), "class-based vibes preview too");
  await jp.click(".vibe-option:has-text('Lazy Tabby')");
  await jp.click("button:has-text('Save vibe')");
  await jp.waitForLoadState("networkidle");
  await jpage.goto(`${APP}/jordan/intro`);
  await jpage.waitForSelector(".day");
  check(await jpage.locator(".vibe-page.vibe-lazy-tabby").count() === 1, "saved Lazy Tabby vibe shows on the booking page");
  check(!/garfield/i.test(await jpage.textContent("body")), "cat vibe never names the comic");
  await jpage.waitForTimeout(800);
  await jpage.screenshot({ path: `${OUT}/shot-lazy-tabby.png` });
  await jp.goto(`${APP}/dashboard/calendars`);
  await jp.click(".vibe-option:has-text('Corner Pub')");
  await jp.click("button:has-text('Save vibe')");
  await jp.waitForLoadState("networkidle");
  // Dream up a vibe: Claude designs a new look from any idea, and it starts out previewing
  await jp.goto(`${APP}/dashboard/calendars`);
  const madeBefore = await jp.locator(".vibe-option.made-for-you").count();
  await jp.fill("#idea", "rainy night diner");
  await jp.click("button:has-text('Design it')");
  await jp.waitForURL(/newvibe=custom/, { timeout: 60000 });
  await jp.waitForSelector(".vibe-option");
  check((await jp.locator(".vibe-option.made-for-you").count()) === madeBefore + 1, "a dreamed-up vibe joins the user's own vibes");
  check((await jp.textContent("#vibe .alert.ok")).includes("Moonlit Booth"), "page names the new vibe");
  check((await jp.locator(".vibe-option.made-for-you").first().locator("input:checked").count()) === 1 && (await rootBg()).cls.includes("vibe-custom"), "the new vibe is picked and previewing before it's saved");
  check((await jp.textContent(".vibe-save")).includes("Previewing Moonlit Booth"), "it says it's a preview until saved");
  await jp.waitForTimeout(600);
  await jp.screenshot({ path: `${OUT}/shot-dream-vibe.png`, fullPage: true });
  const firstNew = new URL(jp.url()).searchParams.get("newvibe");
  await jp.fill("#idea", "Rainy night diner!");
  await jp.click("button:has-text('Design it')");
  await jp.waitForURL((u) => { const v = u.searchParams.get("newvibe"); return !!v && v !== firstNew; }, { timeout: 60000 });
  await jp.waitForSelector(".vibe-option");
  check((await jp.locator(".vibe-option.made-for-you").count()) === madeBefore + 2, "asking for the same idea again gives a fresh take");
  const dcalls = (await (await fetch(`${FAKE}/__anthropic`)).json()).calls;
  check(dcalls.length === 3 && /<show>rainy night diner<\/show>/.test(dcalls[1].user) && /clearly different/.test(dcalls[2].user), "a fresh take asks Claude for something different from the user's other vibes");
  await jp.locator(".vibe-option.made-for-you").first().click();
  await jp.click("button:has-text('Save vibe')");
  await jp.waitForURL(/saved=1/);
  await jpage.goto(`${APP}/jordan/intro`);
  await jpage.waitForSelector(".day");
  check(await jpage.locator(".vibe-page.vibe-custom").count() === 1, "a dreamed-up vibe can be saved for the booking page");
  await jp.goto(`${APP}/dashboard/calendars`);
  await jp.click(".vibe-option:has-text('Corner Pub')");
  await jp.click("button:has-text('Save vibe')");
  await jp.waitForLoadState("networkidle");
  // Report a bug: ring the hotline, attach a screenshot, see "Bug busted!", owner reviews it
  await jp.goto(`${APP}/dashboard/event-types`);
  await jp.click(".bug-fab");
  await jp.waitForSelector(".bug-ringing");
  check((await jp.textContent(".bug-ringing")).includes("Ring ring"), "bug button rings the hotline first");
  await jp.screenshot({ path: `${OUT}/shot-bug-ringing.png` });
  await jp.waitForSelector("#bug-text", { timeout: 5000 });
  await jp.fill("#bug-text", "The Next button skipped a week on my phone");
  const shotPng = await jp.screenshot();
  await jp.setInputFiles(".bug-drop input[type=file]", { name: "shot.png", mimeType: "image/png", buffer: shotPng });
  await jp.waitForSelector(".bug-preview img");
  check(true, "screenshot attaches with a preview");
  await jp.screenshot({ path: `${OUT}/shot-bug-form.png` });
  await jp.click(".bug-dialog button[type=submit]");
  await jp.waitForSelector(".bug-busted");
  check((await jp.textContent(".bug-busted")).includes("Bug busted!"), "sending the report says Bug busted!");
  await jp.waitForTimeout(700);
  await jp.screenshot({ path: `${OUT}/shot-bug-busted.png` });
  await jp.click("text=Back to work");
  const notAdmin = await jp.evaluate(async () => (await fetch("/api/bug-report/1")).status);
  check(notAdmin === 404, "regular users cannot open bug screenshots");
  const badType = await jp.evaluate(async () => {
    const fd = new FormData();
    fd.set("description", "Trying to upload a script as an image");
    fd.set("screenshot", new Blob(["<svg onload=alert(1)>"], { type: "image/png" }), "x.png");
    return (await fetch("/api/bug-report", { method: "POST", body: fd })).status;
  });
  check(badType === 400, "files that are not really images are refused");
  await owner.goto(`${APP}/dashboard/bugs`);
  const bugsPage = await owner.textContent("main");
  check(bugsPage.includes("skipped a week") && bugsPage.includes("/dashboard/event-types") && bugsPage.includes("jordan@"), "owner sees the report, the page and who sent it");
  const imgOk = await owner.evaluate(async () => { const img = document.querySelector(".bug-shot img"); return img && (await fetch(img.src)).headers.get("content-type"); });
  check(/image\/(png|jpeg)/.test(imgOk || ""), `owner can open the screenshot (${imgOk})`);
  await owner.click(".bug-card button:has-text('Mark busted')");
  const bugGone = await owner.waitForSelector(".bug-card", { state: "detached", timeout: 10000 }).then(() => true, () => false);
  check(bugGone, "busted reports drop off the open list");
  await owner.goto(`${APP}/dashboard/users`);
  await jpage.waitForSelector(".time", { timeout: 15000 }).catch(() => {});
  await jpage.waitForTimeout(1500); // let the entrance animation finish
  await jpage.screenshot({ path: `${OUT}/shot-corner-pub.png` });
  await jpage.setViewportSize({ width: 390, height: 844 });
  await jpage.screenshot({ path: `${OUT}/shot-corner-pub-phone.png`, fullPage: true });
  await jp.goto(`${APP}/dashboard`);
  await jp.waitForTimeout(1500);
  await jp.screenshot({ path: `${OUT}/shot-corner-pub-dashboard.png` });

  // 10e. When spots run out, sign-up turns into the waitlist (and direct attempts are refused)
  await owner.fill("input[name=signup_limit]", "1");
  await owner.click("form:has(input[name=signup_limit]) button");
  await owner.waitForURL(/users\?saved=1/);
  await set("email=late@x.test");
  const late = await browser.newContext();
  const lp = await late.newPage();
  await lp.goto(`${APP}/api/auth/google?mode=signup`);
  await lp.waitForURL(/signup\?error=/);
  check((await lp.textContent("body")).includes("spots just filled up"), "direct sign-up is refused when spots are full");
  check((await lp.locator("#wl-name").count()) === 1, "full sign-up page shows the waitlist form");
  await lp.goto(`${APP}/api/auth/google?mode=login`);
  check((await lp.textContent("body")).includes("no Landline account"), "unknown Google account cannot sign in");

  // 11. Waitlist sign-up
  const visitor = await browser.newPage();
  await visitor.goto(`${APP}/signup`);
  check((await visitor.locator("text=Buy me a coffee").count()) === 0, "coffee button hidden before joining the waitlist");
  await visitor.fill("#wl-name", "Pat Painter");
  await visitor.fill("#wl-email", "pat@paint.test");
  await visitor.fill("#wl-use", "=HYPERLINK(1) club nights");
  await visitor.click("text=Put me on the list");
  await visitor.waitForSelector("text=on the list!");
  const again = await fetch(`${APP}/api/waitlist`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "Pat", email: "PAT@paint.test" }) });
  check(again.status === 200, "signing up twice is accepted quietly");
  const coffeeShown = (await visitor.locator("text=Buy me a coffee").count()) > 0;
  check(coffeeShown === !!process.env.COFFEE_URL, `coffee button ${coffeeShown ? "shown" : "hidden"} after joining (COFFEE_URL ${process.env.COFFEE_URL ? "set" : "unset"})`);
  await visitor.screenshot({ path: `${OUT}/shot-signup.png`, fullPage: true });
  await owner.goto(`${APP}/dashboard/waitlist`);
  const wl = await owner.textContent("body");
  check(wl.includes("pat@paint.test") && wl.includes("1 person"), "waitlist shows one entry in the dashboard");
  const csv = await owner.evaluate(() => fetch("/api/waitlist/export").then((r) => r.text()));
  check(csv.includes("'=HYPERLINK"), "CSV export neutralizes spreadsheet formulas");
  const anonCsv = await fetch(`${APP}/api/waitlist/export`);
  check(anonCsv.status === 404, "CSV export requires sign-in");

  // 11c. Landing pages: a few questions send guests to the right link; cleared guests can book early or late
  await owner.goto(`${APP}/dashboard/event-types/new`);
  await owner.fill("#title", "Virtual coffee");
  await owner.fill("#slug", "coffee");
  await owner.fill("#prep_label", "Pick up some beans");
  await owner.fill("#prep_url", "https://beans.example/shop");
  await owner.fill("#prep_note", "Grab a bag so we sip the same thing.");
  await owner.click("button:has-text('Save')");
  await owner.waitForURL(/personalize\?new=1/);
  check(true, "booking link saves a before-we-meet link");

  await owner.goto(`${APP}/dashboard/event-types/landing/new`);
  const lpNew = await owner.textContent("body");
  check(lpNew.includes("personally or professionally") && lpNew.includes("Bear Cavalry Paints") && lpNew.includes("PYTHON Fasteners"), "new landing page starts from the personal or professional template");
  check(lpNew.includes("How it flows") && lpNew.includes("Book: "), "editor shows a flow chart preview");
  const coffeeVal = await owner.locator(".flow-option select").first().locator("option", { hasText: "Virtual coffee" }).getAttribute("value");
  await owner.locator(".flow-option select").first().selectOption(coffeeVal);
  await owner.fill("#slug", "intro");
  await owner.click("button:has-text('Save landing page')");
  await owner.waitForURL(/landing\/new\?error=/);
  check((await owner.textContent("body")).includes("already have a booking link or landing page at that address"), "landing page cannot take a booking link's address");
  await owner.locator(".flow-option select").first().selectOption(coffeeVal);
  await owner.fill("#slug", "meet");
  await owner.waitForTimeout(1200);
  await owner.screenshot({ path: `${OUT}/shot-landing-editor.png`, fullPage: true });
  await owner.click("button:has-text('Save landing page')");
  await owner.waitForURL(/event-types\?saved=1/);
  const lpList = await owner.textContent("body");
  check(lpList.includes("Landing pages") && lpList.includes("Book time with Dan") && lpList.includes("early or late times"), "landing page listed under Booking links");

  const ldCtx = await browser.newContext({ timezoneId: "Europe/London", viewport: { width: 1000, height: 820 } });
  const ld = await ldCtx.newPage();
  await ld.goto(`${APP}/meet`);
  await ld.click("button.landing-option:has-text('Professionally')");
  check((await ld.textContent("body")).includes("Which company would you like to talk about?"), "professional guests are asked which company");
  await ld.click("text=Back");
  await ld.click("button.landing-option:has-text('Personally')");
  check((await ld.inputValue("#lp-tz")) === "Europe/London", "time zone is asked, prefilled from the guest's device");
  await ld.waitForTimeout(1200);
  await ld.screenshot({ path: `${OUT}/shot-landing-zone.png` });
  await ld.click("button:has-text('Next')");
  check((await ld.textContent("body")).includes("cleared an early or late time with Dan"), "guest in another time zone is offered early or late times");
  await ld.check("input[type=checkbox]");
  await ld.waitForTimeout(1200);
  await ld.screenshot({ path: `${OUT}/shot-landing-late.png` });
  await ld.click("button:has-text('See times')");
  await ld.waitForURL(/\/coffee\?lp=/);
  await ld.waitForSelector(".day");
  const ldBody = await ld.textContent("body");
  check(ldBody.includes("Early and late times are open for you"), "booking page says early and late times are open");
  check(ldBody.includes("Before we meet") && ldBody.includes("Pick up some beans"), "booking page shows the before-we-meet link");
  check((await ld.inputValue("#tz")) === "Europe/London", "booking page keeps the time zone from the landing page");
  await ld.waitForTimeout(1200);
  await ld.screenshot({ path: `${OUT}/shot-landing-book.png`, fullPage: true });

  const lpPass = new URL(ld.url()).searchParams.get("lp");
  const rs = DateTime.now().setZone(TZ).plus({ days: 1 }).startOf("day");
  const range = `start=${encodeURIComponent(rs.toUTC().toISO())}&end=${encodeURIComponent(rs.plus({ days: 7 }).toUTC().toISO())}`;
  const plainSlots = (await (await fetch(`${APP}/api/slots?type=coffee&${range}`)).json()).slots;
  const lateSlots = (await (await fetch(`${APP}/api/slots?type=coffee&${range}&lp=${encodeURIComponent(lpPass)}`)).json()).slots;
  const extra = lateSlots.filter((s) => !plainSlots.includes(s));
  check(extra.length > 0 && extra.every((s) => { const h = DateTime.fromISO(s, { zone: TZ }).hour; return h < 9 || h >= 17; }), `pass adds only early or late slots (${extra.length} extra)`);
  const forged = (await (await fetch(`${APP}/api/slots?type=coffee&${range}&lp=${encodeURIComponent(lpPass.slice(0, -3) + "abc")}`)).json()).slots;
  check(forged.length === plainSlots.length, "a tampered pass unlocks nothing");
  const otherLink = (await (await fetch(`${APP}/api/slots?type=intro&${range}&lp=${encodeURIComponent(lpPass)}`)).json()).slots;
  const introPlain = (await (await fetch(`${APP}/api/slots?type=intro&${range}`)).json()).slots;
  check(otherLink.length === introPlain.length, "a pass only works on the link it was made for");

  const lateSlot = extra.find((s) => DateTime.fromISO(s, { zone: TZ }).hour >= 17);
  const noPass = await fetch(`${APP}/api/book`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "coffee", start: lateSlot, name: "Sam Sneaky", email: "sam@x.test" }) });
  check(noPass.status === 409, "an evening time cannot be booked without the pass");
  const withPass = await fetch(`${APP}/api/book`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "coffee", start: lateSlot, name: "Alex Abroad", email: "alex@abroad.test", lp: lpPass }) });
  check(withPass.status === 200, "a cleared guest books an evening time");
  const evsLp = await (await fetch(`${FAKE}/__events`)).json();
  const lpEvent = Object.values(evsLp).flat().find((e) => e.summary === "Virtual coffee with Alex Abroad");
  check(!!lpEvent && lpEvent.description.includes('From your landing page "Book time with Dan"') && lpEvent.description.includes("Personally") && lpEvent.description.includes("Europe/London"), "calendar invite carries the landing page answers");
  check(!!lpEvent && lpEvent.description.includes("cleared an early or late time") && lpEvent.description.includes("https://beans.example/shop"), "calendar invite flags the late time and has the before-we-meet link");
  await owner.goto(`${APP}/dashboard`);
  const dashLp = await owner.textContent("body");
  check(dashLp.includes("Alex Abroad") && dashLp.includes("Early or late") && dashLp.includes("Personally"), "dashboard shows the answers and the early or late flag");

  // 11d. Rescheduling moves the same booking and calendar event; nothing is cancelled
  const alex = await withPass.json();
  const mv = await ldCtx.newPage();
  await mv.goto(`${APP}/booking/${alex.id}?t=${alex.token}`);
  check((await mv.textContent("body")).includes("Rescheduling keeps this meeting and moves it"), "manage page offers a real reschedule, not cancel and rebook");
  await mv.click("button:has-text('Reschedule')");
  await mv.waitForSelector(".move-pick .time");
  const moveSlots = (await (await fetch(`${APP}/api/slots?type=coffee&${range}&move=${alex.id}&t=${encodeURIComponent(alex.token)}`)).json()).slots;
  check(!moveSlots.includes(lateSlot), "the current time is not offered as a new time");
  check(moveSlots.some((s) => DateTime.fromISO(s, { zone: TZ }).hour >= 17), "a guest who unlocked early or late times keeps them when moving");
  const badMove = await fetch(`${APP}/api/slots?type=coffee&${range}&move=${alex.id}&t=wrong`);
  check(badMove.status === 404, "moving needs the booking's own manage link");
  await mv.waitForTimeout(900);
  await mv.screenshot({ path: `${OUT}/shot-move-pick.png`, fullPage: true });
  await mv.locator(".move-pick .time").first().click();
  check((await mv.textContent("body")).includes("Move it here?"), "guest confirms the old and new time before moving");
  await mv.waitForTimeout(600);
  await mv.screenshot({ path: `${OUT}/shot-move-confirm.png` });
  await mv.click("button:has-text('Move it')");
  await mv.waitForSelector("text=Moved from");
  await mv.waitForTimeout(600);
  await mv.screenshot({ path: `${OUT}/shot-moved.png` });
  const mvMail = (await (await fetch(`${FAKE}/__emails`)).json()).find((m) => /Alex Abroad moved Virtual coffee/.test(m.subject || ""));
  check(!!mvMail && JSON.stringify(mvMail.to).includes("dan@work.test") && mvMail.text.includes("Was:") && mvMail.text.includes("Now:"), "host gets a short email when a guest moves a meeting");
  const evsMv = await (await fetch(`${FAKE}/__events`)).json();
  const mvEvents = Object.values(evsMv).flat().filter((e) => e.summary === "Virtual coffee with Alex Abroad");
  check(mvEvents.length === 1 && mvEvents[0].id === lpEvent.id && mvEvents[0].moves === 1, "the same calendar event is moved, not deleted and re-created");
  check(mvEvents[0] && mvEvents[0].sendUpdates === "all" && Date.parse(mvEvents[0].start) !== Date.parse(lateSlot), "Google is asked to email the guest the new time");
  const newStart = new Date(Date.parse(mvEvents[0].start)).toISOString();
  const takeNew = await fetch(`${APP}/api/book`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "coffee", start: newStart, name: "Late Larry", email: "larry@x.test", lp: lpPass }) });
  check(takeNew.status === 409, "the new time is now taken");
  const takeOld = await fetch(`${APP}/api/book`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "coffee", start: lateSlot, name: "Early Erin", email: "erin@x.test", lp: lpPass }) });
  check(takeOld.status === 200, "the old time opens up again");
  const wrongTok = await fetch(`${APP}/api/reschedule`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: alex.id, token: "nope", start: lateSlot }) });
  check(wrongTok.status === 404, "reschedule with a wrong token is refused");
  const ontoErin = await fetch(`${APP}/api/reschedule`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: alex.id, token: alex.token, start: lateSlot }) });
  check(ontoErin.status === 409, "a booking cannot be moved onto someone else's time");
  await owner.goto(`${APP}/dashboard`);
  const dashMv = await owner.textContent("body");
  check(dashMv.includes("Moved by guest from"), "dashboard shows who moved the meeting and from when");
  await owner.locator("tr", { hasText: "Alex Abroad" }).locator("a:has-text('Reschedule')").click();
  await owner.waitForSelector(".move-pick");
  check((await owner.textContent("body")).includes("Alex Abroad gets the new time") || (await owner.textContent("body")).includes("Pick a new time"), "host can reschedule from the dashboard");
  await mv.close();

  const sameZone = await (await fetch(`${APP}/api/landing/start`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ page: "meet", picks: ["personal"], timeZone: TZ, cleared: true }) })).json();
  check(sameZone.url && sameZone.afterHours === false, "guests on the host's own clock do not unlock early or late times");
  const work = await (await fetch(`${APP}/api/landing/start`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ page: "meet", picks: ["work", "c1"], timeZone: "Europe/London", cleared: true }) })).json();
  check(work.afterHours === false && /\?lp=/.test(work.url) && !work.url.startsWith("/coffee"), "professional answers go to their own link, without early or late times");
  const unfinished = await fetch(`${APP}/api/landing/start`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ page: "meet", picks: ["work"], timeZone: TZ }) });
  check(unfinished.status === 400, "an unfinished set of answers is refused");

  const ldPhone = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await ldPhone.goto(`${APP}/meet`);
  await ldPhone.waitForTimeout(1200);
  check(!(await ldPhone.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)), "landing page fits a phone screen");
  await ldPhone.screenshot({ path: `${OUT}/shot-landing-phone.png` });
  await ldPhone.close();
  await ldCtx.close();

  // 11e. Plan limits: off by default, switched on by the owner when paid plans open
  await jp.goto(`${APP}/dashboard/calendars`);
  check((await jp.textContent("[data-testid=plan-card]")).includes("Everything is unlocked for now"), "plan card says limits are off until paid plans open");
  await jp.goto(`${APP}/pricing`);
  const pricingText = await jp.textContent("main");
  check(pricingText.includes("$60") && pricingText.includes("$8 a month") && pricingText.includes("$40") && !/\u2014/.test(pricingText), "pricing page shows the approved prices");
  await jp.click("text=Tell me when Plus opens");
  await jp.waitForURL(/pricing\?interest=1/);
  check((await jp.textContent("main")).includes("Nothing has been charged"), "asking about Plus records interest and charges nothing");
  await owner.goto(`${APP}/dashboard/users`);
  check((await owner.textContent("main")).includes("1 person has asked to hear when Plus opens"), "owner sees who wants Plus");
  await owner.check("input[name=enforced]");
  await owner.click("form:has(input[name=enforced]) button");
  await owner.waitForURL(/users\?saved=1/);
  // Jordan is on Free now: fill up to 3 links, then the New button turns into an upgrade note
  for (let i = 0; i < 4; i++) {
    await jp.goto(`${APP}/dashboard/event-types`);
    if ((await jp.locator("text=New booking link").count()) === 0) break;
    await jp.click("text=New booking link");
    await jp.fill("#title", `Extra ${i}`);
    await jp.fill("#slug", `extra-${i}`);
    await jp.click("button:has-text('Save')");
    await jp.waitForURL(/personalize|error=/);
  }
  await jp.goto(`${APP}/dashboard/event-types`);
  check((await jp.locator(".link-card, .card").filter({ hasText: "/jordan/" }).count()) >= 1 && (await jp.locator("text=New booking link").count()) === 0 && (await jp.locator("[data-testid=upgrade-note]").textContent()).includes("3 booking links"), "Free stops at 3 links with an upgrade note");
  await jp.goto(`${APP}/dashboard/event-types/new`);
  check((await jp.locator("#title").count()) === 0 && (await jp.locator("[data-testid=upgrade-note] a[href='/pricing']").count()) === 1, "the new-link form is replaced by a See Plus note at the limit");
  await jp.goto(`${APP}/dashboard/calendars`);
  const card = await jp.textContent("[data-testid=plan-card]");
  check(card.includes("Your plan: Free") && card.includes("3 of 3") && card.includes("of 2"), "plan card shows Free usage against the limits");
  await jp.fill("#idea", "rainy night diner");
  await jp.click("form.dream-vibe button");
  await jp.waitForURL(/limit=vibes/);
  check((await jp.textContent("[data-testid=upgrade-note]")).includes("Dreaming up new vibes is part of Plus"), "dreaming up a vibe is a Plus feature once limits are on");
  const pgPlans = (pgLib.default || pgLib)(process.env.DATABASE_URL || "postgres://postgres@127.0.0.1:5433/scheduler");
  const [jrow] = await pgPlans`select id from users where email = 'jordan@x.test'`;
  await pgPlans`insert into ai_usage_daily (user_id, day, invites) values (${jrow.id}, current_date, 5) on conflict (user_id, day) do update set invites = 5`;
  const [jlink] = await pgPlans`select id from event_types where user_id = ${jrow.id} order by id limit 1`;
  const draftRes = await jp.evaluate(async (id) => { const r = await fetch("/api/invite-draft", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ eventTypeId: id, occasion: "coffee", tone: "friendly" }) }); return { status: r.status, body: await r.json() }; }, jlink.id);
  check(draftRes.status === 402 && draftRes.body.upgrade === true, "Free stops at 5 batches of AI drafts a month");
  await jp.goto(`${APP}/dashboard/event-types/${jlink.id}`);
  await jp.selectOption("#theme", "brand");
  await jp.click("button:has-text('Save')");
  await jp.waitForURL(/limit=branding|error=/);
  check(jp.url().includes("limit=branding"), "switching a Free link to company branding asks for Plus");
  await jp.screenshot({ path: `${OUT}/shot-upgrade-note.png` });
  // The owner gives Jordan Plus: limits lift and the Landline credit leaves their pages
  await owner.goto(`${APP}/dashboard/users`);
  await owner.locator("tr", { hasText: "jordan@x.test" }).locator("select[name=plan]").selectOption("plus");
  await owner.locator("tr", { hasText: "jordan@x.test" }).locator("button:has-text('Set')").click();
  await owner.waitForURL(/users\?saved=1/);
  await jp.goto(`${APP}/dashboard/event-types`);
  check((await jp.locator("text=New booking link").count()) === 1, "Plus lifts the link limit");
  // Founding: the owner makes Jordan a founding member; the badge shows and a spot is counted
  await owner.goto(`${APP}/dashboard/users`);
  await owner.locator("tr", { hasText: "jordan@x.test" }).locator("select[name=plan]").selectOption("founding");
  await owner.locator("tr", { hasText: "jordan@x.test" }).locator("button:has-text('Set')").click();
  await owner.waitForURL(/users\?saved=1/);
  check((await owner.textContent("main")).includes("Founding members: 1 of 100"), "owner sees founding spots taken");
  const fpPage = await browser.newPage();
  await fpPage.goto(`${APP}/jordan/intro`);
  await fpPage.waitForSelector("[data-testid=founding-badge]");
  check((await fpPage.textContent("[data-testid=founding-badge]")).includes("Founding member") && (await fpPage.locator(".footer .rewind").count()) === 0, "founding members get a badge on their booking page and no Landline credit");
  await fpPage.screenshot({ path: `${OUT}/shot-founding-badge.png` });
  await fpPage.goto(`${APP}/pricing`);
  check((await fpPage.textContent("[data-testid=founding-spots]")).includes("99 of 100 spots left"), "pricing page counts founding spots left");
  await fpPage.close();
  const ownerPage = await browser.newPage();
  await ownerPage.goto(`${APP}/intro`);
  check((await ownerPage.locator("[data-testid=founding-badge]").count()) === 0, "pages of people who are not founding members have no badge");
  await ownerPage.close();
  const spare = await pgPlans`select count(*)::int as n from users where plan = 'founding'`;
  await pgPlans`insert into users (email, handle, role, plan) select 'f' || g || '@x.test', 'f' || g, 'user', 'founding' from generate_series(1, ${100 - spare[0].n}) g`;
  const otherRow = await pgPlans`insert into users (email, handle, role) values ('late@x.test', 'late', 'user') returning id`;
  await owner.goto(`${APP}/dashboard/users`);
  await owner.locator("tr", { hasText: "late@x.test" }).locator("select[name=plan]").selectOption("founding");
  await owner.locator("tr", { hasText: "late@x.test" }).locator("button:has-text('Set')").click();
  await owner.waitForURL(/users\?error=/);
  check((await owner.textContent("main")).includes("Founding is closed"), "a 101st founding member is refused");
  await jp.goto(`${APP}/pricing`);
  check((await jp.textContent("[data-testid=founding-spots]")).includes("All founding spots are taken"), "pricing page says when founding spots are gone");
  await pgPlans`delete from users where email like 'f%@x.test' and handle ~ '^f[0-9]+$' or id = ${otherRow[0].id}`;
  await pgPlans`update users set plan = 'plus' where email = 'jordan@x.test'`;
  const plusPage = await browser.newPage();
  await plusPage.goto(`${APP}/jordan/intro`);
  check((await plusPage.locator(".footer .rewind").count()) === 0, "Plus pages drop the Landline credit");
  await plusPage.close();
  await jp.goto(`${APP}/dashboard/calendars`);
  await jp.waitForTimeout(1200);
  await jp.locator("[data-testid=plan-card]").screenshot({ path: `${OUT}/shot-plan-card.png` });
  await owner.uncheck("input[name=enforced]");
  await owner.click("form:has(input[name=enforced]) button");
  await owner.waitForURL(/users\?saved=1/);
  await pgPlans.end();

  // 12. Owner removes the new user; their pages stop working
  await owner.goto(`${APP}/dashboard/users`);
  owner.once("dialog", (d) => d.accept());
  await owner.locator("tr", { hasText: "jordan@x.test" }).locator("button:has-text('Remove')").click();
  await owner.waitForTimeout(800);
  const gone = await fetch(`${APP}/jordan/intro`);
  check(gone.status === 404, "removed user's booking page is gone");
  await jp.goto(`${APP}/dashboard`);
  check(jp.url().includes("/login"), "removed user is signed out");

  // Phone width check
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await phone.goto(`${APP}/intro`);
  await phone.waitForSelector(".day");
  const overflow = await phone.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  check(!overflow, "booking page fits a phone screen");
  await phone.screenshot({ path: `${OUT}/shot-phone.png` });

  await browser.close();
  console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
  process.exit(failures ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
