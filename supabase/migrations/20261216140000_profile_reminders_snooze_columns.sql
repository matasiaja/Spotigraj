-- Rozszerzenie profile_reminders o odkładanie przypomnienia (snooze) i rezygnację (opt-out).

alter table public.profile_reminders
  add column opted_out boolean not null default false,
  add column next_at timestamptz,
  add column snooze_count integer not null default 0,
  add column updated_at timestamptz not null default now();
