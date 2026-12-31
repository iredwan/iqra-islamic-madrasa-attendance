-- ইক্বরা ইসলামিক মাদরাসা — মার্কেটিং সিস্টেম (মেম্বার / লিডার, কমিশন ও উইথড্র)
-- চালানোর ক্রম: base sql/supabase-schema.sql → sql/student-registrations.sql
--               → sql/admissions.sql → sql/result-sheets.sql → sql/user-notes.sql
--               → sql/notifications.sql → এই ফাইল (সবার শেষে)।
-- পুনরায় চালানো নিরাপদ (idempotent)।
--
-- কী করে:
--   • নতুন রোল 'marketing-member' (মার্কেটিং মেম্বার); আগের 'marketing-leader' লিডার।
--   • marketing_profiles: প্রতিটি মার্কেটিং মেম্বারের referral_code (ডেডিকেটেড
--     মার্কেটিং URL: ?ref=<code>#registration), commission_percent ও লিডারের অধীনে থাকলে
--     leader_id। একজন লিডারের অধীনে একাধিক মেম্বার থাকতে পারে; মেম্বারের
--     শতাংশ লিডারের শতাংশের বেশি হতে পারে না।
--   • কমিশন হিসাব (marketing_ledger): শুধু payment_status = 'received' হওয়া
--     ভর্তির admission amount-এর উপর —
--       - referral_code কার মেম্বার/লিডারের হলে তার commission_percent%;
--       - মেম্বারের রেফারেলে লিডার পান (লিডারের শতাংশ − মেম্বারের শতাংশ)।
--   • marketing_withdrawals: প্রদত্ত উত্তোলন (withdrawn) রেকর্ড — শুধু admin যোগ/মুছতে পারে; admin চাইলে সরাসরি এন্ট্রিও করতে পারে।
--   • marketing_withdrawal_requests: সদস্য নিজে উত্তোলনের অনুরোধ জমা দেয়
--     (request_marketing_withdrawal — বর্তমান/উত্তোলনযোগ্য ব্যালেন্সের বেশি
--     অনুরোধ backend-এ প্রত্যাখ্যাত হয়); admin প্রথমে গ্রহণ করেন, টাকা পাঠানোর
--     পর payment details দিয়ে সম্পন্ন করেন; সম্পন্ন তথ্য edit বা নিরাপদে cancel
--     করা যায়।
--   • মার্কেটিং ড্যাশবোর্ড শুধু নিজের ডাটা দেয় (admin সহ সবার জন্য);
--     Total Earnings = payment_status='received' ভর্তির কমিশন, আর
--     Pending Amount = ভর্তি হয়েছে কিন্তু পেমেন্ট এখনো received নয়।
--   • RLS: marketing-leader/marketing-member রোলের ব্যবহারকারী student_registrations
--     ও students-এ শুধু নিজের (ও লিডারের ক্ষেত্রে তার মেম্বারদের) রেফারেলের
--     ডাটা দেখতে পায় — অন্যের ডাটা নয়।
--   • lookup_marketing_referrer(): পাবলিক ফর্মের রেফারেল যাচাইয়ের জন্য
--     (রেফারেল কোড Supabase marketing_profiles-এ খোঁজা হয়)।

-- ============================================================================
-- ভাগ ১: নতুন রোল 'marketing-member' + হেল্পার ফাংশন
-- ============================================================================

alter table public.memberships drop constraint if exists memberships_role_check;
alter table public.memberships
  add constraint memberships_role_check
  check (role in ('admin', 'ustaza', 'marketing-leader', 'marketing-member', 'staff'));

-- বর্তমান ব্যবহারকারী কি এই মাদ্রাসার মার্কেটিং রোল (leader/member)?
create or replace function public.is_marketing_role()
returns boolean language sql security definer stable
set search_path = public, pg_catalog
as $$
  select exists (
    select 1 from public.memberships m
     where m.user_id = auth.uid()
       and m.role in ('marketing-leader', 'marketing-member')
  );
$$;

grant execute on function public.is_marketing_role() to authenticated;


-- ============================================================================
-- ভাগ ২: টেবিল — marketing_profiles ও marketing_withdrawals
-- ============================================================================

create table if not exists public.marketing_profiles (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null references auth.users(id) on delete cascade,
  role_kind          text not null check (role_kind in ('leader', 'member')),
  referral_code      text not null,
  commission_percent numeric(5,2) not null default 0
                     check (commission_percent >= 0 and commission_percent <= 100),
  leader_id          uuid references auth.users(id) on delete set null,
  created_by         uuid references auth.users(id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint marketing_profiles_user_key unique (user_id),
  constraint marketing_profiles_ref_code_key unique (referral_code),
  constraint marketing_profiles_code_format check (referral_code ~ '^[a-z0-9][a-z0-9._-]{2,39}$')
);

create unique index if not exists marketing_profiles_user_key
  on public.marketing_profiles (user_id);
create unique index if not exists marketing_profiles_ref_code_key
  on public.marketing_profiles (referral_code);
alter table public.marketing_profiles drop constraint if exists marketing_profiles_member_leader_check;
alter table public.marketing_profiles add constraint marketing_profiles_member_leader_check
  check ((role_kind = 'leader' and leader_id is null) or role_kind = 'member');

create index if not exists marketing_profiles_leader_idx
  on public.marketing_profiles (leader_id) where leader_id is not null;

-- updated_at স্বয়ংক্রিয় রাখা — base schema-র শেয়ার্ড public.set_updated_at()
drop trigger if exists marketing_profiles_updated_at_trg on public.marketing_profiles;
create trigger marketing_profiles_updated_at_trg
  before update on public.marketing_profiles
  for each row execute function public.set_updated_at();

create table if not exists public.marketing_withdrawals (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users(id) on delete cascade,
  amount       numeric(12,2) not null check (amount > 0),
  note         text,
  withdrawn_at timestamptz not null default now(),
  created_by   uuid references auth.users(id) on delete set null,
  created_at   timestamptz not null default now()
);

alter table public.marketing_withdrawals
  add column if not exists cancelled_at timestamptz,
  add column if not exists cancelled_by uuid references auth.users(id) on delete set null;

create index if not exists marketing_withdrawals_user_idx
  on public.marketing_withdrawals (user_id, withdrawn_at desc);

-- RLS: প্রোফাইল admin/নিজে/নিজের মেম্বার দেখতে পারে; লেখা শুধু RPC-র মাধ্যমে।
alter table public.marketing_profiles enable row level security;

drop policy if exists "marketing profiles read" on public.marketing_profiles;
create policy "marketing profiles read" on public.marketing_profiles
  for select to authenticated
  using (
    public.is_admin()
    or user_id = auth.uid()
    or leader_id = auth.uid()
  );

revoke all on public.marketing_profiles from anon;
revoke insert, update, delete on public.marketing_profiles from authenticated;
grant select on public.marketing_profiles to authenticated;

-- withdrawals: admin সব দেখে; ব্যবহারকারী নিজের; লিডার তার মেম্বারদের withdrew দেখে
alter table public.marketing_withdrawals enable row level security;

drop policy if exists "marketing withdrawals read" on public.marketing_withdrawals;
create policy "marketing withdrawals read" on public.marketing_withdrawals
  for select to authenticated
  using (
    public.is_admin()
    or user_id = auth.uid()
    or exists (
      select 1 from public.marketing_profiles mp
       where mp.user_id = marketing_withdrawals.user_id
         and mp.leader_id = auth.uid()
    )
  );

revoke all on public.marketing_withdrawals from anon;
revoke insert, update, delete on public.marketing_withdrawals from authenticated;
grant select on public.marketing_withdrawals to authenticated;

-- উত্তোলনের অনুরোধ (মার্কেটিং সদস্য নিজে জমা দেয়; admin গ্রহণ/সম্পন্ন/প্রত্যাখ্যান করে)।
-- সম্পন্ন অনুরোধ marketing_withdrawals-এ (প্রদত্ত উত্তোলন) হিসেবে যোগ হয়।
create table if not exists public.marketing_withdrawal_requests (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users(id) on delete cascade,
  amount       numeric(12,2) not null check (amount > 0),
  note         text,
  status       text not null default 'pending'
               check (status in ('pending', 'approved', 'rejected')),
  admin_note   text,
  processed_by uuid references auth.users(id) on delete set null,
  processed_at timestamptz,
  created_at   timestamptz not null default now()
);

alter table public.marketing_withdrawal_requests
  add column if not exists sender_number text,
  add column if not exists transaction_id text,
  add column if not exists accepted_by uuid references auth.users(id) on delete set null,
  add column if not exists accepted_at timestamptz,
  add column if not exists cancelled_by uuid references auth.users(id) on delete set null,
  add column if not exists cancelled_at timestamptz,
  add column if not exists payout_updated_by uuid references auth.users(id) on delete set null,
  add column if not exists payout_updated_at timestamptz,
  add column if not exists withdrawal_source text,
  add column if not exists withdrawal_id uuid,
  add column if not exists expense_spend_id uuid,
  add column if not exists linked_ustaza_request_id uuid;

alter table public.marketing_withdrawal_requests
  drop constraint if exists marketing_withdrawal_requests_status_check;
alter table public.marketing_withdrawal_requests
  add constraint marketing_withdrawal_requests_status_check
  check (status in ('pending', 'processing', 'approved', 'rejected', 'cancelled'));

with matches as (
  select q.id as request_id, w.id as withdrawal_id,
         count(*) over (partition by q.id) as request_matches,
         count(*) over (partition by w.id) as withdrawal_matches
    from public.marketing_withdrawal_requests q
    join public.marketing_withdrawals w
      on w.user_id = q.user_id
     and w.amount = q.amount
     and w.withdrawn_at = q.processed_at
     and w.created_by = q.processed_by
   where q.status = 'approved'
     and q.withdrawal_id is null
     and q.processed_at is not null
     and q.processed_by is not null
)
update public.marketing_withdrawal_requests q
   set withdrawal_source = 'marketing',
       withdrawal_id = m.withdrawal_id
  from matches m
 where q.id = m.request_id
   and m.request_matches = 1
   and m.withdrawal_matches = 1;

create index if not exists marketing_withdrawal_requests_user_idx
  on public.marketing_withdrawal_requests (user_id, created_at desc);
create index if not exists marketing_withdrawal_requests_status_idx
  on public.marketing_withdrawal_requests (status, created_at desc);

alter table public.marketing_withdrawal_requests enable row level security;

drop policy if exists "marketing withdrawal requests read" on public.marketing_withdrawal_requests;
create policy "marketing withdrawal requests read" on public.marketing_withdrawal_requests
  for select to authenticated
  using (
    public.is_admin()
    or user_id = auth.uid()
    or exists (
      select 1 from public.marketing_profiles mp
       where mp.user_id = marketing_withdrawal_requests.user_id
         and mp.leader_id = auth.uid()
    )
  );

revoke all on public.marketing_withdrawal_requests from anon;
revoke insert, update, delete on public.marketing_withdrawal_requests from authenticated;
grant select on public.marketing_withdrawal_requests to authenticated;


-- ============================================================================
-- ভাগ ২ক: হেল্পার ফাংশন (টেবিল তৈরি হওয়ার পরে — এগুলো টেবিল রেফারেন্স করে)
-- ============================================================================

-- এই রেফারেল কোড কি আমার নিজের (অথবা লিডার হলে আমার অধীনে থাকা মেম্বারের)?
-- মার্কেটিং মেম্বার শুধু নিজের রেফারেল কোডের রেজিস্ট্রেশন দেখে; লিডারই শুধু
-- নিজের টিম মেম্বারদের কোডের রেজিস্ট্রেশন দেখে।
create or replace function public.marketing_can_view_referral(p_referral text)
returns boolean language sql security definer stable
set search_path = public, pg_catalog
as $$
  select exists (
    select 1 from public.marketing_profiles mp
     where lower(btrim(mp.referral_code)) = lower(btrim(coalesce(p_referral, '')))
       and (
         mp.user_id = auth.uid()
         or (
           mp.leader_id = auth.uid()
           and exists (
             select 1 from public.memberships m
              where m.user_id = auth.uid()
                and m.role = 'marketing-leader'
           )
         )
       )
  );
$$;

-- স্টুডেন্ট কি আমার রেফারেল থেকে আসা রেজিস্ট্রেশনের সাথে যুক্ত?
create or replace function public.marketing_can_view_student(p_registration_id uuid)
returns boolean language sql security definer stable
set search_path = public, pg_catalog
as $$
  select exists (
    select 1 from public.student_registrations r
     where r.id = p_registration_id
       and public.marketing_can_view_referral(r.referral_id)
  );
$$;

-- স্টুডেন্ট কি আমার রেফারেল থেকে আসা ভর্তি রেকর্ডের সাথে যুক্ত? (ভর্তি সম্পন্ন হলে
-- রেজিস্ট্রেশন মুছে যায়; তখন student_admissions.referral_id ভিত্তিতে যাচাই হয়)
create or replace function public.marketing_can_view_admission(p_admission_row_id uuid)
returns boolean language sql security definer stable
set search_path = public, pg_catalog
as $$
  select exists (
    select 1 from public.student_admissions a
     where a.id = p_admission_row_id
       and public.marketing_can_view_referral(a.referral_id)
  );
$$;

-- পাবলিক রেফারেল লুকআপ (anon চালাতে পারে) — মার্কেটিং কোডের নাম দেখাতে
create or replace function public.lookup_marketing_referrer(p_code text)
returns jsonb language sql security definer stable
set search_path = public, pg_catalog
as $$
  select jsonb_build_object(
    'found', (mp.user_id is not null),
    'name', coalesce((
      select nullif(btrim(m.full_name), '')
        from public.memberships m
       where m.user_id = mp.user_id
       limit 1
    ), 'মার্কেটিং টিম'),
    'role_kind', mp.role_kind
  )
  from (select 1) one
  left join lateral (
    select * from public.marketing_profiles
     where referral_code = lower(btrim(coalesce(p_code, '')))
     limit 1
  ) mp on true;
$$;

-- নিজের রেজিস্ট্রেশন দেখার পরিধি — সম্পূর্ণ backend-নির্ধারিত (ফ্রন্টএন্ড
-- কোনো ভূমিকা নিজে ঠিক করে না):
--   • admin / ustaza / staff → 'all'  : সব রেজিস্ট্রেশন
--   • marketing-leader       → 'team' : নিজের কোড + নিজের টিমের মেম্বারদের কোড
--   • marketing-member       → 'own'  : শুধু নিজের কোড
--   • অন্য কেউ / সদস্য নেই  → 'none' : কিছুই নয়
-- সারিগুলো আসলে RLS পলিসিই ছাঁকা দেয়; এই ফাংশন শুধু পরিধি ও কোডের তালিকা দেয়,
-- যাতে UI সার্ভারের দেওয়া তালিকা অনুযায়ী দেখায়।
create or replace function public.my_registration_scope()
returns jsonb language plpgsql security definer stable
set search_path = public, pg_catalog
as $$
declare
  v_uid    uuid := auth.uid();
  v_role   text;
  v_leader boolean;
  v_codes  text[];
begin
  if v_uid is null then
    return jsonb_build_object('scope', 'none', 'role', null, 'codes', '[]'::jsonb);
  end if;

  select m.role into v_role
    from public.memberships m
   where m.user_id = v_uid
   order by case m.role when 'admin' then 0 else 1 end
   limit 1;

  if v_role is null then
    return jsonb_build_object('scope', 'none', 'role', null, 'codes', '[]'::jsonb);
  end if;

  if v_role in ('admin', 'ustaza', 'staff') then
    return jsonb_build_object('scope', 'all', 'role', v_role, 'codes', '[]'::jsonb);
  end if;

  if v_role in ('marketing-leader', 'marketing-member') then
    v_leader := (v_role = 'marketing-leader');
    select coalesce(array_agg(distinct lower(btrim(mp.referral_code))), '{}'::text[])
      into v_codes
      from public.marketing_profiles mp
     where mp.referral_code is not null
       and (mp.user_id = v_uid or (v_leader and mp.leader_id = v_uid));
    return jsonb_build_object(
      'scope', case when v_leader then 'team' else 'own' end,
      'role',  v_role,
      'codes', to_jsonb(coalesce(v_codes, '{}'::text[]))
    );
  end if;

  return jsonb_build_object('scope', 'none', 'role', v_role, 'codes', '[]'::jsonb);
end $$;

revoke all on function public.my_registration_scope() from public, anon;
grant execute on function public.my_registration_scope() to authenticated;

grant execute on function public.marketing_can_view_referral(text) to authenticated;
grant execute on function public.marketing_can_view_student(uuid) to authenticated;
grant execute on function public.marketing_can_view_admission(uuid) to authenticated;
grant execute on function public.lookup_marketing_referrer(text) to anon, authenticated;


-- ============================================================================
-- ভাগ ৩: RLS আপডেট — মার্কেটিং রোল শুধু নিজের/টিমের রেফারেলের ডাটা দেখবে
-- ============================================================================

drop policy if exists "student registrations read" on public.student_registrations;
create policy "student registrations read" on public.student_registrations
  for select to authenticated
  using (
    public.is_staff()
    or (
      public.is_member()
      and (
        not public.is_marketing_role()
        or public.marketing_can_view_referral(referral_id)
      )
    )
  );

drop policy if exists "students read" on public.students;
create policy "students read" on public.students
  for select to authenticated
  using (
    public.is_staff()
    or (
      public.is_member()
      and (
        not public.is_marketing_role()
        or public.marketing_can_view_admission(admission_row_id)
        or public.marketing_can_view_student(registration_id)
      )
    )
  );


-- ============================================================================
-- ভাগ ৪: কমিশন লেজার (marketing_ledger) — শুধু received ভর্তির উপর হিসাব
--         প্রতিটি সারি = একজন আয়ের (earner) একটি কমিশন:
--           • kind = 'direct' : নিজের রেফারেলের ভর্তি → নিজের শতাংশ
--           • kind = 'team'   : নিজের মেম্বারের রেফারেলের ভর্তি → লিডারের
--                               অবশিষ্ট শতাংশ (লিডার% − মেম্বার%)
-- ============================================================================

-- রিটার্ন টাইপে batch_id যোগ — পুরনো ফাংশন আগে সরানো হয় (ডাটা অপরিবর্তিত)
drop function if exists public.my_marketing_dashboard();
drop function if exists public.marketing_ledger();
drop function if exists public.marketing_pending_ledger();

create or replace function public.marketing_ledger()
returns table (
  earner_id       uuid,
  kind            text,
  admission_row_id uuid,
  admission_id    text,
  registration_id uuid,
  reg_id          text,
  student_name    text,
  batch_id        uuid,
  batch_name      text,
  admission_amount numeric,
  percent         numeric,
  commission      numeric,
  member_user_id  uuid,
  member_name     text,
  earned_at       timestamptz
)
language sql security definer stable
set search_path = public, pg_catalog
as $$
  with base as (
    select a.id as admission_row_id, a.admission_id,  a.amount,
           a.created_at as earned_at,
           a.registration_id, coalesce(a.reg_id, r.reg_id) as reg_id,
           coalesce(a.full_name, r.full_name) as student_name,
           a.batch_id, b.name as batch_name,
           mp.user_id as profile_user_id, mp.role_kind, mp.commission_percent,
           mp.leader_id, lp.commission_percent as leader_percent
      from public.student_admissions a
      left join public.student_registrations r on r.id = a.registration_id
      join public.batches b on b.id = a.batch_id
      join public.marketing_profiles mp
        on lower(btrim(mp.referral_code)) = lower(btrim(coalesce(a.referral_id, r.referral_id, '')))
      left join public.marketing_profiles lp
        on lp.user_id = mp.leader_id
       and lp.role_kind = 'leader'
     where a.payment_status = 'received'
  ),
  direct as (
    select profile_user_id as earner_id, 'direct'::text as kind,
           admission_row_id, admission_id, registration_id, reg_id,
           student_name, batch_id, batch_name, amount as admission_amount,
           commission_percent as percent,
           round(amount * commission_percent / 100.0, 2) as commission,
           null::uuid as member_user_id, null::text as member_name, earned_at
      from base
     where commission_percent > 0
  ),
  team as (
    select leader_id as earner_id, 'team'::text as kind,
           admission_row_id, admission_id, registration_id, reg_id,
           student_name, batch_id, batch_name, amount as admission_amount,
           (coalesce(leader_percent, 0) - commission_percent) as percent,
           round(amount * (coalesce(leader_percent, 0) - commission_percent) / 100.0, 2) as commission,
           profile_user_id as member_user_id,
           coalesce((
             select nullif(btrim(mm.full_name), '')
               from public.memberships mm
              where mm.user_id = base.profile_user_id
              limit 1
           ), 'মার্কেটিং মেম্বার') as member_name,
           earned_at
      from base
     where role_kind = 'member'
       and leader_id is not null
       and coalesce(leader_percent, 0) > commission_percent
  )
  select * from direct
  union all
  select * from team;
$$;

revoke all on function public.marketing_ledger() from public, anon, authenticated;

-- পেন্ডিং কমিশন লেজার — ভর্তি হয়েছে কিন্তু payment_status এখনো 'received' নয়।
-- হিসাবের নিয়ম marketing_ledger()-এর হুবহু অনুরূপ (direct + leader team share)।
create or replace function public.marketing_pending_ledger()
returns table (
  earner_id        uuid,
  kind             text,
  admission_row_id uuid,
  admission_id     text,
  registration_id  uuid,
  reg_id           text,
  student_name     text,
  batch_id         uuid,
  batch_name       text,
  admission_amount numeric,
  percent          numeric,
  commission       numeric,
  member_user_id   uuid,
  member_name      text,
  earned_at        timestamptz
)
language sql security definer stable
set search_path = public, pg_catalog
as $$
  with base as (
    select a.id as admission_row_id, a.admission_id,  a.amount,
           a.updated_at as earned_at,
           a.registration_id, coalesce(a.reg_id, r.reg_id) as reg_id,
           coalesce(a.full_name, r.full_name) as student_name,
           a.batch_id, b.name as batch_name,
           mp.user_id as profile_user_id, mp.role_kind, mp.commission_percent,
           mp.leader_id, lp.commission_percent as leader_percent
      from public.student_admissions a
      left join public.student_registrations r on r.id = a.registration_id
      join public.batches b on b.id = a.batch_id
      join public.marketing_profiles mp
        on lower(btrim(mp.referral_code)) = lower(btrim(coalesce(a.referral_id, r.referral_id, '')))
      left join public.marketing_profiles lp
        on lp.user_id = mp.leader_id
       and lp.role_kind = 'leader'
     where coalesce(a.payment_status, 'pending') <> 'received'
  ),
  direct as (
    select profile_user_id as earner_id, 'direct'::text as kind,
           admission_row_id, admission_id, registration_id, reg_id,
           student_name, batch_id, batch_name, amount as admission_amount,
           commission_percent as percent,
           round(amount * commission_percent / 100.0, 2) as commission,
           null::uuid as member_user_id, null::text as member_name, earned_at
      from base
     where commission_percent > 0
  ),
  team as (
    select leader_id as earner_id, 'team'::text as kind,
           admission_row_id, admission_id, registration_id, reg_id,
           student_name, batch_id, batch_name, amount as admission_amount,
           (coalesce(leader_percent, 0) - commission_percent) as percent,
           round(amount * (coalesce(leader_percent, 0) - commission_percent) / 100.0, 2) as commission,
           profile_user_id as member_user_id,
           coalesce((
             select nullif(btrim(mm.full_name), '')
               from public.memberships mm
              where mm.user_id = base.profile_user_id
              limit 1
           ), 'মার্কেটিং মেম্বার') as member_name,
           earned_at
      from base
     where role_kind = 'member'
       and leader_id is not null
       and coalesce(leader_percent, 0) > commission_percent
  )
  select * from direct
  union all
  select * from team;
$$;

revoke all on function public.marketing_pending_ledger() from public, anon, authenticated;


-- ============================================================================
-- ভাগ ৫: RPC — my_marketing_dashboard() : নিজের (ও লিডারের টিমের) ড্যাশবোর্ড
-- ============================================================================

-- যেকোনো সদস্যের নিজের মার্কেটিং প্রোফাইল নিশ্চিত করা (নতুন হলে member ভূমিকা, ০% কমিশন ও অটো রেফারেল কোড)
create or replace function public.ensure_my_marketing_profile()
returns jsonb language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid   uuid := auth.uid();
  v_role  text;
  v_row   public.marketing_profiles%rowtype;
  v_code  text;
  v_try   int := 0;
begin
  if v_uid is null then raise exception 'লগইন করা আবশ্যক'; end if;
  select m.role into v_role
    from public.memberships m
   where m.user_id = v_uid;
  if v_role is null then raise exception 'এই মাদ্রাসায় আপনার সদস্যপদ পাওয়া যায়নি'; end if;

  select * into v_row from public.marketing_profiles
   where user_id = v_uid;
  if v_row.id is not null then
    return jsonb_build_object('status', 'exists', 'profile', to_jsonb(v_row));
  end if;

  -- সব সদস্য (Admin, উস্তাজা ও মার্কেটিং ভূমিকা) মার্কেটিং করতে পারবেন —
  -- প্রোফাইল না থাকলে নিজের জন্য একটি প্রোফাইল তৈরি হয়ে যায়।
  loop
    v_try := v_try + 1;
    v_code := 'iim' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6);
    exit when not exists (
      select 1 from public.marketing_profiles where referral_code = v_code
    );
    if v_try > 25 then raise exception 'রেফারেল কোড তৈরি করা যায়নি — আবার চেষ্টা করুন'; end if;
  end loop;

  insert into public.marketing_profiles
    (user_id, role_kind, referral_code, commission_percent, leader_id, created_by)
  values
    (v_uid, 'member', v_code, 0, null, v_uid)
  returning * into v_row;

  return jsonb_build_object('status', 'created', 'profile', to_jsonb(v_row));
end $$;

revoke all on function public.ensure_my_marketing_profile() from public, anon;
grant execute on function public.ensure_my_marketing_profile() to authenticated;

create or replace function public.my_marketing_dashboard()
returns jsonb language plpgsql security definer stable
set search_path = public, pg_catalog
as $$
declare
  v_uid        uuid := auth.uid();
  v_profile    public.marketing_profiles%rowtype;
  v_earn       numeric := 0;
  v_pending    numeric := 0;
  v_withdrawn  numeric := 0;
  v_pending_wd numeric := 0;
  v_code       text;
begin
  if v_uid is null then
    raise exception 'লগইন করা আবশ্যক';
  end if;

  select * into v_profile
    from public.marketing_profiles
   where user_id = v_uid;
  if v_profile.id is null then
    return jsonb_build_object('has_profile', false);
  end if;

  -- সদস্যপদ এখনো আছে কিনা আবার যাচাই — অনুমোদন প্রত্যাহারের পর প্রোফাইল
  -- রয়ে গেলেও রেফারেলের ফোন/হিসাব ইত্যাদি ডাটা ফেরত দেওয়া যাবে না।
  if not exists (
    select 1 from public.memberships m
     where m.user_id = v_uid
  ) then
    raise exception 'এই মাদ্রাসায় আপনার সদস্যপদ নেই — admin-এর সাথে যোগাযোগ করুন।';
  end if;

  v_code := lower(btrim(coalesce(v_profile.referral_code, '')));

  select coalesce(sum(commission), 0) into v_earn
    from public.marketing_ledger()
   where earner_id = v_uid;

  select coalesce(sum(commission), 0) into v_pending
    from public.marketing_pending_ledger()
   where earner_id = v_uid;

  select coalesce(sum(amount), 0) into v_withdrawn
    from public.marketing_withdrawals
   where user_id = v_uid and cancelled_at is null;

  select coalesce(sum(amount), 0) into v_pending_wd
    from public.marketing_withdrawal_requests
   where user_id = v_uid and status in ('pending', 'processing');

  return jsonb_build_object(
    'has_profile', true,
    'profile', jsonb_build_object(
      'user_id', v_profile.user_id,
      'role_kind', v_profile.role_kind,
      'referral_code', v_profile.referral_code,
      'commission_percent', v_profile.commission_percent,
      'leader_id', v_profile.leader_id,
      'leader_name', coalesce((
        select nullif(btrim(m.full_name), '')
          from public.memberships m
         where m.user_id = v_profile.leader_id
         limit 1
      ), '')
    ),
    'totals', jsonb_build_object(
      'earnings', round(coalesce(v_earn, 0), 2),
      'pending', round(coalesce(v_pending, 0), 2),
      'withdrawn', round(coalesce(v_withdrawn, 0), 2),
      'pending_withdrawals', round(coalesce(v_pending_wd, 0), 2),
      'balance', round(coalesce(v_earn, 0) - coalesce(v_withdrawn, 0), 2),
      'available', round(coalesce(v_earn, 0) - coalesce(v_withdrawn, 0) - coalesce(v_pending_wd, 0), 2),
      'registered', case when v_code = '' then 0 else (
        (select count(*)::int
           from public.student_registrations r
          where lower(btrim(coalesce(r.referral_id, ''))) = v_code)
        + (select count(*)::int
             from public.student_admissions a
            where a.registration_id is null
              and lower(btrim(coalesce(a.referral_id, ''))) = v_code)
      ) end,
      'enrolled', case when v_code = '' then 0 else (
        (select count(*)::int
           from public.student_admissions a
          where lower(btrim(coalesce(a.referral_id, ''))) = v_code
            and (a.payment_status = 'received' or a.student_id is not null))
        + (select count(*)::int
             from public.student_registrations r
            where lower(btrim(coalesce(r.referral_id, ''))) = v_code
              and r.admitted
              and not exists (select 1 from public.student_admissions a2
                               where a2.registration_id = r.id))
      ) end
    ),
    'referrals', case when v_code = '' then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', x.id,
        'reg_id', x.reg_id,
        'full_name', x.full_name,
        'phone', x.phone,
        'whatsapp', x.whatsapp,
        'institution', x.institution,
        'batch_id', x.batch_id,
        'batch_name', coalesce(x.batch_name, ''),
        'admitted', x.admitted,
        'enrolled', x.enrolled,
        'created_at', x.created_at,
        'admission_id', x.admission_id,
        'admission_amount', x.admission_amount,
        'payment_status', x.payment_status,
        'enrolled_at', x.enrolled_at,
        'commission', (select coalesce(sum(l.commission), 0)
                         from public.marketing_ledger() l
                        where l.earner_id = v_uid and l.reg_id = x.reg_id),
        'pending_commission', (select coalesce(sum(l.commission), 0)
                                 from public.marketing_pending_ledger() l
                                where l.earner_id = v_uid and l.reg_id = x.reg_id)
      ) order by x.created_at desc)
      from (
        select r.id, coalesce(a.reg_id, r.reg_id) as reg_id,
               coalesce(a.full_name, r.full_name) as full_name,
               coalesce(a.phone, r.phone) as phone,
               coalesce(a.whatsapp, r.whatsapp) as whatsapp,
               coalesce(a.institution, r.institution) as institution,
               coalesce(a.batch_id, r.batch_id) as batch_id, b.name as batch_name,
               (a.id is not null or r.admitted) as admitted,
               (a.id is not null or r.admitted) as enrolled,
               coalesce(a.created_at, r.created_at) as created_at,
               a.admission_id, a.amount as admission_amount,
               coalesce(a.payment_status, case when r.admitted then 'received' end) as payment_status,
               case when a.payment_status = 'received' then a.updated_at
                    when r.admitted then r.updated_at else null end as enrolled_at
          from public.student_registrations r
          left join public.student_admissions a on a.registration_id = r.id
          left join public.batches b on b.id = coalesce(a.batch_id, r.batch_id)
         where lower(btrim(coalesce(a.referral_id, r.referral_id, ''))) = v_code
        union all
        select a.id, a.reg_id, a.full_name, a.phone, a.whatsapp, a.institution,
               a.batch_id, b.name,
               (a.student_id is not null or a.payment_status = 'received'),
               true,
               a.created_at, a.admission_id, a.amount, a.payment_status,
               case when a.payment_status = 'received' then a.updated_at else null end
          from public.student_admissions a
          left join public.batches b on b.id = a.batch_id
         where a.registration_id is null
           and lower(btrim(coalesce(a.referral_id, ''))) = v_code
      ) x
    ), '[]'::jsonb) end,
    'enrollments', case when v_code = '' then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object(
        'registration_id', a.registration_id,
        'reg_id', coalesce(a.reg_id, r.reg_id),
        'student_name', coalesce(a.full_name, r.full_name),
        'phone', coalesce(a.phone, r.phone),
        'whatsapp', coalesce(a.whatsapp, r.whatsapp),
        'batch_name', coalesce(b.name, ''),
        'admission_id', a.admission_id,
        'admission_amount', a.amount,
        'payment_status', a.payment_status,
        'payment_received', (a.payment_status = 'received'),
        'created_at', a.created_at,
        'paid_at', case when a.payment_status = 'received' then a.updated_at else null end,
        'commission', (select coalesce(sum(l.commission), 0)
                         from public.marketing_ledger() l
                        where l.earner_id = v_uid and l.reg_id = coalesce(a.reg_id, r.reg_id)),
        'pending_commission', (select coalesce(sum(l.commission), 0)
                                 from public.marketing_pending_ledger() l
                                where l.earner_id = v_uid and l.reg_id = coalesce(a.reg_id, r.reg_id))
      ) order by a.created_at desc)
      from public.student_admissions a
      left join public.student_registrations r on r.id = a.registration_id
      left join public.batches b on b.id = a.batch_id
      where lower(btrim(coalesce(a.referral_id, r.referral_id, ''))) = v_code
    ), '[]'::jsonb) end,
    'earnings', coalesce((
      select jsonb_agg(jsonb_build_object(
        'admission_id', l.admission_id,
        'reg_id', l.reg_id,
        'student_name', l.student_name,
        'batch_id', l.batch_id,
        'batch_name', l.batch_name,
        'admission_amount', l.admission_amount,
        'percent', l.percent,
        'commission', l.commission,
        'kind', l.kind,
        'member_name', l.member_name,
        'earned_at', l.earned_at
      ) order by l.earned_at desc)
      from public.marketing_ledger() l
      where l.earner_id = v_uid
    ), '[]'::jsonb),
    'pending_earnings', coalesce((
      select jsonb_agg(jsonb_build_object(
        'admission_id', l.admission_id,
        'reg_id', l.reg_id,
        'student_name', l.student_name,
        'batch_id', l.batch_id,
        'batch_name', l.batch_name,
        'admission_amount', l.admission_amount,
        'percent', l.percent,
        'commission', l.commission,
        'kind', l.kind,
        'member_name', l.member_name,
        'earned_at', l.earned_at
      ) order by l.earned_at desc)
      from public.marketing_pending_ledger() l
      where l.earner_id = v_uid
    ), '[]'::jsonb),
    'withdrawals', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', w.id,
        'amount', w.amount,
        'note', w.note,
        'withdrawn_at', w.withdrawn_at,
        'cancelled_at', w.cancelled_at
      ) order by w.withdrawn_at desc)
      from public.marketing_withdrawals w
      where w.user_id = v_uid
    ), '[]'::jsonb),
    'withdrawal_requests', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', q.id,
        'amount', q.amount,
        'balance', public._user_account_balance(q.user_id),
        'note', q.note,
        'status', q.status,
        'admin_note', q.admin_note,
        'sender_number', q.sender_number,
        'transaction_id', q.transaction_id,
        'accepted_at', q.accepted_at,
        'cancelled_at', q.cancelled_at,
        'created_at', q.created_at,
        'processed_at', q.processed_at
      ) order by q.created_at desc)
      from public.marketing_withdrawal_requests q
      where q.user_id = v_uid
    ), '[]'::jsonb),
    'members', case when v_profile.role_kind = 'leader' then coalesce((
      select jsonb_agg(jsonb_build_object(
        'user_id', mp.user_id,
        'name', coalesce((
          select nullif(btrim(mm.full_name), '')
            from public.memberships mm
           where mm.user_id = mp.user_id
           limit 1
        ), 'মার্কেটিং মেম্বার'),
        'referral_code', mp.referral_code,
        'commission_percent', mp.commission_percent,
        'earnings', (select coalesce(sum(l.commission), 0)
                       from public.marketing_ledger() l
                      where l.earner_id = mp.user_id),
        'withdrawn', (select coalesce(sum(w.amount), 0)
                        from public.marketing_withdrawals w
                       where w.user_id = mp.user_id and w.cancelled_at is null)
      ) order by mp.created_at)
      from public.marketing_profiles mp
      where mp.leader_id = v_uid
        and mp.role_kind = 'member'
    ), '[]'::jsonb) else '[]'::jsonb end
  );
