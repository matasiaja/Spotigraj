-- Tylko zapis – już wykonane 16.12.2026.
-- Konto systemowe system@spotigraj.app (wstawione ręcznie) miało NULL w kolumnach tokenów auth.users,
-- przez co auth.admin.listUsers zwracało "Database error finding users". Ustawiono puste teksty, jak przy zwykłej rejestracji.

update auth.users
set confirmation_token        = coalesce(confirmation_token, ''),
    recovery_token            = coalesce(recovery_token, ''),
    email_change              = coalesce(email_change, ''),
    email_change_token_new    = coalesce(email_change_token_new, '')
where id = '00000000-0000-4000-a000-000000000001';
