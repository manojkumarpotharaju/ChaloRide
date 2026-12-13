-- ChaloRide schema v1 (closed beta). Apply with `pnpm db:migrate`.
-- Clients never talk to the database directly in the beta: every table has RLS enabled with
-- no policies for anon/authenticated, and only the API's service connection can read/write.

create extension if not exists postgis;
create extension if not exists pgcrypto;

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end $$;

-- ---------- helpers ----------
create or replace function touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

create or replace function forbid_change() returns trigger language plpgsql as $$
begin raise exception 'APPEND_ONLY: % rows cannot be changed or deleted', tg_table_name using errcode = 'P0010'; end $$;

-- ---------- geography & configuration ----------
create table states (
  code text primary key,
  name text not null,
  gst_state_code text not null
);

create table state_settings (
  state_code text primary key references states(code),
  surge_min_x100 int not null default 50 check (surge_min_x100 between 10 and 100),
  surge_max_x100 int not null default 200 check (surge_max_x100 between 100 and 500),
  min_driver_share_bp int not null default 8000 check (min_driver_share_bp between 0 and 10000),
  cancellation_fee_bp int not null default 1000 check (cancellation_fee_bp between 0 and 10000),
  cancellation_fee_cap_paise int not null default 10000 check (cancellation_fee_cap_paise >= 0),
  cancel_grace_sec int not null default 180 check (cancel_grace_sec >= 0),
  gst_enabled boolean not null default false,
  gst_rate_bp int not null default 500,
  welfare_fee_bp int not null default 200,
  updated_at timestamptz not null default now()
);

create table cities (
  id uuid primary key default gen_random_uuid(),
  state_code text not null references states(code),
  name text not null,
  slug text not null unique,
  center geography(point, 4326) not null,
  radius_km int not null default 40,
  is_live boolean not null default true
);

create table city_vehicle_types (
  city_id uuid not null references cities(id) on delete cascade,
  vehicle_type text not null check (vehicle_type in ('bike','auto','auto_pool','mini','sedan','cab_pool')),
  enabled boolean not null default false,
  primary key (city_id, vehicle_type)
);

