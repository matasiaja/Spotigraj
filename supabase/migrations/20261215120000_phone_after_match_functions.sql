-- ============================================================================
-- ETAP 1 / 2 — telefon widoczny dopiero po matchu.
--
-- Ten plik TYLKO dodaje funkcje. Nie zmienia żadnych uprawnień na
-- public.profiles — stary kod (sb.from('profiles').select('*'), czyli
-- obecnie dowolny zalogowany użytkownik widzi phone każdego profilu) nadal
-- będzie działał dokładnie tak samo jak dziś, dopóki nie wdrożymy ETAPU 2
-- (20261215130000_profiles_hide_phone_column.sql) ORAZ nowej wersji
-- index.html, która korzysta z poniższych RPC zamiast surowej kolumny.
--
-- Kolejność wdrożenia:
--   1. ten plik (ETAP 1)
--   2. push index.html (używa get_contact_phone / get_standby_musicians)
--   3. 20261215130000_profiles_hide_phone_column.sql (ETAP 2)
--
-- Zasady widoczności telefonu (na podstawie onboardingu „telefon widoczny
-- po matchu” + funkcji Stand By / Zastępstwa):
--   a) własny profil — zawsze widać swój telefon,
--   b) wzajemny match: w tabeli public.matches istnieje
--      (user_id = ja, target_id = on, action = 'like') ORAZ
--      (user_id = on, target_id = ja, action = 'like'),
--   c) profil ma stand_by = true — telefon jest celowo rozgłaszany do
--      wszystkich zalogowanych (przycisk „Zadzwoń teraz” w Zastępstwach).
-- W każdym innym przypadku funkcja zwraca null (nie błąd), żeby front mógł
-- po prostu ukryć sekcję z telefonem.
-- ============================================================================

create or replace function public.get_contact_phone(target uuid)
returns text
language sql
security definer
set search_path = public
as $$
  select p.phone
  from public.profiles p
  where p.id = target
    and (
      target = auth.uid()
      or p.stand_by is true
      or (
        exists (
          select 1 from public.matches m1
          where m1.user_id = auth.uid() and m1.target_id = target and m1.action = 'like'
        )
        and exists (
          select 1 from public.matches m2
          where m2.user_id = target and m2.target_id = auth.uid() and m2.action = 'like'
        )
      )
    );
$$;

revoke all on function public.get_contact_phone(uuid) from public;
revoke execute on function public.get_contact_phone(uuid) from anon;
grant execute on function public.get_contact_phone(uuid) to authenticated;

-- Lista muzyków Stand By razem z telefonem (zastępuje bezpośredni odczyt
-- kolumny phone w loadZastepstwa() w index.html). Stand By jest z definicji
-- publicznym rozgłoszeniem telefonu do wszystkich zalogowanych, więc ta
-- funkcja nie sprawdza matchy — tylko stand_by = true.
create or replace function public.get_standby_musicians()
returns table (
  id uuid,
  full_name text,
  role text,
  city text,
  genres text[],
  avatar_color text,
  phone text,
  status text,
  gender text
)
language sql
security definer
set search_path = public
as $$
  select p.id, p.full_name, p.role, p.city, p.genres,
         p.avatar_color, p.phone, p.status, p.gender
  from public.profiles p
  where p.stand_by is true
    and p.id <> auth.uid()
    and p.id <> '00000000-0000-4000-a000-000000000001'::uuid; -- SYSTEM_ACCOUNT_ID (index.html)
$$;

revoke all on function public.get_standby_musicians() from public;
revoke execute on function public.get_standby_musicians() from anon;
grant execute on function public.get_standby_musicians() to authenticated;
