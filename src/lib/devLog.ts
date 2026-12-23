/**
 * Energy used to BUILD Landline, one entry per shipped update (pull request).
 *
 * Keep this current: every pull request adds its own entry at the bottom
 * (see CLAUDE.md). The footprint pages read it, so the "building Landline"
 * number grows as the app is developed.
 *
 * Nobody reports exact energy per AI request, so each entry is an ESTIMATE:
 * the size of the change stands in for how much AI-assisted work it took.
 */
export interface DevEntry {
  pr: number;
  /** Day it shipped, YYYY-MM-DD. */
  date: string;
  title: string;
  /** Lines added plus removed. */
  linesChanged: number;
  filesChanged: number;
  /** Vercel builds (preview and production) for this update. */
  builds: number;
}

export const DEV_RATES = {
  /** AI coding requests per update: a base for planning and review, more for each file and every 40 lines. */
  baseRequests: 15,
  requestsPerFile: 3,
  linesPerRequest: 40,
  maxRequests: 400,
  /** Long, large-context coding request. A short chatbot answer is about 0.3 Wh (Epoch AI, 2025). */
  whPerRequest: 5,
  /** One Vercel build: a few minutes on a build server. */
  kwhPerBuild: 0.01,
  /** Test runs (unit plus a full browser test pass) per update, and energy for each. */
  testRunsPerUpdate: 4,
  kwhPerTestRun: 0.005,
};

