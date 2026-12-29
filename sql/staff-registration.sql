-- ইক্বরা ইসলামিক মাদরাসা — স্টাফ রেজিস্ট্রেশন (Staff Registration)
-- চালানোর ক্রম: ... → sql/ustaza-registration.sql → sql/profile.sql
--               → sql/single-institution.sql → এই ফাইল।
-- পুনরায় চালানো নিরাপদ (additive, idempotent)।
--
-- নোট: এটি উস্তাজা রেজিস্ট্রেশন থেকে সম্পূর্ণ আলাদা — নিজস্ব
-- `staff_profiles` টেবিল, নিজস্ব membership role ('staff'), নিজস্ব
-- পাবলিক ফর্ম (`/staff-register/`) ও অ্যাডমিন পেজ (`/dashboard/staff/`)।
-- উস্তাজা রেজিস্ট্রেশন (`ustaza_profiles` / role `ustaza` /
-- `/ustaza-register/` / `/dashboard/ustaza/`) অপরিবর্তিত থাকে।
--
-- কী করে:
--   • memberships role constraint-এ 'staff' যোগ করে এবং `is_staff()`-কে
--     admin/ustaza/staff সবাইকে অনুমোদন করায় (পুরনো আচরণ অটুট)।
--   • staff_profiles টেবিল — শুধু প্রয়োজনীয় স্টাফ তথ্য: পূর্ণ নাম,
--     পদবি/ভূমিকা, শিক্ষাগত যোগ্যতা, মোবাইল, WhatsApp, জেলা, উপজেলা,
--     যাচাই করা email ও অনুমোদন স্ট্যাটাস (Facebook/পেমেন্ট তথ্য নেই)।
--   • RPC:
--       - check_staff_email(p_email) — ধাপ ১-এ OTP পাঠানোর আগে যাচাই
--       - register_staff(...) — যাচাই করা সেশনের Bearer টোকেনসহ পাবলিক আবেদন
--       - admin_save_staff(...) — অ্যাডমিন কর্তৃক স্টাফ প্রোফাইল তৈরি/সম্পাদনা
--         ও Admin designation
--       - admin_set_staff_approved(p_id, p_approved) — অনুমোদন/প্রত্যাহার
--         (role 'staff' membership তৈরি/মুছে)
--       - admin_delete_staff(p_id) — প্রোফাইল মুছে ফেলা (শুধু admin)
--   • RLS: admin সব দেখে; আবেদনকারী নিজের প্রোফাইল পড়তে পারে (approval-wait
--     স্ক্রিনের জন্য); সরাসরি লেখা নেই — শুধু RPC।

-- ============================================================================
-- ভাগ ১: membership role — 'staff' যোগ ও is_staff আপডেট
-- ============================================================================

alter table public.memberships drop constraint if exists memberships_role_check;
alter table public.memberships
  add constraint memberships_role_check
  check (role in ('admin', 'ustaza', 'marketing-leader', 'marketing-member', 'staff'));
alter table public.memberships alter column role set default 'ustaza';

create or replace function public.is_staff()
returns boolean language sql security definer stable
set search_path = public, pg_catalog
as $$
  select exists(
    select 1 from public.memberships
    where user_id = auth.uid()
      and role in ('admin', 'ustaza', 'staff')
  );
$$;

grant execute on function public.is_staff() to authenticated;

-- ============================================================================
-- ভাগ ২: staff_profiles টেবিল (উস্তাজা প্রোফাইল থেকে আলাদা)
-- ============================================================================

