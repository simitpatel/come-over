create table if not exists events (
  id text primary key,
  template text not null,
  title text not null,
  host_name text not null,
  host_email text,
  host_verified_at timestamptz,
  starts_at timestamptz not null,
  ends_at timestamptz,
  tz text not null,
  place text not null default '',
  details text not null default '',
  show_guests boolean not null default true,
  cancelled_at timestamptz,
  own_key_enc text,
  own_from text,
  created_at timestamptz not null default now()
);

create table if not exists guests (
  id uuid primary key default gen_random_uuid(),
  event_id text not null references events(id) on delete cascade,
  name text not null,
  status text not null check (status in ('yes','maybe','no')),
  plus_ones int not null default 0 check (plus_ones between 0 and 10),
  email text,
  note text not null default '',
  unsubscribed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists guests_event on guests(event_id);

create table if not exists blasts (
  id uuid primary key default gen_random_uuid(),
  event_id text not null references events(id) on delete cascade,
  body text not null,
  recipients jsonb not null,
  sent_count int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists blasts_event on blasts(event_id);

-- Addresses that asked never to hear from Come Over again, for any event.
create table if not exists suppressed (
  email text primary key,
  created_at timestamptz not null default now()
);

-- Counters for rate limits and the shared email allowance.
create table if not exists counters (
  key text primary key,
  n int not null default 0,
  expires_at timestamptz
);
