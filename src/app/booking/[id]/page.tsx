import { notFound } from "next/navigation";
import ManageBooking from "@/components/ManageBooking";
import { getBooking, moveBlocker, paymentForBooking, tokenMatches } from "@/lib/booking";
import { linkPath, publicHandleFor } from "@/lib/users";
import { brandingFor, brandStyle, getEventType, getSettings } from "@/lib/eventTypes";
import { currentUser } from "@/lib/session";
import { resolveVibe } from "@/lib/vibeResolve";

export const dynamic = "force-dynamic";

export default async function BookingPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ t?: string; move?: string }>;
}) {
  const { id } = await params;
  const { t, move } = await searchParams;
  const b = await getBooking(id);
  if (!b || !tokenMatches(b, t)) notFound();
  const type = b.event_type_id ? await getEventType(b.event_type_id) : null;
  const brand = type ? brandingFor(type) : null;
  const branded = brand?.theme === "brand";
  const settings = await getSettings(b.user_id);
  const vibe = await resolveVibe(settings.vibe);
  const handle = await publicHandleFor(b.user_id);
  const me = await currentUser().catch(() => null);
  const isHost = me?.id === b.user_id;
  const blocked = moveBlocker(b, type);
  return (
    <div className={branded ? "theme-brand" : `vibe-page ${vibe.className}`} style={(branded && brand ? brandStyle(brand) : vibe.style) as React.CSSProperties}>
    <main className="container narrow">
      <ManageBooking
        id={b.id}
        token={t!}
        title={b.event_title}
        start={b.start_at.toISOString()}
        cancelled={b.status !== "confirmed"}
        past={b.start_at < new Date()}
        rebookPath={type?.active ? linkPath(handle, type.slug) : null}
        branded={branded}
        payment={type && b.status === "confirmed" ? paymentForBooking(type, b) : null}
        move={
          type && !blocked
            ? { handle, slug: type.slug, durationMin: type.duration_min, maxDaysAhead: type.max_days_ahead, openNow: move === "1" }
            : null
        }
        moveNote={b.status === "confirmed" && b.start_at > new Date() ? blocked : null}
        isHost={isHost}
        guestName={b.guest_name}
        hostName={settings.display_name}
        previousStart={b.previous_start_at ? b.previous_start_at.toISOString() : null}
      />
    </main>
    </div>
  );
}
