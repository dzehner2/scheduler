/** Limits and checks for in-app bug reports. Pure, so they can be unit tested. */
export const MAX_BUG_TEXT = 4000;
export const MAX_SCREENSHOT_BYTES = 3 * 1024 * 1024;
export const MAX_REPORTS_PER_DAY = 20;
export const SCREENSHOT_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;

/** Checks the first bytes so a file only counts as an image if it really is one. */
export function sniffImage(bytes: Uint8Array): (typeof SCREENSHOT_TYPES)[number] | null {
  const b = bytes;
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "image/webp";
  return null;
}

/** A same-site path to remember where the bug happened; anything else is dropped. */
export function cleanPage(v: unknown): string {
  const s = String(v ?? "").trim().slice(0, 300);
  return s.startsWith("/") && !s.startsWith("//") ? s : "";
}

export function bugText(v: unknown): string | { error: string } {
  const s = String(v ?? "").trim();
  if (s.length < 5) return { error: "Tell us a little about the bug (a sentence is plenty)." };
  if (s.length > MAX_BUG_TEXT) return { error: `Please keep it under ${MAX_BUG_TEXT} characters.` };
  return s;
}
