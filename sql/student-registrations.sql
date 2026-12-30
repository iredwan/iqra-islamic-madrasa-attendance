-- ইক্বরা ইসলামিক মাদরাসা — স্টুডেন্ট রেজিস্ট্রেশন (ল্যান্ডিং পেজের #registration ফর্ম)
-- Supabase SQL Editor-এ base supabase-schema.sql চালানোর পর এটি চালান।
-- পুনরায় চালানো নিরাপদ (additive, idempotent); প্রোডাকশনে আগে ব্যাকআপ ও রিভিউ করুন।
--
-- ল্যান্ডিং পেজের রেজিস্ট্রেশন ফর্মের Supabase backend — একই ফিল্ড, একই
-- ভ্যালিডেশন, একই আইডি ফরম্যাট ও একই প্রক্রিয়া:
--   • আইডি: 'IIM-REG-' + ৭ ডিজিটের কাউন্টার (আগে: স্ক্রিপ্ট প্রোপার্টি কাউন্টার, এখন: sequence)
--   • ফোন/WhatsApp সংরক্ষণ ফরম্যাট: "+<ডায়ালিং কোড+নাম্বার> <ISO2>" (যেমন "+8801712345678 BD")
--   • ডুপ্লিকেট: একই নাম + একই ফোন থাকলে বাতিল, সাথে পুরনো রেজিস্ট্রেশন নাম্বার জানানো হয়
--   • রেট-লিমিট: একই ফোন দিয়ে ২০ সেকেন্ডের মধ্যে দ্বিতীয়বার সাবমিট বাতিল
--   • স্ট্যাটাস: 'ভর্তি হয়েছে কিনা' → admitted boolean (ডিফল্ট false)
--   • WhatsApp অথবা Facebook — যেকোনো একটি আবশ্যক; Facebook লিংকের একই regex যাচাই
--   • রেফারেল আইডি ঐচ্ছিক — যেমন দেওয়া হয় তেমনই সংরক্ষিত হয় (Code.gs-এর মতোই যাচাই ছাড়া)
--
-- ব্যাচ: batches টেবিলে নতুন registration_open কলাম যোগ হয় (রেজিস্ট্রেশন on/off টগল)।
-- ল্যান্ডিং ফর্ম সবসময় সেই ব্যাচে রেজিস্ট্রেশন সংরক্ষণ করে যেখানে registration_open চালু —
-- একাধিক চালু থাকলে সর্বশেষে তৈরি চালু ব্যাচ নেওয়া হয়; একটি ব্যাচ চালু করলে
-- একই মাদ্রাসার অন্য চালু ব্যাচ স্বয়ংক্রিয়ভাবে বন্ধ হয়ে যায় (set_batch_registration RPC)।
-- batches.admission_open (ভাগ ২খ) — ব্যাচভিত্তিক স্বাধীন "ভর্তি চালু" টগল; exclusive নয়
-- (একাধিক ব্যাচে একসাথে চালু থাকতে পারে)। এটি রেজিস্ট্রেশন রাউটিং নিয়ন্ত্রণ করে না —
-- রেজিস্ট্রেশন আগের মতোই registration_open ব্যাচে হয়। তবে ভর্তি চালু থাকলে কোনো
-- রেজিস্ট্রেশন "ভর্তি হয়েছে" হিসেবে চিহ্নিত হলে স্টুডেন্ট সরাসরি সেই ব্যাচে যুক্ত হয়
-- (একাধিক চালু থাকলে সর্বশেষ তৈরি ব্যাচ; ড্যাশবোর্ডের রেজিস্ট্রেশন সম্পাদনা মডাল)।
-- batches.class_start_date (ভাগ ২ক) — ব্যাচের ফ্রি ক্লাস শুরুর তারিখ; চালু ব্যাচের
-- এই তারিখ ল্যান্ডিং পেজের ফ্রি-ক্লাস পিলে দেখানো হয় (registration_open_batch RPC)।
-- আপকামিং তারিখ না থাকলে ওই RPC-র running_batches থেকে চলমান ব্যাচের নাম
-- কমা দিয়ে দেখানো হয়।
--
-- নিরাপত্তা: anon-এর টেবিলে কোনো সরাসরি access নেই — insert শুধু security definer
-- RPC-র মাধ্যমে হয়। সদস্যরা নিজের মাদ্রাসার রেজিস্ট্রেশন পড়তে পারে (is_member),
-- সম্পাদনা ও মুছে ফেলতে পারে শুধু admin (is_admin)।
-- রেফারেল-আইডির "রেফারেন্সকারীর নাম" যাচাই Supabase-এর lookup_marketing_referrer
-- RPC-তে marketing_profiles থেকে হয়।

-- ============================================================================
-- ভাগ ১: হেল্পার ফাংশন
--   is_member / is_admin / is_staff ও set_updated_at()-এর একক সংজ্ঞা base
--   sql/supabase-schema.sql-এ আছে; এই মাইগ্রেশন সেগুলোই ব্যবহার করে (কপি নয়)।
-- ============================================================================


-- ============================================================================
-- ভাগ ২: batches.registration_open — ব্যাচভিত্তিক রেজিস্ট্রেশন চালু/বন্ধ টগল
-- ============================================================================

alter table public.batches
  add column if not exists registration_open boolean not null default false;


-- ============================================================================
-- ভাগ ২ক: batches.class_start_date — ব্যাচের ফ্রি ক্লাস শুরুর তারিখ (ঐচ্ছিক)
--         চালু ব্যাচের এই তারিখ registration_open_batch RPC-র মাধ্যমে ল্যান্ডিং
--         পেজের ফ্রি-ক্লাস শুরুর-তারিখ পিলে দেখানো হয়; তারিখ পার হলে পিলে
--         "এই ব্যাচে ক্লাস চলছে" দেখায়, রেজিস্ট্রেশন বন্ধ থাকলে পিল লুকানো থাকে।
-- ============================================================================

alter table public.batches
  add column if not exists class_start_date date;


-- ============================================================================
-- ভাগ ২খ: batches.admission_open — ব্যাচভিত্তিক স্বাধীন "ভর্তি চালু" টগল
--         registration_open-এর মতো exclusive নয় — একাধিক ব্যাচে একসাথে
--         ভর্তি চালু রাখা যায়। রেজিস্ট্রেশন এখানে সরাসরি হয় না — registration_open
--         ব্যাচেই হয়। ভর্তি চালু থাকলে ভর্তি সম্পন্ন হওয়া (admitted = true)
--         রেজিস্ট্রেশন সরাসরি এই ব্যাচে যুক্ত হয়; একাধিক ব্যাচে ভর্তি চালু থাকলে
--         সর্বশেষ তৈরি ব্যাচটি নেওয়া হয়।
--         টগলটি শুধু admin বদলাতে পারে (batches update RLS policy)।
-- ============================================================================

alter table public.batches
  add column if not exists admission_open boolean not null default false;


-- ============================================================================
-- ভাগ ২গ: batches.whatsapp_group_link / messenger_group_link —
--         ব্যাচভিত্তিক WhatsApp ও Messenger গ্রুপের লিংক (ঐচ্ছিক)
-- ============================================================================

alter table public.batches
  add column if not exists whatsapp_group_link text;
alter table public.batches
  add column if not exists messenger_group_link text;


-- ============================================================================
-- ভাগ ২ঘ: batches.status — ব্যাচ চলমান না সম্পন্ন ('running' | 'completed')
--         ল্যান্ডিং পেজের পাবলিক পরিসংখ্যান (চলমান/সম্পন্ন ব্যাচ) এটির উপর চলে।
-- ============================================================================

alter table public.batches
  add column if not exists status text not null default 'running';

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.batches'::regclass
       and conname = 'batches_status_check'
  ) then
    alter table public.batches
      add constraint batches_status_check
      check (status in ('running', 'completed'));
  end if;