create table rate_cards (
  id uuid primary key default gen_random_uuid(),
  city_id uuid not null references cities(id) on delete cascade,
  vehicle_type text not null check (vehicle_type in ('bike','auto','auto_pool','mini','sedan','cab_pool')),
  base_fare_paise int not null check (base_fare_paise >= 0),
  base_km_included numeric(5,2) not null default 0 check (base_km_included >= 0),
  per_km_paise int not null check (per_km_paise >= 0),
  per_min_paise int not null check (per_min_paise >= 0),
  min_fare_paise int not null check (min_fare_paise >= 0),
  surge_cap_x100 int not null default 100 check (surge_cap_x100 >= 100),
  commission_bp int not null default 0 check (commission_bp between 0 and 10000),
  pool_discount_bp int not null default 0 check (pool_discount_bp between 0 and 9000),
  free_wait_min int not null default 3,
  wait_per_min_paise int not null default 0,
  seats int not null default 1,
  effective_from timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index rate_cards_current on rate_cards (city_id, vehicle_type, effective_from desc);

create table outstation_settings (
  state_code text primary key references states(code),
  commercial_min_paise_per_km int not null default 150,
  commercial_max_paise_per_km int not null default 350,
  fuel_hatchback_paise_per_km int not null default 700,
  fuel_sedan_paise_per_km int not null default 800,
  fuel_suv_paise_per_km int not null default 1000,
  private_max_trips_per_day int not null default 1,
  min_sub_route_price_paise int not null default 5000,
  route_buffer_m int not null default 3000,
  request_hold_min int not null default 30
);

create table surge_zones (
  id uuid primary key default gen_random_uuid(),
  city_id uuid not null references cities(id) on delete cascade,
  name text not null,
  center geography(point, 4326) not null,
  radius_m int not null check (radius_m between 200 and 20000),
  multiplier_x100 int not null check (multiplier_x100 between 10 and 500),
  active boolean not null default true,
  valid_until timestamptz,
  created_at timestamptz not null default now()
);

create table feature_flags (
  key text primary key,
  enabled boolean not null,
  description text not null
);

create table app_settings (
  key text primary key,
  value jsonb not null,
  description text not null
);

-- ---------- people ----------
create table users (
  id uuid primary key default gen_random_uuid(),
  phone text not null unique check (phone ~ '^\+91[6-9][0-9]{9}$' or phone like 'deleted:%'),
  full_name text,
  email text,
  gender text check (gender in ('female','male','other')),
  language text not null default 'en' check (language in ('en','te','hi')),
  status text not null default 'active' check (status in ('active','blocked','deletion_pending','deleted')),
  referral_code text unique,
  referred_by uuid references users(id),
  founding_number int,
  rating_avg numeric(3,2) not null default 5.00,
  rating_count int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create trigger users_touch before update on users for each row execute function touch_updated_at();

create table user_roles (
  user_id uuid not null references users(id) on delete cascade,
  role text not null check (role in ('passenger','partner')),
  primary key (user_id, role)
);

create table beta_invites (
  phone text primary key check (phone ~ '^\+91[6-9][0-9]{9}$'),
  name text,
  note text,
  invited_by uuid,
  created_at timestamptz not null default now(),
  first_login_at timestamptz
);

create table invite_requests (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text not null,
  role_wanted text not null check (role_wanted in ('passenger','partner')),
  note text,
  status text not null default 'new' check (status in ('new','invited','dismissed')),
  created_at timestamptz not null default now()
);

create table otp_challenges (
  id uuid primary key default gen_random_uuid(),
  phone text not null,
  app text not null check (app in ('user','partner','web')),
  code_hash text not null,
  attempts int not null default 0,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);
create index otp_by_phone on otp_challenges (phone, created_at desc);

create table sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  app text not null,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  revoked_at timestamptz
);

create table admin_users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  full_name text not null,
  password_hash text not null,
  totp_secret_enc text not null,
  role text not null check (role in ('super_admin','ops_manager','kyc_reviewer','safety_officer','finance','support_agent')),
  status text not null default 'active' check (status in ('active','disabled')),
  created_at timestamptz not null default now(),
  last_login_at timestamptz
);

create table admin_sessions (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid not null references admin_users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz
);

create table trusted_contacts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  name text not null,
  phone text not null,
  relation text,
  mode text not null default 'sos_only' check (mode in ('auto_share','sos_only')),
  created_at timestamptz not null default now()
);

create table saved_places (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  label text not null,
  address text not null,
  location geography(point, 4326) not null,
  created_at timestamptz not null default now()
);

create table push_tokens (
  token text primary key,
  user_id uuid not null references users(id) on delete cascade,
  app text not null,
  platform text,
  updated_at timestamptz not null default now()
);

create table consents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  purpose text not null,
  notice_version text not null,
  granted_at timestamptz not null default now(),
  withdrawn_at timestamptz
);

create table deletion_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references users(id),
  phone text,
  source text not null check (source in ('app','web')),
  status text not null default 'pending' check (status in ('pending','completed','cancelled')),
  requested_at timestamptz not null default now(),
  scheduled_for timestamptz not null default now() + interval '30 days',
  processed_at timestamptz
);

create table notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  kind text not null,
  title text not null,
  body text not null,
  data jsonb not null default '{}',
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_by_user on notifications (user_id, created_at desc);