end $$;


-- ============================================================================
-- ভাগ ৬: RPC — admin_set_marketing_profile() : মার্কেটিং প্রোফাইল তৈরি/সম্পাদনা
--         (রোল, রেফারেল কোড, শতাংশ, লিডার) — শুধু admin
-- ============================================================================

create or replace function public.admin_set_marketing_profile(
  p_user_id             uuid,
  p_role_kind           text,
  p_referral_code       text default '',
  p_commission_percent  numeric default 0,
  p_leader_id           uuid default null
)
returns jsonb language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_role_kind text := lower(btrim(coalesce(p_role_kind, '')));
  v_percent   numeric := coalesce(p_commission_percent, 0);
  v_code      text := lower(btrim(coalesce(p_referral_code, '')));
  v_member_role text;
  v_leader    public.marketing_profiles%rowtype;
  v_existing  public.marketing_profiles%rowtype;
  v_cnt       int := 0;
  v_max_mem   numeric;
  v_try       int := 0;
begin
  if auth.uid() is null then raise exception 'লগইন করা আবশ্যক'; end if;
  if not public.is_admin() then
    raise exception 'মার্কেটিং সেটিংস বদলানোর অধিকার শুধু admin-এর';
  end if;
  if v_role_kind not in ('leader', 'member') then
    raise exception 'ভূমিকা সঠিক নয়';
  end if;
  if v_percent < 0 or v_percent > 100 then
    raise exception 'কমিশন শতাংশ ০ থেকে ১০০-এর মধ্যে হতে হবে';
  end if;

  select m.role into v_member_role
    from public.memberships m
   where m.user_id = p_user_id;
  if v_member_role is null then raise exception 'সদস্য পাওয়া যায়নি'; end if;

  select * into v_existing from public.marketing_profiles
   where user_id = p_user_id;

  if v_role_kind = 'leader' then
    p_leader_id := null;
  else
    -- লিডার নির্বাচন ঐচ্ছিক; তবে দিলে অবশ্যই বৈধ লিডার হতে হবে
    if p_leader_id is not null then
      if p_leader_id = p_user_id then
        raise exception 'নিজেকে লিডার হিসেবে বসানো যাবে না';
      end if;
      select * into v_leader from public.marketing_profiles
       where user_id = p_leader_id and role_kind = 'leader';
      if v_leader.id is null then
        raise exception 'নির্বাচিত লিডার পাওয়া যায়নি';
      end if;
      if v_percent > v_leader.commission_percent then
        raise exception 'মেম্বারের শতাংশ (%) লিডারের শতাংশের (%) বেশি হতে পারবে না', v_percent, v_leader.commission_percent;
      end if;
    end if;
  end if;

  if v_role_kind = 'member' and v_existing.role_kind = 'leader' then
    select count(*) into v_cnt from public.marketing_profiles
     where leader_id = p_user_id;
    if v_cnt > 0 then
      raise exception 'এই লিডারের অধীনে % জন মেম্বার আছে — আগে তাদের সরান বা অন্য লিডার দিন', v_cnt;
    end if;
  end if;

  if v_role_kind = 'leader' and v_existing.role_kind = 'leader' then
    select max(commission_percent) into v_max_mem
      from public.marketing_profiles
     where leader_id = p_user_id and role_kind = 'member';
    if v_max_mem is not null and v_percent < v_max_mem then
      raise exception 'অধীনস্থ মেম্বারের সর্বোচ্চ শতাংশ % — লিডারের শতাংশ তার কম হতে পারবে না', v_max_mem;
    end if;
  end if;

  -- রেফারেল কোড (খালি হলে অটো-জেনারেট)
  if v_code = '' then
    loop
      v_try := v_try + 1;
      v_code := 'iim' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6);
      exit when not exists (
        select 1 from public.marketing_profiles
         where referral_code = v_code
           and not (user_id = p_user_id)
      );
      if v_try > 25 then raise exception 'রেফারেল কোড তৈরি করা যায়নি — আবার চেষ্টা করুন'; end if;
    end loop;
  else
    if v_code !~ '^[a-z0-9][a-z0-9._-]{2,39}$' then
      raise exception 'রেফারেল কোড ৩–৪০ অক্ষরের ছোট হাতের ইংরেজি অক্ষর/সংখ্যা হতে হবে (যেমন: iimr3305)';
    end if;
    if exists (
      select 1 from public.marketing_profiles
       where referral_code = v_code
         and not (user_id = p_user_id)
    ) then
      raise exception 'এই রেফারেল কোড (%) অন্য কেউ ব্যবহার করছে', v_code;
    end if;
  end if;

  insert into public.marketing_profiles
    (user_id, role_kind, referral_code, commission_percent, leader_id, created_by)
  values
    (p_user_id, v_role_kind, v_code, v_percent, p_leader_id, auth.uid())
  on conflict (user_id) do update
    set role_kind = excluded.role_kind,
        referral_code = excluded.referral_code,
        commission_percent = excluded.commission_percent,
        leader_id = excluded.leader_id;

  -- শুধু মার্কেটিং ভূমিকার সদস্যের membership role বদলায়; Admin ও উস্তাজার
  -- মূল ভূমিকা অপরিবর্তিত থাকে (তাঁরা অতিরিক্ত মার্কেটিং প্রোফাইল পান)।
  update public.memberships
     set role = case when v_role_kind = 'leader' then 'marketing-leader' else 'marketing-member' end
   where user_id = p_user_id
     and role in ('marketing-leader', 'marketing-member');

  return jsonb_build_object(
    'status', 'success',
    'user_id', p_user_id,
    'role_kind', v_role_kind,
    'referral_code', v_code,
    'commission_percent', v_percent,
    'leader_id', p_leader_id
  );
