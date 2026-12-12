import { cookies } from "next/headers";
import SubmitButton from "@/components/SubmitButton";
import ConfirmButton from "@/components/ConfirmButton";
import CopyLink from "@/components/CopyLink";
import { config } from "@/lib/config";
import { getSettings } from "@/lib/eventTypes";
import { freeWindows, isClear, windowLabel } from "@/lib/freeTime";
import { areFriends, freeFor, INVITE_COOKIE, inviterFor, listFriends, PHONEBOOK_DAYS, phonebookSettings, type FreeResult } from "@/lib/phonebook";
import { requireUser } from "@/lib/session";
import {
  acceptPhonebookInvite,
  declinePhonebookInvite,
  makePhonebookLink,
  removePhonebookFriend,
  setPhonebookSharing,
} from "../actions";

export const dynamic = "force-dynamic";

/** Most free windows listed per friend; the rest are summed up. */
const SHOW_WINDOWS = 4;

export default async function PhoneBook({
  searchParams,
}: {
  searchParams: Promise<{ invite?: string; added?: string; removed?: string; pberror?: string; newlink?: string; sharing?: string; with?: string | string[] }>;
}) {
  const q = await searchParams;
  const me = await requireUser();
  const { time_zone } = await getSettings(me.id);
  const mine = await phonebookSettings(me.id);
  const friends = await listFriends(me.id);
  const now = Date.now();

  // A friend's invite waiting to be accepted (from the link, or remembered across sign-in)
  const inviteToken = q.invite ?? (await cookies()).get(INVITE_COOKIE)?.value;
  const inviter = inviteToken ? await inviterFor(inviteToken) : null;
  const pendingInvite = inviter && inviter.id !== me.id && !(await areFriends(me.id, inviter.id)) ? inviter : null;
  const alreadyFriend = q.invite && inviter && inviter.id !== me.id && !pendingInvite ? inviter : null;

  // Everyone's free times, read at once. A friend who hasn't shared, or whose calendar can't be read, shows why instead.
  const [own, ...theirs] = await Promise.all([
    freeFor(me.id, { sharing: true, timeZone: time_zone, now }),
    ...friends.map((f) => freeFor(f.id, { sharing: f.sharing, timeZone: time_zone, now })),
  ]);
  const freeById = new Map<number, FreeResult>(friends.map((f, i) => [f.id, theirs[i]]));

  // "When is everyone free?": you plus the friends ticked
  const picked = new Set(
    [q.with ?? []].flat().flatMap((v) => v.split(",")).map(Number).filter((id) => friends.some((f) => f.id === id)),
  );
  const pickedFriends = friends.filter((f) => picked.has(f.id));
  const groupBlocked = pickedFriends.filter((f) => !freeById.get(f.id)?.ok);
  const group =
    pickedFriends.length > 0 && own.ok && groupBlocked.length === 0
      ? freeWindows(
          [own.busy, ...pickedFriends.map((f) => (freeById.get(f.id) as Extract<FreeResult, { ok: true }>).busy)].flat(),
          { timeZone: time_zone, from: now, days: PHONEBOOK_DAYS, now },
        )
      : null;

  const inviteUrl = mine.token ? `${config.appUrl}/phonebook/${mine.token}` : null;
  const letters = [...new Set(friends.map((f) => f.name[0]?.toUpperCase() ?? "#"))];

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

      {friends.length === 0 ? (
        <div className="card pb-empty">
          <p style={{ margin: 0 }}>
            Your Phone Book is empty. Send your link to three friends to get started: plans are easier when you can see
            who&apos;s free.
          </p>
        </div>
      ) : (
        <>
          <form className="card stack pb-group" method="get" action="/dashboard/phonebook#everyone">
            <h2 style={{ margin: 0 }} id="everyone">When is everyone free?</h2>
            <p className="small muted" style={{ margin: 0 }}>Pick friends and Landline finds the times you&apos;re all free.</p>
            <div className="pb-picks">
              {friends.map((f) => (
                <label key={f.id} className="pb-pick">
                  <input type="checkbox" name="with" value={f.id} defaultChecked={picked.has(f.id)} disabled={!freeById.get(f.id)?.ok} />
                  {f.name}
                </label>
              ))}
            </div>
            <div className="row">
              <button className="btn small" type="submit">Find times</button>
            </div>
            {pickedFriends.length > 0 && (
              <div className="pb-results" aria-live="polite">
                {!own.ok ? (
                  <p className="small" style={{ margin: 0 }}>Connect a calendar first so Landline can include you.</p>
                ) : groupBlocked.length > 0 ? (
                  <p className="small" style={{ margin: 0 }}>Can&apos;t check {groupBlocked.map((f) => f.name).join(", ")} right now.</p>
                ) : group && group.length > 0 ? (
                  <>
                    <p className="small" style={{ margin: 0 }}>
                      <strong>You and {pickedFriends.map((f) => f.name).join(", ")}</strong> are all free:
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

          {friends.length > 5 && (
            <nav className="pb-letters" aria-label="Jump to letter">
              {letters.map((l) => (
                <a key={l} href={`#pb-${l}`}>{l}</a>
              ))}
            </nav>
          )}

          <div className={`pb-listings${friends.length > 3 ? " pb-columns" : ""}`}>
            {letters.map((l) => (
              <section key={l} id={`pb-${l}`} className="pb-section">
                <h2 className="pb-letter">{l}</h2>
                {friends
                  .filter((f) => (f.name[0]?.toUpperCase() ?? "#") === l)
                  .map((f) => {
                    const r = freeById.get(f.id)!;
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
                        {r.ok ? (
                          r.free.length > 0 ? (
                            <ul className="pb-times">
                              {r.free.slice(0, SHOW_WINDOWS).map((w) => {
                                const both = own.ok && isClear(w, own.busy);
                                return (
                                  <li key={w.start} className={`pb-time${both ? " both" : ""}`}>
                                    {windowLabel(w, time_zone)}
                                    {both && <span className="pb-both"> You&apos;re free too</span>}
                                  </li>
                                );
                              })}
                              {r.free.length > SHOW_WINDOWS && <li className="pb-more small muted">and {r.free.length - SHOW_WINDOWS} more</li>}
                            </ul>
                          ) : (
                            <p className="small muted pb-status">Booked solid for the next {PHONEBOOK_DAYS} days.</p>
                          )
                        ) : r.reason === "private" ? (
                          <p className="small muted pb-status">Unlisted: hasn&apos;t turned on sharing.</p>
                        ) : (
                          <p className="small muted pb-status">Line&apos;s busy: can&apos;t read their calendar right now.</p>
                        )}
                        <form action={removePhonebookFriend} className="pb-remove">
                          <input type="hidden" name="friendId" value={f.id} />
                          <ConfirmButton className="linkbtn small" message={`Remove ${f.name} from your Phone Book? You'll be removed from theirs too.`}>
                            Remove
                          </ConfirmButton>
                        </form>
                      </article>
                    );
                  })}
              </section>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
