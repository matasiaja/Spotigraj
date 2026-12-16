-- Tylko zapis – już wykonane 16.12.2026.
-- Tabela jednorazowych przypomnień o dokończeniu profilu; wpisano 23 konta, do których przypomnienie wysłano ręcznie 16.12.2026.

create table public.profile_reminders (
  user_id uuid primary key references auth.users(id) on delete cascade,
  sent_at timestamptz not null default now()
);

alter table public.profile_reminders enable row level security;
revoke all on public.profile_reminders from anon, authenticated;

insert into public.profile_reminders (user_id, sent_at)
select u.id, now()
from auth.users u
left join public.profiles p on p.id = u.id
where u.email_confirmed_at is not null
  and p.id is null
  and lower(trim(u.email)) <> 'aa@aa.pl';
