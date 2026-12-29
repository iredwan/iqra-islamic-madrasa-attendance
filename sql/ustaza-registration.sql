-- ইক্বরা ইসলামিক মাদরাসা — উস্তাজা রেজিস্ট্রেশন ও প্রোফাইল
-- চালানোর ক্রম: base sql/supabase-schema.sql → sql/student-registrations.sql
--               → sql/admissions.sql → sql/result-sheets.sql → sql/user-notes.sql
--               → sql/notifications.sql → sql/marketing.sql → এই ফাইল।
-- পুনরায় চালানো নিরাপদ (idempotent)।
--
-- কী করে:
--   • ustaza_profiles টেবিল — প্রতিটি উস্তাজার বিস্তারিত তথ্য:
--       নাম (NID/BRC অনুযায়ী), শিক্ষাগত যোগ্যতা, ফোন, WhatsApp, Facebook আইডি লিংক,
--       bKash/Nagad/Rocket/ব্যাংক হিসাব (অপারেটর + নাম্বার/হিসাব + বিবরণ),
--       উপজেলা ও জেলা; সাথে ঐচ্ছিক user_id (memberships-এর auth user-এর সাথে লিংক)।
--   • মাইগ্রেশন: আগে থেকে থাকা প্রতিটি ustaza সদস্যের জন্য একটি প্রোফাইল রো তৈরি হয়
--     (full_name মেম্বারশিপ থেকে; বাকি তথ্য এডিট করে পূরণ করতে হবে)।
--     ভবিষ্যতে নতুন কেউ ustaza রোলে যোগ দিলে ট্রিগার স্বয়ংক্রিয়ভাবে প্রোফাইল খুলে দেয়।
--   • RPC:
--       - check_ustaza_email(): ধাপ ১-এ OTP পাঠানোর আগে দেখা হয় এই ইমেইলে আগেই
--         রেজিস্ট্রেশন বা Supabase Auth অ্যাকাউন্ট (auth.users) আছে কি না
--         (থাকলে OTP পাঠানো হয় না)
--       - register_ustaza(): পাবলিক “উস্তাজা রেজিস্ট্রেশন” ফর্ম (ধাপ ১-এ ইমেইল OTP
--         যাচাই করা সেশন লাগে; errmsg/payload-এ p_email ও p_turnstile_token)
--       - admin_save_ustaza(): অ্যাডমিন কর্তৃক প্রোফাইল তৈরি/সম্পাদনা এবং
--         উস্তাজাকে Admin হিসেবে designate করা (memberships.role = 'admin')
--       - admin_delete_ustaza(): শুধু admin (অ্যাকাউন্টহীন রেজিস্ট্রেশন মুছতে)
--   • RLS: admin সব দেখে/পরে; নিজের প্রোফাইল নিজে পড়তে পারে; সরাসরি লেখা নেই (RPC)।

-- ============================================================================
-- ভাগ ১: ustaza_profiles টেবিল
-- ============================================================================

