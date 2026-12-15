-- Email login codes (zero-cost pilot). The phone number stays the required account key;
-- the 6-digit login code is delivered by email instead of SMS.

-- Address the login code is sent to. Separate from the editable profile `email`, so changing
-- the contact email in the profile can never redirect someone else's login codes.
alter table users add column login_email text unique check (login_email = lower(login_email));

-- A challenge is delivered to a phone (synthetic/dev on-screen code) or to an email address.
alter table otp_challenges add column channel text not null default 'phone' check (channel in ('phone','email'));
alter table otp_challenges add column email text check (email = lower(email));
alter table otp_challenges add constraint otp_email_channel check ((channel = 'email') = (email is not null));
create index otp_by_email on otp_challenges (email, created_at desc) where email is not null;

-- Shared rate-limit counters, so limits hold across server instances (the in-memory limiter does not).
create table rate_limits (
  key text primary key,
  n int not null,
  reset_at timestamptz not null
);
alter table rate_limits enable row level security;