export const DEV_LOG: DevEntry[] = [
  { pr: 1, date: "2026-11-18", title: "Initial app: booking pages, Google Calendar sign-in and open times", linesChanged: 5597, filesChanged: 49, builds: 12 },
  { pr: 2, date: "2026-11-18", title: "1980s look, per-link branding and calendars, waitlist sign-up", linesChanged: 1145, filesChanged: 32, builds: 2 },
  { pr: 3, date: "2026-11-18", title: "Show the coffee button only after joining the waitlist", linesChanged: 35, filesChanged: 3, builds: 2 },
  { pr: 4, date: "2026-11-18", title: "Multiple users, show-inspired vibes, wellbeing check-ins, footprint and donations", linesChanged: 2458, filesChanged: 53, builds: 2 },
  { pr: 5, date: "2026-11-18", title: "Homepage says \"all of your calendars\" instead of the owner's name", linesChanged: 9, filesChanged: 1, builds: 2 },
  { pr: 6, date: "2026-11-18", title: "Add bookings to several calendars per link", linesChanged: 150, filesChanged: 9, builds: 2 },
  { pr: 7, date: "2026-11-18", title: "Feeling question: on/off per booking link", linesChanged: 18, filesChanged: 7, builds: 2 },
  { pr: 8, date: "2026-11-18", title: "\"Make it personal\" step with opt-in, research-backed touches", linesChanged: 517, filesChanged: 18, builds: 2 },
  { pr: 9, date: "2026-11-18", title: "10 more vibes, plus AI-designed vibes for unmatched shows", linesChanged: 1163, filesChanged: 26, builds: 2 },
  { pr: 10, date: "2026-12-03", title: "Design pass: per-vibe body type, entrances, ticket layout, homepage hero", linesChanged: 302, filesChanged: 9, builds: 2 },
  { pr: 11, date: "2026-12-04", title: "PLAY button plays the real movie clip from YouTube", linesChanged: 191, filesChanged: 6, builds: 2 },
  { pr: 12, date: "2026-12-04", title: "Payment links, price switch date and group sessions", linesChanged: 401, filesChanged: 16, builds: 2 },
  { pr: 13, date: "2026-12-04", title: "Rename PlayDate to Landline", linesChanged: 178, filesChanged: 32, builds: 2 },
  { pr: 14, date: "2026-12-10", title: "Show every personal touch up front; add Movie moment touch", linesChanged: 107, filesChanged: 13, builds: 2 },
  { pr: 15, date: "2026-12-10", title: "Ignore all-day and Free events when finding open times", linesChanged: 186, filesChanged: 7, builds: 2 },
  { pr: 16, date: "2026-12-11", title: "Add Corner Pub vibe", linesChanged: 76, filesChanged: 7, builds: 2 },
  { pr: 17, date: "2026-12-11", title: "Design first pass: phone-first booking, readable text, tap sizes, busy buttons", linesChanged: 386, filesChanged: 18, builds: 2 },
  { pr: 19, date: "2026-12-11", title: "Invitation-first sharing, ringlandline.com, and cartoon clips", linesChanged: 590, filesChanged: 18, builds: 2 },
  { pr: 20, date: "2026-12-11", title: "Auto pay links: set-it-and-forget-it clip at checkout", linesChanged: 84, filesChanged: 11, builds: 2 },
  { pr: 21, date: "2026-12-11", title: "Live vibe preview and the Lazy Tabby cat vibe", linesChanged: 201, filesChanged: 9, builds: 2 },
  { pr: 22, date: "2026-12-11", title: "Report a bug hotline, and drop the temporary sign-in address", linesChanged: 508, filesChanged: 17, builds: 2 },
  { pr: 23, date: "2026-12-11", title: "Footprint in 1980s terms, and a running log of the energy used to build Landline", linesChanged: 294, filesChanged: 12, builds: 2 },
  { pr: 24, date: "2026-12-12", title: "Claude-written invitation drafts and dream-up vibes", linesChanged: 671, filesChanged: 20, builds: 2 },
  { pr: 25, date: "2026-12-12", title: "The Phone Book: friends' landlines and when they're free", linesChanged: 800, filesChanged: 15, builds: 2 },
  { pr: 26, date: "2026-12-12", title: "Overdue nudges, the weekly who's-free note, and Tom the operator", linesChanged: 1290, filesChanged: 21, builds: 2 },
  { pr: 27, date: "2026-12-14", title: "Landing pages with questions, early or late times for cleared guests, and a before-we-meet link", linesChanged: 1653, filesChanged: 26, builds: 2 },
  { pr: 28, date: "2026-12-15", title: "Reschedule by moving the meeting instead of cancelling it", linesChanged: 758, filesChanged: 18, builds: 2 },
  { pr: 29, date: "2026-12-19", title: "Launch prep: page visit counts, Make your own Landline button, Terms for paid plans", linesChanged: 240, filesChanged: 18, builds: 2 },
  { pr: 30, date: "2026-12-22", title: "Plan limits, upgrade prompts and a pricing page, off until paid plans open", linesChanged: 642, filesChanged: 21, builds: 2 },
  { pr: 31, date: "2026-12-23", title: "Founding member badge, founding spots counter and terms for the yearly founding plan", linesChanged: 144, filesChanged: 14, builds: 2 },
];

export function devRequests(e: DevEntry, r = DEV_RATES): number {
  const n = r.baseRequests + e.filesChanged * r.requestsPerFile + e.linesChanged / r.linesPerRequest;
  return Math.round(Math.min(r.maxRequests, n));
}

export function entryKwh(e: DevEntry, r = DEV_RATES): number {
  return (devRequests(e, r) * r.whPerRequest) / 1000 + e.builds * r.kwhPerBuild + r.testRunsPerUpdate * r.kwhPerTestRun;
}

export function devKwh(log = DEV_LOG, r = DEV_RATES): number {
  return log.reduce((s, e) => s + entryKwh(e, r), 0);
}

export function devTotals(log = DEV_LOG, r = DEV_RATES) {
  return {
    updates: log.length,
    requests: log.reduce((s, e) => s + devRequests(e, r), 0),
    builds: log.reduce((s, e) => s + e.builds, 0),
    kwh: devKwh(log, r),
    lastDate: log.reduce((d, e) => (e.date > d ? e.date : d), ""),
  };
}