create table if not exists public.ustaza_profiles (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid references auth.users(id) on delete set null,
  full_name       text not null check (char_length(btrim(full_name)) between 1 and 120),
  education       text,
  phone           text,
  whatsapp        text,
  facebook_link   text,
  payout_operator text check (payout_operator is null or payout_operator in ('bkash', 'nagad', 'rocket', 'upay', 'bank')),
  payout_number   text,
  payout_details  text,
  upazila         text,
  district        text,
  approved        boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists ustaza_profiles_created_idx
  on public.ustaza_profiles (created_at desc);

-- পুরোনো টেবিলে upay এখনো অনুমোদিত নয় — প্রোফাইলের "উপায়" সেভ করতে গেলে
-- CHECK constraint ব্যর্থ হয়ে পুরো প্রোফাইল সেভ আটকে যেত। নিয়মটি আপডেট করা হলো।
alter table public.ustaza_profiles
  drop constraint if exists ustaza_profiles_payout_operator_check;
alter table public.ustaza_profiles
  add constraint ustaza_profiles_payout_operator_check
  check (payout_operator is null or payout_operator in ('bkash', 'nagad', 'rocket', 'upay', 'bank'));

-- পুরনো টেবিলে approved কলাম যোগ (নতুন পাবলিক রেজিস্ট্রেশন pending হিসেবে থাকে; admin অনুমোদন করে)
alter table public.ustaza_profiles
  add column if not exists approved boolean not null default false;
create unique index if not exists ustaza_profiles_user_key
  on public.ustaza_profiles (user_id) where user_id is not null;

-- ইমেইল যাচাই (দ্বি-ধাপী ফর্মের ধাপ ১) — যাচাই করা ইমেইল প্রোফাইলে সংরক্ষিত হয়।
-- আগের রো-গুলোতে email খালি থাকে (NULL) — partial unique index তাই কোনো
-- পুরনো ডাটা আটকায় না।
alter table public.ustaza_profiles
  add column if not exists email text;
create unique index if not exists ustaza_profiles_email_key
  on public.ustaza_profiles (lower(email)) where email is not null;

-- updated_at স্বয়ংক্রিয় রাখা — base schema-র শেয়ার্ড public.set_updated_at()
drop trigger if exists ustaza_profiles_updated_at_trg on public.ustaza_profiles;
create trigger ustaza_profiles_updated_at_trg
  before update on public.ustaza_profiles
  for each row execute function public.set_updated_at();

alter table public.ustaza_profiles enable row level security;

drop policy if exists "ustaza profiles read" on public.ustaza_profiles;
create policy "ustaza profiles read" on public.ustaza_profiles
  for select to authenticated
  using (public.is_admin() or user_id = auth.uid());

revoke all on public.ustaza_profiles from anon;
revoke insert, update, delete on public.ustaza_profiles from authenticated;
grant select on public.ustaza_profiles to authenticated;


-- ============================================================================
-- ভাগ ২: মাইগ্রেশন — আগের সব উস্তাজার জন্য প্রোফাইল রো (একবারই যোগ হবে)
-- ============================================================================

insert into public.ustaza_profiles (user_id, full_name)
select m.user_id,
       coalesce(nullif(btrim(m.full_name), ''), 'উস্তাজা')
  from public.memberships m
 where m.role = 'ustaza'
   and not exists (
     select 1 from public.ustaza_profiles p
      where p.user_id = m.user_id
   );

-- ভবিষ্যতে নতুন ustaza সদস্য যোগ হলে (বা রোল ustaza হলে) প্রোফাইল স্টাব খুলে দেওয়া
create or replace function public.memberships_ustaza_profile_sync()
returns trigger language plpgsql security definer
set search_path = public, pg_catalog
as $$
begin
  if new.role = 'ustaza' then
    insert into public.ustaza_profiles (user_id, full_name)
    values (new.user_id, coalesce(nullif(btrim(new.full_name), ''), 'উস্তাজা'))
    on conflict (user_id) where user_id is not null do nothing;
  end if;
  return new;
end $$;

drop trigger if exists memberships_ustaza_profile_trg on public.memberships;
create trigger memberships_ustaza_profile_trg
  after insert or update of role on public.memberships
  for each row execute function public.memberships_ustaza_profile_sync();


-- ============================================================================
-- ভাগ ৩: হেল্পার — অভিন্ন ভ্যালিডেশন
--   _normalize_bd_mobile()-এর একক সংজ্ঞা sql/marketing.sql-এ আছে (এই ফাইল
--   তার পরে চলে) — এখানে আলাদা কপি রাখা হয় না।
-- ============================================================================

-- যেকোনো দেশের ফোন/WhatsApp নাম্বার নরমালাইজ (ফর্ম, ড্যাশবোর্ড ফর্ম ও
-- প্রোফাইল — সব 곳ে একই নিয়ম):
--   • বাংলাদেশী নাম্বার আগের মতোই 01XXXXXXXXX (পুরনো ডেটার সাথে মেলে)
--   • অন্য দেশের নাম্বার E.164 আকারে (+দেশের কোডসহ, ৭–১৫ ডিজিট)
--   • অবৈধ/খালি হলে null
create or replace function public._normalize_phone(p_raw text)
returns text language plpgsql immutable
set search_path = public, pg_catalog
as $$
declare
  v_raw     text := btrim(coalesce(p_raw, ''));
  v_bd      text;
  v_clean   text;
  v_digits  text;
  v_intl    boolean := false;
begin
  if v_raw = '' then return null; end if;

  -- বাংলাদেশী নাম্বার আগের নিয়মেই (01..., 880..., +880..., 00880...)
  v_bd := public._normalize_bd_mobile(v_raw);
  if v_bd is not null then return v_bd; end if;

  v_clean := regexp_replace(
    translate(v_raw, '০১২৩৪৫৬৭৮৯', '0123456789'),
    '[^0-9+]', '', 'g');
  v_digits := regexp_replace(v_clean, '[^0-9]', '', 'g');
  if left(v_clean, 1) = '+' then
    v_intl := true;
  elsif left(v_digits, 2) = '00' then
    v_intl := true;
    v_digits := substr(v_digits, 3);
  end if;

  if v_intl and v_digits ~ '^[1-9][0-9]{6,14}$' then
    return '+' || v_digits;
  end if;
  return null;
end $$;

revoke all on function public._normalize_phone(text) from public, anon, authenticated;

create or replace function public._ustaza_profile_validate(
  p_full_name text, p_education text, p_phone text, p_whatsapp text,
  p_facebook_link text, p_payout_operator text, p_payout_number text,
  p_payout_details text, p_upazila text, p_district text
)
returns jsonb language plpgsql immutable
set search_path = public, pg_catalog
as $$
declare
  v_name     text := btrim(coalesce(p_full_name, ''));
  v_edu      text := btrim(coalesce(p_education, ''));
  v_phone    text;
  v_wa       text;
  v_fb       text := btrim(coalesce(p_facebook_link, ''));
  v_op       text := lower(btrim(coalesce(p_payout_operator, '')));
  v_pay_raw  text;
  v_pay      text;
  v_details  text := btrim(coalesce(p_payout_details, ''));
  v_upazila  text := btrim(coalesce(p_upazila, ''));
  v_district text := btrim(coalesce(p_district, ''));
begin
  if char_length(v_name) < 2 or char_length(v_name) > 120 then
    raise exception 'NID/BRC অনুযায়ী পূর্ণ নাম লিখুন (২–১২০ অক্ষর)।';
  end if;
  if v_edu = '' or char_length(v_edu) > 200 then
    raise exception 'শিক্ষাগত যোগ্যতা লিখুন (সর্বোচ্চ ২০০ অক্ষর)।';
  end if;

  -- মোবাইল ও WhatsApp — যেকোনো দেশের নাম্বার (বাংলাদেশী 01XXXXXXXXX, অন্য দেশ E.164)
  v_phone := public._normalize_phone(p_phone);
  if v_phone is null then
    raise exception 'সঠিক মোবাইল নাম্বার দিন (যেমন: 01712345678 বা +971501234567)।';
  end if;
  v_wa := public._normalize_phone(p_whatsapp);
  if v_wa is null then
    raise exception 'সঠিক WhatsApp নাম্বার দিন (যেমন: 01712345678 বা +971501234567)।';
  end if;

  if v_fb = '' then
    raise exception 'Facebook আইডি লিংক দিন (প্রধান অ্যাকাউন্ট)।';
  end if;
  if char_length(v_fb) > 300
     or v_fb !~* '^(https?://)?(www\.|web\.|m\.|fb\.)?facebook\.com/(profile\.php\?id=[0-9]+|[A-Za-z0-9._-]+)(/.*|\?.*)?$' then
    raise exception 'সঠিক Facebook প্রোফাইল লিংক দিন (facebook.com/...)।';
  end if;

  if v_op not in ('bkash', 'nagad', 'rocket', 'upay', 'bank') then
    raise exception 'টাকা গ্রহণের মাধ্যম নির্বাচন করুন (বিকাশ/নগদ/রকেট/উপায়/ব্যাংক)।';
  end if;

  v_pay_raw := translate(coalesce(p_payout_number, ''), '০১২৩৪৫৬৭৮৯', '0123456789');
  if v_op = 'bank' then
    v_pay := btrim(regexp_replace(v_pay_raw, '[^0-9A-Za-z-]', '', 'g'));
    if v_pay = '' or char_length(v_pay) < 4 or char_length(v_pay) > 40 then
      raise exception 'সঠিক ব্যাংক হিসাব নাম্বার দিন (৪–৪০ অক্ষর/সংখ্যা)।';
    end if;
    if v_details = '' then
      raise exception 'ব্যাংকের নাম ও শাখা লিখুন।';
    end if;
  else
    v_pay := public._normalize_bd_mobile(p_payout_number);
    if v_pay is null then
      raise exception 'সঠিক বিকাশ/নগদ/রকেট/উপায় নাম্বার দিন (যেমন: 01712345678)।';
    end if;
  end if;
  if char_length(v_details) > 200 then
    raise exception 'অতিরিক্ত তথ্য অতিরিক্ত বড়।';
  end if;

  if v_upazila = '' or char_length(v_upazila) > 100 then
    raise exception 'উপজেলা নির্বাচন করুন।';
  end if;
  if v_district = '' or char_length(v_district) > 100 then
    raise exception 'জেলা নির্বাচন করুন।';
  end if;

  return jsonb_build_object(
    'full_name', v_name,
    'education', v_edu,
    'phone', v_phone,
    'whatsapp', v_wa,
    'facebook_link', v_fb,
    'payout_operator', v_op,
    'payout_number', v_pay,
    'payout_details', v_details,
    'upazila', v_upazila,
    'district', v_district
  );
end $$;

revoke all on function public._ustaza_profile_validate(text, text, text, text, text, text, text, text, text, text)
  from public, anon, authenticated;


-- ============================================================================
-- ভাগ ৪: RPC — register_ustaza() : পাবলিক উস্তাজা রেজিস্ট্রেশন ফর্ম (anon)
-- ============================================================================

-- পাবলিক রেজিস্ট্রেশন RPC (ustaza-register পেজ থেকে)
-- ইমেইল Supabase Auth-এর ইমেইল OTP দিয়ে যাচাই হয় (ধাপ ১); যাচাইয়ের পর প্রাপ্ত
-- authenticated সেশনের JWT-র email claim এই p_email-এর সাথে মিলতে হয় —
-- নইলে রেজিস্ট্রেশন গ্রহণ করা হয় না।
--
-- Turnstile টোকেন ও p_email যোগ হওয়ায় পুরনো সিগনেচারের ওভারলোড সরানো হচ্ছে
-- (একাধিক ওভারলোড থাকলে PostgREST RPC ডাকতে দ্বিধা করে)
-- p_invite_code যোগ হওয়ায় পুরনো ১২-আর্গুমেন্টের ওভারলোডও সরানো হচ্ছে
drop function if exists public.register_ustaza(text, text, text, text, text, text, text, text, text, text, text, text);
drop function if exists public.register_ustaza(text, text, text, text, text, text, text, text, text, text, text);
drop function if exists public.register_ustaza(text, text, text, text, text, text, text, text, text, text);

create or replace function public.register_ustaza(
  p_email text,
  p_full_name text,
  p_education text,
  p_phone text,
  p_whatsapp text,
  p_facebook_link text,
  p_payout_operator text,
  p_payout_number text,
  p_payout_details text default '',
  p_upazila text default '',
  p_district text default '',
  p_turnstile_token text default ''
)
returns jsonb language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_data    jsonb;
  v_id      uuid;
  v_email   text := lower(btrim(coalesce(p_email, '')));
  v_jwt_email text;
begin
  -- CAPTCHA টোকেন সার্ভারে যাচাই (sql/registration-security.sql)
  perform public._turnstile_verify(p_turnstile_token);

  v_data := public._ustaza_profile_validate(
    p_full_name, p_education, p_phone, p_whatsapp, p_facebook_link,
    p_payout_operator, p_payout_number, p_payout_details, p_upazila, p_district
  );

  if v_email = '' or char_length(v_email) > 200
     or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'সঠিক ইমেইল ঠিকানা লিখুন।';
  end if;

  -- Supabase Auth-এ ইমেইল যাচাই করা সেশন ছাড়া রেজিস্ট্রেশন নেওয়া হয় না
  if auth.uid() is null then
    raise exception 'ইমেইল যাচাই করা হয়নি — ইমেইলে পাঠানো কোড দিয়ে যাচাই করুন।';
  end if;
  begin
    v_jwt_email := lower(btrim(coalesce(auth.jwt() ->> 'email', '')));
  exception when others then
    v_jwt_email := '';
  end;
  if v_jwt_email = '' or v_jwt_email <> v_email then
    raise exception 'ইমেইল যাচাই মেলেনি — আবার কোড যাচাই করুন।';
  end if;

  -- এক ইমেইলে ১৫ মিনিটে সর্বোচ্চ ৩টি রেজিস্ট্রেশন চেষ্টা
  if public._throttle_limit('ustaza:' || v_email, 3, interval '15 minutes') then
    raise exception 'এই ইমেইল থেকে খুব বেশি রেজিস্ট্রেশন চেষ্টা হয়েছে — কিছুক্ষণ পরে আবার চেষ্টা করুন।';
  end if;

  if exists (
    select 1 from public.ustaza_profiles
     where lower(email) = v_email
  ) then
    raise exception 'এই ইমেইল দিয়ে আগেই উস্তাজা রেজিস্ট্রেশন করা হয়েছে।';
  end if;

  if exists (
    select 1 from public.ustaza_profiles
     where phone = v_data->>'phone'
  ) then
    raise exception 'এই মোবাইল নাম্বার দিয়ে আগেই উস্তাজা রেজিস্ট্রেশন করা হয়েছে।';
  end if;

  -- যাচাই করা auth user-সহ প্রোফাইল সংরক্ষণ (user_id = auth.uid()) —
  -- পরে OTP দিয়ে লগইন করলে এই রো-টাই নিজের প্রোফাইল হিসেবে দেখা যাবে
  -- এবং admin চাইলে /dashboard/ustaza/ থেকে অ্যাকাউন্টের সাথে মিলিয়ে নিতে পারবেন।
  begin
    insert into public.ustaza_profiles
      (user_id, email, full_name, education, phone, whatsapp, facebook_link, payout_operator, payout_number, payout_details, upazila, district)
    values
      (auth.uid(), v_email, v_data->>'full_name', v_data->>'education', v_data->>'phone', v_data->>'whatsapp', v_data->>'facebook_link', v_data->>'payout_operator', v_data->>'payout_number', nullif(v_data->>'payout_details', ''), v_data->>'upazila', v_data->>'district')
    returning id into v_id;
  exception when unique_violation then
    if exists (
      select 1 from public.ustaza_profiles
       where user_id = auth.uid()
    ) then
      raise exception 'এই ইমেইলে আগেই একটি অ্যাকাউন্ট আছে — লগইন করুন।';
    end if;
    raise exception 'এই ইমেইল দিয়ে আগেই উস্তাজা রেজিস্ট্রেশন করা হয়েছে।';
  end;

  return jsonb_build_object(
    'status', 'success',
    'id', v_id,
    'message', 'উস্তাজা রেজিস্ট্রেশন সফলভাবে জমা হয়েছে। অ্যাডমিন যাচাই করে যোগাযোগ করবেন।'
  );
end $$;

-- ইমেইল যাচাই (দ্বি-ধাপী ফর্মের ধাপ ১): ফরম্যাট সঠিক, আগে রেজিস্ট্রেশন হয়নি কি না
-- এবং এই ইমেইলে আগেই যাচাই করা কোনো অ্যাকাউন্ট (auth user + membership) আছে কি না।
--   • auth user আছে কিন্তু ইমেইল যাচাই হয়নি → OTP পাঠানো যায় (যাচাই শেষ করতে)
--   • ইমেইল যাচাই করা, কিন্তু কোনো membership নেই → ফর্ম পূরণ করে অ্যাকাউন্ট খুলতে দিই
--   • ইমেইল যাচাই করা + membership আছে → “অ্যাকাউন্ট আছে, লগইন করুন”
create or replace function public.check_ustaza_email(p_email text)
returns jsonb language plpgsql security definer stable
set search_path = public, pg_catalog
as $$
declare
  v_email    text := lower(btrim(coalesce(p_email, '')));
  v_uid      uuid;
  v_verified boolean := false;
begin
  if v_email = '' or char_length(v_email) > 200
     or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    return jsonb_build_object('ok', false, 'available', false, 'message', 'সঠিক ইমেইল ঠিকানা লিখুন।');
  end if;

  if exists (
    select 1 from public.ustaza_profiles
     where lower(email) = v_email
  ) then
    return jsonb_build_object('ok', false, 'available', false,
      'message', 'এই ইমেইল দিয়ে আগেই উস্তাজা রেজিস্ট্রেশন করা হয়েছে।');
  end if;

  -- আগের auth অ্যাকাউন্ট: যাচাই করা ইমেইল ও কোনো membership থাকলেই কেবল ব্লক
  -- (যাচাই না হওয়া অ্যাকাউন্টে OTP পাঠানো হয়, যাতে ভেরিফিকেশন সম্পন্ন হয়)
  select u.id, (u.email_confirmed_at is not null)
    into v_uid, v_verified
    from auth.users u
   where lower(u.email) = v_email
   limit 1;

  if v_uid is not null and coalesce(v_verified, false) and exists (
    select 1 from public.memberships m where m.user_id = v_uid
  ) then
    return jsonb_build_object('ok', false, 'available', false,
      'message', 'এই ইমেইলে আগেই একটি অ্যাকাউন্ট আছে — লগইন করুন।');
  end if;

  return jsonb_build_object('ok', true, 'available', true,
    'message', 'ইমেইল যাচাই সম্পন্ন হয়েছে।');
end $$;

grant execute on function public.check_ustaza_email(text) to anon, authenticated;


-- ============================================================================
-- ভাগ ৫: RPC — admin_save_ustaza() : প্রোফাইল তৈরি/সম্পাদনা ও Admin designation
--         (শুধু admin)। প্যারামিটার:
--           p_id          — বিদ্যমান প্রোফাইল (সম্পাদনা)
--           p_madrasa_id  — মাদ্রাসা
--           p_user_id     — নতুন প্রোফাইল কোনো সদস্যের সাথে লিংক করতে (ঐচ্ছিক)
--           p_make_admin  — true হলে লিংকড ustaza সদস্যকে Admin বানানো হয়
-- ============================================================================

create or replace function public.admin_save_ustaza(
  p_id uuid default null,
  p_user_id uuid default null,
  p_full_name text default '',
  p_education text default '',
  p_phone text default '',
  p_whatsapp text default '',
  p_facebook_link text default '',
  p_payout_operator text default '',
  p_payout_number text default '',
  p_payout_details text default '',
  p_upazila text default '',
  p_district text default '',
  p_make_admin boolean default false
)
returns jsonb language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_row      public.ustaza_profiles%rowtype;
  v_user_id  uuid;
  v_data     jsonb;
  v_id       uuid;
begin
  if auth.uid() is null then raise exception 'লগইন করা আবশ্যক'; end if;

  if p_id is not null then
    select * into v_row from public.ustaza_profiles where id = p_id;
    if v_row.id is null then raise exception 'উস্তাজার প্রোফাইল পাওয়া যায়নি'; end if;
    v_user_id := v_row.user_id;
  else
    v_user_id := p_user_id;
    if v_user_id is not null and not exists (
      select 1 from public.memberships
       where user_id = v_user_id and role in ('admin', 'ustaza')
    ) then
      raise exception 'এই সদস্য এই মাদ্রাসার Admin/উস্তাজা হিসেবে পাওয়া যায়নি';
    end if;
  end if;

  if not public.is_admin() then
    raise exception 'উস্তাজার তথ্য সম্পাদনার অধিকার শুধু admin-এর';
  end if;

  v_data := public._ustaza_profile_validate(
    p_full_name, p_education, p_phone, p_whatsapp, p_facebook_link,
    p_payout_operator, p_payout_number, p_payout_details, p_upazila, p_district
  );

  if exists (
    select 1 from public.ustaza_profiles
     where phone = v_data->>'phone'
       and (p_id is null or id <> p_id)
  ) then
    raise exception 'এই মোবাইল নাম্বার দিয়ে আগেই উস্তাজা রেজিস্ট্রেশন করা হয়েছে।';
  end if;

  if p_id is null then
    begin
      insert into public.ustaza_profiles
        (user_id, full_name, education, phone, whatsapp, facebook_link, payout_operator, payout_number, payout_details, upazila, district)
      values
        (v_user_id, v_data->>'full_name', v_data->>'education', v_data->>'phone', v_data->>'whatsapp', v_data->>'facebook_link', v_data->>'payout_operator', v_data->>'payout_number', nullif(v_data->>'payout_details', ''), v_data->>'upazila', v_data->>'district')
      returning id into v_id;
    exception when unique_violation then
      raise exception 'এই সদস্যের উস্তাজা প্রোফাইল আগেই আছে';
    end;
  else
    update public.ustaza_profiles
       set full_name = v_data->>'full_name',
           education = v_data->>'education',
           phone = v_data->>'phone',
           whatsapp = v_data->>'whatsapp',
           facebook_link = v_data->>'facebook_link',
           payout_operator = v_data->>'payout_operator',
           payout_number = v_data->>'payout_number',
           payout_details = nullif(v_data->>'payout_details', ''),
           upazila = v_data->>'upazila',
           district = v_data->>'district'
     where id = p_id;
    v_id := p_id;
  end if;

  -- লিংকড সদস্যের প্রদর্শন নামও প্রোফাইলের নামের সাথে সিঙ্ক রাখা
  if v_user_id is not null then
    update public.memberships
       set full_name = v_data->>'full_name'
     where user_id = v_user_id
       and role in ('admin', 'ustaza');
  end if;

  -- উস্তাজাকে Admin হিসেবে designate করা (শুধু ustaza → admin; অন্য রোল বদলায় না)
  if coalesce(p_make_admin, false) and v_user_id is not null then
    update public.memberships
       set role = 'admin'
     where user_id = v_user_id
       and role = 'ustaza';
  end if;

  return jsonb_build_object(
    'status', 'success',
    'id', v_id,
    'user_id', v_user_id,
    'made_admin', coalesce(p_make_admin, false) and v_user_id is not null
  );
end $$;


-- ============================================================================
-- ভাগ ৬: RPC — admin_delete_ustaza() : প্রোফাইল মুছে ফেলা (শুধু admin)
--         লিংকড সদস্যের হলে প্রোফাইলের সঙ্গে তাঁর 'ustaza' সদস্যপদও বাতিল
--         হয় — নাহলে RPC সরাসরি ডেকে প্রোফাইল মুছলে ড্যাশবোর্ড অ্যাক্সেস
--         খোলা থেকে যেত (admin/অন্য রোল অপরিবর্তিত থাকে)।
-- ============================================================================

create or replace function public.admin_delete_ustaza(p_id uuid)
returns jsonb language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_row public.ustaza_profiles%rowtype;
begin
  if auth.uid() is null then raise exception 'লগইন করা আবশ্যক'; end if;
  select * into v_row from public.ustaza_profiles where id = p_id;
  if v_row.id is null then raise exception 'উস্তাজার প্রোফাইল পাওয়া যায়নি'; end if;
  if not public.is_admin() then
    raise exception 'মুছে ফেলার অধিকার শুধু admin-এর';
  end if;
  delete from public.ustaza_profiles where id = p_id;
  if v_row.user_id is not null then
    delete from public.memberships
     where user_id = v_row.user_id
       and role = 'ustaza';
  end if;
  return jsonb_build_object('status', 'success');
end $$;


-- ============================================================================
-- ভাগ ৬ক: RPC — admin_set_ustaza_approved() : রেজিস্ট্রেশন অনুমোদন/প্রত্যাহার
--         (শুধু admin)
--   অনুমোদন (`p_approved = true`) → ustaza সদস্যপদ (memberships, role 'ustaza')
--     তৈরি হয় — ফলে আবেদনকারী লগইন করে সরাসরি ড্যাশবোর্ডে ঢুকতে পারেন।
--     user_id না থাকলে ইমেইল দিয়ে auth user খুঁজে প্রোফাইলে লিংক করা হয়।
--   অনুমোদন প্রত্যাহার (`false`) → ওই মাদ্রাসায় তাঁর ustaza সদস্যপদ বাতিল
--     (admin রোল থাকলে অপরিবর্তিত)।
-- ============================================================================

create or replace function public.admin_set_ustaza_approved(p_id uuid, p_approved boolean)
returns jsonb language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_row public.ustaza_profiles%rowtype;
  v_ok  boolean := coalesce(p_approved, false);
  v_uid uuid;
begin
  if auth.uid() is null then raise exception 'লগইন করা আবশ্যক'; end if;
  select * into v_row from public.ustaza_profiles where id = p_id;
  if v_row.id is null then raise exception 'উস্তাজার প্রোফাইল পাওয়া যায়নি'; end if;
  if not public.is_admin() then
    raise exception 'অনুমোদনের অধিকার শুধু admin-এর';
  end if;

  -- অ্যাকাউন্ট লিংক না থাকলে ইমেইল দিয়ে auth user খুঁজে নেওয়া
  v_uid := v_row.user_id;
  if v_uid is null and coalesce(v_row.email, '') <> '' then
    select u.id into v_uid
      from auth.users u
     where lower(u.email) = lower(v_row.email)
     limit 1;
  end if;

  update public.ustaza_profiles
     set approved = v_ok,
         user_id = coalesce(user_id, v_uid)
   where id = p_id;

  if v_uid is not null then
    if v_ok then
      insert into public.memberships (user_id, role, full_name)
      values (v_uid, 'ustaza', coalesce(nullif(btrim(coalesce(v_row.full_name, '')), ''), 'উস্তাজা'))
      on conflict (user_id) do nothing;
    else
      delete from public.memberships
       where user_id = v_uid
         and role = 'ustaza';
    end if;
  end if;

  return jsonb_build_object('status', 'success', 'id', p_id, 'approved', v_ok, 'user_id', v_uid);
end $$;


-- ============================================================================
-- ভাগ ৭: Grants
-- ============================================================================

grant execute on function public.register_ustaza(text, text, text, text, text, text, text, text, text, text, text, text)
  to anon, authenticated;
grant execute on function public.admin_save_ustaza(uuid, uuid, text, text, text, text, text, text, text, text, text, text, boolean)
  to authenticated;
grant execute on function public.admin_delete_ustaza(uuid) to authenticated;
grant execute on function public.admin_set_ustaza_approved(uuid, boolean) to authenticated;