end $$;


-- ============================================================================
-- ভাগ ৬ক: RPC — admin_delete_marketing_profile() : মার্কেটিং থেকে সরানো
--          (রোল ফিরে ustaza; অধীনে মেম্বার থাকা লিডারকে সরানো যাবে না)
-- ============================================================================

create or replace function public.admin_delete_marketing_profile(p_user_id uuid)
returns jsonb language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_cnt int := 0;
begin
  if auth.uid() is null then raise exception 'লগইন করা আবশ্যক'; end if;
  if not public.is_admin() then
    raise exception 'মার্কেটিং সেটিংস বদলানোর অধিকার শুধু admin-এর';
  end if;

  if exists (
    select 1 from public.marketing_profiles
     where user_id = p_user_id and role_kind = 'leader'
  ) then
    select count(*) into v_cnt from public.marketing_profiles
     where leader_id = p_user_id;
    if v_cnt > 0 then
      raise exception 'এই লিডারের অধীনে % জন মেম্বার আছে — আগে তাদের সরান', v_cnt;
    end if;
  end if;

  delete from public.marketing_profiles
   where user_id = p_user_id;

  update public.memberships
     set role = 'ustaza'
   where user_id = p_user_id
     and role in ('marketing-leader', 'marketing-member');

  return jsonb_build_object('status', 'success');
