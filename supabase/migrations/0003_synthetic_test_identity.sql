alter table users drop constraint users_phone_check;
alter table users add constraint users_phone_check check (
  phone ~ '^\+91[6-9][0-9]{9}$' or phone = 'synthetic:test-user' or phone like 'deleted:%'
);

alter table beta_invites drop constraint beta_invites_phone_check;
alter table beta_invites add constraint beta_invites_phone_check check (
  phone ~ '^\+91[6-9][0-9]{9}$' or phone = 'synthetic:test-user'
);
