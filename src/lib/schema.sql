-- Anything people type is encrypted before it gets here. See secrets.ts for which link opens what.

create table if not exists events (
  id text primary key,                  -- hash of the invite link's secret
  details text not null,                -- opened by the invite link: title, host name, time, place, notes
  host_pub text not null,               -- guests' emails and notes are sealed to this
  host_email text,                      -- opened by the host link
  host_verified_at timestamptz,
  own_key text,                         -- opened by the host link: their Resend key and sender
  cancelled_at timestamptz,
  delete_on date not null,              -- 30 days after the event, rounded up to a whole day
  created_at timestamptz not null default now()
);
create index if not exists events_delete on events(delete_on);

create table if not exists guests (
  id text primary key,                  -- hash of the guest link's secret
  event_id text not null references events(id) on delete cascade,
  name text not null,                   -- opened by the invite link
  status text not null check (status in ('yes','maybe','no')),
  plus_ones int not null default 0 check (plus_ones between 0 and 10),
  mine text not null,                   -- opened by the guest's own link: email and note
  for_host text not null,               -- opened by the host link: email, note and the guest's link
  email_mark text,                      -- tells repeats apart; needs the invite link to compute
  unsubscribed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists guests_event on guests(event_id);

create table if not exists blasts (
  id uuid primary key default gen_random_uuid(),
  event_id text not null references events(id) on delete cascade,
  body text not null,                   -- opened by the host link
  recipients jsonb not null,            -- guest ids
  sent_count int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists blasts_event on blasts(event_id);

-- Keyed hashes of addresses that asked never to hear from us. Whoever runs the server could test a
-- guess against this list, but can't read addresses out of it.
create table if not exists suppressed (
  mark text primary key,
  created_at timestamptz not null default now()
);

-- Counters for rate limits and the shared email allowance.
create table if not exists counters (
  key text primary key,
  n int not null default 0,
  expires_at timestamptz
);