end $$;


-- ============================================================================
-- ভাগ ৬খ: RPC — admin_marketing_overview() : admin-এর জন্য সব প্রোফাইল ও উইথড্র
-- ============================================================================

create or replace function public.admin_marketing_overview()
returns jsonb language plpgsql security definer stable
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'লগইন করা আবশ্যক'; end if;
  if not public.is_admin() then
    raise exception 'মার্কেটিং ওভারভিউ দেখার অধিকার শুধু admin-এর';
  end if;

  return jsonb_build_object(
    'profiles', coalesce((
      select jsonb_agg(jsonb_build_object(
        'user_id', mp.user_id,
        'name', coalesce((
          select nullif(btrim(mm.full_name), '')
            from public.memberships mm
           where mm.user_id = mp.user_id
           limit 1
        ), '-'),
        'role_kind', mp.role_kind,
        'referral_code', mp.referral_code,
        'commission_percent', mp.commission_percent,
        'leader_id', mp.leader_id,
        'leader_name', coalesce((
          select nullif(btrim(ml.full_name), '')
            from public.memberships ml
           where ml.user_id = mp.leader_id
           limit 1
        ), ''),
        'earnings', (select coalesce(sum(l.commission), 0)
                       from public.marketing_ledger() l
                      where l.earner_id = mp.user_id),
        'withdrawn', (select coalesce(sum(w.amount), 0)
                        from public.marketing_withdrawals w
                       where w.user_id = mp.user_id and w.cancelled_at is null)
      ) order by mp.role_kind, mp.created_at)
      from public.marketing_profiles mp

    ), '[]'::jsonb),
    'withdrawals', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', w.id,
        'user_id', w.user_id,
        'name', coalesce((
          select nullif(btrim(mm.full_name), '')
            from public.memberships mm
           where mm.user_id = w.user_id
           limit 1
        ), '-'),
        'amount', w.amount,
        'note', w.note,
        'withdrawn_at', w.withdrawn_at
      ) order by w.withdrawn_at desc)
      from public.marketing_withdrawals w

    ), '[]'::jsonb)
  );
end $$;


-- ============================================================================
-- ভাগ ৬গ: RPC — admin_add_marketing_withdrawal() / admin_delete_marketing_withdrawal()
-- ============================================================================

create or replace function public.admin_add_marketing_withdrawal(
  p_user_id    uuid,
  p_amount     numeric,
  p_note       text default ''
)
returns jsonb language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_amount numeric := coalesce(p_amount, 0);
  v_note   text := nullif(btrim(coalesce(p_note, '')), '');
  v_id     uuid;
begin
  if auth.uid() is null then raise exception 'লগইন করা আবশ্যক'; end if;
  if not public.is_admin() then
    raise exception 'উইথড্র যোগ করার অধিকার শুধু admin-এর';
  end if;
  if not exists (
    select 1 from public.marketing_profiles
     where user_id = p_user_id
  ) then
    raise exception 'মার্কেটিং প্রোফাইল পাওয়া যায়নি';
  end if;
  if v_amount <= 0 then
    raise exception 'সঠিক উইথড্র পরিমাণ দিন';
  end if;

  insert into public.marketing_withdrawals (user_id, amount, note, created_by)
  values (p_user_id, round(v_amount, 2), v_note, auth.uid())
  returning id into v_id;

  return jsonb_build_object('status', 'success', 'id', v_id, 'amount', round(v_amount, 2));
end $$;

create or replace function public.admin_delete_marketing_withdrawal(p_id uuid)
returns jsonb language plpgsql security definer
set search_path = public, pg_catalog
as $$
begin
  if auth.uid() is null then raise exception 'লগইন করা আবশ্যক'; end if;
  if not exists (select 1 from public.marketing_withdrawals where id = p_id) then
    raise exception 'উইথড্র রেকর্ড পাওয়া যায়নি';
  end if;
  if not public.is_admin() then
    raise exception 'উইথড্র মুছে ফেলার অধিকার শুধু admin-এর';
  end if;
  delete from public.marketing_withdrawals where id = p_id;
  return jsonb_build_object('status', 'success');
end $$;


-- ============================================================================
-- ভাগ ৬ঘ: RPC — উত্তোলনের অনুরোধ (সদস্য জমা দেয়, admin দুই ধাপে প্রসেস করে)
-- ============================================================================

-- সদস্য নিজের জন্য উত্তোলনের অনুরোধ জমা দেয়। বর্তমান ব্যালেন্সের চেয়ে বেশি
-- পরিমাণ অনুরোধ করা যাবে না — এই যাচাই ডাটাবেসেই হয় (pending অনুরোধসহ)।
create or replace function public.request_marketing_withdrawal(
  p_amount     numeric,
  p_note       text default ''
)
returns jsonb language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid         uuid := auth.uid();
  v_amount      numeric := round(coalesce(p_amount, 0), 2);
  v_note        text := nullif(btrim(coalesce(p_note, '')), '');
  v_profile_id  uuid;
  v_earn        numeric := 0;
  v_withdrawn   numeric := 0;
  v_pending_req numeric := 0;
  v_available   numeric := 0;
  v_id          uuid;
begin
  if v_uid is null then raise exception 'লগইন করা আবশ্যক'; end if;
  if v_amount <= 0 then raise exception 'সঠিক উত্তোলনের পরিমাণ লিখুন'; end if;

  -- প্রতি ব্যবহারকারীর অনুরোধ ক্রমানুসারে প্রসেস করতে প্রোফাইল সারি লক
  select id into v_profile_id
    from public.marketing_profiles
   where user_id = v_uid
   for update;
  if v_profile_id is null then
    raise exception 'আপনার মার্কেটিং প্রোফাইল পাওয়া যায়নি';
  end if;
  if not exists (
    select 1 from public.memberships m
     where m.user_id = v_uid
  ) then
    raise exception 'এই মাদ্রাসায় আপনার সদস্যপদ নেই — admin-এর সাথে যোগাযোগ করুন।';
  end if;

  -- উস্তাজার হাদিয়া ও মার্কেটিং আয় এক ব্যালেন্সে প্রোফাইল থেকে তোলা হয়;
  -- তাই মার্কেটিং পেজ থেকে আলাদা অনুরোধ নিলে দুইবার তোলার ঝুঁকি থাকে।
  if exists (
    select 1 from public.memberships m
     where m.user_id = v_uid and m.role in ('ustaza', 'admin')
  ) then
    raise exception 'উস্তাজা হিসেবে আপনার হাদিয়া ও মার্কেটিংয়ের মোট আয় প্রোফাইল থেকে তোলার অনুরোধ করুন';
  end if;

  select coalesce(sum(commission), 0) into v_earn
    from public.marketing_ledger()
   where earner_id = v_uid;

  select coalesce(sum(amount), 0) into v_withdrawn
    from public.marketing_withdrawals
   where user_id = v_uid and cancelled_at is null;

  select coalesce(sum(amount), 0) into v_pending_req
    from public.marketing_withdrawal_requests
   where user_id = v_uid and status in ('pending', 'processing');

  v_available := round(v_earn - v_withdrawn - v_pending_req, 2);
  if v_available <= 0 then
    raise exception 'আপনার উত্তোলনযোগ্য ব্যালেন্স নেই';
  end if;
  if v_amount > v_available then
    raise exception 'আপনার বর্তমান ব্যালেন্সের (সর্বোচ্চ % টাকা) চেয়ে বেশি পরিমাণ অনুরোধ করা যাবে না',
      round(v_available, 2);
  end if;

  insert into public.marketing_withdrawal_requests (user_id, amount, note)
  values (v_uid, v_amount, v_note)
  returning id into v_id;

  return jsonb_build_object(
    'status', 'success',
    'id', v_id,
    'amount', v_amount,
    'available_after', round(v_available - v_amount, 2)
  );
end $$;

create or replace function public.admin_marketing_withdrawal_requests()
returns jsonb language plpgsql security definer stable
set search_path = public, pg_catalog
as $$
begin
  if auth.uid() is null then raise exception 'লগইন করা আবশ্যক'; end if;
  if not public.is_admin() then
    raise exception 'উত্তোলনের অনুরোধ দেখার অধিকার শুধু admin-এর';
  end if;

  return jsonb_build_object('requests', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', q.id,
      'user_id', q.user_id,
      'name', coalesce((
        select nullif(btrim(mm.full_name), '')
          from public.memberships mm
         where mm.user_id = q.user_id
         limit 1
      ), '-'),
      'referral_code', coalesce((
        select mp.referral_code from public.marketing_profiles mp
         where mp.user_id = q.user_id
         limit 1
      ), ''),
      'amount', q.amount,
      'balance', public._user_account_balance(q.user_id),
      'note', q.note,
      'status', q.status,
      'admin_note', q.admin_note,
      'sender_number', q.sender_number,
      'transaction_id', q.transaction_id,
      'accepted_at', q.accepted_at,
      'cancelled_at', q.cancelled_at,
      'withdrawal_source', q.withdrawal_source,
      'withdrawal_id', q.withdrawal_id,
      'expense_spend_id', q.expense_spend_id,
      'linked_ustaza_request_id', q.linked_ustaza_request_id,
      'created_at', q.created_at,
      'processed_at', q.processed_at
    ) order by (case q.status when 'pending' then 0 when 'processing' then 1 else 2 end), q.created_at desc)
    from public.marketing_withdrawal_requests q

  ), '[]'::jsonb));
end $$;

drop function if exists public.admin_process_marketing_withdrawal_request(uuid, text, text);

create or replace function public.admin_process_marketing_withdrawal_request(
  p_id         uuid,
  p_action     text,
  p_admin_note text default '',
  p_sender_number text default '',
  p_transaction_id text default ''
)
returns jsonb language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_req        public.marketing_withdrawal_requests%rowtype;
  v_action     text := lower(btrim(coalesce(p_action, '')));
  v_note       text := nullif(btrim(coalesce(p_admin_note, '')), '');
  v_sender_number text := nullif(btrim(coalesce(p_sender_number, '')), '');
  v_transaction_id text := nullif(btrim(coalesce(p_transaction_id, '')), '');
  v_earn       numeric := 0;
  v_withdrawn  numeric := 0;
  v_other_pend numeric := 0;
  v_available  numeric := 0;
  v_wid        uuid;
  v_spend_id   uuid;
  v_result     jsonb;
  v_linked_ustaza_id uuid;
  v_link_count int := 0;
  v_name       text := '';
