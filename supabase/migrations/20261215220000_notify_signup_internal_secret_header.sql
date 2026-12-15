create or replace function public.notify_user_email_verified()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'vault'
as $function$
declare
  _secret text;
begin
  if old.email_confirmed_at is null and new.email_confirmed_at is not null then
    select decrypted_secret into _secret
    from vault.decrypted_secrets
    where name = 'message_push_webhook_secret'
    limit 1;

    if _secret is null then
      return new;
    end if;

    perform net.http_post(
      url := 'https://xjwbofgfdwivomvlppfm.supabase.co/functions/v1/notify-signup',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer sb_publishable__yBtwe_DMyYk8ZvuxtAhIw_WNr3zXIS',
        'x-internal-secret', _secret
      ),
      body := jsonb_build_object(
        'record', jsonb_build_object('email', new.email, 'created_at', new.email_confirmed_at)
      )
    );
  end if;
  return new;
end;
$function$;
