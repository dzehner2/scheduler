import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import Footer from "@/components/Footer";
import Logo from "@/components/Logo";
import { inviterFor } from "@/lib/phonebook";
import { currentUser } from "@/lib/session";
import { spotsLeft } from "@/lib/users";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "You're invited to a Phone Book", robots: { index: false } };

export default async function PhoneBookInvite({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const inviter = await inviterFor(token);
  if (!inviter) notFound();
  if (await currentUser()) redirect(`/dashboard/phonebook?invite=${encodeURIComponent(token)}`);
  const open = (await spotsLeft()) > 0;
  const t = encodeURIComponent(token);

  return (
    <>
      <main className="container narrow">
        <div className="card stack hero enter" style={{ marginTop: 56 }}>
          <Logo />
          <h1 style={{ marginTop: 18 }}>{inviter.name} wants you in their Phone Book</h1>
          <p className="lead">
            The Phone Book on Landline shows when your friends are free, so plans start from a real open evening.
            Friends see open times only, never what&apos;s on your calendar, and sharing stays off until you turn it on.
          </p>
          <a className="btn" href={`/api/auth/google?mode=login&invite=${t}`}>
            I have Landline: sign in with Google
          </a>
          {open ? (
            <a className="btn secondary" href={`/api/auth/google?mode=signup&invite=${t}`}>
              New here? Get your own Landline
            </a>
          ) : (
            <p className="small muted">
              New to Landline? Early spots are full right now. <a href="/signup">Join the waitlist</a> and open this link
              again once you&apos;re in.
            </p>
          )}
        </div>
      </main>
      <Footer />
    </>
  );
}
