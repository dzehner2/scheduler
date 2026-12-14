import { notFound } from "next/navigation";
import Footer from "@/components/Footer";
import LandingWalk from "@/components/LandingWalk";
import { resolveVibe } from "@/lib/vibeResolve";
import { recordUsage } from "@/lib/usage";
import { getSettings } from "@/lib/eventTypes";
import { getLandingPageBySlug } from "@/lib/landing";
import { publicFlow } from "@/lib/landingFlow";

/** Public landing page: a few questions, then the right booking link. */
export default async function LandingView({ handle, slug }: { handle: string | null; slug: string }) {
  const page = await getLandingPageBySlug(handle, slug);
  if (!page?.active) notFound();
  const s = await getSettings(page.user_id);
  await recordUsage(page.user_id, "page");
  const vibe = await resolveVibe(s.vibe);
  return (
    <div className={`vibe-page ${vibe.className}`} style={vibe.style as React.CSSProperties}>
      <main className="container">
        <LandingWalk
          handle={handle}
          slug={page.slug}
          title={page.title}
          intro={page.intro}
          hostName={s.display_name}
          hostZone={s.time_zone}
          flow={publicFlow(page.flow)}
        />
      </main>
      <Footer />
    </div>
  );
}