create table if not exists public.staff_profiles (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid references auth.users(id) on delete set null,
  email       text,
  full_name   text not null check (char_length(btrim(full_name)) between 1 and 120),
  designation text not null check (char_length(btrim(designation)) between 1 and 100),
  education   text,
  phone       text,
  whatsapp    text,
  upazila     text,
  district    text,
  approved    boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists staff_profiles_created_idx
  on public.staff_profiles (created_at desc);
create index if not exists staff_profiles_user_idx
  on public.staff_profiles (user_id) where user_id is not null;

create unique index if not exists staff_profiles_user_key
  on public.staff_profiles (user_id) where user_id is not null;
create unique index if not exists staff_profiles_email_key
  on public.staff_profiles (lower(email)) where email is not null;

drop trigger if exists staff_profiles_updated_at_trg on public.staff_profiles;
create trigger staff_profiles_updated_at_trg
  before update on public.staff_profiles
  for each row execute function public.set_updated_at();

alter table public.staff_profiles enable row level security;

drop policy if exists "staff profiles read" on public.staff_profiles;
create policy "staff profiles read" on public.staff_profiles
  for select to authenticated
  using (public.is_admin() or user_id = auth.uid());

revoke all on public.staff_profiles from anon;
revoke insert, update, delete on public.staff_profiles from authenticated;
grant select on public.staff_profiles to authenticated;

-- ============================================================================
-- ভাগ ৩: অভিন্ন ভ্যালিডেশন (স্টাফ)
-- ============================================================================

create or replace function public._staff_profile_validate(
  p_full_name text,
  p_designation text,
  p_education text,
  p_phone text,
  p_whatsapp text,
  p_upazila text,
  p_district text
)
returns jsonb language plpgsql immutable
set search_path = public, pg_catalog
as $$
declare
  v_name     text := btrim(regexp_replace(coalesce(p_full_name, ''), '\s+', ' ', 'g'));
  v_desig    text := btrim(coalesce(p_designation, ''));
  v_edu      text := btrim(coalesce(p_education, ''));
  v_phone    text;
  v_wa       text;
  v_upazila  text := btrim(coalesce(p_upazila, ''));
  v_district text := btrim(coalesce(p_district, ''));
begin
  if char_length(v_name) < 2 or char_length(v_name) > 120 then
    raise exception 'পূর্ণ নাম লিখুন (২–১২০ অক্ষর)।';
  end if;
  if v_desig = '' or char_length(v_desig) > 100 then
    raise exception 'পদবি / ভূমিকা লিখুন (সর্বোচ্চ ১০০ অক্ষর)।';
  end if;
  if v_edu = '' or char_length(v_edu) > 200 then
    raise exception 'শিক্ষাগত যোগ্যতা লিখুন (সর্বোচ্চ ২০০ অক্ষর)।';
  end if;

  v_phone := public._normalize_phone(p_phone);
  if v_phone is null then
    raise exception 'সঠিক মোবাইল নাম্বার দিন (যেমন: 01712345678 বা +971501234567)।';
  end if;
  v_wa := public._normalize_phone(p_whatsapp);
  if v_wa is null then
    raise exception 'সঠিক WhatsApp নাম্বার দিন (যেমন: 01712345678 বা +971501234567)।';
  end if;

  if v_upazila = '' or char_length(v_upazila) > 100 then
    raise exception 'উপজেলা নির্বাচন করুন।';
  end if;
  if v_district = '' or char_length(v_district) > 100 then
    raise exception 'জেলা নির্বাচন করুন।';
  end if;

  return jsonb_build_object(
    'full_name', v_name,
    'designation', v_desig,
    'education', v_edu,
    'phone', v_phone,
    'whatsapp', v_wa,
    'upazila', v_upazila,
    'district', v_district
  );
end $$;

revoke all on function public._staff_profile_validate(text, text, text, text, text, text, text)
  from public, anon, authenticated;

-- ============================================================================
-- ভাগ ৪: পাবলিক RPC — check_staff_email() ও register_staff()
-- ============================================================================

create or replace function public.check_staff_email(p_email text)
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
    select 1 from public.staff_profiles
     where lower(email) = v_email
  ) then
    return jsonb_build_object('ok', false, 'available', false,
      'message', 'এই ইমেইল দিয়ে আগেই স্টাফ রেজিস্ট্রেশন করা হয়েছে।');
  end if;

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

grant execute on function public.check_staff_email(text) to anon, authenticated;

create or replace function public.register_staff(
  p_email text,
  p_full_name text,
  p_designation text,
  p_education text,
  p_phone text,
  p_whatsapp text,
  p_upazila text default '',
  p_district text default '',
  p_turnstile_token text default ''
)
returns jsonb language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_data      jsonb;
  v_id        uuid;
  v_email     text := lower(btrim(coalesce(p_email, '')));
  v_jwt_email text;
