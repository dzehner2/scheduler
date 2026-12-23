import Footer from "@/components/Footer";
import { LEGAL_UPDATED, siteOperator } from "@/lib/site";

export const dynamic = "force-dynamic";
export const metadata = { title: "Terms of service | Landline" };

export default async function Terms() {
  const { name, contact } = await siteOperator();
  return (
    <>
      <main className="container narrow">
        <div className="card stack" style={{ marginTop: 32 }}>
          <h1>Terms of service</h1>
          <p className="muted small">Last updated {LEGAL_UPDATED}</p>
          <p>
            Landline is a small booking service operated by {name}. By booking a time or creating an account, you agree
            to these terms.
          </p>
          <h2>Using Landline</h2>
          <ul>
            <li>Book only times you intend to keep, and give accurate contact details.</li>
            <li>Do not use Landline to send spam, make automated bookings, or disrupt the service.</li>
            <li>{name} may decline, cancel or reschedule any booking.</li>
          </ul>
          <h2>If you have a Landline account</h2>
          <ul>
            <li>You are responsible for your booking links and for the meetings booked through them.</li>
            <li>Only connect Google accounts you are allowed to use, and do not use Landline for spam or anything unlawful.</li>
            <li>
              Landline is a small service. {name} may change it, limit sign-ups, remove accounts that break these
              terms, or shut it down, and will try to give notice where possible.
            </li>
            <li>You can delete your account at any time from Calendars and settings.</li>
          </ul>
          <h2>Plans and payment</h2>
          <p>
            Landline is free today, and the free plan will stay free. Paid plans are not on sale yet. When they open,
            these terms apply to them:
          </p>
          <ul>
            <li>
              Monthly and yearly plans renew automatically at the end of each month or year until you cancel.
            </li>
            <li>
              The founding member plan is a yearly plan for the first 100 people who join before March 19, 2027. It
              renews each year at the same price for as long as you stay subscribed. If you cancel, the founding price
              ends with it.
            </li>
            <li>
              The price and what each plan includes are shown before you pay. Payments are handled by Stripe, and
              Landline never sees or stores your card details. Prices are in US dollars, and taxes are added where the
              law requires them.
            </li>
            <li>
              Prices can change. A change never applies to a period you have already paid for, and you will get at
              least 30 days notice by email before a renewal at a new price.
            </li>
          </ul>
          <h2>Cancelling and refunds</h2>
          <ul>
            <li>
              You can cancel a monthly or yearly plan at any time from Calendars and settings. You keep the paid
              features until the end of the period you paid for, then your account moves to the free plan. Your links,
              Phone Book and bookings stay.
            </li>
            <li>
              If you change your mind within 14 days of your first payment on a plan, ask for a refund and you will get all of it back.
            </li>
            <li>
              After 14 days, payments are not refunded for partial months or years, except where the law requires it
              or Landline made a billing mistake.
            </li>
            <li>
              If Landline shuts down, you will get at least 60 days notice, and any time left on a monthly or yearly
              plan will be refunded.
            </li>
            <li>
              Deleting your account also cancels any paid plan. To ask for a refund, contact{" "}
              {contact ? <a href={`mailto:${contact}`}>{contact}</a> : name}.
            </li>
          </ul>
          <h2>Availability</h2>
          <p>
            Landline is provided as is, without warranties. Times shown depend on Google Calendar and may change.
            A booking is confirmed only when you see the confirmation and receive the calendar invitation.
          </p>
          <h2>Liability</h2>
          <p>
            To the extent the law allows, {name} is not liable for missed meetings, scheduling errors, or other
            losses from using Landline.
          </p>
          <h2>Privacy</h2>
          <p>
            How information is handled is described in the <a href="/privacy">privacy policy</a>.
          </p>
          <h2>Changes and contact</h2>
          <p>
            These terms may be updated; the date above shows the latest version. Questions:{" "}
            {contact ? <a href={`mailto:${contact}`}>{contact}</a> : name}.
          </p>
        </div>
      </main>
      <Footer />
    </>
  );
}
