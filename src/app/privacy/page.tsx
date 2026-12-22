import Footer from "@/components/Footer";
import { LEGAL_UPDATED, siteOperator } from "@/lib/site";

export const dynamic = "force-dynamic";
export const metadata = { title: "Privacy policy | Landline" };

export default async function Privacy() {
  const { name, contact } = await siteOperator();
  return (
    <>
      <main className="container narrow">
        <div className="card stack" style={{ marginTop: 32 }}>
          <h1>Privacy policy</h1>
          <p className="muted small">Last updated {LEGAL_UPDATED}</p>
          <p>
            Landline is a small scheduling service operated by {name}. A few people have their own Landline account
            and booking links. This policy explains what information Landline uses and why.
          </p>

          <h2>Information from Google accounts</h2>
          <p>
            Each Landline user connects their own Google accounts. A user&apos;s calendar data is used only to run that
            user&apos;s own booking pages, and is never shown to other users. For each connected account, Landline:
          </p>
          <ul>
            <li>reads the account&apos;s email address, to know which account is connected and to sign you in;</li>
            <li>reads the list of calendars, so the owner can choose which ones count as busy;</li>
            <li>reads free and busy times on the chosen calendars. It does not read event titles, descriptions or attendees;</li>
            <li>creates, and on cancellation deletes, booking events on the one calendar the owner picks for bookings.</li>
          </ul>
          <p>
            Google access tokens are stored encrypted. Landline does not sell this information, share it with
            anyone, use it for advertising, or use it to train AI models. It is used only to show available times
            and record bookings.
          </p>
          <p>
            Landline&apos;s use of information received from Google APIs adheres to the{" "}
            <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer">
              Google API Services User Data Policy
            </a>
            , including the Limited Use requirements.
          </p>

          <h2>Information from people who book</h2>
          <p>
            When you book a time, you give your name, email address, and, if you choose or the meeting requires it,
            a phone number and notes. This is stored so the meeting can be scheduled, shown to {name}, and included
            in the calendar invitation Google sends you. It is visible only to the person whose link you used. It is
            not sold, shared with third parties, or used for marketing lists.
          </p>

          <h2>Landline accounts</h2>
          <p>
            If you sign up, Landline stores your email, your Landline address, your settings, and, if you share it,
            your favorite show (used only to pick your page style). The operator can see account emails and how many
            links and bookings each account has, but not your calendars or booking details. You can delete your
            account at any time from Calendars and settings; this removes your connected accounts, links and booking
            records from Landline.
          </p>
          <p>
            Landline also stores your plan and counts what the plan limits (calendar accounts, booking links and AI
            drafts this month). If you press Tell me when Plus opens, it notes the date so you can hear when paid plans
            open.
          </p>

          <h2>How you are feeling</h2>
          <p>
            Some booking pages ask guests how they are feeling so Landline can suggest a small tip. That answer stays in the
            guest&apos;s browser: it is never sent to Landline, saved, or shown to anyone.
          </p>
          <p>
            Account holders can do a private daily check-in (energy, stress and mood on a 1 to 5 scale). It is stored
            only to show that person their own tip, is never shown to anyone else, including the operator, and is
            deleted after 30 days.
          </p>

          <p>
            Some booking links also invite guests to share optional extras: an answer to a fun question (like a
            favorite sports team), what would make the meeting great, or that they are up for a walking call. If a
            guest fills these in, they are saved with the booking and shown only to the person whose link they used.
          </p>

          <p>
            A Landline user can also share a landing page that asks a few multiple choice questions (for example, whether
            a call is personal or about work) and which time zone the guest is in, then opens the right booking link. If
            the guest books, those answers are saved with the booking, added to the calendar invite, and shown only to
            that user. If the guest does not book, the answers are not saved.
          </p>

          <p>
            Anyone with a booking&apos;s manage link (sent in the calendar invite) can move it to another open time. The same
            calendar event is moved, and Google emails the update to the people on the invite. When a guest moves a
            meeting, the host may also get a short email about it through our email provider.
          </p>

          <h2>Footprint estimate</h2>
          <p>
            To estimate Landline&apos;s energy use, it counts page views and requests per account per day. These are
            totals only, with no IP addresses or details about visitors.
          </p>

          <h2>Waitlist</h2>
          <p>
            If you join the waitlist, Landline stores your name, email and, if you give it, what you would use
            Landline for. It is used only to tell you when Landline opens up. It is not sold or shared, and you can
            ask to be removed at any time.
          </p>

          <h2>The Phone Book</h2>
          <p>
            The Phone Book lets account holders add each other as friends. Two people become friends only when one
            sends their Phone Book link and the other opens it and says yes, and either one can remove the other at any
            time. Sharing free times is off until the account holder turns it on. When it is on, friends see only open
            stretches of time in the coming week (for example, &quot;Thu, 5 to 9 PM&quot;), worked out from the same
            calendars the account holder checks for conflicts. Friends never see event names, descriptions, guests or
            which calendar a busy time came from. Landline reads this when a friend opens their Phone Book and does not
            store it. Information from Google is never used for advertising and never sold.
          </p>
          <p>
            Overdue nudges use the bookings two friends have made on each other&apos;s Landline links, plus any &quot;we
            caught up&quot; taps, to tell an account holder when it has been a while. Only the account holder sees their
            own nudges. The weekly note is a Monday email to the account holder listing their friends&apos; open times
            (only for friends who share) and any overdue nudges. It is sent through an email delivery provider, contains
            no event names, and can be turned off from the email or the Phone Book. Tom, the operator listed in every
            Phone Book, is a built-in example, not a real person or account.
          </p>

          <h2>Service providers</h2>
          <p>
            Landline runs on Vercel (hosting), a Postgres database provider and an email delivery provider (Resend) for the optional weekly note, and uses Google Calendar to check
            availability and send invitations. Landline uses Anthropic&apos;s Claude for two optional writing helpers.
            To design a new page style, it sends only the show name or idea the account holder types. To write extra
            invitation drafts when the account holder asks, it sends the plan, tone, the first names and open days
            in the draft, and any note they add; it never sends calendar events or guests&apos; email addresses.
            These providers process data only to run the service.
          </p>

          <h2>Keeping and deleting information</h2>
          <p>
            Booking records are kept so the owner can see past and upcoming meetings. You can cancel a booking any
            time with the link in your invitation. To ask for your booking information to be deleted, contact{" "}
            {contact ? <a href={`mailto:${contact}`}>{contact}</a> : name}.
          </p>
          <p>
            You can disconnect a Google account in Landline at any time, which deletes its stored tokens and calendar
            list. Access can also be revoked from{" "}
            <a href="https://myaccount.google.com/permissions" target="_blank" rel="noreferrer">
              your Google account permissions
            </a>
            .
          </p>

          <h2>Payments</h2>
          <p>
            Some booking links ask for payment through Stripe. When you press Pay, your email and a booking reference
            are passed to Stripe so the checkout is filled in and the payment matches your booking. Landline never
            sees or stores card details; Stripe&apos;s privacy policy applies to the payment.
          </p>

          <h2>Bug reports</h2>
          <p>
            Signed-in users can send a bug report with an optional screenshot. We keep the report, the screenshot,
            your email, the Landline page you were on and your browser type so we can fix the problem. Only the
            Landline team can see reports. A screenshot can show whatever was on your screen, so crop out anything
            you would rather not share. Reports are deleted if your account is removed.
          </p>

          <h2>Movie clips</h2>
          <p>
            The homepage, and booking pages with a movie moment, can play short movie clips from YouTube. Nothing is loaded from YouTube until you press PLAY,
            and clips use YouTube&apos;s privacy-enhanced mode. Once a clip plays, YouTube&apos;s own privacy policy
            applies to it.
          </p>

          <h2>Page visit counts</h2>
          <p>
            The homepage and the sign-up page use Vercel Web Analytics to count visits. It records the page, the site
            that sent you, your country and your browser and device type. It does not use cookies, does not record
            your IP address, and cannot tell who you are or follow you to other sites. Booking pages and signed-in
            pages are not counted.
          </p>
          <p>
            If you sign up after booking a time with someone, Landline notes that your account came from a booking
            confirmation, so the team can see how many guests go on to make their own Landline. It does not record
            whose page you booked on.
          </p>

          <h2>Cookies</h2>
          <p>
            Landline uses one cookie to keep you signed in to your account, and a few short-lived cookies while you sign
            in: one that protects the Google sign-in, and ones that remember a friend&apos;s Phone Book invitation or a
            Make your own Landline button you came from. It does not use tracking or advertising cookies.
          </p>

          <h2>Contact</h2>
          <p>Questions about this policy: {contact ? <a href={`mailto:${contact}`}>{contact}</a> : name}.</p>
        </div>
      </main>
      <Footer />
    </>
  );
}