begin
  -- CAPTCHA টোকেন সার্ভারে যাচাই (sql/registration-security.sql)
  perform public._turnstile_verify(p_turnstile_token);

  v_data := public._staff_profile_validate(
    p_full_name, p_designation, p_education, p_phone, p_whatsapp,
    p_upazila, p_district
  );

  if v_email = '' or char_length(v_email) > 200
     or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'সঠিক ইমেইল ঠিকানা লিখুন।';
  end if;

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
  if public._throttle_limit('staff:' || v_email, 3, interval '15 minutes') then
    raise exception 'এই ইমেইল থেকে খুব বেশি রেজিস্ট্রেশন চেষ্টা হয়েছে — কিছুক্ষণ পরে আবার চেষ্টা করুন।';
  end if;

  if exists (
    select 1 from public.staff_profiles
     where lower(email) = v_email
  ) then
    raise exception 'এই ইমেইল দিয়ে আগেই স্টাফ রেজিস্ট্রেশন করা হয়েছে।';
  end if;

  if exists (
    select 1 from public.staff_profiles
     where phone = v_data->>'phone'
  ) then
    raise exception 'এই মোবাইল নাম্বার দিয়ে আগেই স্টাফ রেজিস্ট্রেশন করা হয়েছে।';
  end if;

  begin
    insert into public.staff_profiles
      (user_id, email, full_name, designation, education, phone, whatsapp, upazila, district)
    values
      (auth.uid(), v_email, v_data->>'full_name', v_data->>'designation', v_data->>'education', v_data->>'phone', v_data->>'whatsapp', v_data->>'upazila', v_data->>'district')
    returning id into v_id;
  exception when unique_violation then
    if exists (
      select 1 from public.staff_profiles
       where user_id = auth.uid()
    ) then
      raise exception 'এই ইমেইলে আগেই একটি অ্যাকাউন্ট আছে — লগইন করুন।';
    end if;
    raise exception 'এই ইমেইল দিয়ে আগেই স্টাফ রেজিস্ট্রেশন করা হয়েছে।';
  end;

  return jsonb_build_object(
    'status', 'success',
    'id', v_id,
    'message', 'স্টাফ রেজিস্ট্রেশন সফলভাবে জমা হয়েছে। অ্যাডমিন যাচাই করে যোগাযোগ করবেন।'
  );
end $$;

grant execute on function public.register_staff(text, text, text, text, text, text, text, text, text)
  to anon, authenticated;

-- ============================================================================
-- ভাগ ৫: অ্যাডমিন RPC — admin_save_staff / admin_set_staff_approved / admin_delete_staff
-- ============================================================================

create or replace function public.admin_save_staff(
  p_id uuid default null,
  p_user_id uuid default null,
  p_full_name text default '',
  p_designation text default '',
  p_education text default '',
  p_phone text default '',
  p_whatsapp text default '',
  p_upazila text default '',
  p_district text default '',
  p_make_admin boolean default false
)
returns jsonb language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_row      public.staff_profiles%rowtype;
  v_user_id  uuid;
  v_data     jsonb;
  v_id       uuid;
