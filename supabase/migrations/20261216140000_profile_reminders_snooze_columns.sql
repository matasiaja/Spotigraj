-- Tylko zapis – już wykonane 16.12.2026.
-- Rozszerzenie profile_reminders o odkładanie przypomnienia (snooze, max 3) i rezygnację (opt-out).

alter table public.profile_reminders
  add column next_at      timestamptz,
  add column snooze_count int         not null default 0 check (snooze_count between 0 and 3),
  add column opted_out    boolean     not null default false,
  add column updated_at   timestamptz not null default now();