end $$;


-- ============================================================================
-- ভাগ ২ঙ: batches.assistant_ustaza_ids — ব্যাচের সহকারী উস্তাজাদের তালিকা
--         (প্রধান/লিড উস্তাজা primary_ustaza_id — একজন; সহকারী উস্তাজা একাধিক)
-- ============================================================================

alter table public.batches
  add column if not exists assistant_ustaza_ids uuid[] not null default '{}';


-- ============================================================================
-- ভাগ ৩: student_registrations টেবিল — Code.gs-এর Registration শিটের কলাম-কাঠামো
--         শিট কলাম: সময়(A) | ID(B) | নাম(C) | ফোন(D) | প্রতিষ্ঠান(E) | WhatsApp(F)
--                   | Facebook(G) | রেফারেল আইডি(H) | ভর্তি হয়েছে কিনা(I)
-- ============================================================================

create table if not exists public.student_registrations (
  id          uuid primary key default gen_random_uuid(),
  batch_id    uuid not null references public.batches(id) on delete cascade,
  reg_id      text not null unique,
  full_name   text not null check (char_length(btrim(full_name)) between 1 and 1000),
  phone       text not null check (char_length(btrim(phone)) between 6 and 40),
  institution text not null check (char_length(btrim(institution)) between 1 and 1000),
  whatsapp    text,
  facebook    text,
  referral_id text,
  admitted    boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists student_registrations_created_idx
  on public.student_registrations (created_at desc);
create index if not exists student_registrations_batch_idx
  on public.student_registrations (batch_id);
create index if not exists student_registrations_phone_idx
  on public.student_registrations (phone);
create index if not exists student_registrations_name_phone_idx
  on public.student_registrations (full_name, phone);

-- updated_at স্বয়ংক্রিয় রাখা — base schema-র শেয়ার্ড public.set_updated_at()
drop trigger if exists student_registrations_updated_at_trg on public.student_registrations;
create trigger student_registrations_updated_at_trg
  before update on public.student_registrations
  for each row execute function public.set_updated_at();


-- ============================================================================
-- ভাগ ৪: 🔒 Row Level Security — সদস্যরা পড়তে পারে, সম্পাদনা ও মুছে ফেলা
--         শুধু admin; insert কেউই সরাসরি করতে পারবে না (শুধু RPC); anon-এর কিছুই নেই।
-- ============================================================================

alter table public.student_registrations enable row level security;

drop policy if exists "student registrations read" on public.student_registrations;
create policy "student registrations read" on public.student_registrations
  for select to authenticated
  using (public.is_member());

drop policy if exists "student registrations update" on public.student_registrations;
create policy "student registrations update" on public.student_registrations
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "student registrations delete" on public.student_registrations;
create policy "student registrations delete" on public.student_registrations
  for delete to authenticated
  using (public.is_admin());

revoke all on public.student_registrations from anon;
revoke insert, delete on public.student_registrations from authenticated;
grant select, update, delete on public.student_registrations to authenticated;


-- ============================================================================
-- ভাগ ৫: আইডি কাউন্টার — 'IIM-REG-0000001' ধাঁচের ধারাবাহিক নম্বর
-- ============================================================================

create sequence if not exists public.student_registrations_reg_seq;


-- ============================================================================
-- ভাগ ৫ক: হেল্পার — ফোন/WhatsApp নাম্বার যাচাই ও ক্যানোনিকাল ফরম্যাট
--         ভ্যালিডেশন এখন শুধু ফ্রন্টএন্ডে নয়, ডাটাবেসেও — ল্যান্ডিং ফর্ম
--         (register_student) ও ড্যাশবোর্ডের নতুন রেজিস্ট্রেশন
--         (admin_register_student) দুই পথেই একই নিয়ম প্রযোজ্য।
--
--         যেকোনো দেশের নাম্বার চলে — ফ্রন্টএন্ডের intl-tel-input নির্বাচিত দেশ
--         অনুযায়ী যাচাই করে, ব্যাকএন্ডে E.164 স্যানিটি-চেক হয়:
--           • দেশ-কোড সহ (ISO2) → "+<নাম্বার> <ISO2>" ফরম্যাট
--           • দেশ-কোড ছাড়া 0/880 দিয়ে শুরু হলে → বাংলাদেশী মোবাইল ফরম্যাট
--             যাচাই করে "+8801XXXXXXXXX BD" ক্যানোনিকাল করা হয়
--           • অবৈধ হলে বাংলা এরর — ফর্মে দেখানো হয়
-- ============================================================================
create or replace function public.canonical_registration_phone(p_raw text, p_cc text)
returns text language plpgsql immutable
set search_path = public, pg_catalog
as $$
declare
  v_cc  text := upper(btrim(coalesce(p_cc, '')));
  v_raw text := btrim(coalesce(p_raw, ''));
begin
  if v_cc = ''
     and (v_raw ~ '^\+?880' or v_raw ~ '^0') then
    if v_raw !~ '^\+?(?:880|0)?1[3-9][0-9]{8}$' then
      raise exception 'সঠিক বাংলাদেশী মোবাইল নাম্বার দিন (যেমন +8801712345678)।';
    end if;
    return '+880' || regexp_replace(v_raw, '^\+?(?:880|0)?', '') || ' BD';
  end if;
  return '+' || ltrim(v_raw, '+')
    || (case when v_cc ~ '^[A-Z]{2}$' then ' ' || v_cc else '' end);
end $$;


-- ============================================================================
-- ভাগ ৬: RPC — registration_open_batch() : কোন ব্যাচে রেজিস্ট্রেশন চলমান
--         (ল্যান্ডিং ফর্ম ও ড্যাশবোর্ড দুই জায়গায় ব্যবহৃত; anon চালাতে পারে)
--         open অবস্থায় batch_id/batch_name-এর সাথে class_start_date-ও দেয় —
--         ল্যান্ডিং পেজের ফ্রি-ক্লাস শুরুর-তারিখ পিল এটা দিয়েই চলে। upcoming_batches
--         (ভবিষ্যতের class_start_date থাকা ব্যাচগুলোর নাম ও তারিখ, ঢাকার সময় অনুযায়ী)
--         এবং running_batches (চলমান ব্যাচগুলোর নামের তালিকা) সবসময় দেওয়া হয় —
--         ভবিষ্যতে কোনো ব্যাচের ক্লাস শুরুর তারিখ থাকলে সেটি দেখানো হয়, না থাকলে
--         কমা দিয়ে চলমান ব্যাচগুলোর নাম দেখানো হয়।
-- ============================================================================

create or replace function public.registration_open_batch()
returns jsonb language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  b public.batches%rowtype;
  v_running jsonb;
  v_upcoming jsonb;
begin
  select coalesce(jsonb_agg(b2.name order by b2.created_at asc, b2.id asc), '[]'::jsonb)
    into v_running
    from public.batches b2
    where b2.status = 'running';

  select coalesce(jsonb_agg(
           jsonb_build_object('batch_name', u.name, 'class_start_date', u.class_start_date)
           order by u.class_start_date asc, u.created_at asc, u.id asc
         ), '[]'::jsonb)
    into v_upcoming
    from public.batches u
    where u.class_start_date is not null
      and u.class_start_date > (now() at time zone 'Asia/Dhaka')::date;

  select * into b from public.batches
    where registration_open
    order by created_at desc, id desc
    limit 1;

  if b.id is null then
    return jsonb_build_object(
      'status', 'closed',
      'running_batches', v_running,
      'upcoming_batches', v_upcoming
    );
  end if;

  return jsonb_build_object(
    'status', 'open',
    'batch_id', b.id,
    'batch_name', b.name,
    'class_start_date', b.class_start_date,
    'running_batches', v_running,
    'upcoming_batches', v_upcoming
  );
end $$;


-- ============================================================================
-- ভাগ ৬ক: RPC — get_public_stats() : ল্যান্ডিং পেজের পরিসংখ্যান (anon চালাতে পারে)
--         চলমান ব্যাচ, সম্পন্ন ব্যাচ ও মোট চলমান শিক্ষার্থীর সংখ্যা (কোনো ব্যক্তিগত
--         তথ্য নয়)। যে মাদ্রাসার রেজিস্ট্রেশন/ভর্তি চালু ব্যাচ আছে সেটিই ধরা হয়।
-- ============================================================================

create or replace function public.get_public_stats()
returns jsonb language sql security definer stable
set search_path = public, pg_catalog
as $$
  select jsonb_build_object(
    'running_batches', (select count(*) from public.batches where status = 'running'),
    'completed_batches', (select count(*) from public.batches where status = 'completed'),
    'total_students', (select count(*) from public.students where is_active)
  );
$$;


-- ============================================================================
-- ভাগ ৭: RPC — set_batch_registration() : ব্যাচের রেজিস্ট্রেশন চালু/বন্ধ (শুধু admin)।
--         চালু করলে একই মাদ্রাসার অন্য চালু ব্যাগুলো আগে বন্ধ হয় — যেন ফর্মের
--         রেজিস্ট্রেশন নিশ্চিতভাবে একটি নির্দিষ্ট ব্যাচেই জমা হয়।
-- ============================================================================

create or replace function public.set_batch_registration(p_batch_id uuid, p_open boolean)
returns boolean language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  b public.batches%rowtype;
  open_flag boolean := coalesce(p_open, false);
begin
  if auth.uid() is null then
    raise exception 'লগইন করা আবশ্যক';
  end if;

  select * into b from public.batches where id = p_batch_id;
  if b.id is null then
    raise exception 'ব্যাচ পাওয়া যায়নি';
  end if;
  if not public.is_admin() then
    raise exception 'রেজিস্ট্রেশন চালু/বন্ধ করার অধিকার শুধু admin-এর';
  end if;

  if open_flag then
    update public.batches
      set registration_open = false
      where registration_open;
  end if;

  update public.batches
    set registration_open = open_flag
    where id = b.id;

  return open_flag;
end $$;


-- ============================================================================
-- ভাগ ৮: RPC — register_student() : ল্যান্ডিং ফর্মের সাবমিশন (Code.gs-এর
--         validateRequest_ + writeRowAtomically_ এর হুবহু প্রতিলিপি)।
--
--         ফ্রন্টএন্ড intl-tel-input দিয়ে যাচাই করে; এখানে E.164 নাম্বার
--         ("+8801712345678") ও দেশের ISO2 কোড ("bd") আসে — শিটের মতোই
--         "+8801712345678 BD" ক্যানোনিকাল ফরম্যাটে সংরক্ষণ হয়।
-- ============================================================================

-- Turnstile টোকেন যোগ হওয়ায় পুরনো সিগনেচারের ওভারলোড সরানো হচ্ছে
-- (একাধিক ওভারলোড থাকলে PostgREST RPC ডাকতে দ্বিধা করে)
drop function if exists public.register_student(text, text, text, text, text, text, text, text);

create or replace function public.register_student(
  p_full_name        text,
  p_phone            text,
  p_phone_country    text default '',
  p_whatsapp         text default '',
  p_whatsapp_country text default '',
  p_facebook         text default '',
  p_institution      text default '',
  p_referral_id      text default '',
  p_turnstile_token  text default ''   -- Cloudflare Turnstile CAPTCHA টোকেন (সার্ভার-যাচাই)
)
returns jsonb language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_name        text;
  v_institution text;
  v_facebook    text;
  v_referral    text;
  v_phone_raw   text;
  v_wa_raw      text;
  v_phone       text;
  v_whatsapp    text;
  v_cc          text;
  v_batch       public.batches%rowtype;
  v_reg_id      text;
  v_phone_dig   text;
  v_reg_dup     public.student_registrations%rowtype;
  v_dup_batch   text;
  v_can_migrate boolean := false;
  v_dup_adm_id  text;
  v_reg_done    boolean := false;
  v_adm_dup_id        uuid;
  v_adm_dup_admission text;
  v_adm_dup_reg       text;
  v_adm_dup_batch     uuid;
  v_adm_dup_status    text;
  v_adm_dup_student   uuid;
begin
  -- CAPTCHA টোকেন সার্ভারে যাচাই (sql/registration-security.sql)
  perform public._turnstile_verify(p_turnstile_token);

  -- --- ইনপুট পরিষ্কার ও বৈধতা (Code.gs validateRequest_ এর নিয়ম) ---
  v_name        := btrim(coalesce(p_full_name, ''));
  v_institution := btrim(coalesce(p_institution, ''));
  v_facebook    := btrim(coalesce(p_facebook, ''));
  v_referral    := btrim(coalesce(p_referral_id, ''));

  if v_name = '' then
    raise exception 'পূর্ণ নাম আবশ্যক।';
  end if;

  -- নাম শুধু বাংলা অক্ষরে (ইংরেজি অক্ষর/সংখ্যা বা বাংলা সংখ্যা নয়)
  if v_name !~ '[\u0980-\u09E5\u09F0-\u09FF]'
     or v_name !~ '^[\u0980-\u09E5\u09F0-\u09FF[:space:].\-]+$' then
    raise exception 'পূর্ণ নাম শুধু বাংলা অক্ষরে লিখুন (ইংরেজি অক্ষর বা সংখ্যা নয়)।';
  end if;

  -- maxValueLength = 1000 (Code.gs-এর মতো)
  if char_length(v_name) > 1000 or char_length(v_institution) > 1000
     or char_length(v_facebook) > 1000 or char_length(v_referral) > 1000 then
    raise exception 'কোনো একটি field-এর data অতিরিক্ত বড়।';
  end if;

  -- ফোন নাম্বার (আবশ্যক) — বাংলা সংখ্যা রূপান্তর, স্পেস/প্রতীক বাদ দিয়ে E.164 যাচাই
  v_phone_raw := regexp_replace(
    translate(coalesce(p_phone, ''), '০১২৩৪৫৬৭৮৯', '0123456789'),
    '[^0-9+]', '', 'g');
  if v_phone_raw = '' then
    raise exception 'ফোন নাম্বার আবশ্যক।';
  end if;
  if v_phone_raw !~ '^\+?[0-9]{8,15}$' then
    raise exception 'সঠিক ফোন নাম্বার দিন (দেশের কোড সহ)।';
  end if;
  v_cc := upper(btrim(coalesce(p_phone_country, '')));
  v_phone := public.canonical_registration_phone(v_phone_raw, v_cc);

  -- WhatsApp (ঐচ্ছিক) — থাকলে একই নিয়মে যাচাই ও ক্যানোনিকাল ফরম্যাট
  v_wa_raw := regexp_replace(
    translate(coalesce(p_whatsapp, ''), '০১২৩৪৫৬৭৮৯', '0123456789'),
    '[^0-9+]', '', 'g');
  if v_wa_raw <> '' and v_wa_raw !~ '^\+?[0-9]{8,15}$' then
    raise exception 'সঠিক WhatsApp নাম্বার দিন (দেশের কোড সহ)।';
  end if;
  if v_wa_raw <> '' then
    v_cc := upper(btrim(coalesce(p_whatsapp_country, '')));
    v_whatsapp := public.canonical_registration_phone(v_wa_raw, v_cc);
  else
    v_whatsapp := '';
  end if;

  -- Facebook (ঐচ্ছিক) — Code.gs-এর হুবহু regex
  if v_facebook <> '' and v_facebook !~* '^(https?://)?(www\.|web\.|m\.|fb\.)?facebook\.com/(profile\.php\?id=[0-9]+|[A-Za-z0-9._-]+)(/.*|\?.*)?$' then
    raise exception 'শুধুমাত্র সঠিক Facebook প্রোফাইল/আইডির লিংক দিন (facebook.com/...)।';
  end if;

  -- WhatsApp অথবা Facebook — যেকোনো একটি আবশ্যক
  if v_wa_raw = '' and v_facebook = '' then
    raise exception 'WhatsApp নম্বর অথবা Facebook আইডি — যেকোনো একটি অবশ্যই দিতে হবে।';
  end if;

  if v_institution = '' then
    raise exception 'প্রতিষ্ঠান সংক্রান্ত উত্তর আবশ্যক।';
  end if;

  -- --- চলমান রেজিস্ট্রেশন ব্যাচ (registration_open) ---
  select * into v_batch from public.batches
    where registration_open
    order by created_at desc, id desc
    limit 1;
  if v_batch.id is null then
    raise exception 'এই মুহূর্তে রেজিস্ট্রেশন চালু নেই। অনুগ্রহ করে পরে আবার চেষ্টা করুন।';
  end if;

  -- --- রেট-লিমিট: একই ফোন ২০ সেকেন্ডে দ্বিতীয়বার নয় (Code.gs enforceSubmissionRateLimit_) ---
  if exists (
    select 1 from public.student_registrations
    where phone = v_phone
      and created_at > clock_timestamp() - interval '20 seconds'
  ) then
    raise exception 'একই তথ্য দিয়ে খুব অল্প সময়ের মধ্যে একাধিকবার সাবমিট করা হয়েছে। একটু পরে আবার চেষ্টা করুন।';
  end if;
  -- একই ফোন থেকে ১০ মিনিটে সর্বোচ্চ ৫টি রেজিস্ট্রেশন (স্প্যাম রোধ)
  if public._throttle_limit('reg:' || v_phone, 5, interval '10 minutes') then
    raise exception 'একই ফোন নাম্বার থেকে খুব বেশি রেজিস্ট্রেশন হয়েছে — কিছুক্ষণ পরে আবার চেষ্টা করুন।';
  end if;

  -- --- ডুপ্লিকেট চেক: একই নাম + একই ফোন (Code.gs findRegistrationDuplicate_) ---
  -- ব্যাচ যাই হোক — আগের রেজিস্ট্রেশন থাকলে নতুন রেজিস্ট্রেশন আটকানো হয় এবং
  -- আগের আইডি ও ব্যাচ জানানো হয় (ভিন্ন ব্যাচ হলে মাইগ্রেশনের সুযোগসহ)।
  v_phone_dig := regexp_replace(
    regexp_replace(coalesce(v_phone, ''), '[^0-9]', '', 'g'),
    '^(00)?880', '0');

  select * into v_reg_dup
    from public.student_registrations
   where lower(btrim(full_name)) = lower(v_name)
     and regexp_replace(
           regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g'),
           '^(00)?880', '0') = v_phone_dig
   order by created_at desc
   limit 1;

  if v_reg_dup.id is not null then
    select name into v_dup_batch from public.batches where id = v_reg_dup.batch_id;

    -- পুরনো ভর্তি সম্পন্ন রেজিস্ট্রেশন সারি থেকে গেলে (আগে মুছে ফেলা হতো)
    -- নতুন রেজিস্ট্রেশন আটকানো হয় ও অফিসে যোগাযোগ করতে বলা হয়
    v_reg_done := coalesce(v_reg_dup.admitted, false);
    if to_regclass('public.student_admissions') is not null then
      select a.admission_id into v_dup_adm_id
        from public.student_admissions a
       where a.registration_id = v_reg_dup.id
         and (a.payment_status = 'received' or a.student_id is not null)
       order by a.created_at desc
       limit 1;
      if v_dup_adm_id is not null then
        v_reg_done := true;
      end if;
    end if;
    if not v_reg_done and exists (
      select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'students'
         and column_name = 'registration_id'
    ) then
      execute 'select exists (select 1 from public.students where registration_id = $1)'
        into v_reg_done using v_reg_dup.id;
    end if;
    if v_reg_done then
      return jsonb_build_object(
        'status', 'exists',
        'kind', 'registration',
        'regId', v_reg_dup.reg_id,
        'admissionId', v_dup_adm_id,
        'batch', v_dup_batch,
        'batch_id', v_reg_dup.batch_id,
        'target_batch', v_batch.name,
        'target_batch_id', v_batch.id,
        'can_migrate', false,
        'message', 'আপনার ভর্তি আগেই সম্পন্ন হয়েছে (রেজিস্ট্রেশন নাম্বার: ' || v_reg_dup.reg_id
          || case when v_dup_adm_id is not null then ', Admission ID: ' || v_dup_adm_id else '' end
          || ', ব্যাচ: ' || coalesce(v_dup_batch, '—')
          || ')। নতুন ব্যাচে যুক্ত হতে মাদ্রাসা অফিসে যোগাযোগ করুন।'
      );
    end if;

    v_can_migrate := (v_reg_dup.batch_id is distinct from v_batch.id);
    return jsonb_build_object(
      'status', 'exists',
      'kind', 'registration',
      'regId', v_reg_dup.reg_id,
      'admissionId', null,
      'batch', v_dup_batch,
      'batch_id', v_reg_dup.batch_id,
      'target_batch', v_batch.name,
      'target_batch_id', v_batch.id,
      'can_migrate', v_can_migrate,
      'message', case when v_can_migrate then
          'আপনি আগেই রেজিস্ট্রেশন করেছেন। রেজিস্ট্রেশন নাম্বার: ' || v_reg_dup.reg_id
          || ' (ব্যাচ: ' || coalesce(v_dup_batch, '—') || ')। নতুন ব্যাচে যেতে ব্যাচ মাইগ্রেশন করুন।'
        else
          'আপনি এই ব্যাচে আগেই রেজিস্ট্রেশন করেছেন। রেজিস্ট্রেশন নাম্বার: ' || v_reg_dup.reg_id || '।'
        end
    );
  end if;

  -- রেজিস্ট্রেশন সারি না থাকলেও (ভর্তি সম্পন্ন হলে মুছে যায়) ভর্তি রেকর্ডে
  -- একই নাম + ফোন থাকলে নতুন রেজিস্ট্রেশন আটকানো হয়
  if to_regclass('public.student_admissions') is not null then
    select a.id, a.admission_id, a.reg_id, a.batch_id, a.payment_status, a.student_id
      into v_adm_dup_id, v_adm_dup_admission, v_adm_dup_reg,
           v_adm_dup_batch, v_adm_dup_status, v_adm_dup_student
      from public.student_admissions a
     where lower(btrim(coalesce(a.full_name, ''))) = lower(v_name)
       and regexp_replace(
             regexp_replace(coalesce(a.phone, ''), '[^0-9]', '', 'g'),
             '^(00)?880', '0') = v_phone_dig
     order by a.created_at desc
     limit 1;
  end if;

  if v_adm_dup_id is not null then
    select name into v_dup_batch from public.batches where id = v_adm_dup_batch;
    if v_adm_dup_status = 'received' or v_adm_dup_student is not null then
      return jsonb_build_object(
        'status', 'exists',
        'kind', 'admission',
        'regId', v_adm_dup_reg,
        'admissionId', v_adm_dup_admission,
        'batch', v_dup_batch,
        'batch_id', v_adm_dup_batch,
        'target_batch', v_batch.name,
        'target_batch_id', v_batch.id,
        'can_migrate', false,
        'message', 'আপনার ভর্তি আগেই সম্পন্ন হয়েছে (Admission ID: ' || v_adm_dup_admission
          || ', ব্যাচ: ' || coalesce(v_dup_batch, '—')
          || ')। নতুন ব্যাচে যুক্ত হতে মাদ্রাসা অফিসে যোগাযোগ করুন।'
      );
    end if;
    v_can_migrate := (v_adm_dup_batch is distinct from v_batch.id);
    return jsonb_build_object(
      'status', 'exists',
      'kind', 'admission',
      'regId', v_adm_dup_reg,
      'admissionId', v_adm_dup_admission,
      'batch', v_dup_batch,
      'batch_id', v_adm_dup_batch,
      'target_batch', v_batch.name,
      'target_batch_id', v_batch.id,
      'can_migrate', v_can_migrate,
      'message', case when v_can_migrate then
          'আপনি আগেই রেজিস্ট্রেশন ও ভর্তি আবেদন করেছেন (Admission ID: ' || v_adm_dup_admission
          || ', ব্যাচ: ' || coalesce(v_dup_batch, '—') || ')। নতুন ব্যাচে যেতে ব্যাচ মাইগ্রেশন করুন।'
        else
          'আপনার ভর্তি আবেদন এই ব্যাচে আগেই জমা হয়েছে (Admission ID: ' || v_adm_dup_admission
          || ') — পেমেন্ট যাচাই বাকি।'
        end
    );
  end if;

  -- --- আইডি জেনারেশন + সংরক্ষণ (counter → IIM-REG-#######) ---
  v_reg_id := 'IIM-REG-' || lpad(nextval('public.student_registrations_reg_seq')::text, 7, '0');

  insert into public.student_registrations
    (batch_id, reg_id, full_name, phone, institution, whatsapp, facebook, referral_id, admitted)
  values
    (v_batch.id, v_reg_id, v_name, v_phone, v_institution, nullif(v_whatsapp, ''), nullif(v_facebook, ''), nullif(v_referral, ''), false);

  return jsonb_build_object(
    'status', 'success',
    'regId', v_reg_id,
    'batch', v_batch.name,
    'batch_id', v_batch.id,
    'whatsapp_group_link', v_batch.whatsapp_group_link,
    'messenger_group_link', v_batch.messenger_group_link,
    'message', 'ডাটা সফলভাবে সংরক্ষণ হয়েছে।'
  );
end $$;


-- ============================================================================
-- ভাগ ৯: RPC — admin_register_student() : ড্যাশবোর্ডের রেজিস্ট্রেশন পেজ থেকে
--         যেকোনো সদস্যের (authenticated member) নিজ হাতে রেজিস্ট্রেশন যোগ করা।
--
--         register_student-এর একই যাচাই, ক্যানোনিকাল ফরম্যাট, ডুপ্লিকেট-চেক
--         ও IIM-REG-####### আইডি জেনারেশন — পার্থক্য:
--           • ব্যাচ এডমিন নিজে বেছে নেন (p_batch_id) — registration_open চালু
--             থাকা জরুরি নয় (অফলাইনে আসা স্টুডেন্টও যেকোনো ব্যাচে যুক্ত হতে পারে)
--           • WhatsApp/Facebook কোনো একটি আবশ্যক নয় (ফোন-ই যথেষ্ট)
--           • ওয়েবসাইট ফর্মের ২০-সেকেন্ড রেট-লিমিট এখানে নেই
--           • ভর্তি স্ট্যাটাস (p_admitted) সাথে সাথে সেট করা যায়
-- ============================================================================

create or replace function public.admin_register_student(
  p_batch_id         uuid,
  p_full_name        text,
  p_phone            text,
  p_phone_country    text default '',
  p_whatsapp         text default '',
  p_whatsapp_country text default '',
  p_facebook         text default '',
  p_institution      text default '',
  p_referral_id      text default '',
  p_admitted         boolean default false
)
returns jsonb language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_name        text;
  v_institution text;
  v_facebook    text;
  v_referral    text;
  v_phone_raw   text;
  v_wa_raw      text;
  v_phone       text;
  v_whatsapp    text;
  v_cc          text;
  v_batch       public.batches%rowtype;
  v_existing    text;
  v_reg_id      text;
  v_phone_dig   text;
  v_dup_batch   text;
  v_adm_id      text;
  v_adm_status  text;
  v_dup_reg_row uuid;
  v_reg_admitted boolean := false;
  v_reg_done    boolean := false;
begin
  if auth.uid() is null then
    raise exception 'লগইন করা আবশ্যক';
  end if;

  select * into v_batch from public.batches where id = p_batch_id;
  if v_batch.id is null then
    raise exception 'ব্যাচ পাওয়া যায়নি';
  end if;
  if not public.is_member() then
    raise exception 'রেজিস্ট্রেশন যোগ করার অনুমতি নেই';
  end if;

  -- --- ইনপুট পরিষ্কার ও বৈধতা (register_student-এর নিয়ম) ---
  v_name        := btrim(coalesce(p_full_name, ''));
  v_institution := btrim(coalesce(p_institution, ''));
  v_facebook    := btrim(coalesce(p_facebook, ''));
  v_referral    := btrim(coalesce(p_referral_id, ''));

  if v_name = '' then
    raise exception 'পূর্ণ নাম আবশ্যক।';
  end if;

  if char_length(v_name) > 1000 or char_length(v_institution) > 1000
     or char_length(v_facebook) > 1000 or char_length(v_referral) > 1000 then
    raise exception 'কোনো একটি field-এর data অতিরিক্ত বড়।';
  end if;

  -- ফোন নাম্বার (আবশ্যক) — বাংলা সংখ্যা রূপান্তর, স্পেস/প্রতীক বাদ দিয়ে E.164 যাচাই
  v_phone_raw := regexp_replace(
    translate(coalesce(p_phone, ''), '০১২৩৪৫৬৭৮৯', '0123456789'),
    '[^0-9+]', '', 'g');
  if v_phone_raw = '' then
    raise exception 'ফোন নাম্বার আবশ্যক।';
  end if;
  if v_phone_raw !~ '^\+?[0-9]{8,15}$' then
    raise exception 'সঠিক ফোন নাম্বার দিন (দেশের কোড সহ)।';
  end if;
  v_cc := upper(btrim(coalesce(p_phone_country, '')));
  v_phone := public.canonical_registration_phone(v_phone_raw, v_cc);

  -- WhatsApp (ঐচ্ছিক) — থাকলে একই নিয়মে যাচাই ও ক্যানোনিকাল ফরম্যাট
  v_wa_raw := regexp_replace(
    translate(coalesce(p_whatsapp, ''), '০১২৩৪৫৬৭৮৯', '0123456789'),
    '[^0-9+]', '', 'g');
  if v_wa_raw <> '' and v_wa_raw !~ '^\+?[0-9]{8,15}$' then
    raise exception 'সঠিক WhatsApp নাম্বার দিন (দেশের কোড সহ)।';
  end if;
  if v_wa_raw <> '' then
    v_cc := upper(btrim(coalesce(p_whatsapp_country, '')));
    v_whatsapp := public.canonical_registration_phone(v_wa_raw, v_cc);
  else
    v_whatsapp := '';
  end if;

  -- Facebook (ঐচ্ছিক) — register_student-এর হুবহু regex
  if v_facebook <> '' and v_facebook !~* '^(https?://)?(www\.|web\.|m\.|fb\.)?facebook\.com/(profile\.php\?id=[0-9]+|[A-Za-z0-9._-]+)(/.*|\?.*)?$' then
    raise exception 'শুধুমাত্র সঠিক Facebook প্রোফাইল/আইডির লিংক দিন (facebook.com/...)।';
  end if;

  -- WhatsApp অথবা Facebook — যেকোনো একটি আবশ্যক (ল্যান্ডিং ফর্মের মতোই)
  if v_wa_raw = '' and v_facebook = '' then
    raise exception 'WhatsApp নম্বর অথবা Facebook আইডি — যেকোনো একটি অবশ্যই দিতে হবে।';
  end if;

  if v_institution = '' then
    raise exception 'প্রতিষ্ঠান সংক্রান্ত উত্তর আবশ্যক।';
  end if;

  -- --- ডুপ্লিকেট চেক: একই নাম + একই ফোন (register_student-এর মতোই) ---
  -- ব্যাচ যাই হোক — আগের রেজিস্ট্রেশন/ভর্তি থাকলে নতুন রেজিস্ট্রেশন আটকানো হয়
  v_phone_dig := regexp_replace(
    regexp_replace(coalesce(v_phone, ''), '[^0-9]', '', 'g'),
    '^(00)?880', '0');

  select r.id, r.reg_id, r.admitted, b.name
    into v_dup_reg_row, v_existing, v_reg_admitted, v_dup_batch
    from public.student_registrations r
    left join public.batches b on b.id = r.batch_id
   where lower(btrim(r.full_name)) = lower(v_name)
     and regexp_replace(
           regexp_replace(coalesce(r.phone, ''), '[^0-9]', '', 'g'),
           '^(00)?880', '0') = v_phone_dig
   order by r.created_at desc
   limit 1;
  if v_existing is not null then
    v_reg_done := coalesce(v_reg_admitted, false);
    if not v_reg_done and to_regclass('public.student_admissions') is not null then
      if exists (
        select 1 from public.student_admissions a
         where a.registration_id = v_dup_reg_row
           and (a.payment_status = 'received' or a.student_id is not null)
      ) then
        v_reg_done := true;
      end if;
    end if;
    if not v_reg_done and exists (
      select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'students'
         and column_name = 'registration_id'
    ) then
      execute 'select exists (select 1 from public.students where registration_id = $1)'
        into v_reg_done using v_dup_reg_row;
    end if;
    if v_reg_done then
      raise exception 'এই নাম ও ফোনে আগেই ভর্তি সম্পন্ন হয়েছে (রেজিস্ট্রেশন নাম্বার: %, ব্যাচ: %)। নতুন ব্যাচে নিতে ভর্তি রেকর্ড বা স্টুডেন্টস পেজ ব্যবহার করুন।',
        v_existing, coalesce(v_dup_batch, '—');
    end if;
    raise exception 'এই নাম ও ফোন নম্বরে ইতিমধ্যেই রেজিস্ট্রেশন আছে (রেজিস্ট্রেশন নাম্বার: %, ব্যাচ: %)। দরকার হলে ব্যাচ মাইগ্রেশন করুন।',
      v_existing, coalesce(v_dup_batch, '—');
  end if;

  if to_regclass('public.student_admissions') is not null then
    select a.admission_id, a.payment_status, b.name into v_adm_id, v_adm_status, v_dup_batch
      from public.student_admissions a
      left join public.batches b on b.id = a.batch_id
     where lower(btrim(coalesce(a.full_name, ''))) = lower(v_name)
       and regexp_replace(
             regexp_replace(coalesce(a.phone, ''), '[^0-9]', '', 'g'),
             '^(00)?880', '0') = v_phone_dig
     order by a.created_at desc
     limit 1;
    if v_adm_id is not null then
      raise exception 'এই নাম ও ফোন নম্বরে ইতিমধ্যেই ভর্তি রেকর্ড আছে (Admission ID: %, ব্যাচ: %, পেমেন্ট: %)। দরকার হলে ব্যাচ মাইগ্রেশন করুন।',
        v_adm_id, coalesce(v_dup_batch, '—'),
        case when v_adm_status = 'received' then 'Received' else 'Pending' end;
    end if;
  end if;

  -- --- আইডি জেনারেশন + সংরক্ষণ (register_student-এর মতোই IIM-REG-#######) ---
  v_reg_id := 'IIM-REG-' || lpad(nextval('public.student_registrations_reg_seq')::text, 7, '0');

  insert into public.student_registrations
    (batch_id, reg_id, full_name, phone, institution, whatsapp, facebook, referral_id, admitted)
  values
    (v_batch.id, v_reg_id, v_name, v_phone, v_institution, nullif(v_whatsapp, ''), nullif(v_facebook, ''), nullif(v_referral, ''), coalesce(p_admitted, false));

  return jsonb_build_object(
    'status', 'success',
    'regId', v_reg_id,
    'batch', v_batch.name,
    'batch_id', v_batch.id,
    'whatsapp_group_link', v_batch.whatsapp_group_link,
    'messenger_group_link', v_batch.messenger_group_link,
    'message', 'ডাটা সফলভাবে সংরক্ষণ হয়েছে।'
  );
end $$;


-- ============================================================================
-- ভাগ ৯ক: RPC — migrate_my_registration() : পাবলিক ফর্ম থেকে আগের
--         রেজিস্ট্রেশন/ভর্তি আবেদন বর্তমান রেজিস্ট্রেশন-চালু ব্যাচে মাইগ্রেট
--         (anon; শুধু সঠিক Registration ID + ফোন মিললেই)।
--         • রেজিস্ট্রেশন থাকলে সেটি নতুন ব্যাচে যায়; এর pending ভর্তি আবেদনও
--           নতুন ব্যাচে যায়।
--         • রেজিস্ট্রেশন না থাকলে (ভর্তি সম্পন্ন) মাইগ্রেশন আটকায় — অফিসে
--           যোগাযোগ করতে বলা হয় (ড্যাশবোর্ড থেকে admin মাইগ্রেট করতে পারেন)।
-- ============================================================================

create or replace function public.migrate_my_registration(
  p_reg_id        text,
  p_phone         text,
  p_phone_country text default ''
)
returns jsonb language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_reg_id    text := upper(btrim(coalesce(p_reg_id, '')));
  v_phone_raw text;
  v_phone     text;
  v_phone_dig text;
  v_cc        text;
  v_batch     public.batches%rowtype;
  v_reg       public.student_registrations%rowtype;
  v_adm_id          uuid;
  v_adm_admission   text;
  v_adm_reg_id      text;
  v_adm_batch_id    uuid;
  v_adm_phone       text;
  v_adm_status      text;
  v_adm_student_id  uuid;
  v_adm_reg_link    uuid;
  v_reg_adm_id      text;
  v_reg_done        boolean := false;
begin
  if v_reg_id = '' then
    raise exception 'Registration ID আবশ্যক।';
  end if;

  v_phone_raw := regexp_replace(
    translate(coalesce(p_phone, ''), '০১২৩৪৫৬৭৮৯', '0123456789'),
    '[^0-9+]', '', 'g');
  if v_phone_raw = '' or v_phone_raw !~ '^\+?[0-9]{8,15}$' then
    raise exception 'সঠিক ফোন নাম্বার দিন (দেশের কোড সহ)।';
  end if;
  v_cc := upper(btrim(coalesce(p_phone_country, '')));
  v_phone := public.canonical_registration_phone(v_phone_raw, v_cc);
  v_phone_dig := regexp_replace(
    regexp_replace(v_phone, '[^0-9]', '', 'g'),
    '^(00)?880', '0');

  if public._throttle_limit('regmig:' || v_reg_id, 5, interval '10 minutes') then
    raise exception 'খুব বেশি বার চেষ্টা হয়েছে — কিছুক্ষণ পরে আবার চেষ্টা করুন।';
  end if;

  select * into v_batch from public.batches
    where registration_open
    order by created_at desc, id desc
    limit 1;
  if v_batch.id is null then
    raise exception 'এই মুহূর্তে রেজিস্ট্রেশন চালু নেই। অনুগ্রহ করে পরে আবার চেষ্টা করুন।';
  end if;

  -- --- আগের রেজিস্ট্রেশন (রেজিস্ট্রেশন টেবিলে থাকলে) ---
  select * into v_reg from public.student_registrations
    where reg_id = v_reg_id for update;

  if v_reg.id is not null then
    if regexp_replace(
         regexp_replace(coalesce(v_reg.phone, ''), '[^0-9]', '', 'g'),
         '^(00)?880', '0') <> v_phone_dig then
      raise exception 'এই রেজিস্ট্রেশন আইডির সাথে ফোন নম্বর মেলেনি।';
    end if;

    -- পুরনো ভর্তি সম্পন্ন রেজিস্ট্রেশন সারি থাকলে পাবলিক মাইগ্রেশন হয় না
    if coalesce(v_reg.admitted, false) then
      raise exception 'আপনার ভর্তি আগেই সম্পন্ন হয়েছে (রেজিস্ট্রেশন নাম্বার: %)। নতুন ব্যাচে যুক্ত হতে মাদ্রাসা অফিসে যোগাযোগ করুন।', v_reg.reg_id;
    end if;
    if to_regclass('public.student_admissions') is not null then
      select a.admission_id into v_reg_adm_id
        from public.student_admissions a
       where a.registration_id = v_reg.id
         and (a.payment_status = 'received' or a.student_id is not null)
       order by a.created_at desc
       limit 1;
      if v_reg_adm_id is not null then
        raise exception 'আপনার ভর্তি আগেই সম্পন্ন হয়েছে (Admission ID: %)। নতুন ব্যাচে যুক্ত হতে মাদ্রাসা অফিসে যোগাযোগ করুন।', v_reg_adm_id;
      end if;
    end if;
    if exists (
      select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'students'
         and column_name = 'registration_id'
    ) then
      execute 'select exists (select 1 from public.students where registration_id = $1)'
        into v_reg_done using v_reg.id;
      if v_reg_done then
        raise exception 'আপনার ভর্তি আগেই সম্পন্ন হয়েছে (রেজিস্ট্রেশন নাম্বার: %)। নতুন ব্যাচে যুক্ত হতে মাদ্রাসা অফিসে যোগাযোগ করুন।', v_reg.reg_id;
      end if;
    end if;

    if v_reg.batch_id = v_batch.id then
      return jsonb_build_object(
        'status', 'success',
        'already', true,
        'regId', v_reg.reg_id,
        'batch', v_batch.name,
        'batch_id', v_batch.id,
        'whatsapp_group_link', v_batch.whatsapp_group_link,
        'messenger_group_link', v_batch.messenger_group_link,
        'message', 'আপনার রেজিস্ট্রেশন এই ব্যাচেই আছে।'
      );
    end if;

    update public.student_registrations
       set batch_id = v_batch.id,
           admitted = false
     where id = v_reg.id;

    -- এই রেজিস্ট্রেশনের pending ভর্তি আবেদন থাকলে সেটিও নতুন ব্যাচে যায়
    if to_regclass('public.student_admissions') is not null then
      update public.student_admissions
         set batch_id = v_batch.id
       where registration_id = v_reg.id
         and payment_status = 'pending'
         and student_id is null;
      select admission_id into v_reg_adm_id from public.student_admissions
        where registration_id = v_reg.id
        order by created_at desc
        limit 1;
    end if;

    return jsonb_build_object(
      'status', 'success',
      'regId', v_reg.reg_id,
      'admissionId', v_reg_adm_id,
      'batch', v_batch.name,
      'batch_id', v_batch.id,
      'whatsapp_group_link', v_batch.whatsapp_group_link,
      'messenger_group_link', v_batch.messenger_group_link,
      'message', 'ব্যাচ মাইগ্রেশন সফল হয়েছে — এখন আপনি "' || v_batch.name || '" ব্যাচে রেজিস্টার্ড।'
    );
  end if;

  -- --- রেজিস্ট্রেশন সারি নেই — ভর্তি রেকর্ডের reg_id দিয়ে খোঁজা ---
  if to_regclass('public.student_admissions') is not null then
    select a.id, a.admission_id, a.reg_id, a.batch_id, a.phone,
           a.payment_status, a.student_id, a.registration_id
      into v_adm_id, v_adm_admission, v_adm_reg_id, v_adm_batch_id,
           v_adm_phone, v_adm_status, v_adm_student_id, v_adm_reg_link
      from public.student_admissions a
     where upper(btrim(coalesce(a.reg_id, ''))) = v_reg_id
     order by a.created_at desc
     limit 1
     for update;
  end if;

  if v_adm_id is null then
    raise exception 'এই Registration ID খুঁজে পাওয়া যায়নি। সঠিক আইডি দিন।';
  end if;

  if regexp_replace(
       regexp_replace(coalesce(v_adm_phone, ''), '[^0-9]', '', 'g'),
       '^(00)?880', '0') <> v_phone_dig then
    raise exception 'এই রেজিস্ট্রেশন আইডির সাথে ফোন নম্বর মেলেনি।';
  end if;

  if v_adm_status = 'received' or v_adm_student_id is not null then
    raise exception 'আপনার ভর্তি আগেই সম্পন্ন হয়েছে (Admission ID: %)। নতুন ব্যাচে যুক্ত হতে মাদ্রাসা অফিসে যোগাযোগ করুন।', v_adm_admission;
  end if;

  if v_adm_batch_id = v_batch.id then
    return jsonb_build_object(
      'status', 'success',
      'already', true,
      'regId', v_adm_reg_id,
      'admissionId', v_adm_admission,
      'batch', v_batch.name,
      'batch_id', v_batch.id,
      'whatsapp_group_link', v_batch.whatsapp_group_link,
      'messenger_group_link', v_batch.messenger_group_link,
      'message', 'আপনার ভর্তি আবেদন এই ব্যাচেই আছে।'
    );
  end if;

  update public.student_admissions
     set batch_id = v_batch.id
   where id = v_adm_id;

  if v_adm_reg_link is not null then
    update public.student_registrations
       set batch_id = v_batch.id,
           admitted = false
     where id = v_adm_reg_link;
  end if;

  return jsonb_build_object(
    'status', 'success',
    'regId', v_adm_reg_id,
    'admissionId', v_adm_admission,
    'batch', v_batch.name,
    'batch_id', v_batch.id,
    'whatsapp_group_link', v_batch.whatsapp_group_link,
    'messenger_group_link', v_batch.messenger_group_link,
    'message', 'ব্যাচ মাইগ্রেশন সফল হয়েছে — এখন আপনি "' || v_batch.name || '" ব্যাচে রেজিস্টার্ড।'
  );
end $$;


-- ============================================================================
-- ভাগ ১০: Grants — RPC চালানোর অনুমতি
-- ============================================================================

grant execute on function public.registration_open_batch() to anon, authenticated;
grant execute on function public.get_public_stats() to anon, authenticated;
grant execute on function public.set_batch_registration(uuid, boolean) to authenticated;
grant execute on function public.register_student(text, text, text, text, text, text, text, text, text)
  to anon, authenticated;
grant execute on function public.admin_register_student(uuid, text, text, text, text, text, text, text, text, boolean)
  to authenticated;
grant execute on function public.migrate_my_registration(text, text, text)
  to anon, authenticated;
