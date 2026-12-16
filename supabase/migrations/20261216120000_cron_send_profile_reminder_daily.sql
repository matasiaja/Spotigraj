-- Tylko zapis – już wykonane 16.12.2026.
-- Codzienne (18:00 UTC) wywołanie edge function send-profile-reminder: jednorazowe przypomnienie o dokończeniu profilu
-- dla kont potwierdzonych od 16.12.2026, ≥3 dni po potwierdzeniu, bez profilu i bez wpisu w profile_reminders.

select cron.schedule(
  'send-profile-reminder-daily',
  '0 18 * * *',
  $$
  select net.http_post(
    url := 'https://xjwbofgfdwivomvlppfm.supabase.co/functions/v1/send-profile-reminder',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer sb_publishable__yBtwe_DMyYk8ZvuxtAhIw_WNr3zXIS',
      'x-internal-secret', (select decrypted_secret from vault.decrypted_secrets
                            where name = 'message_push_webhook_secret' limit 1)
    ),
    body := '{"mode":"send","confirm":"WYSLIJ"}'::jsonb,
    timeout_milliseconds := 60000
  );
  $$
);
