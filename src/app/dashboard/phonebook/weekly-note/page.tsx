import Link from "next/link";
import SubmitButton from "@/components/SubmitButton";
import { requireUser } from "@/lib/session";
import { buildWeeklyNote, emailEnabled } from "@/lib/weeklyNote";
import { sendMyWeeklyNote } from "../../actions";

export const dynamic = "force-dynamic";

/** Shows this week's note exactly as it would be emailed. */
export default async function WeeklyNotePreview({ searchParams }: { searchParams: Promise<{ sent?: string; error?: string }> }) {
  const { sent, error } = await searchParams;
  const me = await requireUser();
  const note = await buildWeeklyNote(me.id);
  return (
    <>
      <p><Link href="/dashboard/phonebook">Back to the Phone Book</Link></p>
      <h1>This week&apos;s note</h1>
      {sent && <div className="alert ok">Sent to {me.email}.</div>}
      {error && <div className="alert error">{error}</div>}
      {!emailEnabled() && (
        <div className="alert info">Email isn&apos;t set up yet, so nothing is sent. This is the preview of what it will look like.</div>
      )}
      {note ? (
        <>
          <p className="muted small">Subject: <strong>{note.subject}</strong></p>
          <div className="card weekly-preview" dangerouslySetInnerHTML={{ __html: note.html }} />
          {emailEnabled() && (
            <form action={sendMyWeeklyNote}>
              <SubmitButton className="btn secondary small" pending="Sending...">Send it to me now</SubmitButton>
            </form>
          )}
        </>
      ) : (
        <div className="card">
          <p style={{ margin: 0 }}>Nothing to send yet. The weekly note starts once a real friend is in your Phone Book.</p>
        </div>
      )}
    </>
  );
}
