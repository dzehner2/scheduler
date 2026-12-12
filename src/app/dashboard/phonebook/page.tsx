import { cookies } from "next/headers";
import Link from "next/link";
import SubmitButton from "@/components/SubmitButton";
import ConfirmButton from "@/components/ConfirmButton";
import CopyLink from "@/components/CopyLink";
import { config } from "@/lib/config";
import { getSettings } from "@/lib/eventTypes";
import { freeWindows, isClear, windowLabel } from "@/lib/freeTime";
import { CADENCES, cadenceLabel, lastPlanLabel } from "@/lib/overdue";
import { OPERATOR } from "@/lib/operator";
import { areFriends, INVITE_COOKIE, inviterFor, PHONEBOOK_DAYS, phonebookView, type FriendView } from "@/lib/phonebook";
import { requireUser } from "@/lib/session";
import type { Interval } from "@/lib/slots";
import { emailEnabled } from "@/lib/weeklyNote";
import {
  acceptPhonebookInvite,
  caughtUp,
  declinePhonebookInvite,
  makePhonebookLink,
  removePhonebookFriend,
  setNudgeCadence,
  setOperatorShown,
  setPhonebookSharing,
  setWeeklyNoteAction,
  snoozeFriend,
} from "../actions";

export const dynamic = "force-dynamic";

/** Most free windows listed per friend; the rest are summed up. */
const SHOW_WINDOWS = 4;

type Q = {
  invite?: string;
  added?: string;
  removed?: string;
  pberror?: string;
  newlink?: string;
  sharing?: string;
  with?: string | string[];
  ring?: string;
  caughtup?: string;
  snoozed?: string;
  saved?: string;
  weekly?: string;
  operator?: string;
};