begin
  if auth.uid() is null then raise exception 'লগইন করা আবশ্যক'; end if;
  if not public.is_admin() then
    raise exception 'উত্তোলনের অনুরোধ প্রসেস করার অধিকার শুধু admin-এর';
  end if;
  select * into v_req
    from public.marketing_withdrawal_requests
   where id = p_id;
  if v_req.id is null then raise exception 'উত্তোলনের অনুরোধ পাওয়া যায়নি'; end if;

  if v_req.linked_ustaza_request_id is null
     and v_req.withdrawal_source is distinct from 'marketing'
     and to_regclass('public.ustaza_withdrawal_requests') is not null then
    execute 'select count(*), (array_agg(q.id))[1]
               from public.ustaza_withdrawal_requests q
              where q.user_id = $1 and q.amount = $2 and q.created_at = $3
                and (
                  (q.status in (''pending'', ''processing'')
                   and $4 in (''pending'', ''processing''))
                  or (q.status = ''approved'' and $4 = ''approved''
                      and q.processed_at = $5 and q.processed_by = $6)
                )'
      into v_link_count, v_linked_ustaza_id
      using v_req.user_id, v_req.amount, v_req.created_at,
            v_req.status, v_req.processed_at, v_req.processed_by;
    if v_link_count = 1 then
      v_req.linked_ustaza_request_id := v_linked_ustaza_id;
    end if;
  end if;

  if v_req.linked_ustaza_request_id is not null then
    execute 'select public.admin_process_ustaza_withdrawal_request($1, $2, $3, $4, $5)'
      into v_result
      using v_req.linked_ustaza_request_id, v_action, p_admin_note,
            p_sender_number, p_transaction_id;
    return v_result;
  end if;

  select * into v_req
    from public.marketing_withdrawal_requests
   where id = p_id
   for update;
  if v_req.id is null then raise exception 'উত্তোলনের অনুরোধ পাওয়া যায়নি'; end if;
  if v_req.linked_ustaza_request_id is not null then
    raise exception 'অনুরোধটি অন্য উৎস থেকে প্রসেস হচ্ছে; তালিকা রিফ্রেশ করে আবার চেষ্টা করুন';
  end if;

  if v_action = 'accept' then
    if v_req.status <> 'pending' then
      raise exception 'শুধু অপেক্ষমাণ অনুরোধ গ্রহণ করা যাবে';
    end if;
    update public.marketing_withdrawal_requests
       set status = 'processing', accepted_by = auth.uid(), accepted_at = now()
     where id = v_req.id;
    return jsonb_build_object('status', 'success', 'request_status', 'processing');
  elsif v_action = 'reject' then
    if v_req.status not in ('pending', 'processing') then
      raise exception 'শুধু অপেক্ষমাণ বা গ্রহণ করা অনুরোধ প্রত্যাখ্যান করা যাবে';
    end if;
    update public.marketing_withdrawal_requests
       set status = 'rejected', admin_note = v_note,
           processed_by = auth.uid(), processed_at = now()
     where id = v_req.id;
    return jsonb_build_object('status', 'success', 'request_status', 'rejected');
  elsif v_action = 'edit_payout' then
    if v_req.status <> 'approved' then
      raise exception 'শুধু সম্পন্ন অনুরোধের পেমেন্ট তথ্য সম্পাদনা করা যাবে';
    end if;
    if v_sender_number is null
       or (v_sender_number collate "C") !~ '^[0-9]{6,20}$' then
      raise exception 'অ্যাকাউন্ট নম্বর ৬–২০টি ইংরেজি অঙ্কে লিখুন';
    end if;
    if v_transaction_id is null
       or (v_transaction_id collate "C") !~ '^[A-Za-z0-9]{4,100}$' then
      raise exception 'Trx ID ৪–১০০টি ইংরেজি অক্ষর/অঙ্কে লিখুন';
    end if;
    update public.marketing_withdrawal_requests
       set sender_number = v_sender_number,
           transaction_id = v_transaction_id,
           payout_updated_by = auth.uid(), payout_updated_at = now()
     where id = v_req.id;
    return jsonb_build_object('status', 'success', 'request_status', 'approved');
  elsif v_action = 'cancel' then
    if v_req.status <> 'approved' then
      raise exception 'শুধু সম্পন্ন অনুরোধ বাতিল করা যাবে';
    end if;
    if v_req.withdrawal_source <> 'marketing' or v_req.withdrawal_id is null then
      raise exception 'এই অনুরোধের প্রদত্ত উত্তোলন রেকর্ডের সাথে নিরাপদে মেলানো যায়নি';
    end if;
    if v_req.expense_spend_id is null then
      raise exception 'এই উত্তোলনের খরচের রেকর্ডের সাথে নিরাপদে মেলানো যায়নি';
    end if;

    update public.marketing_withdrawals
       set cancelled_at = now(), cancelled_by = auth.uid()
     where id = v_req.withdrawal_id
       and user_id = v_req.user_id
       and cancelled_at is null;
    if not found then
      raise exception 'প্রদত্ত উত্তোলনটি পাওয়া যায়নি বা আগেই বাতিল হয়েছে';
    end if;
    execute 'update public.expense_other_spends
                set reversed_at = now(), reversed_by = $1
              where id = $2 and reversed_at is null
              returning id'
      into v_spend_id
      using auth.uid(), v_req.expense_spend_id;
    if v_spend_id is null then
      raise exception 'খরচের রেকর্ড পাওয়া যায়নি বা আগেই reverse হয়েছে';
    end if;
    update public.marketing_withdrawal_requests
       set status = 'cancelled', cancelled_by = auth.uid(), cancelled_at = now()
     where id = v_req.id;
    return jsonb_build_object('status', 'success', 'request_status', 'cancelled');
  elsif v_action = 'complete' then
    if v_req.status <> 'processing' then
      raise exception 'টাকা পাঠিয়ে সম্পন্ন করার আগে অনুরোধটি গ্রহণ করতে হবে';
    end if;
    if v_sender_number is null
       or (v_sender_number collate "C") !~ '^[0-9]{6,20}$' then
      raise exception 'অ্যাকাউন্ট নম্বর ৬–২০টি ইংরেজি অঙ্কে লিখুন';
    end if;
    if v_transaction_id is null
       or (v_transaction_id collate "C") !~ '^[A-Za-z0-9]{4,100}$' then
      raise exception 'Trx ID ৪–১০০টি ইংরেজি অক্ষর/অঙ্কে লিখুন';
    end if;

    -- ব্যবহারকারীর নতুন অনুরোধের সাথে রেস কন্ডিশন এড়াতে প্রোফাইল সারি লক
    perform 1 from public.marketing_profiles
     where user_id = v_req.user_id
     for update;
    if exists (
      select 1 from public.memberships m
       where m.user_id = v_req.user_id
         and m.role in ('ustaza', 'admin')
    ) then
      -- উস্তাজার হাদিয়া ও মার্কেটিং আয় এক ব্যালেন্স — দুই সিস্টেম মিলিয়ে যাচাই।
      -- (pending_requests-এ এই অনুরোধটিও আছে, তাই সেটি বাদ দেওয়া হয়।)
      select coalesce(t.admission_earnings, 0) + coalesce(t.hadiya_earnings, 0)
             + coalesce(t.marketing_earnings, 0) - coalesce(t.withdrawn, 0)
             - (coalesce(t.pending_requests, 0) - v_req.amount)
        into v_available
        from public._ustaza_income_totals(v_req.user_id) t;
    else
      select coalesce(sum(commission), 0) into v_earn
        from public.marketing_ledger()
       where earner_id = v_req.user_id;
      select coalesce(sum(amount), 0) into v_withdrawn
        from public.marketing_withdrawals
       where user_id = v_req.user_id and cancelled_at is null;
      select coalesce(sum(amount), 0) into v_other_pend
        from public.marketing_withdrawal_requests
       where user_id = v_req.user_id
         and status in ('pending', 'processing') and id <> v_req.id;
      v_available := round(v_earn - v_withdrawn - v_other_pend, 2);
    end if;
    if v_req.amount > v_available then
      raise exception 'ব্যবহারকারীর বর্তমান ব্যালেন্স (সর্বোচ্চ % টাকা) যথেষ্ট নয়', round(v_available, 2);
    end if;

    insert into public.marketing_withdrawals (user_id, amount, note, created_by)
    values (v_req.user_id, v_req.amount, nullif(btrim(concat_ws(' · ', v_req.note, v_note)), ''), auth.uid())
    returning id into v_wid;

    select coalesce(nullif(btrim(m.full_name), ''),
                    nullif(btrim(mm.full_name), ''),
                    nullif(btrim(u.email), ''),
                    'মার্কেটিং সদস্য')
      into v_name
      from auth.users u
      left join public.memberships m on m.user_id = u.id
      left join public.marketing_members mm on mm.user_id = u.id
     where u.id = v_req.user_id
     limit 1;

    if to_regclass('public.expense_other_spends') is not null then
      insert into public.expense_other_spends (amount, description, spent_on, created_by)
      values (
        v_req.amount,
        left('মার্কেটিং উত্তোলন — ' || v_name
          || case when nullif(btrim(coalesce(v_req.note, '')), '') is not null
                  then ' · ' || btrim(v_req.note) else '' end
          || case when v_note is not null then ' · Admin: ' || v_note else '' end, 300),
        (now() at time zone 'Asia/Dhaka')::date,
        auth.uid()
      )
      returning id into v_spend_id;
    end if;

    update public.marketing_withdrawal_requests
       set status = 'approved', admin_note = v_note,
           sender_number = v_sender_number,
           transaction_id = v_transaction_id,
           withdrawal_source = 'marketing',
           withdrawal_id = v_wid,
           expense_spend_id = v_spend_id,
           processed_by = auth.uid(), processed_at = now()
     where id = v_req.id;

    return jsonb_build_object('status', 'success', 'request_status', 'approved', 'withdrawal_id', v_wid);
  else
    raise exception 'অজানা অ্যাকশন: accept, complete, reject, edit_payout অথবা cancel দিন';
  end if;
end $$;


-- ============================================================================
-- ভাগ ৭: Grants
-- ============================================================================

grant execute on function public.my_marketing_dashboard() to authenticated;
grant execute on function public.request_marketing_withdrawal(numeric, text) to authenticated;
grant execute on function public.admin_marketing_withdrawal_requests() to authenticated;
revoke all on function public.admin_process_marketing_withdrawal_request(uuid, text, text, text, text) from public, anon;
grant execute on function public.admin_process_marketing_withdrawal_request(uuid, text, text, text, text) to authenticated;
grant execute on function public.admin_set_marketing_profile(uuid, text, text, numeric, uuid) to authenticated;
grant execute on function public.admin_delete_marketing_profile(uuid) to authenticated;
grant execute on function public.admin_marketing_overview() to authenticated;
grant execute on function public.admin_add_marketing_withdrawal(uuid, numeric, text) to authenticated;
grant execute on function public.admin_delete_marketing_withdrawal(uuid) to authenticated;


-- ============================================================================
-- ভাগ ৮: মার্কেটিং মেম্বার রেজিস্ট্রেশন — marketing_members টেবিল ও RPC
--         পাবলিক কম্প্রিহেনসিভ ফর্ম (marketing-register/) এখানে জমা হয়;
--         ড্যাশবোর্ডের “মার্কেটিং মেম্বার” সেকশন (শুধু admin) তালিকা দেখে
--         ও তথ্য সম্পাদনা করতে পারে।
-- ============================================================================

