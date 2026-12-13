-- Starting configuration for the Hyderabad closed beta.
-- These are operating settings, not sample data. Review every value in Admin → Pricing / Settings
-- before inviting testers. Prices below are starting points chosen for the beta, not from the designs.

insert into states (code, name, gst_state_code) values ('TG', 'Telangana', '36'), ('AP', 'Andhra Pradesh', '37');

-- Brief defaults: surge 0.5x–2x, driver share ≥ 80 %, cancellation 10 % max ₹100, GST 5 %.
-- Beta: GST receipts switched off (gst_enabled=false) until the CA confirms treatment (Q-5); 3-minute free-cancel window.
insert into state_settings (state_code) values ('TG'), ('AP');
insert into outstation_settings (state_code) values ('TG'), ('AP');

insert into cities (state_code, name, slug, center, radius_km, is_live)
values ('TG', 'Hyderabad', 'hyderabad', 'SRID=4326;POINT(78.4867 17.3850)', 45, true);

-- Bike taxi stays off until admin enables it (fix 10). Pool types are off until pooling ships.
insert into city_vehicle_types (city_id, vehicle_type, enabled)
select id, v.t, v.e from cities, (values ('bike', false), ('auto', true), ('auto_pool', false), ('mini', true), ('sedan', true), ('cab_pool', false)) as v(t, e)
where slug = 'hyderabad';

-- Beta offer built in: 0 % platform fee (commission_bp = 0) and no surge (surge_cap_x100 = 100).
insert into rate_cards (city_id, vehicle_type, base_fare_paise, base_km_included, per_km_paise, per_min_paise, min_fare_paise, surge_cap_x100, commission_bp, pool_discount_bp, free_wait_min, wait_per_min_paise, seats)
select c.id, v.t, v.base, 0, v.km, v.min, v.minfare, 100, 0, v.pool, 3, v.wait, v.seats
from cities c, (values
  ('bike',      1500,  700,  50,  2500,    0, 100, 1),
  ('auto',      2500, 1300,  50,  3000,    0, 100, 3),
  ('auto_pool', 2500, 1300,  50,  3000, 3000, 100, 1),
  ('mini',      4000, 1500, 100,  8000,    0, 200, 4),
  ('sedan',     5000, 1800, 150, 10000,    0, 200, 4),
  ('cab_pool',  4000, 1500, 100,  8000, 3000, 200, 1)
) as v(t, base, km, min, minfare, pool, wait, seats)
where c.slug = 'hyderabad';

insert into feature_flags (key, enabled, description) values
  ('beta_invite_only', true, 'Only phone numbers on the beta invite list can sign in'),
  ('beta_show_otp', true, 'Closed beta: show the login code on screen instead of sending SMS (no SMS cost). Turn off once an SMS provider is connected'),
  ('outstation', true, 'Outstation ride-sharing'),
  ('private_car_sharing', false, 'White-plate cost sharing on outstation routes (legal review pending)'),
  ('prepaid_payments', false, 'Online payments (Razorpay). Off in beta: passengers pay the driver directly'),
  ('pooling', false, 'Auto Pool / Cab Pool matching'),
  ('scheduled_rides', false, 'Book a city ride for later');

insert into app_settings (key, value, description) values
  ('offer_timeout_s', '20', 'Seconds a driver has to accept a ride offer'),
  ('search_radii_km', '[3, 5, 8]', 'Driver search radius for each round (km)'),
  ('offers_per_round', '3', 'Drivers offered at the same time in each round'),
  ('max_search_s', '180', 'Give up searching after this many seconds'),
  ('location_stale_s', '45', 'Ignore drivers whose last location is older than this'),
  ('pin_max_attempts', '5', 'Wrong PIN attempts before the PIN locks'),
  ('share_link_max_hours', '12', 'Trip-share links expire after at most this many hours'),
  ('chat_close_hours', '24', 'Chat closes this many hours after a trip ends'),
  ('arrive_radius_m', '300', 'Driver must be this close to pickup to mark Arrived'),
  ('complete_radius_m', '800', 'Driver must be this close to drop to complete without a reason'),
  ('founding_partner_slots', '100', 'First N approved partners get the Founding Partner badge'),
  ('founding_rider_slots', '500', 'First N passengers get the Founding Rider badge'),
  ('support_phone', 'null', 'Support phone shown in the apps (null hides it)'),
  ('support_email', 'null', 'Support email shown in the apps (null hides it)'),
  ('valid_cancel_reasons', '["driver_not_moving", "driver_late", "driver_asked_to_cancel", "vehicle_mismatch", "safety_concern"]', 'Passenger cancel reasons that never charge a fee'),
  ('min_app_version', '"0.1.0"', 'Apps below this version must update');

-- Launch offers. They cost real money (the platform pays drivers the discount), so each starts with budget 0 = switched off.
-- Set a budget in Admin → Offers to switch one on; it stops automatically when the budget is used up.
insert into coupons (code, title, description, kind, value, max_discount_paise, min_fare_paise, scope, first_n_rides_only, usage_limit_per_user, budget_paise, audience) values
  ('WELCOME50', '50% off your first 2 rides', 'Up to ₹50 off on each of your first two city rides', 'percent', 5000, 5000, 0, 'city', 2, 2, 0, 'all'),
  ('BUDDY25', '₹25 off for you and your friend', 'Referral reward for you and the friend you invited: ₹25 off one city ride', 'flat', 2500, 2500, 5000, 'city', null, 1, 0, 'referral'),
  ('CHALOOUT', '₹75 off your first outstation seat', 'One-time offer on an outstation booking of ₹300 or more', 'flat', 7500, 7500, 30000, 'outstation', null, 1, 0, 'all');

insert into ledger_accounts (code, kind) values
  ('platform_subsidy_expense', 'expense'),
  ('platform_fee_revenue', 'revenue'),
  ('gst_output_payable', 'liability'),
  ('rounding', 'expense');