export default async function PhoneBook({ searchParams }: { searchParams: Promise<Q> }) {
  const q = await searchParams;
  const me = await requireUser();
  const { time_zone } = await getSettings(me.id);
  const now = Date.now();
  const view = await phonebookView(me.id, time_zone, now);
  const { settings: mine, own, friends, nudges, operator } = view;
  const mineBusy = own.ok ? own.busy : null;

  // A friend's invite waiting to be accepted (from the link, or remembered across sign-in)
  const inviteToken = q.invite ?? (await cookies()).get(INVITE_COOKIE)?.value;
  const inviter = inviteToken ? await inviterFor(inviteToken) : null;
  const pendingInvite = inviter && inviter.id !== me.id && !(await areFriends(me.id, inviter.id)) ? inviter : null;
  const alreadyFriend = q.invite && inviter && inviter.id !== me.id && !pendingInvite ? inviter : null;

  // "When is everyone free?": you plus the friends ticked (Tom counts too)
  const picks = [q.with ?? []].flat().flatMap((v) => v.split(","));
  const pickedOperator = !!operator && picks.includes(OPERATOR.key);
  const pickedFriends = friends.filter((v) => picks.includes(String(v.friend.id)));
  const groupBlocked = pickedFriends.filter((v) => !v.free.ok);
  const anyPicked = pickedFriends.length > 0 || pickedOperator;
  const group =
    anyPicked && own.ok && groupBlocked.length === 0
      ? freeWindows(
          [own.busy, pickedOperator ? operator!.busy : [], ...pickedFriends.map((v) => (v.free.ok ? v.free.busy : []))].flat(),
          { timeZone: time_zone, from: now, days: PHONEBOOK_DAYS, now },
        )
      : null;
  const pickedNames = [...(pickedOperator ? [OPERATOR.name] : []), ...pickedFriends.map((v) => v.friend.name)];

  const inviteUrl = mine.token ? `${config.appUrl}/phonebook/${mine.token}` : null;
  const letterOf = (v: FriendView) => v.friend.name[0]?.toUpperCase() ?? "#";
  const letters = [...new Set(friends.map(letterOf))];

  const times = (free: Interval[]) => (
    <ul className="pb-times">
      {free.slice(0, SHOW_WINDOWS).map((w) => {
        const both = !!mineBusy && isClear(w, mineBusy);
        return (
          <li key={w.start} className={`pb-time${both ? " both" : ""}`}>
            {windowLabel(w, time_zone)}
            {both && <span className="pb-both"> You&apos;re free too</span>}
          </li>
        );
      })}
      {free.length > SHOW_WINDOWS && <li className="pb-more small muted">and {free.length - SHOW_WINDOWS} more</li>}
    </ul>
  );

  return (
    <div className="phonebook">
      <div className="pb-cover">
        <p className="pb-kicker">Landline directory</p>
        <h1>The Phone Book</h1>
        <p className="muted" style={{ margin: 0 }}>
          Your friends&apos; landlines and when they&apos;re free for the next {PHONEBOOK_DAYS} days: weekday evenings 5 to 9 PM and
          weekends 10 AM to 9 PM, in {time_zone}. Friends see open times only, never what&apos;s on anyone&apos;s calendar.
        </p>
      </div>

      {q.pberror && <div className="alert error">{q.pberror}</div>}
      {q.added && <div className="alert ok">{q.added} is in your Phone Book, and you&apos;re in theirs.</div>}
      {q.removed && <div className="alert ok">Removed from your Phone Book. You&apos;re out of theirs too.</div>}
      {q.sharing === "on" && <div className="alert ok">Sharing is on. Friends in your Phone Book can see when you&apos;re free.</div>}
      {q.sharing === "off" && <div className="alert ok">Sharing is off. Friends see you as unlisted.</div>}
      {q.caughtup && <div className="alert ok">Nice. That counts as a plan, so the nudge is cleared.</div>}
      {q.snoozed && <div className="alert ok">Snoozed for two weeks.</div>}
      {q.saved === "nudge" && <div className="alert ok">Nudge setting saved.</div>}
      {q.weekly === "on" && <div className="alert ok">The weekly note is on. It arrives Monday mornings.</div>}
      {q.weekly === "off" && <div className="alert ok">The weekly note is off.</div>}
      {q.operator === "gone" && <div className="alert ok">You hung up on {OPERATOR.name}. Bring {OPERATOR.name} back any time at the bottom of the page.</div>}
      {q.operator === "back" && <div className="alert ok">{OPERATOR.name} is back in your Phone Book.</div>}
      {alreadyFriend && <div className="alert info">{alreadyFriend.name} is already in your Phone Book.</div>}
      {inviteToken && !inviter && !q.pberror && <div className="alert error">That Phone Book link has expired. Ask your friend for a new one.</div>}

      {pendingInvite && (
        <div className="card stack pb-invite">
          <h2 style={{ margin: 0 }}>{pendingInvite.name} wants you in their Phone Book</h2>
          <p style={{ margin: 0 }}>
            You&apos;ll each be listed in the other&apos;s Phone Book. Free times show only for people who turn sharing on.
          </p>
          <form action={acceptPhonebookInvite} className="stack">
            <input type="hidden" name="token" value={inviteToken} />
            {!mine.on && (
              <label className="row" style={{ gap: 8 }}>
                <input type="checkbox" name="share" value="1" /> Also share my free times with friends in my Phone Book
              </label>
            )}
            <div className="row">
              <SubmitButton className="btn" pending="Adding...">Add {pendingInvite.name}</SubmitButton>
            </div>
          </form>
          <form action={declinePhonebookInvite}>
            <SubmitButton className="linkbtn small">No thanks</SubmitButton>
          </form>
        </div>
      )}

      {q.ring === OPERATOR.key && operator && (
        <div className="card stack pb-operator-call" id="ring">
          <h2 style={{ margin: 0 }}>{OPERATOR.name} picks up</h2>
          <p style={{ margin: 0 }}>
            &quot;Landline operator, {OPERATOR.name} speaking. When you ring a real friend, this opens their booking page with
            their open times, and your plan lands on both calendars. Send your Phone Book link to three friends and this
            page fills up fast.&quot;
          </p>
          <div className="row">
            <a className="btn small" href="#invite">Get my Phone Book link</a>
          </div>
        </div>
      )}

      {nudges.length > 0 && (
        <section className="card stack pb-nudges" aria-labelledby="overdue">
          <h2 style={{ margin: 0 }} id="overdue">Overdue</h2>
          {nudges.map((n) => (
            <div key={n.key} className="pb-nudge">
              <p style={{ margin: 0 }}>
                {n.practice && <span className="badge">Practice nudge</span>} {n.text}
                {n.shared && <strong className="pb-shared"> You&apos;re both free {windowLabel(n.shared, time_zone)}.</strong>}
              </p>
              <div className="row pb-nudge-actions">
                {n.practice ? (
                  <a className="btn small" href={`/dashboard/phonebook?ring=${OPERATOR.key}#ring`}>Ring {n.name}</a>
                ) : (
                  <>
                    {n.link && <a className="btn small" href={n.link}>Ring {n.name}</a>}
                    <form action={caughtUp}>
                      <input type="hidden" name="friendId" value={n.key} />
                      <SubmitButton className="btn secondary small" pending="Saving...">We caught up</SubmitButton>
                    </form>
                    <form action={snoozeFriend}>
                      <input type="hidden" name="friendId" value={n.key} />
                      <SubmitButton className="linkbtn small" pending="Snoozing...">Snooze 2 weeks</SubmitButton>
                    </form>
                  </>
                )}
              </div>
              {n.practice && (
                <p className="small muted" style={{ margin: 0 }}>
                  This is what a nudge looks like. Real ones show up when you haven&apos;t made a plan with a friend in a while.
                </p>
              )}
            </div>
          ))}
        </section>
      )}

      <div className="card stack" id="sharing">
        <div className="row spread">
          <h2 style={{ margin: 0 }}>Your listing</h2>
          {mine.on ? <span className="badge ok">Sharing free times</span> : <span className="badge">Unlisted</span>}
        </div>
        <p className="small muted" style={{ margin: 0 }}>
          {mine.on
            ? "Friends in your Phone Book see when you're free, using the calendars you check for conflicts. They never see event names or details."
            : "Sharing is off. Friends can still find your landline, but your free times stay private until you turn this on."}
        </p>
        <form action={setPhonebookSharing}>
          <input type="hidden" name="on" value={mine.on ? "0" : "1"} />
          <SubmitButton className={mine.on ? "btn secondary small" : "btn small"} pending="Saving...">
            {mine.on ? "Stop sharing my free times" : "Share my free times with friends"}
          </SubmitButton>
        </form>
      </div>

      <div className="card stack" id="invite">
        <h2 style={{ margin: 0 }}>Add a friend</h2>
        <p className="small muted" style={{ margin: 0 }}>
          Send your friend this link. When they open it and say yes, you&apos;re in each other&apos;s Phone Book. They need a
          Landline account.
        </p>
        {q.newlink && <div className="alert ok">New link ready. Any older link no longer works.</div>}
        {inviteUrl ? (
          <div className="row" style={{ flexWrap: "wrap" }}>
            <code className="pb-link">{inviteUrl}</code>
            <CopyLink url={inviteUrl} />
            <form action={makePhonebookLink}>
              <ConfirmButton className="linkbtn small" message="Make a new link? The old one will stop working.">
                Make a new link
              </ConfirmButton>
            </form>
          </div>
        ) : (
          <form action={makePhonebookLink}>
            <SubmitButton className="btn small" pending="Making...">Make my Phone Book link</SubmitButton>
          </form>
        )}
        {inviteUrl && !mine.on && <p className="small muted" style={{ margin: 0 }}>Tip: turn on sharing above so friends can see when you&apos;re free.</p>}
      </div>

      {friends.length === 0 && (
        <div className="card pb-empty">
          <p style={{ margin: 0 }}>
            Your Phone Book is empty{operator ? ` apart from ${OPERATOR.name}, your operator` : ""}. Send your link to three
            friends to get started: plans are easier when you can see who&apos;s free.
          </p>
        </div>
      )}

      {(friends.length > 0 || operator) && (
        <form className="card stack pb-group" method="get" action="/dashboard/phonebook#everyone">
          <h2 style={{ margin: 0 }} id="everyone">When is everyone free?</h2>
          <p className="small muted" style={{ margin: 0 }}>Pick friends and Landline finds the times you&apos;re all free.</p>
          <div className="pb-picks">
            {operator && (
              <label className="pb-pick">
                <input type="checkbox" name="with" value={OPERATOR.key} defaultChecked={pickedOperator} />
                {OPERATOR.name}
              </label>
            )}
            {friends.map((v) => (
              <label key={v.friend.id} className="pb-pick">
                <input type="checkbox" name="with" value={v.friend.id} defaultChecked={pickedFriends.includes(v)} disabled={!v.free.ok} />
                {v.friend.name}
              </label>
            ))}
          </div>
          <div className="row">
            <button className="btn small" type="submit">Find times</button>
          </div>
          {anyPicked && (
            <div className="pb-results" aria-live="polite">
              {!own.ok ? (
                <p className="small" style={{ margin: 0 }}>Connect a calendar first so Landline can include you.</p>
              ) : groupBlocked.length > 0 ? (
                <p className="small" style={{ margin: 0 }}>Can&apos;t check {groupBlocked.map((v) => v.friend.name).join(", ")} right now.</p>
              ) : group && group.length > 0 ? (
                <>
                  <p className="small" style={{ margin: 0 }}>
                    <strong>You and {pickedNames.join(", ")}</strong> are all free:
                  </p>
                  <ul className="pb-times">
                    {group.slice(0, 8).map((w) => (
                      <li key={w.start} className="pb-time both">{windowLabel(w, time_zone)}</li>
                    ))}
                  </ul>
                </>
              ) : (
                <p className="small" style={{ margin: 0 }}>No time when everyone is free in the next {PHONEBOOK_DAYS} days. Try fewer friends.</p>
              )}
            </div>
          )}
        </form>
      )}

      {friends.length > 5 && (
        <nav className="pb-letters" aria-label="Jump to letter">
          {letters.map((l) => (
            <a key={l} href={`#pb-${l}`}>{l}</a>
          ))}
        </nav>
      )}

      {(friends.length > 0 || operator) && (
        <div className={`pb-listings${friends.length > 3 ? " pb-columns" : ""}`}>
          {operator && (
            <section className="pb-section" id="operator">
              <h2 className="pb-letter">0</h2>
              <article className="pb-entry pb-operator">
                <div className="pb-line">
                  <span className="pb-name">{OPERATOR.name}, your operator</span>
                  <span className="pb-dots" aria-hidden="true" />
                  <a className="pb-number" href={`/dashboard/phonebook?ring=${OPERATOR.key}#ring`}>{OPERATOR.number}</a>
                </div>
                <p className="small muted pb-status">
                  {OPERATOR.title}. Here so you can try the Phone Book before your friends join.
                </p>
                {times(operator.free)}
                <form action={setOperatorShown} className="pb-remove">
                  <input type="hidden" name="show" value="0" />
                  <SubmitButton className="linkbtn small" pending="Hanging up...">Hang up on {OPERATOR.name}</SubmitButton>
                </form>
              </article>
            </section>
          )}
          {letters.map((l) => (
            <section key={l} id={`pb-${l}`} className="pb-section">
              <h2 className="pb-letter">{l}</h2>
              {friends
                .filter((v) => letterOf(v) === l)
                .map((v) => {
                  const f = v.friend;
                  const r = v.free;
                  return (
                    <article key={f.id} className="pb-entry">
                      <div className="pb-line">
                        <span className="pb-name">{f.name}</span>
                        <span className="pb-dots" aria-hidden="true" />
                        {f.link ? (
                          <a className="pb-number" href={f.link}>Ring {f.link}</a>
                        ) : (
                          <span className="pb-number muted">No landline yet</span>
                        )}
                      </div>
                      <p className="small muted pb-status">
                        {v.nextPlan
                          ? `Plan coming up ${windowLabel({ start: v.nextPlan.getTime(), end: v.nextPlan.getTime() }, time_zone).split(",")[0]}`
                          : lastPlanLabel(v.lastPlan, time_zone)}
                        {v.status.overdue && <span className="badge error pb-overdue">Overdue</span>}
                      </p>
                      {r.ok ? (
                        r.free.length > 0 ? (
                          times(r.free)
                        ) : (
                          <p className="small muted pb-status">Booked solid for the next {PHONEBOOK_DAYS} days.</p>
                        )
                      ) : r.reason === "private" ? (
                        <p className="small muted pb-status">Unlisted: hasn&apos;t turned on sharing.</p>
                      ) : (
                        <p className="small muted pb-status">Line&apos;s busy: can&apos;t read their calendar right now.</p>
                      )}
                      <div className="row pb-entry-actions">
                        <form action={setNudgeCadence} className="row pb-cadence">
                          <input type="hidden" name="friendId" value={f.id} />
                          <label className="small" htmlFor={`cadence-${f.id}`}>Nudge me</label>
                          <select id={`cadence-${f.id}`} name="weeks" defaultValue={String(f.cadenceWeeks)}>
                            {CADENCES.map((w) => (
                              <option key={w} value={w}>{cadenceLabel(w)}</option>
                            ))}
                          </select>
                          <SubmitButton className="linkbtn small" pending="Saving...">Save</SubmitButton>
                        </form>
                        <form action={removePhonebookFriend} className="pb-remove">
                          <input type="hidden" name="friendId" value={f.id} />
                          <ConfirmButton className="linkbtn small" message={`Remove ${f.name} from your Phone Book? You'll be removed from theirs too.`}>
                            Remove
                          </ConfirmButton>
                        </form>
                      </div>
                    </article>
                  );
                })}
            </section>
          ))}
        </div>
      )}

      <div className="card stack" id="weekly">
        <div className="row spread">
          <h2 style={{ margin: 0 }}>Weekly note</h2>
          {mine.weeklyNote ? <span className="badge ok">On</span> : <span className="badge">Off</span>}
        </div>
        <p className="small muted" style={{ margin: 0 }}>
          A short email on Monday mornings with who&apos;s free this week and any friends you&apos;re overdue to see. It only
          goes out once a real friend is in your Phone Book.
        </p>
        {me.role === "admin" && !emailEnabled() && (
          <p className="small" style={{ margin: 0 }}>Admin note: email isn&apos;t set up yet, so no notes are sent. See SETUP.md.</p>
        )}
        <div className="row">
          <form action={setWeeklyNoteAction}>
            <input type="hidden" name="on" value={mine.weeklyNote ? "0" : "1"} />
            <SubmitButton className={mine.weeklyNote ? "btn secondary small" : "btn small"} pending="Saving...">
              {mine.weeklyNote ? "Turn off the weekly note" : "Turn on the weekly note"}
            </SubmitButton>
          </form>
          <Link className="tap-link small" href="/dashboard/phonebook/weekly-note">Preview this week&apos;s note</Link>
        </div>
      </div>

      {!operator && (
        <form action={setOperatorShown} className="pb-bring-back">
          <input type="hidden" name="show" value="1" />
          <SubmitButton className="linkbtn small" pending="Calling...">Bring back {OPERATOR.name} the operator</SubmitButton>
        </form>
      )}
    </div>
  );
}
