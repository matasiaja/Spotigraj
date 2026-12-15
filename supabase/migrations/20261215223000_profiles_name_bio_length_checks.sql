alter table public.profiles
  add constraint profiles_full_name_length_check
    check (full_name is null or char_length(full_name) <= 50),
  add constraint profiles_bio_length_check
    check (bio is null or char_length(bio) <= 1000);
