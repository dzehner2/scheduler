import Link from "next/link";
import Footer from "@/components/Footer";
import Logo from "@/components/Logo";
import QuoteRotator from "@/components/QuoteRotator";
import { Analytics } from "@vercel/analytics/next";

export const dynamic = "force-dynamic";

export default async function Home() {
  return (
    <>
      <main className="container narrow">
        <div className="card stack hero-home enter" style={{ marginTop: 48 }}>
          <Logo />
          <h1>Remember calling the landline?</h1>
          <QuoteRotator />
          <p className="lead">
            Making plans used to be easy. You called each other&apos;s landline, or walked over and knocked on the door.{" "}
            <strong>Landline is like that.</strong> Pick a time, and come on over.
          </p>
          <div className="how">
            <div className="how-step">
              <span className="how-num">1</span>
              Connect every Google calendar you have: work, personal, family.
            </div>
            <div className="how-step">
              <span className="how-num">2</span>
              Share one link. Only times when the line is free show up.
            </div>
            <div className="how-step">
              <span className="how-num">3</span>
              They pick a time. The invite lands in both inboxes.
            </div>
          </div>
          <div className="cta-row">
            <Link className="btn big" href="/signup">
              Get your own Landline
            </Link>
            <Link className="btn secondary" href="/login">
              Sign in
            </Link>
          </div>
          <p className="small muted" style={{ margin: 0 }}>
            Got a link from someone? Open that link to pick a time. <Link href="/privacy">Privacy</Link> ·{" "}
            <Link href="/terms">Terms</Link>
          </p>
        </div>
      </main>
      <Footer />
      <Analytics />
    </>
  );
}
