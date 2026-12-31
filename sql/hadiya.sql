-- ইক্বরা ইসলামিক মাদরাসা — হাদিয়া (মাসিক পেমেন্ট) সাবমিশন (Supabase backend)
-- চালানোর ক্রম: base sql/supabase-schema.sql → sql/student-registrations.sql
--               → sql/admissions.sql → sql/marketing.sql → এই ফাইল।
-- পুনরায় চালানো নিরাপদ (additive, idempotent)।
--
-- কী করে:
--   • hadiya_submissions টেবিল — ল্যান্ডিং পেজের হাদিয়া ফর্মের সব তথ্য
--     (Admission ID, ব্যাচ, মাস, পেমেন্ট মাধ্যম, অ্যাকাউন্ট নাম্বার, Trx ID,
--     পরিমাণ, মতামত, হাদিয়া আইডি IIM-HAD-#######) Supabase-এ সংরক্ষণ করে।
--   • register_hadiya() — পাবলিক (anon/authenticated) RPC; Admission ID
--     backend-এ যাচাই করে student_admissions থেকে madrasa ও ব্যাচ নির্ধারণ করে,
--     নতুন হাদিয়া আইডি তৈরি করে সারি যোগ করে।
--   • RLS: শুধু admin এই টেবিল পড়তে পারে; লেখা শুধু RPC-র মাধ্যমে।
--   • ড্যাশবোর্ড ব্যবস্থাপনা (/dashboard/hadiya/): admin-only RPC
--     admin_update_hadiya(), admin_set_hadiya_status() ও admin_delete_hadiya()।
--   • ভাগ ৩ — উস্তাজার আয় ও উত্তোলনের অনুরোধ: ustaza_hadiya_shares (শতাংশ),
--     ustaza_withdrawals ও ustaza_withdrawal_requests; উস্তাজা শুধু নিজের
--     ব্যাচের যাচাইকৃত হাদিয়া থেকে নিজের পাওনা অংশ দেখেন ও তোলার অনুরোধ করেন,
--     admin অনুরোধ অনুযায়ী টাকা দিয়ে সম্পন্ন করেন এবং পাঠানো নম্বর/Trx ID দেন।

create table if not exists public.hadiya_submissions (
  id                  uuid primary key default gen_random_uuid(),
  hadiya_id           text not null unique,
  admission_row_id    uuid references public.student_admissions(id) on delete set null,
  admission_id        text not null,
  batch_id            uuid references public.batches(id) on delete set null,
  batch_name          text,
  month               text not null check (char_length(btrim(month)) between 1 and 40),
  payment_method      text not null check (payment_method in ('বিকাশ', 'নগদ', 'অন্য')),
  payment_method_name text,
  account_number      text not null check (char_length(btrim(account_number)) between 11 and 20),
  trx_id              text,
  amount              numeric(12,2) not null check (amount > 0),
  opinion             text,
  status              text not null default 'pending'
                      check (status in ('pending', 'verified', 'rejected')),
  created_at          timestamptz not null default now()
);

create index if not exists hadiya_submissions_created_idx
  on public.hadiya_submissions (created_at desc);
create index if not exists hadiya_submissions_admission_idx
  on public.hadiya_submissions (admission_id);
create index if not exists hadiya_submissions_status_idx
  on public.hadiya_submissions (status);

create sequence if not exists public.hadiya_submissions_seq;

alter table public.hadiya_submissions enable row level security;

drop policy if exists "hadiya submissions read" on public.hadiya_submissions;
create policy "hadiya submissions read" on public.hadiya_submissions
  for select to authenticated
  using (public.is_admin());

revoke all on public.hadiya_submissions from anon;
revoke insert, update, delete on public.hadiya_submissions from authenticated;
grant select on public.hadiya_submissions to authenticated;

-- পাবলিক হাদিয়া জমা RPC (ল্যান্ডিং পেজের হাদিয়া ফর্ম থেকে)
create or replace function public.register_hadiya(
  p_admission_id       text,
  p_month              text,
  p_payment_method     text,
  p_payment_method_name text default '',
  p_account_number     text default '',
  p_trx_id             text default '',
  p_amount             numeric default 0,
  p_opinion            text default '',
  p_turnstile_token    text default ''
)
returns jsonb language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_adm_code text := upper(btrim(coalesce(p_admission_id, '')));
  v_month    text := btrim(coalesce(p_month, ''));
  v_method   text := btrim(coalesce(p_payment_method, ''));
  v_method_name text := btrim(coalesce(p_payment_method_name, ''));
  v_account  text := regexp_replace(coalesce(p_account_number, ''), '[^0-9+]', '', 'g');
  v_trx      text := btrim(coalesce(p_trx_id, ''));
  v_opinion  text := btrim(coalesce(p_opinion, ''));
  v_amount   numeric := round(coalesce(p_amount, 0), 2);
  v_adm      public.student_admissions%rowtype;
  v_batch    public.batches%rowtype;
  v_hadiya_id text;
  v_row_id   uuid;
  /* মাসের তালিকায় 'অন্য' বেছে নিলে Admission ID লাগে না (ব্যাচ/শিক্ষার্থী ছাড়া
     এন্ট্রি); অন্য কোনো মাস বেছে নিলে Admission ID আবশ্যক। */
  v_other    boolean := (v_month = 'অন্য');
begin
  -- CAPTCHA টোকেন সার্ভারে যাচাই (sql/registration-security.sql)
  perform public._turnstile_verify(p_turnstile_token);

  if not v_other and v_adm_code = '' then
    raise exception 'Admission ID আবশ্যক।';
  end if;

  if v_adm_code <> '' then
    select * into v_adm
      from public.student_admissions
     where upper(btrim(admission_id)) = v_adm_code
     limit 1;
    if v_adm.id is null then
      raise exception 'এই Admission ID খুঁজে পাওয়া যায়নি — সঠিক Admission ID দিন।';
    end if;

    -- একই Admission ID থেকে ১০ মিনিটে সর্বোচ্চ ৫টি হাদিয়া জমা
    if public._throttle_limit('had:' || v_adm.id::text, 5, interval '10 minutes') then
      raise exception 'এই Admission ID থেকে খুব বেশি হাদিয়া জমা হয়েছে — কিছুক্ষণ পরে আবার চেষ্টা করুন।';
    end if;

    select * into v_batch from public.batches where id = v_adm.batch_id;
  end if;

  if v_month = '' then
    raise exception 'মাস নির্বাচন করুন।';
  end if;
  if char_length(v_month) > 40 then
    raise exception 'মাসের নাম সঠিক নয়।';
  end if;

  if v_method not in ('বিকাশ', 'নগদ', 'অন্য') then
    raise exception 'পেমেন্ট মাধ্যম নির্বাচন করুন।';
  end if;
  if v_method = 'অন্য' and v_method_name = '' then
    raise exception 'পেমেন্ট মাধ্যমের নাম লিখুন।';
  end if;
  if char_length(v_method_name) > 100 then
    raise exception 'পেমেন্ট মাধ্যমের নাম অতিরিক্ত বড়।';
  end if;

  if v_account !~ '^(?:\+?880|0)1[3-9][0-9]{8}$' then
    raise exception 'সঠিক বিকাশ/অ্যাকাউন্ট নাম্বার দিন (যেমনঃ 01XXXXXXXXX)।';
  end if;
  if char_length(v_trx) > 100 then
    raise exception 'Trx ID অতিরিক্ত বড়।';
  end if;
  if v_amount <= 0 then
    raise exception 'হাদিয়ার পরিমাণ দিন।';
  end if;
  if v_amount > 1000000 then
    raise exception 'হাদিয়ার পরিমাণ অতিরিক্ত বড়।';
  end if;
  if char_length(v_opinion) > 2000 then
    raise exception 'মতামত অতিরিক্ত বড়।';
  end if;

  v_hadiya_id := 'IIM-HAD-' || lpad(nextval('public.hadiya_submissions_seq')::text, 7, '0');

  insert into public.hadiya_submissions
    (hadiya_id, admission_row_id, admission_id, batch_id, batch_name, month, payment_method, payment_method_name, account_number, trx_id, amount, opinion)
  values
    (v_hadiya_id, v_adm.id, coalesce(v_adm.admission_id, ''), v_adm.batch_id, coalesce(v_batch.name, ''), v_month, v_method, nullif(v_method_name, ''), v_account, nullif(v_trx, ''), v_amount, v_opinion)
  returning id into v_row_id;

  return jsonb_build_object(
    'status', 'success',
    'hadiyaId', v_hadiya_id,
    'admissionId', coalesce(v_adm.admission_id, ''),
    'batch_name', coalesce(v_batch.name, ''),
    'whatsapp_group_link', v_batch.whatsapp_group_link,
    'messenger_group_link', v_batch.messenger_group_link
  );
end $$;

revoke all on function public.register_hadiya(text, text, text, text, text, text, numeric, text, text)
  from public;
grant execute on function public.register_hadiya(text, text, text, text, text, text, numeric, text, text)
  to anon, authenticated;


-- ============================================================================
-- ভাগ ২: ড্যাশবোর্ড ব্যবস্থাপনা (শুধু admin)
-- ============================================================================

-- যাচাইয়ের সময়/ব্যবহারকারী ও সর্বশেষ পরিবর্তনের সময় সংরক্ষণের কলাম (additive)
alter table public.hadiya_submissions
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists verified_at timestamptz,
  add column if not exists verified_by uuid references auth.users(id) on delete set null;

drop trigger if exists hadiya_submissions_updated_at_trg on public.hadiya_submissions;
create trigger hadiya_submissions_updated_at_trg
  before update on public.hadiya_submissions
  for each row execute function public.set_updated_at();

-- admin_update_hadiya(): হাদিয়া রেকর্ডের তথ্য সম্পাদনা (স্ট্যাটাস আলাদা RPC-তে)
create or replace function public.admin_update_hadiya(
  p_id                  uuid,
  p_month               text,
  p_payment_method      text,
  p_payment_method_name text default '',
  p_account_number      text default '',
  p_trx_id              text default '',
  p_amount              numeric default 0,
  p_opinion             text default ''
)
returns jsonb language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_row        public.hadiya_submissions%rowtype;
  v_month      text := btrim(coalesce(p_month, ''));
  v_method     text := btrim(coalesce(p_payment_method, ''));
  v_method_name text := btrim(coalesce(p_payment_method_name, ''));
  v_account    text;
  v_trx        text := btrim(coalesce(p_trx_id, ''));
  v_opinion    text := btrim(coalesce(p_opinion, ''));
  v_amount     numeric := round(coalesce(p_amount, 0), 2);
begin
  if auth.uid() is null then
    raise exception 'লগইন করা আবশ্যক';
  end if;

  select * into v_row from public.hadiya_submissions where id = p_id for update;
  if v_row.id is null then
    raise exception 'হাদিয়া রেকর্ড পাওয়া যায়নি';
  end if;
  if not public.is_admin() then
    raise exception 'হাদিয়া রেকর্ড সম্পাদনার অধিকার শুধু admin-এর';
  end if;

  if v_month = '' then
    raise exception 'মাস নির্বাচন করুন।';
  end if;
  if char_length(v_month) > 40 then
    raise exception 'মাসের নাম সঠিক নয়।';
  end if;
  if v_method not in ('বিকাশ', 'নগদ', 'অন্য') then
    raise exception 'পেমেন্ট মাধ্যম নির্বাচন করুন।';
  end if;
  if v_method = 'অন্য' and v_method_name = '' then
    raise exception 'পেমেন্ট মাধ্যমের নাম লিখুন।';
  end if;
  if char_length(v_method_name) > 100 then
    raise exception 'পেমেন্ট মাধ্যমের নাম অতিরিক্ত বড়।';
  end if;

  v_account := regexp_replace(
    translate(coalesce(p_account_number, ''), '০১২৩৪৫৬৭৮৯', '0123456789'),
    '[^0-9+]', '', 'g');
  if v_account !~ '^(?:\+?880|0)1[3-9][0-9]{8}$' then
    raise exception 'সঠিক বিকাশ/অ্যাকাউন্ট নাম্বার দিন (যেমনঃ 01XXXXXXXXX)।';
  end if;
  if char_length(v_trx) > 100 then
    raise exception 'Trx ID অতিরিক্ত বড়।';
  end if;
  if v_amount <= 0 then
    raise exception 'হাদিয়ার পরিমাণ দিন।';
  end if;
  if v_amount > 1000000 then
    raise exception 'হাদিয়ার পরিমাণ অতিরিক্ত বড়।';
  end if;
  if char_length(v_opinion) > 2000 then
    raise exception 'মতামত অতিরিক্ত বড়।';
  end if;

  update public.hadiya_submissions
     set month = v_month,
         payment_method = v_method,
         payment_method_name = nullif(v_method_name, ''),
         account_number = v_account,
         trx_id = nullif(v_trx, ''),
         amount = v_amount,
         opinion = v_opinion
   where id = v_row.id;

  return jsonb_build_object(
    'status', 'success',
    'hadiyaId', v_row.hadiya_id,
    'message', 'হাদিয়া রেকর্ড সংরক্ষণ হয়েছে।'
  );
end $$;

-- admin_register_hadiya(): ড্যাশবোর্ড থেকে নতুন হাদিয়া জমা যোগ করা (শুধু admin)।
-- Admission ID থেকে শিক্ষার্থী ও ব্যাচ নির্ধারণ করে নতুন হাদিয়া রেকর্ড তৈরি করে।
drop function if exists public.admin_register_hadiya(text, text, text, text, text, text, numeric, text, text);

create or replace function public.admin_register_hadiya(
  p_admission_id       text,
  p_month              text,
  p_payment_method     text,
  p_payment_method_name text default '',
  p_account_number     text default '',
  p_trx_id             text default '',
  p_amount             numeric default 0,
  p_opinion            text default '',
  p_status             text default 'pending'
)
returns jsonb language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_adm_code text := upper(btrim(coalesce(p_admission_id, '')));
  v_month    text := btrim(coalesce(p_month, ''));
  v_method   text := btrim(coalesce(p_payment_method, ''));
  v_method_name text := btrim(coalesce(p_payment_method_name, ''));
  v_account  text := regexp_replace(coalesce(p_account_number, ''), '[^0-9+]', '', 'g');
  v_trx      text := btrim(coalesce(p_trx_id, ''));
  v_opinion  text := btrim(coalesce(p_opinion, ''));
  v_amount   numeric := round(coalesce(p_amount, 0), 2);
  v_status   text := lower(btrim(coalesce(p_status, 'pending')));
  v_adm      public.student_admissions%rowtype;
  v_batch    public.batches%rowtype;
  v_hadiya_id text;
  /* মাস 'অন্য' হলে Admission ID লাগে না — অন্য মাস হলে আবশ্যক */
  v_other boolean := (v_month = 'অন্য');
begin
  if auth.uid() is null then raise exception 'লগইন করা আবশ্যক'; end if;
  if not public.is_admin() then
    raise exception 'হাদিয়া যোগ করার অধিকার শুধু admin-এর';
  end if;
  if not v_other and v_adm_code = '' then raise exception 'Admission ID আবশ্যক।'; end if;

  if v_adm_code <> '' then
    select * into v_adm from public.student_admissions
     where upper(btrim(admission_id)) = v_adm_code limit 1;
    if v_adm.id is null then raise exception 'এই Admission ID খুঁজে পাওয়া যায়নি — সঠিক Admission ID দিন।'; end if;
    select * into v_batch from public.batches where id = v_adm.batch_id;
  end if;

  if v_month = '' then raise exception 'মাস নির্বাচন করুন।'; end if;
  if char_length(v_month) > 40 then raise exception 'মাসের নাম সঠিক নয়।'; end if;
  if v_method not in ('বিকাশ', 'নগদ', 'অন্য') then raise exception 'পেমেন্ট মাধ্যম নির্বাচন করুন।'; end if;
  if v_method = 'অন্য' and v_method_name = '' then raise exception 'পেমেন্ট মাধ্যমের নাম লিখুন।'; end if;
  if char_length(v_method_name) > 100 then raise exception 'পেমেন্ট মাধ্যমের নাম অতিরিক্ত বড়।'; end if;
  if v_account !~ '^(?:\+?880|0)1[3-9][0-9]{8}$' then
    raise exception 'সঠিক বিকাশ/অ্যাকাউন্ট নাম্বার দিন (যেমনঃ 01XXXXXXXXX)।';
  end if;
  if char_length(v_trx) > 100 then raise exception 'Trx ID অতিরিক্ত বড়।'; end if;
  if v_amount <= 0 then raise exception 'হাদিয়ার পরিমাণ দিন।'; end if;
  if v_amount > 1000000 then raise exception 'হাদিয়ার পরিমাণ অতিরিক্ত বড়।'; end if;
  if char_length(v_opinion) > 2000 then raise exception 'মতামত অতিরিক্ত বড়।'; end if;
  if v_status not in ('pending', 'verified', 'rejected') then
    raise exception 'স্ট্যাটাস সঠিক নয়।';
  end if;

  v_hadiya_id := 'IIM-HAD-' || lpad(nextval('public.hadiya_submissions_seq')::text, 7, '0');

  insert into public.hadiya_submissions
    (hadiya_id, admission_row_id, admission_id, batch_id, batch_name, month,
     payment_method, payment_method_name, account_number, trx_id, amount, opinion,
     status, verified_at, verified_by)
  values
    (v_hadiya_id, v_adm.id, coalesce(v_adm.admission_id, ''), v_adm.batch_id, coalesce(v_batch.name, ''), v_month,
     v_method, nullif(v_method_name, ''), v_account, nullif(v_trx, ''), v_amount, v_opinion,
     v_status,
     case when v_status = 'verified' then now() else null end,
     case when v_status = 'verified' then auth.uid() else null end);

  return jsonb_build_object(
    'status', 'success',
    'hadiyaId', v_hadiya_id,
    'admissionId', coalesce(v_adm.admission_id, ''),
    'batch_name', coalesce(v_batch.name, '')
  );
end $$;

revoke all on function public.admin_register_hadiya(text, text, text, text, text, text, numeric, text, text) from public, anon;
grant execute on function public.admin_register_hadiya(text, text, text, text, text, text, numeric, text, text) to authenticated;

-- admin_set_hadiya_status(): স্ট্যাটাস pending / verified / rejected
create or replace function public.admin_set_hadiya_status(
  p_id     uuid,
  p_status text
)
returns jsonb language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_row    public.hadiya_submissions%rowtype;
  v_status text := lower(btrim(coalesce(p_status, '')));
begin
  if auth.uid() is null then
    raise exception 'লগইন করা আবশ্যক';
  end if;

  if v_status not in ('pending', 'verified', 'rejected') then
    raise exception 'স্ট্যাটাস সঠিক নয়';
  end if;

  select * into v_row from public.hadiya_submissions where id = p_id for update;
  if v_row.id is null then
    raise exception 'হাদিয়া রেকর্ড পাওয়া যায়নি';
  end if;
  if not public.is_admin() then
    raise exception 'স্ট্যাটাস বদলানোর অধিকার শুধু admin-এর';
  end if;

  update public.hadiya_submissions
     set status = v_status,
         verified_at = case when v_status = 'verified' then now() else null end,
         verified_by = case when v_status = 'verified' then auth.uid() else null end
   where id = v_row.id;

  return jsonb_build_object(
    'status', 'success',
    'hadiyaId', v_row.hadiya_id,
    'record_status', v_status,
    'message', 'হাদিয়ার স্ট্যাটাস হালনাগাদ হয়েছে।'
  );
end $$;

-- admin_delete_hadiya(): হাদিয়া রেকর্ড মুছে ফেলা (শুধু admin)
create or replace function public.admin_delete_hadiya(p_id uuid)
returns jsonb language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_row public.hadiya_submissions%rowtype;
begin
  if auth.uid() is null then
    raise exception 'লগইন করা আবশ্যক';
  end if;

  select * into v_row from public.hadiya_submissions where id = p_id for update;
  if v_row.id is null then
    raise exception 'হাদিয়া রেকর্ড পাওয়া যায়নি';
  end if;
  if not public.is_admin() then
    raise exception 'হাদিয়া রেকর্ড মুছে ফেলার অধিকার শুধু admin-এর';
  end if;

  delete from public.hadiya_submissions where id = v_row.id;

  return jsonb_build_object(
    'status', 'success',
    'hadiyaId', v_row.hadiya_id,
    'message', 'হাদিয়া রেকর্ড মুছে ফেলা হয়েছে।'
  );
end $$;

revoke all on function public.admin_update_hadiya(uuid, text, text, text, text, text, numeric, text) from public;
revoke all on function public.admin_set_hadiya_status(uuid, text) from public;
revoke all on function public.admin_delete_hadiya(uuid) from public;
grant execute on function public.admin_update_hadiya(uuid, text, text, text, text, text, numeric, text)
  to authenticated;
grant execute on function public.admin_set_hadiya_status(uuid, text)
  to authenticated;
grant execute on function public.admin_delete_hadiya(uuid)
  to authenticated;


-- ============================================================================
-- ভাগ ৩: উস্তাজার আয় ও টাকা তোলার অনুরোধ
--   • ustaza_hadiya_shares — প্রতিটি উস্তাজার হাদিয়ার অংশ শতাংশ (admin সেট করে)
--   • ustaza_withdrawals — admin কর্তৃক প্রদত্ত উত্তোলন
--   • ustaza_withdrawal_requests — উস্তাজার উত্তোলনের অনুরোধ (admin গ্রহণ/সম্পন্ন/প্রত্যাখ্যান করে)
--   • উস্তাজার আয় = নিজের ব্যাচের (প্রধান বা সহকারী) যাচাইকৃত হাদিয়া × তাঁর শতাংশ।
--   • উস্তাজা শুধু নিজের পাওনা অংশই দেখেন (সম্পূর্ণ হিসাব নয়)।
-- ============================================================================

create table if not exists public.ustaza_hadiya_shares (
  user_id       uuid not null references auth.users(id) on delete cascade,
  share_percent numeric(5,2) not null default 0
                check (share_percent >= 0 and share_percent <= 100),
  updated_by    uuid references auth.users(id) on delete set null,
  updated_at    timestamptz not null default now(),
  primary key (user_id)
);

drop trigger if exists ustaza_hadiya_shares_updated_at_trg on public.ustaza_hadiya_shares;
create trigger ustaza_hadiya_shares_updated_at_trg
  before update on public.ustaza_hadiya_shares
  for each row execute function public.set_updated_at();

create table if not exists public.ustaza_withdrawals (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users(id) on delete cascade,
  amount       numeric(12,2) not null check (amount > 0),
  note         text,
  withdrawn_at timestamptz not null default now(),
  created_by   uuid references auth.users(id) on delete set null,
  created_at   timestamptz not null default now()
);

alter table public.ustaza_withdrawals
  add column if not exists cancelled_at timestamptz,
  add column if not exists cancelled_by uuid references auth.users(id) on delete set null;

create index if not exists ustaza_withdrawals_user_idx
  on public.ustaza_withdrawals (user_id, withdrawn_at desc);

create table if not exists public.ustaza_withdrawal_requests (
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

alter table public.ustaza_withdrawal_requests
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
  add column if not exists expense_spend_id uuid;

alter table public.ustaza_withdrawal_requests
  drop constraint if exists ustaza_withdrawal_requests_status_check;
alter table public.ustaza_withdrawal_requests
  add constraint ustaza_withdrawal_requests_status_check
  check (status in ('pending', 'processing', 'approved', 'rejected', 'cancelled'));

create index if not exists ustaza_withdrawal_requests_user_idx
  on public.ustaza_withdrawal_requests (user_id, created_at desc);
create index if not exists ustaza_withdrawal_requests_status_idx
  on public.ustaza_withdrawal_requests (status, created_at desc);

-- RLS — admin সব দেখে, উস্তাজা শুধু নিজের; লেখা শুধু RPC-র মাধ্যমে
alter table public.ustaza_hadiya_shares enable row level security;
drop policy if exists "ustaza hadiya shares read" on public.ustaza_hadiya_shares;
create policy "ustaza hadiya shares read" on public.ustaza_hadiya_shares
  for select to authenticated
  using (public.is_admin() or user_id = auth.uid());
revoke all on public.ustaza_hadiya_shares from anon;
revoke insert, update, delete on public.ustaza_hadiya_shares from authenticated;
grant select on public.ustaza_hadiya_shares to authenticated;

alter table public.ustaza_withdrawals enable row level security;
drop policy if exists "ustaza withdrawals read" on public.ustaza_withdrawals;
create policy "ustaza withdrawals read" on public.ustaza_withdrawals
  for select to authenticated
  using (public.is_admin() or user_id = auth.uid());
revoke all on public.ustaza_withdrawals from anon;
revoke insert, update, delete on public.ustaza_withdrawals from authenticated;
grant select on public.ustaza_withdrawals to authenticated;

alter table public.ustaza_withdrawal_requests enable row level security;
drop policy if exists "ustaza withdrawal requests read" on public.ustaza_withdrawal_requests;
create policy "ustaza withdrawal requests read" on public.ustaza_withdrawal_requests
  for select to authenticated
  using (public.is_admin() or user_id = auth.uid());
revoke all on public.ustaza_withdrawal_requests from anon;
revoke insert, update, delete on public.ustaza_withdrawal_requests from authenticated;
grant select on public.ustaza_withdrawal_requests to authenticated;

-- নোট: ustaza_hadiya_earnings(), my_ustaza_income() ও request_ustaza_withdrawal()
-- এখন sql/expenses.sql-এ নতুন বণ্টন নিয়ম ও মিলিত ব্যালেন্সসহ সংজ্ঞায়িত হয়
-- (hadiya.sql-এর পরে চালান)। এখানে পুরনো সংজ্ঞা রাখলে expenses.sql পুনরায়
-- না চালানো পর্যন্ত প্রোফাইলে সব হিসাব শূন্য দেখাত।

-- admin — উস্তাজার হাদিয়ার অংশ শতাংশ সেট করা (০–১০০)
create or replace function public.admin_set_ustaza_hadiya_share(
  p_user_id    uuid,
  p_percent    numeric
)
returns jsonb language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_percent numeric := round(coalesce(p_percent, 0), 2);
begin
  if auth.uid() is null then raise exception 'লগইন করা আবশ্যক'; end if;
  if not public.is_admin() then
    raise exception 'হাদিয়ার শতাংশ সেট করার অধিকার শুধু admin-এর';
  end if;
  if p_user_id is null then raise exception 'উস্তাজা নির্বাচন করুন'; end if;
  if not exists (
    select 1 from public.memberships m
     where m.user_id = p_user_id
       and m.role in ('ustaza', 'admin')
  ) then
    raise exception 'এই সদস্যকে পাওয়া যায়নি';
  end if;
  if v_percent < 0 or v_percent > 100 then
    raise exception 'শতাংশ ০ থেকে ১০০-এর মধ্যে হতে হবে';
  end if;

  insert into public.ustaza_hadiya_shares (user_id, share_percent, updated_by)
  values (p_user_id, v_percent, auth.uid())
  on conflict (user_id)
  do update set share_percent = excluded.share_percent, updated_by = auth.uid();

  return jsonb_build_object('status', 'success', 'user_id', p_user_id, 'share_percent', v_percent);
end $$;

-- admin — উস্তাজার উত্তোলনের অনুরোধের তালিকা (টাকা পাঠানোর তথ্যসহ)
-- p_status: pending / processing / approved / rejected / cancelled / all
-- শুধু নির্বাচিত স্ট্যাটাসের অনুরোধ ডাটাবেজ থেকে আনা হয়; ফিল্টার পিলের জন্য
-- প্রতিটি স্ট্যাটাসের মোট সংখ্যা (counts) আলাদাভাবে ফেরত দেওয়া হয়।
drop function if exists public.admin_ustaza_withdrawal_requests(text);
drop function if exists public.admin_ustaza_withdrawal_requests();

create or replace function public.admin_ustaza_withdrawal_requests(
  p_status text default 'pending',
  p_month  text default '',
  p_search text default ''
)
returns jsonb language plpgsql security definer stable
set search_path = public, pg_catalog
as $$
declare
  v_status text := lower(btrim(coalesce(p_status, '')));
  v_requests jsonb;
  v_counts jsonb;
begin
  if auth.uid() is null then raise exception 'লগইন করা আবশ্যক'; end if;
  if not public.is_admin() then
    raise exception 'উত্তোলনের অনুরোধ দেখার অধিকার শুধু admin-এর';
  end if;
  if v_status = '' then v_status := 'pending'; end if;
  if v_status not in ('all', 'pending', 'processing', 'approved', 'rejected', 'cancelled') then
    raise exception 'অনুরোধের স্ট্যাটাস সঠিক নয়';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
      'id', q.id,
      'user_id', q.user_id,
      'name', coalesce((
        select nullif(btrim(m.full_name), '')
          from public.memberships m
         where m.user_id = q.user_id
         limit 1
      ), 'উস্তাজা'),
      'payout_operator', coalesce((
        select p.payout_operator from public.ustaza_profiles p
         where p.user_id = q.user_id
         limit 1
      ), ''),
      'payout_number', coalesce((
        select p.payout_number from public.ustaza_profiles p
         where p.user_id = q.user_id
         limit 1
      ), ''),
      'payout_details', coalesce((
        select p.payout_details from public.ustaza_profiles p
         where p.user_id = q.user_id
         limit 1
      ), ''),
      'amount', q.amount,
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
      'created_at', q.created_at,
      'processed_at', q.processed_at,
      'withdrawn', round((
        select coalesce(sum(w.amount), 0)
          from public.ustaza_withdrawals w
         where w.user_id = q.user_id
      ), 2),
      -- অনুরোধের সময় ওই সদস্যের বর্তমান হিসাবের ব্যালেন্স (sql/expenses.sql-এর
      -- _user_account_balance — হাদিয়া+ভর্তি+মার্কেটিং আয় থেকে উত্তোলন ও
      -- অপেক্ষমাণ অনুরোধ বাদ)
      'balance', public._user_account_balance(q.user_id)
    ) order by (case q.status when 'pending' then 0 when 'processing' then 1 else 2 end), q.created_at desc), '[]'::jsonb)
    into v_requests
    from public.ustaza_withdrawal_requests q
   where (v_status = 'all' or q.status = v_status)
     and (btrim(coalesce(p_month, '')) = ''
          or extract(month from q.created_at) = (
               case btrim(p_month)
                 when 'জানুয়ারি' then 1
                 when 'ফেব্রুয়ারি' then 2
                 when 'মার্চ' then 3
                 when 'এপ্রিল' then 4
                 when 'মে' then 5
                 when 'জুন' then 6
                 when 'জুলাই' then 7
                 when 'আগস্ট' then 8
                 when 'সেপ্টেম্বর' then 9
                 when 'অক্টোবর' then 10
                 when 'নভেম্বর' then 11
                 when 'ডিসেম্বর' then 12
                 else null
               end)::int)
     and (btrim(coalesce(p_search, '')) = ''
          or q.note ilike '%' || btrim(p_search) || '%'
          or coalesce(q.admin_note, '') ilike '%' || btrim(p_search) || '%'
          or exists (
               select 1 from public.memberships m
                where m.user_id = q.user_id
                  and coalesce(m.full_name, '') ilike '%' || btrim(p_search) || '%'
             ));

  select jsonb_build_object(
      'all', count(*),
      'pending', count(*) filter (where q.status = 'pending'),
      'processing', count(*) filter (where q.status = 'processing'),
      'approved', count(*) filter (where q.status = 'approved'),
      'rejected', count(*) filter (where q.status = 'rejected'),
      'cancelled', count(*) filter (where q.status = 'cancelled')
    )
    into v_counts
    from public.ustaza_withdrawal_requests q
   where (btrim(coalesce(p_month, '')) = ''
          or extract(month from q.created_at) = (
               case btrim(p_month)
                 when 'জানুয়ারি' then 1
                 when 'ফেব্রুয়ারি' then 2
                 when 'মার্চ' then 3
                 when 'এপ্রিল' then 4
                 when 'মে' then 5
                 when 'জুন' then 6
                 when 'জুলাই' then 7
                 when 'আগস্ট' then 8
                 when 'সেপ্টেম্বর' then 9
                 when 'অক্টোবর' then 10
                 when 'নভেম্বর' then 11
                 when 'ডিসেম্বর' then 12
                 else null
               end)::int)
     and (btrim(coalesce(p_search, '')) = ''
          or q.note ilike '%' || btrim(p_search) || '%'
          or coalesce(q.admin_note, '') ilike '%' || btrim(p_search) || '%'
          or exists (
               select 1 from public.memberships m
                where m.user_id = q.user_id
                  and coalesce(m.full_name, '') ilike '%' || btrim(p_search) || '%'
             ));

  return jsonb_build_object(
    'requests', coalesce(v_requests, '[]'::jsonb),
    'counts', coalesce(v_counts, '{}'::jsonb),
    'status', v_status
  );
end $$;

-- my_ustaza_income(), request_ustaza_withdrawal() ও admin_process_ustaza_withdrawal_request()-এর
-- revoke/grant sql/expenses.sql-এ আছে।
revoke all on function public.admin_set_ustaza_hadiya_share(uuid, numeric) from public, anon;
revoke all on function public.admin_ustaza_withdrawal_requests(text, text, text) from public, anon;
grant execute on function public.admin_set_ustaza_hadiya_share(uuid, numeric) to authenticated;
grant execute on function public.admin_ustaza_withdrawal_requests(text, text, text) to authenticated;
