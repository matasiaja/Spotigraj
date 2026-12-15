-- ============================================================================
-- ETAP 2 / 2 — telefon widoczny dopiero po matchu.
--
-- WYMAGA, ŻEBY NAJPIERW BYŁY WDROŻONE:
--   1. 20261215120000_phone_after_match_functions.sql (get_contact_phone,
--      get_standby_musicians)
--   2. nowa wersja index.html, która NIE czyta już kolumny profiles.phone
--      bezpośrednio, tylko przez powyższe RPC.
-- Po wdrożeniu tego pliku każde `select ... phone ... from profiles` (w tym
-- `select('*')`) wykonane jako anon/authenticated zwróci 42501 (permission
-- denied for column phone) — PostgREST zwróci błąd dla CAŁEGO zapytania, nie
-- tylko pominie kolumnę.
--
-- Dlaczego nie wystarczy `revoke select (phone) on profiles ...`?
-- W Postgresie `GRANT SELECT ON table` (bez listy kolumn) nadaje prawo do
-- WSZYSTKICH kolumn, również dodanych/odnowionych później, i `REVOKE SELECT
-- (phone) ...` NIE zdejmuje tego ogólnego, tabelowego przywileju — rola nadal
-- może czytać phone przez `select *`. Trzeba więc:
--   a) odebrać SELECT na całej tabeli,
--   b) nadać SELECT tylko na jawnej liście kolumn BEZ phone.
--
-- Lista kolumn poniżej POTWIERDZONA w żywej bazie (information_schema.columns
-- dla public.profiles): id, created_at, username, full_name, bio, city, role,
-- genres, looking_for, availability, avatar_color, status, vacation_until,
-- stand_by, phone, is_premium, avatar_url, badge, nationality, languages,
-- roles, gender, experience_level, notif_push, notif_email, notif_likes,
-- theme_preference, referral_code. GRANT poniżej = ta lista minus phone.
-- ============================================================================

revoke select on public.profiles from anon, authenticated;

grant select (
  id,
  created_at,
  username,
  full_name,
  bio,
  city,
  role,
  genres,
  looking_for,
  availability,
  avatar_color,
  status,
  vacation_until,
  stand_by,
  is_premium,
  avatar_url,
  badge,
  nationality,
  languages,
  roles,
  gender,
  experience_level,
  notif_push,
  notif_email,
  notif_likes,
  theme_preference,
  referral_code
) on public.profiles to anon, authenticated;

-- NOTE: `authenticated` tylko dlatego, że istniejąca polityka RLS
-- "profiles_select" (patrz 20260909130000_restrict_profiles_select_to_authenticated.sql)
-- już ogranicza SELECT na profiles do roli authenticated — `anon` jest tu
-- zachowane w GRANT wyłącznie żeby nie zmieniać istniejącego zachowania przy
-- okazji tej migracji; jeśli anon nie ma i tak żadnej polityki RLS
-- pozwalającej na odczyt wierszy, powyższy GRANT dla anon jest de facto
-- martwy. Nie usuwaj RLS ani nie poszerzaj go w tej migracji.
