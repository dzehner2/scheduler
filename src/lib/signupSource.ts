/** Where a new account came from, so guest-to-host sign-ups can be counted. Pure, no DB. */
export const SOURCE_COOKIE = "ll_ref";

export const SIGNUP_SOURCES = {
  guest: "Booked with someone first",
} as const;

export type SignupSource = keyof typeof SIGNUP_SOURCES;

/** Accept only the tags Landline itself puts on links; anything else is dropped. */
export function cleanSource(raw: string | null | undefined): SignupSource | null {
  if (!raw) return null;
  const s = raw.trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(SIGNUP_SOURCES, s) ? (s as SignupSource) : null;
}

export function sourceLabel(s: string | null | undefined): string | null {
  const c = cleanSource(s);
  return c ? SIGNUP_SOURCES[c] : null;
}

/** The sign-up link on a booking confirmation. */
export const GUEST_SIGNUP_HREF = "/signup?ref=guest";
