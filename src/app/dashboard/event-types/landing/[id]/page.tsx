import Link from "next/link";
import { notFound } from "next/navigation";
import ConfirmButton from "@/components/ConfirmButton";
import FlowEditor from "@/components/FlowEditor";
import SubmitButton from "@/components/SubmitButton";
import { getSettings, listEventTypes } from "@/lib/eventTypes";
import { getLandingPage } from "@/lib/landing";
import { OWNER_COMPANIES, personalProfessionalTemplate, type Flow } from "@/lib/landingFlow";
import { requireUser } from "@/lib/session";
import { isPrimaryOwner } from "@/lib/users";
import { deleteLandingPage, saveLandingPage } from "../../../actions";

export default async function LandingEditor({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { id } = await params;
  const { error } = await searchParams;
  const me = await requireUser();
  const links = (await listEventTypes(me.id)).filter((t) => t.kind !== "group");
  const { display_name, time_zone } = await getSettings(me.id);
  const isNew = id === "new";
  const page = isNew ? null : await getLandingPage(Number(id), me.id);
  if (!isNew && !page) notFound();

  if (links.length === 0) {
    return (
      <>
        <h1>New landing page</h1>
        <div className="card">
          A landing page sends guests to one of your booking links, so make a booking link first.{" "}
          <Link href="/dashboard/event-types/new">New booking link</Link>
        </div>
      </>
    );
  }

  const first = links.find((l) => l.active) ?? links[0];
  const flow: Flow = page?.flow ?? personalProfessionalTemplate(first.id, isPrimaryOwner(me) ? OWNER_COMPANIES : []);
  const name = display_name || "me";

  return (
    <>
      <p className="small">
        <Link href="/dashboard/event-types">Booking links</Link>
      </p>
      <h1>{isNew ? "New landing page" : page!.title}</h1>
      <p className="muted">
        One address to share, for example on LinkedIn. Guests answer a few quick questions and land on the right booking
        link.
      </p>
      {error && <div className="alert error">{error}</div>}
      <form action={saveLandingPage} className="stack">
        {page && <input type="hidden" name="id" value={page.id} />}
        <div className="card stack">
          <div className="grid2">
            <div>
              <label htmlFor="title">Page title</label>
              <input id="title" name="title" type="text" required maxLength={120} defaultValue={page?.title ?? `Book time with ${name}`} />
            </div>
            <div>
              <label htmlFor="slug">Address</label>
              <input id="slug" name="slug" type="text" required maxLength={49} defaultValue={page?.slug ?? "meet"} />
              <div className="hint">Shares addresses with your booking links, so pick one that is not taken.</div>
            </div>
          </div>
          <div>
            <label htmlFor="intro">A line to greet people (optional)</label>
            <textarea id="intro" name="intro" maxLength={1000} defaultValue={page?.intro ?? "Glad you found me. Two quick questions and you can pick a time."} style={{ minHeight: 64 }} />
          </div>
          <label className="row" style={{ fontWeight: 400 }}>
            <input type="checkbox" name="active" defaultChecked={page?.active ?? true} /> Page is on
          </label>
        </div>

        <FlowEditor
          initial={flow}
          links={links.map((l) => ({ id: l.id, title: l.title, active: l.active }))}
          hostName={name}
          hostZone={time_zone}
        />

        <div>
          <SubmitButton pending="Saving...">Save landing page</SubmitButton>
        </div>
      </form>
      {page && (
        <form action={deleteLandingPage} style={{ marginTop: 24 }}>
          <input type="hidden" name="id" value={page.id} />
          <ConfirmButton message="Delete this landing page? Your booking links stay as they are.">Delete landing page</ConfirmButton>
        </form>
      )}
    </>
  );
}
