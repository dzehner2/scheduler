import postgres from "postgres";
import { config } from "./config";

type Sql = postgres.Sql;

const globalForDb = globalThis as unknown as { __sql?: Sql; __schema?: Promise<void> };

function client(): Sql {
  if (!globalForDb.__sql) {
    const url = config.databaseUrl;
    const local = /localhost|127\.0\.0\.1|\/tmp|host=\//.test(url);
    globalForDb.__sql = postgres(url, {
      max: 5,
      idle_timeout: 20,
      ssl: local ? false : "require",
      // Serverless poolers (Neon, Supabase) do not support prepared statements.
      prepare: false,
    });
  }
  return globalForDb.__sql;
}

const SCHEMA = /* sql */ `
create table if not exists accounts (
  id serial primary key,
  email text not null unique,
  refresh_token text not null,
  access_token text,
  access_expires_at timestamptz,
  status text not null default 'ok',
  last_error text,
  created_at timestamptz not null default now()
);

create table if not exists calendars (
  account_id int not null references accounts(id) on delete cascade,
  google_id text not null,
  summary text not null,
  color text,
  access_role text,
  check_conflicts boolean not null default false,
  primary key (account_id, google_id)
);

create table if not exists settings (
  id int primary key default 1 check (id = 1),
  display_name text not null default '',
  time_zone text not null default 'America/Los_Angeles',
  booking_account_id int references accounts(id) on delete set null,
  booking_calendar_id text
);
insert into settings (id) values (1) on conflict do nothing;
alter table settings add column if not exists plans_enforced boolean not null default false;

create table if not exists event_types (
  id serial primary key,
  slug text not null unique,
  title text not null,
  description text not null default '',
  duration_min int not null default 30,
  buffer_before_min int not null default 0,
  buffer_after_min int not null default 0,
  min_notice_min int not null default 240,
  max_days_ahead int not null default 30,
  slot_interval_min int not null default 30,
  daily_cap int,
  weekly_hours jsonb not null,
  location_type text not null default 'meet',
  location_detail text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table event_types add column if not exists theme text not null default 'playdate';
alter table event_types add column if not exists brand_name text not null default '';
alter table event_types add column if not exists brand_primary text not null default '';
alter table event_types add column if not exists brand_dark text not null default '';
alter table event_types add column if not exists brand_bg text not null default '';
alter table event_types add column if not exists brand_logo_url text not null default '';
alter table event_types add column if not exists booking_account_id int references accounts(id) on delete set null;
alter table event_types add column if not exists booking_calendar_id text;
-- Extra calendars that get a silent copy of each booking: [{"account_id": 1, "calendar_id": "..."}]
alter table event_types add column if not exists extra_calendars jsonb not null default '[]';
-- Show the optional "How are you feeling today?" question on this link
alter table event_types add column if not exists ask_feeling boolean not null default true; -- replaced by personal_mood

-- Personal touches (all opt-in, set on the "Make it personal" screen)
alter table event_types add column if not exists personal_mood boolean not null default false;
alter table event_types add column if not exists personal_common boolean not null default false;
alter table event_types add column if not exists common_prompt text not null default '';
alter table event_types add column if not exists common_host_answer text not null default '';
alter table event_types add column if not exists personal_note text not null default '';
alter table event_types add column if not exists personal_goal boolean not null default false;
alter table event_types add column if not exists personal_walk boolean not null default false;
-- Movie moment: '' off, 'rotate' for all quotes, or one clip's YouTube id
alter table event_types add column if not exists personal_quote text not null default '';
alter table event_types add column if not exists personalized boolean not null default false;

-- Payment link shown after booking (optional), with an optional later price from a set date
alter table event_types add column if not exists payment_url text not null default '';
alter table event_types add column if not exists payment_label text not null default '';
alter table event_types add column if not exists payment_url_after text not null default '';
alter table event_types add column if not exists payment_label_after text not null default '';
alter table event_types add column if not exists payment_switch_at timestamptz;
-- The payment link is a subscription on auto pay (shows the set-it-and-forget-it clip at checkout)
alter table event_types add column if not exists payment_recurring boolean not null default false;

-- Group sessions: one fixed date and time with a seat limit
alter table event_types add column if not exists kind text not null default 'one_on_one';
alter table event_types add column if not exists group_start timestamptz;
alter table event_types add column if not exists capacity int;

create table if not exists waitlist (
  id serial primary key,
  name text not null,
  email text not null unique,
  use_case text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists bookings (
  id uuid primary key,
  event_type_id int references event_types(id) on delete set null,
  event_title text not null,
  start_at timestamptz not null,
  end_at timestamptz not null,
  block_start_at timestamptz not null,
  block_end_at timestamptz not null,
  guest_name text not null,
  guest_email text not null,
  guest_phone text not null default '',
  notes text not null default '',
  status text not null default 'confirmed',
  account_id int references accounts(id) on delete set null,
  calendar_id text,
  google_event_id text,
  meet_link text,
  cancel_token text not null,
  created_at timestamptz not null default now(),
  cancelled_at timestamptz
);
create index if not exists bookings_confirmed_time on bookings (block_start_at, block_end_at) where status = 'confirmed';
alter table bookings add column if not exists extra_events jsonb not null default '[]';
-- Optional answers a guest chose to share with the host
alter table bookings add column if not exists common_answer text not null default '';
alter table bookings add column if not exists meeting_goal text not null default '';
alter table bookings add column if not exists walk_ok boolean not null default false;

-- ---------- Multiple users ----------
create table if not exists users (
  id serial primary key,
  email text not null unique,
  handle text unique,
  role text not null default 'user',
  created_at timestamptz not null default now()
);
alter table users add column if not exists signup_source text;
alter table users add column if not exists plan text not null default 'free';
alter table users add column if not exists plus_interest_at timestamptz;
create table if not exists bug_reports (
  id serial primary key,
  user_id int references users(id) on delete cascade,
  email text not null default '',
  page text not null default '',
  description text not null,
  screenshot bytea,
  screenshot_type text,
  user_agent text not null default '',
  status text not null default 'open',
  created_at timestamptz not null default now()
);
create table if not exists user_settings (
  user_id int primary key references users(id) on delete cascade,
  display_name text not null default '',
  time_zone text not null default 'America/Los_Angeles',
  booking_account_id int references accounts(id) on delete set null,
  booking_calendar_id text
);
alter table settings add column if not exists signup_limit int not null default 5;
alter table user_settings add column if not exists vibe text not null default 'mall';
alter table user_settings add column if not exists favorite_show text not null default '';
-- The user's own AI-designed vibe ("custom:<id>"), kept even if they switch to another
alter table user_settings add column if not exists custom_vibe text not null default '';

-- AI-designed vibes, one per show, shared by everyone who names that show
create table if not exists vibe_designs (
  id serial primary key,
  show_key text not null unique,
  spec jsonb not null,
  created_by int references users(id) on delete set null,
  created_at timestamptz not null default now()
);

-- Every AI-designed vibe a user has (from their favorite show or "dream up a vibe"), newest shown first
create table if not exists user_vibes (
  user_id int not null references users(id) on delete cascade,
  design_id int not null references vibe_designs(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, design_id)
);
insert into user_vibes (user_id, design_id)
  select us.user_id, d.id from user_settings us join vibe_designs d on 'custom:' || d.id::text = us.custom_vibe
  on conflict do nothing;

-- Daily count of AI-written invitation batches per user, for the daily limit (counts only)
create table if not exists ai_usage_daily (
  user_id int not null references users(id) on delete cascade,
  day date not null,
  invites int not null default 0,
  primary key (user_id, day)
);

-- Daily usage counts per user, for the footprint estimate (counts only, no visitor details)
create table if not exists usage_daily (
  user_id int not null references users(id) on delete cascade,
  day date not null,
  page_views int not null default 0,
  api_calls int not null default 0,
  primary key (user_id, day)
);

-- Private daily check-in for each user (kept 30 days)
create table if not exists user_checkins (
  user_id int not null references users(id) on delete cascade,
  day date not null,
  energy int,
  stress int,
  mood int,
  skipped boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (user_id, day)
);

-- ---------- The Phone Book ----------
-- Sharing is off until the user turns it on; then friends see free windows only, never event details.
alter table user_settings add column if not exists phonebook_on boolean not null default false;
-- Secret part of the user's "add me to your Phone Book" link (null until they make one)
alter table user_settings add column if not exists phonebook_token text;
create unique index if not exists user_settings_phonebook_token on user_settings (phonebook_token) where phonebook_token is not null;
-- Friends, stored both ways (a row for each direction)
create table if not exists friendships (
  user_id int not null references users(id) on delete cascade,
  friend_id int not null references users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, friend_id),
  check (user_id <> friend_id)
);

-- Overdue nudges: when you last caught up (by hand), how often to nudge (weeks, 0 = never), and a snooze
alter table friendships add column if not exists last_seen_at timestamptz;
alter table friendships add column if not exists cadence_weeks int not null default 4;
alter table friendships add column if not exists snooze_until timestamptz;
-- The Monday "who's free this week" email (on unless turned off) and Tom the operator (shown unless hung up on)
alter table user_settings add column if not exists weekly_note boolean not null default true;
alter table user_settings add column if not exists hide_operator boolean not null default false;
-- One weekly note per person per week, so a retried send never doubles up
create table if not exists weekly_notes (
  user_id int not null references users(id) on delete cascade,
  week date not null,
  sent_at timestamptz not null default now(),
  primary key (user_id, week)
);

alter table accounts add column if not exists user_id int references users(id) on delete cascade;
alter table accounts drop constraint if exists accounts_email_key;
create unique index if not exists accounts_user_email on accounts (user_id, email);

alter table event_types add column if not exists user_id int references users(id) on delete cascade;
alter table event_types drop constraint if exists event_types_slug_key;
create unique index if not exists event_types_user_slug on event_types (user_id, slug);

alter table bookings add column if not exists user_id int references users(id) on delete cascade;
create index if not exists bookings_user_time on bookings (user_id, block_start_at) where status = 'confirmed';
-- Landing pages: a few questions that send a guest to the right booking link
create table if not exists landing_pages (
  id serial primary key,
  user_id int not null references users(id) on delete cascade,
  slug text not null,
  title text not null,
  intro text not null default '',
  flow jsonb not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index if not exists landing_pages_user_slug on landing_pages (user_id, slug);
alter table bookings add column if not exists intake jsonb not null default '[]';
alter table bookings add column if not exists after_hours boolean not null default false;
alter table bookings add column if not exists landing_page_id int references landing_pages(id) on delete set null;
-- "Before we meet": an optional link to share with guests (beans to brew before a virtual coffee, a reading, a form)
alter table event_types add column if not exists prep_label text not null default '';
alter table event_types add column if not exists prep_url text not null default '';
alter table event_types add column if not exists prep_note text not null default '';
-- Rescheduling moves the same booking (and calendar event) to a new time
alter table bookings add column if not exists late_window jsonb;
alter table bookings add column if not exists previous_start_at timestamptz;
alter table bookings add column if not exists rescheduled_at timestamptz;
alter table bookings add column if not exists rescheduled_by text not null default '';
alter table bookings add column if not exists reschedule_count int not null default 0;
`;

