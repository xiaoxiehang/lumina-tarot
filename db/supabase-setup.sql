-- Lumina Tarot — Supabase setup
-- Paste into Supabase Dashboard → SQL Editor and run once.
-- Matches db/schema.ts (Drizzle). Safe to re-run (IF NOT EXISTS).

-- ---------------------------------------------------------------------------
-- Daily-reminder subscribers (used by api/subscribe.js + api/cron-daily.js)
-- ---------------------------------------------------------------------------
create table if not exists public.subscribers (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  lang text not null default 'en',
  created_at timestamptz not null default now()
);

-- The API functions use the service-role key, which bypasses RLS.
-- Enable RLS and add no public policies so anon/public access stays closed.
alter table public.subscribers enable row level security;

-- ---------------------------------------------------------------------------
-- BetterAuth core tables (schema only for now — login UI not yet connected)
-- ---------------------------------------------------------------------------
create table if not exists public."user" (
  id text primary key,
  name text not null,
  email text not null unique,
  email_verified boolean not null default false,
  image text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public."session" (
  id text primary key,
  expires_at timestamptz not null,
  token text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  ip_address text,
  user_agent text,
  user_id text not null references public."user"(id) on delete cascade
);

create table if not exists public."account" (
  id text primary key,
  account_id text not null,
  provider_id text not null,
  user_id text not null references public."user"(id) on delete cascade,
  access_token text,
  refresh_token text,
  id_token text,
  access_token_expires_at timestamptz,
  refresh_token_expires_at timestamptz,
  scope text,
  password text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public."verification" (
  id text primary key,
  identifier text not null,
  value text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public."user" enable row level security;
alter table public."session" enable row level security;
alter table public."account" enable row level security;
alter table public."verification" enable row level security;