-- ---------- partners & KYC ----------
create table partners (
  user_id uuid primary key references users(id) on delete cascade,
  partner_type text check (partner_type in ('bike','auto','commercial_cab','private_car')),
  status text not null default 'draft' check (status in ('draft','submitted','approved','action_required','suspended','blocked')),
  city_id uuid references cities(id),
  kyc_gender text check (kyc_gender in ('female','male','other')),
  founding_number int,
  welfare_registration_id text,
  status_note text,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger partners_touch before update on partners for each row execute function touch_updated_at();

create table vehicles (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references partners(user_id) on delete cascade,
  registration_no text not null,
  plate_type text not null check (plate_type in ('yellow','white')),
  vehicle_class text not null check (vehicle_class in ('two_wheeler','three_wheeler','hatchback','sedan','suv')),
  make_model text not null,
  fuel text not null,
  year int not null check (year between 1990 and 2100),
  color text,
  seats int not null check (seats between 1 and 8),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index vehicles_active_plate on vehicles (registration_no) where is_active;

create table kyc_documents (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references partners(user_id) on delete cascade,
  vehicle_id uuid references vehicles(id) on delete set null,
  doc_type text not null check (doc_type in ('driving_licence','pan','vehicle_rc','insurance','permit','fitness','puc','police_verification','photo_front','photo_back','photo_interior','photo_side','profile_photo')),
  status text not null default 'pending' check (status in ('pending','verified','rejected','expired')),
  number_masked text,
  number_hash text,
  storage_key text,
  mime text,
  valid_until date,
  rejection_reason text,
  reviewed_by uuid references admin_users(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create index kyc_by_partner on kyc_documents (partner_id, doc_type, created_at desc);

create table driver_presence (
  driver_id uuid primary key references partners(user_id) on delete cascade,
  online boolean not null default false,
  vehicle_type text,
  city_id uuid references cities(id),
  location geography(point, 4326),
  heading int,
  speed_kmh int,
  busy_ride_id uuid,
  updated_at timestamptz not null default now()
);
create index driver_presence_geo on driver_presence using gist (location);

-- ---------- city rides ----------
create table rides (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  city_id uuid not null references cities(id),
  vehicle_type text not null check (vehicle_type in ('bike','auto','auto_pool','mini','sedan','cab_pool')),
  passenger_id uuid not null references users(id),
  driver_id uuid references partners(user_id),
  vehicle_id uuid references vehicles(id),
  state text not null check (state in ('REQUESTED','SEARCHING','PAYMENT_FAILED','NO_DRIVERS','DRIVER_ASSIGNED','DRIVER_ARRIVED','IN_PROGRESS','COMPLETED','CANCELLED_BY_PASSENGER','CANCELLED_BY_ADMIN')),
  pickup geography(point, 4326) not null,
  pickup_address text not null,
  drop_location geography(point, 4326) not null,
  drop_address text not null,
  route_polyline text,
  quoted_distance_m int not null,
  quoted_duration_s int not null,
  fare jsonb not null,
  total_paise int not null,
  payment_mode text not null check (payment_mode in ('direct','prepaid')),
  payment_status text not null default 'not_required' check (payment_status in ('not_required','pending','captured','failed','refunded')),
  coupon_code text,
  coupon_discount_paise int not null default 0,
  outstanding_fee_paise int not null default 0,
  search_round int not null default 0,
  search_started_at timestamptz,
  round_expires_at timestamptz,
  assigned_at timestamptz,
  arrived_at timestamptz,
  started_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz,
  cancelled_by text,
  cancel_reason text,
  cancel_fee_paise int not null default 0,
  cancel_fee_status text not null default 'none' check (cancel_fee_status in ('none','outstanding','settled','waived')),
  settled_fees_paise int not null default 0,
  excluded_driver_ids uuid[] not null default '{}',
  version int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index rides_passenger on rides (passenger_id, created_at desc);
create index rides_driver on rides (driver_id, created_at desc);
create index rides_searching on rides (round_expires_at) where state = 'SEARCHING';
create trigger rides_touch before update on rides for each row execute function touch_updated_at();

create table ride_quotes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  city_id uuid not null references cities(id),
  payload jsonb not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table ride_secrets (
  ride_id uuid primary key references rides(id) on delete cascade,
  pin text not null check (pin ~ '^[0-9]{4}$'),
  attempts int not null default 0
);

create table ride_events (
  id bigserial primary key,
  ride_id uuid not null references rides(id) on delete cascade,
  from_state text,
  to_state text not null,
  event text not null,
  actor_type text not null,
  actor_id uuid,
  payload jsonb not null default '{}',
  at timestamptz not null default now()
);
create trigger ride_events_append_only before update or delete on ride_events for each row execute function forbid_change();

create table ride_offers (
  id uuid primary key default gen_random_uuid(),
  ride_id uuid not null references rides(id) on delete cascade,
  driver_id uuid not null references partners(user_id),
  round int not null,
  distance_m int not null,
  sent_at timestamptz not null default now(),
  expires_at timestamptz not null,
  response text check (response in ('accepted','declined','expired','withdrawn')),
  responded_at timestamptz,
  unique (ride_id, driver_id)
);
create index offers_open_by_driver on ride_offers (driver_id, expires_at) where response is null;

create table ride_location_samples (
  id bigserial primary key,
  ride_id uuid not null references rides(id) on delete cascade,
  point geography(point, 4326) not null,
  speed_kmh int,
  recorded_at timestamptz not null default now()
);
create index ride_samples_by_ride on ride_location_samples (ride_id, recorded_at desc);

create table ratings (
  id uuid primary key default gen_random_uuid(),
  ride_id uuid references rides(id) on delete cascade,
  booking_id uuid,
  rater_id uuid not null references users(id),
  ratee_id uuid not null references users(id),
  rater_role text not null check (rater_role in ('passenger','driver')),
  stars int not null check (stars between 1 and 5),
  tags text[] not null default '{}',
  comment text,
  tip_paise int not null default 0,
  created_at timestamptz not null default now()
);
create unique index ratings_once_ride on ratings (ride_id, rater_id) where ride_id is not null;
create unique index ratings_once_booking on ratings (booking_id, rater_id) where booking_id is not null;

-- ---------- outstation ----------
create table trips (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  driver_id uuid not null references partners(user_id),
  vehicle_id uuid not null references vehicles(id),
  pricing_mode text not null check (pricing_mode in ('commercial','cost_share')),
  route_polyline text not null,
  route geography(linestring, 4326) not null,
  route_distance_m int not null,
  departure_at timestamptz not null,
  seats_total int not null check (seats_total between 1 and 7),
  full_price_paise int not null check (full_price_paise > 0),
  price_cap_paise int not null,
  instant_book boolean not null default false,
  women_only boolean not null default false,
  rules jsonb not null default '{}',
  state text not null default 'PUBLISHED' check (state in ('PUBLISHED','IN_PROGRESS','COMPLETED','CANCELLED_BY_DRIVER','CANCELLED_BY_ADMIN')),
  current_stop_seq int not null default 0,
  version int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (full_price_paise <= price_cap_paise)
);
create index trips_route_gist on trips using gist (route);
create index trips_departure on trips (departure_at) where state = 'PUBLISHED';
create trigger trips_touch before update on trips for each row execute function touch_updated_at();

create table trip_stops (
  trip_id uuid not null references trips(id) on delete cascade,
  seq int not null check (seq >= 0),
  name text not null,
  location geography(point, 4326) not null,
  cum_distance_m int not null,
  eta timestamptz not null,
  primary key (trip_id, seq)
);
create index trip_stops_gist on trip_stops using gist (location);

create table trip_segments (
  trip_id uuid not null references trips(id) on delete cascade,
  seq int not null check (seq >= 0),
  seats_total int not null,
  seats_booked int not null default 0,
  primary key (trip_id, seq),
  check (seats_booked between 0 and seats_total)
);

create table bookings (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  trip_id uuid not null references trips(id),
  passenger_id uuid not null references users(id),
  from_seq int not null,
  to_seq int not null,
  seats int not null check (seats between 1 and 7),
  price_paise int not null check (price_paise >= 0),
  coupon_code text,
  coupon_discount_paise int not null default 0,
  payment_mode text not null check (payment_mode in ('direct','prepaid')),
  state text not null default 'REQUESTED' check (state in ('REQUESTED','CONFIRMED','DECLINED','EXPIRED','BOARDED','DROPPED','CANCELLED_BY_PASSENGER','CANCELLED_BY_DRIVER','NO_SHOW')),
  idem_key text not null unique,
  expires_at timestamptz,
  boarded_at timestamptz,
  dropped_at timestamptz,
  cancel_reason text,
  version int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (from_seq < to_seq)
);
create index bookings_trip on bookings (trip_id);
create index bookings_passenger on bookings (passenger_id, created_at desc);
create trigger bookings_touch before update on bookings for each row execute function touch_updated_at();

create table booking_secrets (
  booking_id uuid primary key references bookings(id) on delete cascade,
  pin text not null check (pin ~ '^[0-9]{4}$'),
  attempts int not null default 0
);

-- ---------- state machine guards (pairs generated from packages/core; a test checks they match) ----------
create table ride_allowed_transitions (from_state text, to_state text, primary key (from_state, to_state));
create table trip_allowed_transitions (from_state text, to_state text, primary key (from_state, to_state));
create table booking_allowed_transitions (from_state text, to_state text, primary key (from_state, to_state));

insert into ride_allowed_transitions values
  ('DRIVER_ARRIVED','CANCELLED_BY_ADMIN'),('DRIVER_ARRIVED','CANCELLED_BY_PASSENGER'),('DRIVER_ARRIVED','IN_PROGRESS'),('DRIVER_ARRIVED','SEARCHING'),
  ('DRIVER_ASSIGNED','CANCELLED_BY_ADMIN'),('DRIVER_ASSIGNED','CANCELLED_BY_PASSENGER'),('DRIVER_ASSIGNED','DRIVER_ARRIVED'),('DRIVER_ASSIGNED','SEARCHING'),
  ('IN_PROGRESS','CANCELLED_BY_ADMIN'),('IN_PROGRESS','COMPLETED'),
  ('PAYMENT_FAILED','CANCELLED_BY_ADMIN'),('PAYMENT_FAILED','CANCELLED_BY_PASSENGER'),('PAYMENT_FAILED','REQUESTED'),
  ('REQUESTED','CANCELLED_BY_ADMIN'),('REQUESTED','CANCELLED_BY_PASSENGER'),('REQUESTED','PAYMENT_FAILED'),('REQUESTED','SEARCHING'),
  ('SEARCHING','CANCELLED_BY_ADMIN'),('SEARCHING','CANCELLED_BY_PASSENGER'),('SEARCHING','DRIVER_ASSIGNED'),('SEARCHING','NO_DRIVERS');
insert into trip_allowed_transitions values
  ('IN_PROGRESS','CANCELLED_BY_ADMIN'),('IN_PROGRESS','COMPLETED'),('PUBLISHED','CANCELLED_BY_ADMIN'),('PUBLISHED','CANCELLED_BY_DRIVER'),('PUBLISHED','IN_PROGRESS');
insert into booking_allowed_transitions values
  ('BOARDED','DROPPED'),('CONFIRMED','BOARDED'),('CONFIRMED','CANCELLED_BY_DRIVER'),('CONFIRMED','CANCELLED_BY_PASSENGER'),('CONFIRMED','NO_SHOW'),
  ('REQUESTED','CANCELLED_BY_PASSENGER'),('REQUESTED','CONFIRMED'),('REQUESTED','DECLINED'),('REQUESTED','EXPIRED');

create or replace function enforce_transition() returns trigger language plpgsql as $$
declare ok int;
begin
  if new.state is distinct from old.state then
    execute format('select 1 from %I where from_state = $1 and to_state = $2', tg_argv[0]) into ok using old.state, new.state;
    if ok is null then
      raise exception 'ILLEGAL_TRANSITION: % % -> %', tg_table_name, old.state, new.state using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;

create trigger rides_transition before update of state on rides for each row execute function enforce_transition('ride_allowed_transitions');
create trigger trips_transition before update of state on trips for each row execute function enforce_transition('trip_allowed_transitions');
create trigger bookings_transition before update of state on bookings for each row execute function enforce_transition('booking_allowed_transitions');

-- ---------- seat locking ----------
create or replace function book_seats(p_trip uuid, p_from int, p_to int, p_seats int) returns void
language plpgsql as $$
declare r record; n int := 0;
begin
  if p_from < 0 or p_from >= p_to or p_seats < 1 then
    raise exception 'INVALID_RANGE' using errcode = 'P0002';
  end if;
  for r in select seq, seats_total, seats_booked from trip_segments
           where trip_id = p_trip and seq >= p_from and seq < p_to order by seq for update loop
    n := n + 1;
    if r.seats_total - r.seats_booked < p_seats then
      raise exception 'SEATS_UNAVAILABLE' using errcode = 'P0003';
    end if;
  end loop;
  if n <> p_to - p_from then raise exception 'INVALID_RANGE' using errcode = 'P0002'; end if;
  update trip_segments set seats_booked = seats_booked + p_seats
   where trip_id = p_trip and seq >= p_from and seq < p_to;
end $$;

create or replace function release_seats(p_trip uuid, p_from int, p_to int, p_seats int) returns void
language plpgsql as $$
begin
  perform 1 from trip_segments where trip_id = p_trip and seq >= p_from and seq < p_to order by seq for update;
  update trip_segments set seats_booked = seats_booked - p_seats
   where trip_id = p_trip and seq >= p_from and seq < p_to;
end $$;

-- ---------- offers, coupons, referrals ----------
create table coupons (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9]{4,16}$'),
  title text not null,
  description text not null,
  kind text not null check (kind in ('flat','percent')),
  value int not null check (value > 0),
  max_discount_paise int not null default 0,
  min_fare_paise int not null default 0,
  scope text not null check (scope in ('city','outstation','any')),
  vehicle_types text[],
  first_n_rides_only int,
  valid_from timestamptz,
  valid_to timestamptz,
  usage_limit_total int,
  usage_limit_per_user int not null default 1,
  audience text not null default 'all' check (audience in ('all','referral')),
  budget_paise int not null default 0 check (budget_paise >= 0),
  spent_paise int not null default 0 check (spent_paise >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check (spent_paise <= budget_paise)
);

create table coupon_redemptions (
  id uuid primary key default gen_random_uuid(),
  coupon_id uuid not null references coupons(id),
  user_id uuid not null references users(id),
  ride_id uuid references rides(id),
  booking_id uuid references bookings(id),
  discount_paise int not null,
  status text not null default 'reserved' check (status in ('reserved','applied','released')),
  created_at timestamptz not null default now()
);
create index coupon_redemptions_user on coupon_redemptions (coupon_id, user_id);

create table referrals (
  referee_id uuid primary key references users(id) on delete cascade,
  referrer_id uuid not null references users(id) on delete cascade,
  created_at timestamptz not null default now(),
  first_ride_at timestamptz
);

-- ---------- ledger (double entry) ----------
create table ledger_accounts (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  kind text not null check (kind in ('asset','liability','revenue','expense')),
  owner_id uuid
);

create table ledger_journals (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  ref_type text not null,
  ref_id uuid not null,
  idem_key text not null unique,
  memo text,
  posted_at timestamptz not null default now()
);

create table ledger_entries (
  id bigserial primary key,
  journal_id uuid not null references ledger_journals(id),
  account_id uuid not null references ledger_accounts(id),
  debit_paise bigint not null default 0 check (debit_paise >= 0),
  credit_paise bigint not null default 0 check (credit_paise >= 0),
  check ((debit_paise = 0) <> (credit_paise = 0))
);
create index ledger_entries_account on ledger_entries (account_id);

create or replace function check_journal_balanced() returns trigger language plpgsql as $$
declare d bigint; c bigint;
begin
  select coalesce(sum(debit_paise), 0), coalesce(sum(credit_paise), 0) into d, c
    from ledger_entries where journal_id = new.journal_id;
  if d <> c then raise exception 'UNBALANCED_JOURNAL % (debits %, credits %)', new.journal_id, d, c using errcode = 'P0011'; end if;
  return null;
end $$;
create constraint trigger ledger_balanced after insert on ledger_entries deferrable initially deferred
  for each row execute function check_journal_balanced();
create trigger ledger_entries_append_only before update or delete on ledger_entries for each row execute function forbid_change();
create trigger ledger_journals_append_only before update or delete on ledger_journals for each row execute function forbid_change();

-- ---------- safety, chat, support ----------
create table sos_events (
  id uuid primary key default gen_random_uuid(),
  ride_id uuid references rides(id),
  booking_id uuid references bookings(id),
  raised_by uuid not null references users(id),
  raised_role text not null check (raised_role in ('passenger','driver')),
  location geography(point, 4326),
  status text not null default 'open' check (status in ('open','acknowledged','resolved','false_alarm')),
  acknowledged_by uuid references admin_users(id),
  acknowledged_at timestamptz,
  resolved_by uuid references admin_users(id),
  resolved_at timestamptz,
  resolution_note text,
  created_at timestamptz not null default now()
);

create table sos_actions (
  id bigserial primary key,
  sos_id uuid not null references sos_events(id),
  action text not null check (action in ('raised','call_112_tapped','admin_called_112','admin_called_user','contacts_shared','acknowledged','resolved','false_alarm','note','location')),
  actor_type text not null check (actor_type in ('user','admin','system')),
  actor_id uuid,
  note text,
  at timestamptz not null default now()
);
create trigger sos_actions_append_only before update or delete on sos_actions for each row execute function forbid_change();

create table share_links (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  ride_id uuid references rides(id) on delete cascade,
  booking_id uuid references bookings(id) on delete cascade,
  created_by uuid not null references users(id),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  check ((ride_id is null) <> (booking_id is null))
);

create table safety_alerts (
  id uuid primary key default gen_random_uuid(),
  ride_id uuid references rides(id) on delete cascade,
  kind text not null check (kind in ('route_deviation','long_stop','pin_locked')),
  details jsonb not null default '{}',
  status text not null default 'open' check (status in ('open','closed')),
  created_at timestamptz not null default now()
);

create table chat_messages (
  id uuid primary key default gen_random_uuid(),
  ride_id uuid references rides(id) on delete cascade,
  booking_id uuid references bookings(id) on delete cascade,
  sender_id uuid not null references users(id),
  body text not null check (length(body) between 1 and 500),
  created_at timestamptz not null default now(),
  check ((ride_id is null) <> (booking_id is null))
);
create index chat_by_ride on chat_messages (ride_id, created_at);
create index chat_by_booking on chat_messages (booking_id, created_at);

create table support_tickets (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  user_id uuid not null references users(id),
  app text not null check (app in ('user','partner','web')),
  category text not null check (category in ('lost_item','fare_dispute','safety','payment','feedback','account','other')),
  priority text not null default 'medium' check (priority in ('low','medium','high')),
  status text not null default 'open' check (status in ('open','in_progress','resolved')),
  subject text not null,
  rating int check (rating between 1 and 5),
  ride_id uuid references rides(id),
  booking_id uuid references bookings(id),
  assignee_id uuid references admin_users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger tickets_touch before update on support_tickets for each row execute function touch_updated_at();

create table ticket_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references support_tickets(id) on delete cascade,
  author_type text not null check (author_type in ('user','admin')),
  author_id uuid not null,
  body text not null,
  internal boolean not null default false,
  created_at timestamptz not null default now()
);

create table audit_log (
  id bigserial primary key,
  actor_type text not null check (actor_type in ('admin','user','system')),
  actor_id uuid,
  action text not null,
  entity text not null,
  entity_id text,
  before jsonb,
  after jsonb,
  at timestamptz not null default now()
);
create trigger audit_append_only before update or delete on audit_log for each row execute function forbid_change();

-- ---------- RLS: enabled on every table, no client policies (API-only access in beta) ----------
do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' and tablename <> 'spatial_ref_sys' loop
    execute format('alter table public.%I enable row level security', t.tablename);
    execute format('revoke all on public.%I from anon, authenticated', t.tablename);
  end loop;
end $$;
