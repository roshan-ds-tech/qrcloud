-- QRCloud database + storage setup for Supabase. Safe to run more than once.

-- 1. Table of QR code metadata (the images themselves live in Storage).
create table if not exists public.qr_codes (
  id              text primary key,          -- time-sortable ULID, so "order by id" = newest first
  user_id         uuid not null references auth.users (id) on delete cascade,
  type            text not null,             -- text | url | wifi | email | phone | sms | vcard
  title           text not null default '',
  payload_preview text not null,             -- short, Wi-Fi password masked
  options         jsonb not null,            -- size, colours, format, ...
  storage_path    text not null,             -- "<user_id>/<id>.png" inside the qr-codes bucket
  content_type    text not null,
  size_bytes      integer not null,
  created_at      timestamptz not null default now(),
  expires_at      timestamptz not null       -- the daily cleanup job deletes expired rows
);

create index if not exists qr_codes_user_newest on public.qr_codes (user_id, id desc);
create index if not exists qr_codes_expires on public.qr_codes (expires_at);

-- 2. Row Level Security ON with no policies = the browser can't read or write this table
--    directly. Only our API (using the server-side secret key) can, and it always filters
--    by the user id from the verified login token.
alter table public.qr_codes enable row level security;

-- 3. Private storage bucket for the images: no public URLs, only signed links that expire.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('qr-codes', 'qr-codes', false, 1048576, array['image/png', 'image/svg+xml'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- 4. Activity log for the admin dashboard: one row per thing that happens
--    (sign-up, sign-in, code made/downloaded/shared/deleted, admin actions, cleanup).
--    Like qr_codes, only the server can read or write it. Rows older than 90 days
--    are removed by the daily cleanup job.
create table if not exists public.activity_log (
  id          bigint generated always as identity primary key,
  created_at  timestamptz not null default now(),
  user_id     uuid,                          -- who did it (null for the cleanup job)
  email       text not null default '',
  action      text not null,                 -- e.g. "code.create", "admin.user.ban"
  target      text not null default '',      -- the code id or user id it was done to
  detail      jsonb not null default '{}',   -- small extras: type, title, country, ...
  country     text not null default ''
);

create index if not exists activity_log_newest on public.activity_log (id desc);
create index if not exists activity_log_user on public.activity_log (user_id, id desc);
create index if not exists activity_log_created on public.activity_log (created_at);

alter table public.activity_log enable row level security;
