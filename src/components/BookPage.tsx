import { notFound } from "next/navigation";
import BookingWidget from "@/components/BookingWidget";
import Footer from "@/components/Footer";
import { planState } from "@/lib/plans";
import { resolveVibe } from "@/lib/vibeResolve";
import { groupSeatsLeft } from "@/lib/booking";
import { recordUsage } from "@/lib/usage";
import { parseSuggestedDays } from "@/lib/invite";
import { readPass } from "@/lib/landing";
import { hoursLabel } from "@/lib/landingFlow";
import { brandingFor, brandStyle, getEventTypeBySlug, getSettings, locationLabel } from "@/lib/eventTypes";

/** Public booking page, shared by /slug (primary owner) and /handle/slug (everyone else). */
export async function bookPageTitle(handle: string | null, slug: string): Promise<string> {
  const t = await getEventTypeBySlug(handle, slug);
  if (!t?.active) return "Not found";
  const b = brandingFor(t);
  return b.theme === "brand" && b.name ? `${t.title} | ${b.name}` : t.title;
}

export default async function BookPage({ handle, slug, days, lp }: { handle: string | null; slug: string; days?: string | string[]; lp?: string }) {
  const t = await getEventTypeBySlug(handle, slug);
  if (!t || !t.active) notFound();
  const s = await getSettings(t.user_id);
  await recordUsage(t.user_id, "page");
  const pass = await readPass(lp, t);
  const b = brandingFor(t);
  const branded = b.theme === "brand";
  const hostPlan = (await planState(t.user_id)).plan;
  const paid = hostPlan !== "free";
  const vibe = await resolveVibe(s.vibe);
  const group =
    t.kind === "group" && t.group_start
      ? { start: new Date(t.group_start).toISOString(), seatsLeft: await groupSeatsLeft(t), capacity: t.capacity ?? 1 }
      : null;
  return (
    <div
      className={branded ? "theme-brand" : `vibe-page ${vibe.className}`}
      style={(branded ? brandStyle(b) : vibe.style) as React.CSSProperties}
    >
      <main className="container">
        <BookingWidget
          handle={handle}
          slug={t.slug}
          title={t.title}
          description={t.description}
          hostName={s.display_name}
          durationMin={t.duration_min}
          location={locationLabel(t)}
          needsPhone={t.location_type === "phone"}
          maxDaysAhead={t.max_days_ahead}
          branded={branded}
          founding={!branded && hostPlan === "founding"}
          brandName={b.name}
          logoUrl={b.logoUrl}
          vibeCopy={branded ? undefined : { tagline: vibe.tagline, pick: vibe.pick, done: vibe.done }}
          askFeeling={t.personal_mood === true}
          group={group}
          suggestedDays={group ? [] : parseSuggestedDays(days)}
          lp={pass ? lp : undefined}
          lateHours={pass?.afterHours ? `${hoursLabel(pass.afterHours)} ${s.display_name ? `${s.display_name}'s` : "your host's"} time` : undefined}
          initialZone={pass?.zone || undefined}
          prep={/^https:\/\//.test(t.prep_url) ? { label: t.prep_label, url: t.prep_url, note: t.prep_note } : null}
          personal={{
            note: t.personal_note,
            common: t.personal_common && t.common_prompt && t.common_host_answer ? { prompt: t.common_prompt, hostAnswer: t.common_host_answer } : null,
            goal: t.personal_goal,
            walk: t.personal_walk,
            quote: t.personal_quote,
          }}
        />
      </main>
      <Footer plain={branded || paid} />
    </div>
  );
}