create table if not exists public.marketing_members (
  id              uuid primary key default gen_random_uuid(),
  email           text not null,
  full_name       text not null,
  phone           text not null,
  whatsapp        text,
  social_profile  text,
  facebook_link   text,
  payout_operator text not null check (payout_operator in ('bkash', 'nagad', 'rocket', 'upay')),
  payout_number   text not null,
  upazila         text not null,
  district        text not null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists marketing_members_created_idx
  on public.marketing_members (created_at desc);

-- অ্যাকাউন্ট লিংক — রেজিস্ট্রেশন করা auth user-এর সাথে সংযোগ (রোল/লিডার নির্ধারণে লাগে)
alter table public.marketing_members
  add column if not exists user_id uuid references auth.users(id) on delete set null;
create index if not exists marketing_members_user_idx
  on public.marketing_members (user_id) where user_id is not null;
update public.marketing_members mm
   set user_id = u.id
  from auth.users u
 where mm.user_id is null
   and lower(u.email) = lower(mm.email);
create unique index if not exists marketing_members_email_key
  on public.marketing_members (lower(email));

-- অনুমোদন (ustaza রেজিস্ট্রেশনের মতোই ধাপ): নতুন রেজিস্ট্রেশন pending (false);
-- admin অনুমোদন করলে membership (role marketing-member) তৈরি হয় ও ড্যাশবোর্ডে ঢোকা যায়।
alter table public.marketing_members
  add column if not exists approved boolean not null default false;
-- পুরনো রেজিস্ট্রেশন (যাদের ইতিমধ্যেই সদস্যপদ আছে) অনুমোদিত হিসেবে ধরা হবে (idempotent)
update public.marketing_members mm
   set approved = true
 where mm.approved = false
   and mm.user_id is not null
   and exists (
     select 1 from public.memberships m
      where m.user_id = mm.user_id
   );

-- পুরনো sync-এর তৈরি ভুল সদস্যপদ পরিষ্কার: অ-অনুমোদিত আবেদনকারীর
-- marketing-member সদস্যপদ বাতিল (ইতিমধ্যেই ড্যাশবোর্ডে ঢুকে পড়েছিল)।
-- একই ব্যবহারকারীর অন্য কোনো অনুমোদিত আবেদন থাকলে সদস্যপদটি থাকবে।
delete from public.memberships m
 using public.marketing_members mm
 where m.user_id = mm.user_id
   and m.role = 'marketing-member'
   and mm.approved = false
   and not exists (
     select 1 from public.marketing_members a
      where a.user_id = m.user_id
        and a.approved
   );

drop trigger if exists marketing_members_updated_at_trg on public.marketing_members;
create trigger marketing_members_updated_at_trg
  before update on public.marketing_members
  for each row execute function public.set_updated_at();

alter table public.marketing_members enable row level security;

drop policy if exists "marketing members read" on public.marketing_members;
create policy "marketing members read" on public.marketing_members
  for select to authenticated
  using (public.is_admin());

-- আবেদনকারী নিজের রেজিস্ট্রেশন (pending/approved) পড়তে পারে — approval-wait স্ক্রিনের জন্য
drop policy if exists "marketing members read own" on public.marketing_members;
create policy "marketing members read own" on public.marketing_members
  for select to authenticated
  using (user_id = auth.uid());

revoke all on public.marketing_members from anon;
revoke insert, update, delete on public.marketing_members from authenticated;
grant select on public.marketing_members to authenticated;

-- বাংলাদেশী মোবাইল নাম্বার নরমালাইজ (01XXXXXXXXX ফর্ম্যাটে; অবৈধ হলে null)
create or replace function public._normalize_bd_mobile(p_raw text)
returns text language plpgsql immutable
set search_path = public, pg_catalog
as $$
declare
  v text;
begin
  v := regexp_replace(
    translate(coalesce(p_raw, ''), '০১২৩৪৫৬৭৮৯', '0123456789'),
    '[^0-9]', '', 'g');
  if left(v, 4) = '0088' then v := substr(v, 3); end if;
  if left(v, 3) = '880' then v := '0' || substr(v, 4); end if;
  if v !~ '^01[3-9][0-9]{8}$' then return null; end if;
  return v;
end $$;

revoke all on function public._normalize_bd_mobile(text) from public, anon, authenticated;

-- অভিন্ন ভ্যালিডেশন — সফল হলে নরমালাইজড jsonb, নইলে বাংলা এরর
create or replace function public._marketing_member_validate(
  p_email text, p_full_name text, p_phone text, p_whatsapp text,
  p_social_profile text, p_facebook_link text, p_payout_operator text,
  p_payout_number text, p_upazila text, p_district text
)
returns jsonb language plpgsql immutable
set search_path = public, pg_catalog
as $$
declare
  v_email   text := lower(btrim(coalesce(p_email, '')));
  v_name    text := btrim(coalesce(p_full_name, ''));
  v_phone   text;
  v_wa      text;
  v_social  text := btrim(coalesce(p_social_profile, ''));
  v_fb      text := btrim(coalesce(p_facebook_link, ''));
  v_op      text := lower(btrim(coalesce(p_payout_operator, '')));
  v_pay     text;
  v_upazila text := btrim(coalesce(p_upazila, ''));
  v_dist    text := btrim(coalesce(p_district, ''));
begin
  if v_email = '' or char_length(v_email) > 200 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'সঠিক ইমেইল ঠিকানা লিখুন।';
  end if;
  if char_length(v_name) < 2 or char_length(v_name) > 120 then
    raise exception 'পূর্ণ নাম লিখুন (২–১২০ অক্ষর)।';
  end if;
  v_phone := public._normalize_bd_mobile(p_phone);
  if v_phone is null then
    raise exception 'সঠিক মোবাইল নাম্বার দিন (যেমন: 01712345678)।';
  end if;
  if btrim(coalesce(p_whatsapp, '')) <> '' then
    v_wa := public._normalize_bd_mobile(p_whatsapp);
    if v_wa is null then
      raise exception 'সঠিক WhatsApp নাম্বার দিন (যেমন: 01712345678)।';
    end if;
  else
    v_wa := '';
  end if;
  if v_op not in ('bkash', 'nagad', 'rocket', 'upay') then
    raise exception 'পেমেন্ট অপারেটর নির্বাচন করুন (বিকাশ/নগদ/রকেট/উপায়)।';
  end if;
  v_pay := public._normalize_bd_mobile(p_payout_number);
  if v_pay is null then
    raise exception 'সঠিক বিকাশ/নগদ/রকেট/উপায় নাম্বার দিন (যেমন: 01712345678)।';
  end if;
  if char_length(v_social) > 200 or char_length(v_fb) > 300 then
    raise exception 'তথ্য অতিরিক্ত বড়।';
  end if;
  if v_fb <> '' and v_fb !~* '^(https?://)?(www\.|web\.|m\.|fb\.)?facebook\.com/(profile\.php\?id=[0-9]+|[A-Za-z0-9._-]+)(/.*|\?.*)?$' then
    raise exception 'সঠিক Facebook প্রোফাইল লিংক দিন (facebook.com/...)।';
  end if;
  if v_upazila = '' then raise exception 'উপজেলা লিখুন।'; end if;
  if v_dist = '' then raise exception 'জেলা লিখুন।'; end if;
  if char_length(v_upazila) > 100 or char_length(v_dist) > 100 then
    raise exception 'ঠিকানা অতিরিক্ত বড়।';
  end if;

  return jsonb_build_object(
    'email', v_email,
    'full_name', v_name,
    'phone', v_phone,
    'whatsapp', v_wa,
    'social_profile', v_social,
    'facebook_link', v_fb,
    'payout_operator', v_op,
    'payout_number', v_pay,
    'upazila', v_upazila,
    'district', v_dist
  );
end $$;

revoke all on function public._marketing_member_validate(text, text, text, text, text, text, text, text, text, text)
  from public, anon, authenticated;

-- পাবলিক রেজিস্ট্রেশন RPC (marketing-register পেজ থেকে)
-- ইমেইল Supabase Auth-এর ইমেইল OTP দিয়ে যাচাই হয়; যাচাইয়ের পর প্রাপ্ত
-- authenticated সেশনের JWT-র email claim এই p_email-এর সাথে মিলতে হয় —
-- নইলে রেজিস্ট্রেশন গ্রহণ করা হয় না।
drop function if exists public.register_marketing_member(text, text, text, text, text, text, text, text, text, text, uuid);
drop function if exists public.register_marketing_member(text, text, text, text, text, text, text, text, text, text);

-- p_invite_code যোগ হওয়ায় পুরনো ১১-আর্গুমেন্টের ওভারলোডও সরানো হচ্ছে
-- (একাধিক ওভারলোড থাকলে PostgREST RPC ডাকতে দ্বিধা করে)
drop function if exists public.register_marketing_member(text, text, text, text, text, text, text, text, text, text, text);


create or replace function public.register_marketing_member(
  p_email text,
  p_full_name text,
  p_phone text,
  p_whatsapp text default '',
  p_social_profile text default '',
  p_facebook_link text default '',
  p_payout_operator text default '',
  p_payout_number text default '',
  p_upazila text default '',
  p_district text default '',
  p_turnstile_token text default ''
)
returns jsonb language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_id      uuid;
  v_data    jsonb;
  v_jwt_email text;
begin
  -- CAPTCHA টোকেন সার্ভারে যাচাই (sql/registration-security.sql)
  perform public._turnstile_verify(p_turnstile_token);

  v_data := public._marketing_member_validate(
    p_email, p_full_name, p_phone, p_whatsapp, p_social_profile,
    p_facebook_link, p_payout_operator, p_payout_number, p_upazila, p_district
  );

  -- Supabase Auth-এ ইমেইল যাচাই করা সেশন ছাড়া রেজিস্ট্রেশন নেওয়া হয় না
  if auth.uid() is null then
    raise exception 'ইমেইল যাচাই করা হয়নি — ইমেইলে পাঠানো কোড দিয়ে যাচাই করুন।';
  end if;
  begin
    v_jwt_email := lower(btrim(coalesce(auth.jwt() ->> 'email', '')));
  exception when others then
    v_jwt_email := '';
  end;
  if v_jwt_email = '' or v_jwt_email <> (v_data->>'email') then
    raise exception 'ইমেইল যাচাই মেলেনি — আবার কোড যাচাই করুন।';
  end if;

  -- এক ইমেইলে ১৫ মিনিটে সর্বোচ্চ ৩টি রেজিস্ট্রেশন চেষ্টা
  if public._throttle_limit('marketing:' || v_data->>'email', 3, interval '15 minutes') then
    raise exception 'এই ইমেইল থেকে খুব বেশি রেজিস্ট্রেশন চেষ্টা হয়েছে — কিছুক্ষণ পরে আবার চেষ্টা করুন।';
  end if;

  if exists (
    select 1 from public.marketing_members
     where lower(email) = v_data->>'email'
  ) then
    raise exception 'এই ইমেইল দিয়ে আগেই মার্কেটিং মেম্বার রেজিস্ট্রেশন করা হয়েছে।';
  end if;

  begin
    insert into public.marketing_members
      (user_id, email, full_name, phone, whatsapp, social_profile, facebook_link, payout_operator, payout_number, upazila, district)
    values
      (auth.uid(), v_data->>'email', v_data->>'full_name', v_data->>'phone', nullif(v_data->>'whatsapp', ''), nullif(v_data->>'social_profile', ''), nullif(v_data->>'facebook_link', ''), v_data->>'payout_operator', v_data->>'payout_number', v_data->>'upazila', v_data->>'district')
    returning id into v_id;
  exception when unique_violation then
    raise exception 'এই ইমেইল দিয়ে আগেই মার্কেটিং মেম্বার রেজিস্ট্রেশন করা হয়েছে।';
  end;

  -- সদস্যপদ (role marketing-member) এখন admin অনুমোদনের পর তৈরি হয় — ustaza রেজিস্ট্রেশনের মতোই
  -- (register_marketing_member শুধু approved = false প্রোফাইল তৈরি করে)

  return jsonb_build_object(
    'status', 'success',
    'id', v_id,
    'message', 'মার্কেটিং মেম্বার রেজিস্ট্রেশন সফলভাবে জমা হয়েছে।'
  );
end $$;

-- ইমেইল যাচাই (দ্বি-ধাপী ফর্মের ধাপ ১): ফরম্যাট সঠিক, আগে রেজিস্ট্রেশন হয়নি কি না
-- এবং এই ইমেইলে আগেই যাচাই করা কোনো অ্যাকাউন্ট (auth user + membership) আছে কি না।
--   • auth user আছে কিন্তু ইমেইল যাচাই হয়নি → OTP পাঠানো যায় (যাচাই শেষ করতে)
--   • ইমেইল যাচাই করা, কিন্তু কোনো membership নেই → ফর্ম পূরণ করে অ্যাকাউন্ট খুলতে দিই
--   • ইমেইল যাচাই করা + membership আছে → “অ্যাকাউন্ট আছে, লগইন করুন”
create or replace function public.check_marketing_member_email(p_email text)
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
    select 1 from public.marketing_members
     where lower(email) = v_email
  ) then
    return jsonb_build_object('ok', false, 'available', false,
      'message', 'এই ইমেইল দিয়ে আগেই মার্কেটিং মেম্বার রেজিস্ট্রেশন করা হয়েছে।');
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

-- ============================================================================
-- admin_set_marketing_member_approved(p_id, p_approved) : (শুধু admin)
--   অনুমোদন → marketing_members.approved = true এবং memberships-এ
--     role 'marketing-member' তৈরি (user_id না থাকলে ইমেইল দিয়ে auth user খুঁজে লিংক)।
--   অনুমোদন প্রত্যাহার → approved = false এবং ওই মাদ্রাসায় তাঁর
--     'marketing-member' সদস্যপদ বাতিল (admin/marketing-leader রোল অপরিবর্তিত)।
-- ============================================================================
create or replace function public.admin_set_marketing_member_approved(p_id uuid, p_approved boolean)
returns jsonb language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_row public.marketing_members%rowtype;
  v_ok  boolean := coalesce(p_approved, false);
  v_uid uuid;
begin
  if auth.uid() is null then raise exception 'লগইন করা আবশ্যক'; end if;
  select * into v_row from public.marketing_members where id = p_id;
  if v_row.id is null then raise exception 'মার্কেটিং মেম্বার রেজিস্ট্রেশন পাওয়া যায়নি'; end if;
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

  update public.marketing_members
     set approved = v_ok,
         user_id = coalesce(user_id, v_uid)
   where id = p_id;

  if v_uid is not null then
    if v_ok then
      insert into public.memberships (user_id, role, full_name)
      values (v_uid, 'marketing-member', coalesce(nullif(btrim(coalesce(v_row.full_name, '')), ''), 'মার্কেটিং সদস্য'))
      on conflict (user_id) do nothing;
    else
      delete from public.memberships
       where user_id = v_uid
         and role = 'marketing-member';
    end if;
  end if;

  return jsonb_build_object('status', 'success', 'id', p_id, 'approved', v_ok, 'user_id', v_uid);
end $$;

-- এডমিন: রেজিস্ট্রেশন করা ইমেইল থেকে auth অ্যাকাউন্ট ও membership স্বয়ংক্রিয়ভাবে লিংক করা
create or replace function public.admin_sync_marketing_member_accounts()
returns jsonb language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'লগইন করা আবশ্যক'; end if;
  if not public.is_admin() then
    raise exception 'মার্কেটিং মেম্বার অ্যাকাউন্ট লিংক করার অধিকার শুধু admin-এর';
  end if;

  update public.marketing_members mm
     set user_id = u.id
    from auth.users u
   where lower(u.email) = lower(mm.email)
     and mm.user_id is distinct from u.id;

  -- গুরুত্বপূর্ণ: শুধু admin-অনুমোদিত (approved) আবেদনের সদস্যপদ তৈরি হয়।
  -- আগে pending আবেদনকারীরাও পেজ খুললেই ড্যাশবোর্ড অ্যাক্সেস পেয়ে যেত।
  insert into public.memberships (user_id, role, full_name)
  select distinct on (u.id) u.id, 'marketing-member', mm.full_name
    from public.marketing_members mm
    join auth.users u on lower(u.email) = lower(mm.email)
   where mm.approved
   order by u.id, mm.created_at desc
  on conflict (user_id) do nothing;

  -- আগে এই RPC সব রেজিস্ট্রেশন (পুরো তালিকা) ফেরত দিত; এখন শুধু স্ট্যাটাস
  -- ফেরত দেয় — তালিকা সার্ভার-সাইড পেজিনেশন RPC
  -- (admin_marketing_members_page) থেকে আসে, একবারে সব ডাটা নয়।
  return jsonb_build_object('status', 'success');
end $$;