/**
 * Data created before Landline had multiple users belongs to the primary
 * owner (first OWNER_EMAIL). Idempotent: does nothing once claimed.
 */
async function claimSingleUserData(sql: Sql) {
  const owner = config.ownerEmails[0];
  if (!owner) return;
  const [u] = await sql<{ id: number }[]>`
    insert into users (email, role) values (${owner}, 'admin')
    on conflict (email) do update set role = 'admin'
    returning id`;
  await sql`update accounts set user_id = ${u.id} where user_id is null`;
  await sql`update event_types set user_id = ${u.id} where user_id is null`;
  await sql`update bookings b set user_id = coalesce(
      (select e.user_id from event_types e where e.id = b.event_type_id),
      (select a.user_id from accounts a where a.id = b.account_id), ${u.id})
    where b.user_id is null`;
  await sql`
    insert into user_settings (user_id, display_name, time_zone, booking_account_id, booking_calendar_id)
    select ${u.id}, display_name, time_zone, booking_account_id, booking_calendar_id from settings where id = 1
    on conflict (user_id) do nothing`;
}

/** Returns the SQL client, creating tables on first use. */
export async function db(): Promise<Sql> {
  const sql = client();
  if (!globalForDb.__schema) {
    globalForDb.__schema = sql
      .begin(async (tx) => {
        // One instance migrates at a time; others wait, then see it done.
        await tx`select pg_advisory_xact_lock(7220012)`;
        await tx.unsafe(SCHEMA);
        await claimSingleUserData(tx as unknown as Sql);
      })
      .then(() => undefined);
    globalForDb.__schema.catch(() => {
      globalForDb.__schema = undefined;
    });
  }
  await globalForDb.__schema;
  return sql;
}
