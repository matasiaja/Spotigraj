create table public.messages_visits (
  user_id uuid primary key references auth.users(id) on delete cascade,
  visited_at timestamptz not null default now()
);
alter table public.messages_visits enable row level security;
create policy messages_visits_select on public.messages_visits
  for select to authenticated using (auth.uid() = user_id);
revoke all on public.messages_visits from anon, authenticated;
grant select on public.messages_visits to authenticated;

create function public.mark_messages_visited()
returns timestamptz
language sql
security definer
set search_path = public
as $$
  insert into public.messages_visits (user_id, visited_at)
  values (auth.uid(), now())
  on conflict (user_id) do update set visited_at = excluded.visited_at
  returning visited_at;
$$;
revoke all on function public.mark_messages_visited() from public, anon;
grant execute on function public.mark_messages_visited() to authenticated;

insert into public.messages_visits (user_id, visited_at)
select id, now() from auth.users
on conflict do nothing;

alter publication supabase_realtime add table public.matches;