begin
  if auth.uid() is null then raise exception 'লগইন করা আবশ্যক'; end if;

  if p_id is not null then
    select * into v_row from public.staff_profiles where id = p_id;
    if v_row.id is null then raise exception 'স্টাফের প্রোফাইল পাওয়া যায়নি'; end if;
    v_user_id := coalesce(p_user_id, v_row.user_id);
  else
    v_user_id := p_user_id;
    if v_user_id is not null and not exists (
      select 1 from public.memberships
       where user_id = v_user_id
         and role in ('admin', 'ustaza', 'staff')
    ) then
      raise exception 'এই সদস্য এই প্রতিষ্ঠানের Admin/উস্তাজা/স্টাফ হিসেবে পাওয়া যায়নি';
    end if;
  end if;

  if not public.is_admin() then
    raise exception 'স্টাফের তথ্য সম্পাদনার অধিকার শুধু admin-এর';
  end if;

  v_data := public._staff_profile_validate(
    p_full_name, p_designation, p_education, p_phone, p_whatsapp,
    p_upazila, p_district
  );

  if exists (
    select 1 from public.staff_profiles
     where phone = v_data->>'phone'
       and (p_id is null or id <> p_id)
  ) then
    raise exception 'এই মোবাইল নাম্বার দিয়ে আগেই স্টাফ রেজিস্ট্রেশন করা হয়েছে।';
  end if;

  if p_id is null then
    begin
      insert into public.staff_profiles
        (user_id, full_name, designation, education, phone, whatsapp, upazila, district)
      values
        (v_user_id, v_data->>'full_name', v_data->>'designation', v_data->>'education', v_data->>'phone', v_data->>'whatsapp', v_data->>'upazila', v_data->>'district')
      returning id into v_id;
    exception when unique_violation then
      raise exception 'এই সদস্যের স্টাফ প্রোফাইল আগেই আছে';
    end;
  else
    update public.staff_profiles
       set full_name = v_data->>'full_name',
           designation = v_data->>'designation',
           education = v_data->>'education',
           phone = v_data->>'phone',
           whatsapp = v_data->>'whatsapp',
           upazila = v_data->>'upazila',
           district = v_data->>'district',
           user_id = coalesce(user_id, v_user_id)
     where id = p_id;
    v_id := p_id;
  end if;

  if v_user_id is not null then
    update public.memberships
       set full_name = v_data->>'full_name'
     where user_id = v_user_id
       and role in ('admin', 'ustaza', 'staff');
  end if;

  if coalesce(p_make_admin, false) and v_user_id is not null then
    update public.memberships
       set role = 'admin'
     where user_id = v_user_id
       and role in ('ustaza', 'staff');
  end if;

  return jsonb_build_object(
    'status', 'success',
    'id', v_id,
    'user_id', v_user_id,
    'made_admin', coalesce(p_make_admin, false) and v_user_id is not null
  );
end $$;

grant execute on function public.admin_save_staff(uuid, uuid, text, text, text, text, text, text, text, boolean)
  to authenticated;

create or replace function public.admin_set_staff_approved(p_id uuid, p_approved boolean)
returns jsonb language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_row public.staff_profiles%rowtype;
  v_ok  boolean := coalesce(p_approved, false);
  v_uid uuid;
begin
  if auth.uid() is null then raise exception 'লগইন করা আবশ্যক'; end if;
  select * into v_row from public.staff_profiles where id = p_id;
  if v_row.id is null then raise exception 'স্টাফের প্রোফাইল পাওয়া যায়নি'; end if;
  if not public.is_admin() then
    raise exception 'অনুমোদনের অধিকার শুধু admin-এর';
  end if;

  v_uid := v_row.user_id;
  if v_uid is null and coalesce(v_row.email, '') <> '' then
    select u.id into v_uid
      from auth.users u
     where lower(u.email) = lower(v_row.email)
     limit 1;
  end if;

  update public.staff_profiles
     set approved = v_ok,
         user_id = coalesce(user_id, v_uid)
   where id = p_id;

  if v_uid is not null then
    if v_ok then
      insert into public.memberships (user_id, role, full_name)
      values (v_uid, 'staff', coalesce(nullif(btrim(coalesce(v_row.full_name, '')), ''), 'স্টাফ'))
      on conflict (user_id) do nothing;
    else
      delete from public.memberships
       where user_id = v_uid
         and role = 'staff';
    end if;
  end if;

  return jsonb_build_object('status', 'success', 'id', p_id, 'approved', v_ok, 'user_id', v_uid);
end $$;

grant execute on function public.admin_set_staff_approved(uuid, boolean) to authenticated;

create or replace function public.admin_delete_staff(p_id uuid)
returns jsonb language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_row public.staff_profiles%rowtype;
begin
  if auth.uid() is null then raise exception 'লগইন করা আবশ্যক'; end if;
  select * into v_row from public.staff_profiles where id = p_id;
  if v_row.id is null then raise exception 'স্টাফের প্রোফাইল পাওয়া যায়নি'; end if;
  if not public.is_admin() then
    raise exception 'মুছে ফেলার অধিকার শুধু admin-এর';
  end if;
  delete from public.staff_profiles where id = p_id;
  -- প্রোফাইলের সঙ্গে 'staff' সদস্যপদও বাতিল — নাহলে RPC সরাসরি ডেকে
  -- প্রোফাইল মুছলে ড্যাশবোর্ড অ্যাক্সেস খোলা থেকে যেত।
  if v_row.user_id is not null then
    delete from public.memberships
     where user_id = v_row.user_id
       and role = 'staff';
  end if;
  return jsonb_build_object('status', 'success');
end $$;

grant execute on function public.admin_delete_staff(uuid) to authenticated;
