alter table public.profiles
  drop constraint profiles_full_name_length_check,
  add constraint profiles_full_name_length_check
    check (full_name is null or char_length(full_name) <= 25);

alter table public.profiles
  add constraint profiles_bio_no_links_check
    check (
      bio is null
      or id = '9f0f9531-c2ce-4cdd-81af-fb2f29e1ed30'
      or bio !~* '(https?://|www\.|[a-z0-9-]+\.(com|pl|net|org|io|app|uk|eu|me|tv|fm|art|link|co|info|biz|xyz|shop|online|site|page|ly|gg|be|de|ru)(/|\s|$|[.,!?)]))'
    );