grant execute on function public.admin_sync_marketing_member_accounts() to authenticated;

-- এডমিন: তথ্য সম্পাদনা ও মুছে ফেলা
create or replace function public.admin_update_marketing_member(
  p_id uuid,
  p_email text,
  p_full_name text,
  p_phone text,
  p_whatsapp text default '',
  p_social_profile text default '',
  p_facebook_link text default '',
  p_payout_operator text default '',
  p_payout_number text default '',
  p_upazila text default '',
  p_district text default ''
)
returns jsonb language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_row  public.marketing_members%rowtype;
  v_data jsonb;
begin
  if auth.uid() is null then raise exception 'লগইন করা আবশ্যক'; end if;
  select * into v_row from public.marketing_members where id = p_id;
  if v_row.id is null then raise exception 'মার্কেটিং মেম্বার পাওয়া যায়নি'; end if;
  if not public.is_admin() then
    raise exception 'তথ্য সম্পাদনার অধিকার শুধু admin-এর';
  end if;

  v_data := public._marketing_member_validate(
    p_email, p_full_name, p_phone, p_whatsapp, p_social_profile,
    p_facebook_link, p_payout_operator, p_payout_number, p_upazila, p_district
  );

  if exists (
    select 1 from public.marketing_members
     where lower(email) = v_data->>'email'
       and id <> p_id
  ) then
    raise exception 'এই ইমেইল অন্য একজন ব্যবহার করছে।';
  end if;

  update public.marketing_members
     set email = v_data->>'email',
         full_name = v_data->>'full_name',
         phone = v_data->>'phone',
         whatsapp = nullif(v_data->>'whatsapp', ''),
         social_profile = nullif(v_data->>'social_profile', ''),
         facebook_link = nullif(v_data->>'facebook_link', ''),
         payout_operator = v_data->>'payout_operator',
         payout_number = v_data->>'payout_number',
         upazila = v_data->>'upazila',
         district = v_data->>'district'
   where id = p_id;

  return jsonb_build_object('status', 'success');
end $$;

create or replace function public.admin_delete_marketing_member(p_id uuid)
returns jsonb language plpgsql security definer
set search_path = public, pg_catalog
as $$
begin
  if auth.uid() is null then raise exception 'লগইন করা আবশ্যক'; end if;
  if not exists (select 1 from public.marketing_members where id = p_id) then
    raise exception 'মার্কেটিং মেম্বার পাওয়া যায়নি';
  end if;
  if not public.is_admin() then
    raise exception 'মুছে ফেলার অধিকার শুধু admin-এর';
  end if;
  delete from public.marketing_members where id = p_id;
  return jsonb_build_object('status', 'success');
end $$;

revoke all on function public.register_marketing_member(text, text, text, text, text, text, text, text, text, text, text)
  from public, anon;
grant execute on function public.register_marketing_member(text, text, text, text, text, text, text, text, text, text, text)
  to anon, authenticated;
grant execute on function public.admin_set_marketing_member_approved(uuid, boolean) to authenticated;
grant execute on function public.check_marketing_member_email(text) to anon, authenticated;
grant execute on function public.admin_update_marketing_member(uuid, text, text, text, text, text, text, text, text, text, text)
  to authenticated;
grant execute on function public.admin_delete_marketing_member(uuid) to authenticated;

-- এডমিন: সদস্যকে ডাটাবেসের সব জায়গা থেকে পূর্ণভাবে মুছে ফেলা
-- (marketing_members, marketing_profiles, withdrawals/requests, ustaza_profiles,
--  memberships এবং auth.users অ্যাকাউন্ট — auth.users-এ restrict FK থাকা
--  created_by/entered_by চলমান admin-এ সরিয়ে দেওয়া হয়)।
create or replace function public.admin_purge_marketing_member(
  p_marketing_member_id uuid default null,
  p_user_id             uuid default null,
  p_email               text default ''
)
returns jsonb language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid          uuid := auth.uid();
  v_target       uuid := p_user_id;
  v_email        text := lower(btrim(coalesce(p_email, '')));
  v_mm           public.marketing_members%rowtype;
  v_auth_deleted boolean := false;
begin
  if v_uid is null then raise exception 'লগইন করা আবশ্যক'; end if;
  if not public.is_admin() then
    raise exception 'সদস্য মুছে ফেলার অধিকার শুধু admin-এর';
  end if;

  if p_marketing_member_id is not null then
    select * into v_mm from public.marketing_members
     where id = p_marketing_member_id;
    if v_mm.id is null then raise exception 'মার্কেটিং মেম্বার পাওয়া যায়নি'; end if;
    if v_target is null then v_target := v_mm.user_id; end if;
    if v_email = '' then v_email := lower(btrim(coalesce(v_mm.email, ''))); end if;
  end if;

  if v_target is null and v_email <> '' then
    select u.id into v_target from auth.users u
     where lower(u.email) = v_email limit 1;
  end if;

  if v_target is null and p_marketing_member_id is null then
    raise exception 'সদস্য পাওয়া যায়নি';
  end if;

  -- এই RPC শুধু মার্কেটিং সদস্য/লিডার মুছবে। আগে তিন/উস্তাজা/admin-এর
  -- সদস্যপদও এখান দিয়ে auth অ্যাকাউন্টসহ মুছে ফেলা যেত।
  if v_target is not null and not exists (
    select 1 from public.memberships m
     where m.user_id = v_target
       and m.role in ('marketing-member', 'marketing-leader')
  ) and not exists (
    select 1 from public.marketing_members mm
     where (mm.user_id = v_target
            or (v_email <> '' and lower(mm.email) = v_email))
  ) then
    raise exception 'এই সদস্য মার্কেটিং সদস্য নন — মার্কেটিং তালিকা থেকে মুছে ফেলা যাবে না';
  end if;
  if v_target = v_uid then
    raise exception 'নিজের অ্যাকাউন্ট মুছে ফেলা যাবে না';
  end if;
  if v_target is not null and v_email = '' then
    select lower(u.email) into v_email from auth.users u where u.id = v_target;
  end if;

  if v_target is not null and not exists (
    select 1 from public.memberships m
     where m.user_id = v_target
  ) and not exists (
    select 1 from public.marketing_members mm
     where (mm.user_id = v_target
            or (v_email <> '' and lower(mm.email) = v_email))
  ) then
    raise exception 'এই মাদ্রাসায় সদস্য পাওয়া যায়নি';
  end if;

  if v_target is not null then
    -- এই সদস্যের অধীনে থাকা মেম্বারদের leader_id ফাঁকা করা
    update public.marketing_profiles
       set leader_id = null
     where leader_id = v_target;

    delete from public.marketing_withdrawal_requests
     where user_id = v_target;
    delete from public.marketing_withdrawals
     where user_id = v_target;
    delete from public.marketing_profiles
     where user_id = v_target;

    delete from public.marketing_members
     where (user_id = v_target
            or (v_email <> '' and lower(email) = v_email)
            or (p_marketing_member_id is not null and id = p_marketing_member_id));
    -- অন্য মাদ্রাসায় অ্যাকাউন্ট-লিংকড অবশিষ্ট রো (user_id null হয়ে থাকা রোধ)
    delete from public.marketing_members where user_id = v_target;
    delete from public.ustaza_profiles where user_id = v_target;

    delete from public.memberships
     where user_id = v_target;

    -- auth.users-এর restrict FK রেফারেন্সগুলো চলমান admin-এ সরানো
    if to_regclass('public.result_sheets') is not null then
      execute 'update public.result_sheets set created_by = $1 where created_by = $2'
        using v_uid, v_target;
    end if;
    if to_regclass('public.result_marks') is not null then
      execute 'update public.result_marks set entered_by = $1 where entered_by = $2'
        using v_uid, v_target;
    end if;

    delete from auth.users where id = v_target;
    v_auth_deleted := true;
  else
    -- অ্যাকাউন্ট নেই শুধু মার্কেটিং মেম্বার রেজিস্ট্রেশন রো
    delete from public.marketing_members
     where id = p_marketing_member_id;
  end if;

  return jsonb_build_object('status', 'success', 'auth_deleted', v_auth_deleted);
end $$;

grant execute on function public.admin_purge_marketing_member(uuid, uuid, text) to authenticated;


-- ============================================================================
-- ভাগ ৯: পুরনো Resend/pg_net ভিত্তিক ইমেইল OTP অবকাঠামো অপসারণ
--         (ইমেইল এখন Supabase Auth-এর ইমেইল OTP দিয়েই পাঠানো ও যাচাই হয়)
-- ============================================================================

drop function if exists public.request_marketing_email_code(text);
drop function if exists public.verify_marketing_email_code(text, text);
drop function if exists public.admin_get_marketing_email_settings(uuid);
drop function if exists public.admin_set_marketing_email_settings(uuid, text, text, text, boolean);
drop table if exists public.marketing_email_verifications;
drop table if exists public.marketing_email_settings;
drop function if exists public._marketing_default_madrasa();


-- ============================================================================
-- ভাগ ১০: মার্কেটিং মেম্বার পেজ — সার্ভার-সাইড ফিল্টার, সার্চ ও পেজিনেশন
--         (একবারে সব ডাটা নয়; শুধু প্রয়োজনীয় পেজ + ফিল্টার অনুযায়ী সারি)
-- ============================================================================

create index if not exists marketing_profiles_role_kind_idx
  on public.marketing_profiles (role_kind);

-- ফিল্টার ড্রপডাউনের জন্য শুধু লিডারদের তালিকা (admin-only)
create or replace function public.admin_marketing_leaders()
returns jsonb language plpgsql security definer stable
set search_path = public, pg_catalog
as $$
begin
  if auth.uid() is null then raise exception 'লগইন করা আবশ্যক'; end if;
  if not public.is_admin() then
    raise exception 'মার্কেটিং লিডার দেখার অধিকার শুধু admin-এর';
  end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'user_id', mp.user_id,
      'name', coalesce((
        select nullif(btrim(m.full_name), '')
          from public.memberships m
         where m.user_id = mp.user_id
         limit 1
      ), 'লিডার'),
      'referral_code', mp.referral_code,
      'commission_percent', mp.commission_percent
    ) order by mp.created_at)
    from public.marketing_profiles mp
    where mp.role_kind = 'leader'
  ), '[]'::jsonb);
end $$;

-- মেম্বার তালিকা — এক পেজ (limit/offset) + মোট সংখ্যা; ফিল্টার: স্ট্যাটাস,
-- মার্কেটিং লিডার (অথবা 'none'), ভূমিকা (leader/member/none) ও সার্চ।
-- তালিকায় রেজিস্ট্রেশন (marketing_members) এবং রেজিস্ট্রেশন-বিহীন সদস্যপদ
-- (memberships + marketing_profiles) একসাথে আসে — আগের ক্লায়েন্ট-সাইড
-- combinedRows()-এর মতোই, তবে এখন ডাটাবেসেই ছাঁকা ও পেজ করা হয়।
-- কোনো মার্কেটিং লিডার নির্বাচন করলে তার অধীনে থাকা মেম্বারদের সাথে লিডার
-- নিজেও তালিকায় আসে এবং সবার প্রথমে থাকে।
create or replace function public.admin_marketing_members_page(
  p_status    text default '',
  p_leader_id text default '',
  p_role_kind text default '',
  p_search    text default '',
  p_limit     int  default 25,
  p_offset    int  default 0
)
returns jsonb language plpgsql security definer stable
set search_path = public, pg_catalog
as $$
declare
  v_status      text := lower(btrim(coalesce(p_status, '')));
  v_role        text := lower(btrim(coalesce(p_role_kind, '')));
  v_leader_raw  text := lower(btrim(coalesce(p_leader_id, '')));
  v_leader_none boolean := (lower(btrim(coalesce(p_leader_id, ''))) = 'none');
  v_leader      uuid := null;
  v_search      text := lower(btrim(coalesce(p_search, '')));
  v_digits      text;
  v_limit       int := greatest(1, least(coalesce(p_limit, 25), 100));
  v_offset      int := greatest(0, coalesce(p_offset, 0));
  v_total       int := 0;
  v_rows        jsonb := '[]'::jsonb;
