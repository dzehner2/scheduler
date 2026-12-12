import type { Metadata } from "next";
import Logo from "@/components/Logo";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Weekly note", robots: { index: false } };

/** A button, not an automatic change: mail scanners open links, and that alone shouldn't unsubscribe anyone. */
export default async function Unsubscribe({ searchParams }: { searchParams: Promise<{ t?: string; done?: string; expired?: string }> }) {
  const { t, done, expired } = await searchParams;
  return (
    <main className="container narrow">
      <div className="card stack hero enter" style={{ marginTop: 56 }}>
        <Logo />
        {done ? (
          <>
            <h1>The weekly note is off</h1>
            <p>You won&apos;t get the Monday who&apos;s-free email. You can turn it back on any time in your Phone Book.</p>
          </>
        ) : expired || !t ? (
          <>
            <h1>That link has expired</h1>
            <p>Sign in and turn off the weekly note in your Phone Book.</p>
            <a className="btn" href="/dashboard/phonebook#weekly">Open my Phone Book</a>
          </>
        ) : (
          <>
            <h1>Turn off the weekly note?</h1>
            <p>You&apos;ll stop getting the Monday email about who&apos;s free in your Phone Book.</p>
            <form method="post" action={`/api/weekly-note/unsubscribe?t=${encodeURIComponent(t)}`}>
              <button className="btn" type="submit">Turn it off</button>
            </form>
          </>
        )}
      </div>
    </main>
  );
}