begin
  if auth.uid() is null then raise exception 'লগইন করা আবশ্যক'; end if;
  if not public.is_admin() then
    raise exception 'মার্কেটিং মেম্বার দেখার অধিকার শুধু admin-এর';
  end if;
  if v_status not in ('', 'pending', 'approved') then
    raise exception 'স্ট্যাটাস সঠিক নয়';
  end if;
  if v_role not in ('', 'leader', 'member', 'none') then
    raise exception 'ভূমিকা সঠিক নয়';
  end if;
  if v_leader_raw <> '' and not v_leader_none then
    begin
      v_leader := v_leader_raw::uuid;
    exception when others then
      raise exception 'লিডার সঠিক নয়';
    end;
  end if;
  v_digits := regexp_replace(
    translate(v_search, '০১২৩৪৫৬৭৮৯', '0123456789'),
    '[^0-9]', '', 'g');

  with mm as (
    select m.*, coalesce(m.user_id, u.id) as resolved_uid
      from public.marketing_members m
      left join auth.users u on lower(u.email) = lower(m.email)
  ),
  all_rows as (
    select
      mm.id,
      mm.resolved_uid as user_id,
      mm.full_name,
      nullif(btrim(mm.email), '') as email,
      nullif(btrim(mm.phone), '') as phone,
      nullif(btrim(mm.whatsapp), '') as whatsapp,
      nullif(btrim(mm.social_profile), '') as social_profile,
      nullif(btrim(mm.facebook_link), '') as facebook_link,
      nullif(btrim(mm.payout_operator), '') as payout_operator,
      nullif(btrim(mm.payout_number), '') as payout_number,
      nullif(btrim(mm.upazila), '') as upazila,
      nullif(btrim(mm.district), '') as district,
      mm.created_at,
      null::timestamptz as joined_at,
      mm.approved,
      (case when coalesce(mm.approved, false) then 'approved' else 'pending' end) as row_status,
      mem.role as membership_role,
      mp.role_kind,
      mp.referral_code,
      mp.commission_percent,
      mp.leader_id,
      (select nullif(btrim(l.full_name), '')
         from public.memberships l
        where l.user_id = mp.leader_id
        limit 1) as leader_name
      from mm
      left join public.memberships mem on mem.user_id = mm.resolved_uid
      left join public.marketing_profiles mp on mp.user_id = mm.resolved_uid

    union all

    select
      null::uuid,
      mem.user_id,
      coalesce(nullif(btrim(mem.full_name), ''), nullif(btrim(u.email), ''), 'মার্কেটিং সদস্য'),
      nullif(btrim(u.email), ''),
      null::text, null::text, null::text, null::text, null::text, null::text,
      null::text, null::text,
      mem.joined_at,
      mem.joined_at,
      null::boolean,
      'approved',
      mem.role,
      mp.role_kind,
      mp.referral_code,
      mp.commission_percent,
      mp.leader_id,
      (select nullif(btrim(l.full_name), '')
         from public.memberships l
        where l.user_id = mp.leader_id
        limit 1) as leader_name
      from public.memberships mem
      join auth.users u on u.id = mem.user_id
      left join public.marketing_profiles mp on mp.user_id = mem.user_id
     where not exists (
       select 1 from mm where mm.resolved_uid = mem.user_id
     )
  ),
  filtered as (
    select a.*
      from all_rows a
     where (v_status = '' or a.row_status = v_status)
       and (v_role = ''
            or (v_role = 'none' and a.role_kind is null)
            or a.role_kind = v_role)
       and (v_leader_raw = ''
            or (v_leader_none and a.leader_id is null)
            or (v_leader is not null
                and (a.leader_id = v_leader or a.user_id = v_leader)))
       and (v_search = ''
            or a.full_name ilike '%' || v_search || '%'
            or coalesce(a.email, '') ilike '%' || v_search || '%'
            or coalesce(a.upazila, '') ilike '%' || v_search || '%'
            or coalesce(a.district, '') ilike '%' || v_search || '%'
            or coalesce(a.referral_code, '') ilike '%' || v_search || '%'
            or (v_digits <> ''
                and regexp_replace(coalesce(a.phone, ''), '[^0-9]', '', 'g')
                    like '%' || v_digits || '%'))
  ),
  page as (
    select * from filtered
     order by case when v_leader is not null and user_id = v_leader then 0 else 1 end,
              created_at desc nulls last,
              coalesce(user_id::text, email, id::text)
     limit v_limit offset v_offset
  )
  select
    (select count(*)::int from filtered),
    coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id,
        'user_id', t.user_id,
        'full_name', t.full_name,
        'email', coalesce(t.email, ''),
        'phone', coalesce(t.phone, ''),
        'whatsapp', coalesce(t.whatsapp, ''),
        'social_profile', coalesce(t.social_profile, ''),
        'facebook_link', coalesce(t.facebook_link, ''),
        'payout_operator', coalesce(t.payout_operator, ''),
        'payout_number', coalesce(t.payout_number, ''),
        'upazila', coalesce(t.upazila, ''),
        'district', coalesce(t.district, ''),
        'created_at', t.created_at,
        'joined_at', coalesce(t.joined_at, t.created_at),
        'approved', t.approved,
        'membership_role', coalesce(t.membership_role, ''),
        'marketing_profile', case when t.role_kind is null then null else jsonb_build_object(
          'role_kind', t.role_kind,
          'referral_code', coalesce(t.referral_code, ''),
          'commission_percent', coalesce(t.commission_percent, 0),
          'leader_id', t.leader_id,
          'leader_name', coalesce(t.leader_name, '')
        ) end
      ) order by case when v_leader is not null and t.user_id = v_leader then 0 else 1 end,
                 t.created_at desc nulls last,
                 coalesce(t.user_id::text, t.email, t.id::text))
      from page t
    ), '[]'::jsonb)
  into v_total, v_rows;

  return jsonb_build_object('total', v_total, 'rows', v_rows);
end $$;

-- উত্তোলনের অনুরোধ তালিকা — এক পেজ + মোট সংখ্যা; স্ট্যাটাস ফিল্টার
-- (ডিফল্ট pending; '' = সব) ও নাম/ইমেইল/ফোন/রেফারেল কোড দিয়ে সার্চ।
create or replace function public.admin_marketing_withdrawals_page(
  p_status text default 'pending',
  p_search text default '',
  p_limit  int  default 25,
  p_offset int  default 0
)
returns jsonb language plpgsql security definer stable
set search_path = public, pg_catalog
as $$
declare
  v_status text := lower(btrim(coalesce(p_status, '')));
  v_search text := lower(btrim(coalesce(p_search, '')));
  v_digits text;
  v_limit  int := greatest(1, least(coalesce(p_limit, 25), 100));
  v_offset int := greatest(0, coalesce(p_offset, 0));
  v_total  int := 0;
  v_rows   jsonb := '[]'::jsonb;
begin
  if auth.uid() is null then raise exception 'লগইন করা আবশ্যক'; end if;
  if not public.is_admin() then
    raise exception 'উত্তোলনের অনুরোধ দেখার অধিকার শুধু admin-এর';
  end if;
  if v_status not in ('', 'pending', 'processing', 'approved', 'rejected', 'cancelled') then
    raise exception 'স্ট্যাটাস সঠিক নয়';
  end if;
  v_digits := regexp_replace(
    translate(v_search, '০১২৩৪৫৬৭৮৯', '0123456789'),
    '[^0-9]', '', 'g');

  with base as (
    select
      q.id,
      q.user_id,
      q.amount,
      q.note,
      q.status,
      q.admin_note,
      q.sender_number,
      q.transaction_id,
      q.accepted_at,
      q.cancelled_at,
      q.withdrawal_source,
      q.withdrawal_id,
      q.expense_spend_id,
      q.linked_ustaza_request_id,
      q.created_at,
      q.processed_at,
      coalesce(
        nullif(btrim(m.full_name), ''),
        nullif(btrim(mm_user.full_name), ''),
        nullif(btrim(mm_email.full_name), ''),
        '-') as name,
      coalesce(
        nullif(btrim(mm_user.email), ''),
        nullif(btrim(mm_email.email), ''),
        nullif(btrim(u.email), ''),
        '') as email,
      coalesce(
        nullif(btrim(mm_user.phone), ''),
        nullif(btrim(mm_email.phone), ''),
        '') as phone,
      coalesce(mp.referral_code, '') as referral_code
      from public.marketing_withdrawal_requests q
      left join auth.users u on u.id = q.user_id
      left join public.memberships m on m.user_id = q.user_id
      left join lateral (
        select x.full_name, x.email, x.phone
          from public.marketing_members x
         where x.user_id = q.user_id
         order by x.created_at desc
         limit 1
      ) mm_user on true
      left join lateral (
        select x.full_name, x.email, x.phone
          from public.marketing_members x
         where lower(x.email) = lower(coalesce(u.email, ''))
         order by x.created_at desc
         limit 1
      ) mm_email on true
      left join lateral (
        select p.referral_code
          from public.marketing_profiles p
         where p.user_id = q.user_id
         limit 1
      ) mp on true
  ),
  filtered as (
    select b.*
      from base b
     where (v_status = '' or b.status = v_status)
       and (v_search = ''
            or b.name ilike '%' || v_search || '%'
            or b.email ilike '%' || v_search || '%'
            or b.referral_code ilike '%' || v_search || '%'
            or (v_digits <> ''
                and regexp_replace(b.phone, '[^0-9]', '', 'g')
                    like '%' || v_digits || '%'))
  ),
  page as (
    select * from filtered
     order by created_at desc, id
     limit v_limit offset v_offset
  )
  select
    (select count(*)::int from filtered),
    coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id,
        'user_id', t.user_id,
        'name', t.name,
        'email', t.email,
        'phone', t.phone,
        'referral_code', t.referral_code,
        'amount', t.amount,
        'note', t.note,
        'status', t.status,
        'admin_note', t.admin_note,
        'sender_number', t.sender_number,
        'transaction_id', t.transaction_id,
        'accepted_at', t.accepted_at,
        'cancelled_at', t.cancelled_at,
        'withdrawal_source', t.withdrawal_source,
        'withdrawal_id', t.withdrawal_id,
        'expense_spend_id', t.expense_spend_id,
        'linked_ustaza_request_id', t.linked_ustaza_request_id,
        'created_at', t.created_at,
        'processed_at', t.processed_at,
        -- ওই সদস্যের বর্তমান হিসাবের ব্যালেন্স (sql/expenses.sql-এর
        -- _user_account_balance — মার্কেটিং/হাদিয়া/ভর্তি আয় থেকে উত্তোলন ও
        -- অপেক্ষমাণ অনুরোধ বাদ)
        'balance', public._user_account_balance(t.user_id)
      ) order by t.created_at desc, t.id)
      from page t
    ), '[]'::jsonb)
  into v_total, v_rows;

  return jsonb_build_object('total', v_total, 'rows', v_rows);
end $$;

-- ব্যাচভিত্তিক মেম্বার আয় — একজন admin পেজ থেকে: নির্বাচিত ব্যাচে (অথবা সব
-- ব্যাচে) কোন মেম্বার কত টাকা কমিশন পেয়েছে (শুধু payment_status = 'received'
-- ভর্তি — marketing_ledger()-এর মতোই) তার তালিকা, মোট ও সার্চ।
--   p_batch_id : '' = সব ব্যাচ, নাহলে ওই ব্যাচের id
--   p_search   : মেম্বার/লিডারের নাম বা রেফারেল কোড
--   p_limit/p_offset : সার্ভার-সাইড পেজিনেশন (সর্বোচ্চ ১০০)
create or replace function public.admin_marketing_batch_earnings_page(
  p_batch_id text default '',
  p_search   text default '',
  p_limit    int  default 25,
  p_offset   int  default 0
)
returns jsonb language plpgsql security definer stable
set search_path = public, pg_catalog
as $$
declare
  v_batch_raw text := btrim(coalesce(p_batch_id, ''));
  v_batch     uuid := null;
  v_search    text := lower(btrim(coalesce(p_search, '')));
  v_limit     int := greatest(1, least(coalesce(p_limit, 25), 100));
  v_offset    int := greatest(0, coalesce(p_offset, 0));
  v_total     int := 0;
  v_rows      jsonb := '[]'::jsonb;
  v_total_all numeric := 0;
begin
  if auth.uid() is null then raise exception 'লগইন করা আবশ্যক'; end if;
  if not public.is_admin() then
    raise exception 'মেম্বারদের আয় দেখার অধিকার শুধু admin-এর';
  end if;
  if v_batch_raw <> '' then
    begin
      v_batch := v_batch_raw::uuid;
    exception when others then
      raise exception 'ব্যাচ সঠিক নয়';
    end;
  end if;

  with led as (
    select l.earner_id, l.commission, l.batch_id, l.batch_name
      from public.marketing_ledger() l
     where v_batch is null or l.batch_id = v_batch
  ),
  grouped as (
    select
      earn.earner_id,
      coalesce(nullif(btrim(mem.full_name), ''), 'মার্কেটিং সদস্য') as name,
      coalesce(prof.referral_code, '') as referral_code,
      coalesce(prof.role_kind, '') as role_kind,
      sum(earn.commission) as commission,
      count(*)::int as entry_count
    from led earn
    left join lateral (
      select mm.full_name
        from public.memberships mm
       where mm.user_id = earn.earner_id
       limit 1
    ) mem on true
    left join lateral (
      select x.referral_code, x.role_kind
        from public.marketing_profiles x
       where x.user_id = earn.earner_id
       limit 1
    ) prof on true
    group by earn.earner_id, mem.full_name, prof.referral_code, prof.role_kind
  ),
  filtered as (
    select g.*
      from grouped g
     where v_search = ''
        or g.name ilike '%' || v_search || '%'
        or g.referral_code ilike '%' || v_search || '%'
  ),
  page as (
    select * from filtered
     order by commission desc, name
     limit v_limit offset v_offset
  )
  select
    (select count(*)::int from filtered),
    coalesce((select sum(commission) from filtered), 0),
    coalesce((
      select jsonb_agg(jsonb_build_object(
        'user_id', t.earner_id,
        'name', t.name,
        'referral_code', t.referral_code,
        'role_kind', t.role_kind,
        'commission', round(coalesce(t.commission, 0), 2),
        'entries', t.entry_count
      ) order by t.commission desc, t.name)
      from page t
    ), '[]'::jsonb)
  into v_total, v_total_all, v_rows;

  return jsonb_build_object(
    'total', v_total,
    'total_amount', round(coalesce(v_total_all, 0), 2),
    'rows', v_rows
  );
end $$;

revoke all on function public.admin_marketing_leaders() from public, anon;
revoke all on function public.admin_marketing_members_page(text, text, text, text, int, int) from public, anon;
revoke all on function public.admin_marketing_withdrawals_page(text, text, int, int) from public, anon;
revoke all on function public.admin_marketing_batch_earnings_page(text, text, int, int) from public, anon;
grant execute on function public.admin_marketing_leaders() to authenticated;
grant execute on function public.admin_marketing_members_page(text, text, text, text, int, int) to authenticated;
grant execute on function public.admin_marketing_withdrawals_page(text, text, int, int) to authenticated;
grant execute on function public.admin_marketing_batch_earnings_page(text, text, int, int) to authenticated;

-- নতুন RPC/টেবিল PostgREST-এর schema cache-এ সঙ্গে সঙ্গে দেখানোর জন্য
notify pgrst, 'reload schema';
