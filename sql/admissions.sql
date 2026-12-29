-- ইক্বরা ইসলামিক মাদরাসা — ভর্তি / এডমিশন সিস্টেম
-- চালানোর ক্রম: base sql/supabase-schema.sql → sql/student-registrations.sql → এই ফাইল।
-- পুনরায় চালানো নিরাপদ (additive, idempotent); প্রোডাকশনে আগে ব্যাকআপ ও রিভিউ করুন।
--
-- কী করে:
--   • batches.admission_open = true থাকা সর্বশেষ তৈরি ব্যাচকেই "ভর্তি চালু ব্যাচ" ধরা হয়
--     (admission_open_batch RPC)। পাবলিক ফর্মে আর ব্যাচ সিলেক্ট করতে হয় না।
--   • student_admissions টেবিল — প্রতি রেজিস্ট্রেশনের একটিই ভর্তি রেকর্ড
--     (registration_id UNIQUE) এবং একটিই Admission ID (IIM-ADM-#######)।
--     ভর্তি রেকর্ডেই শিক্ষার্থীর সম্পূর্ণ তথ্য (নাম, ফোন, WhatsApp, Facebook,
--     প্রতিষ্ঠান, রেফারেল আইডি, রেজিস্ট্রেশন আইডি) সংরক্ষিত থাকে —
--     student_registrations মুছে গেলেও এই তথ্য অটুট থাকে।
--   • students.admission_row_id — students টেবিলের প্রতিটি সারি ভর্তি
--     রেকর্ডের UUID (student_admissions.id) দিয়ে যুক্ত; নাম/ফোন ইত্যাদি
--     তথ্য ভর্তি রেকর্ড থেকেই সিঙ্ক হয় (ডুপ্লিকেট করে আলাদা রাখা হয় না)।
--   • ভর্তি প্রক্রিয়া দুই ধাপে:
--       ১. আবেদন (register_admission / admin_register_admission):
--          student_admissions-এ রেকর্ড + Admission ID (IIM-ADM-#######),
--          payment_status ডিফল্ট 'pending' — এখনো রেজিস্ট্রেশন admitted নয়,
--          স্টুডেন্ট students টেবিলে (মূল ব্যাচে) যায় না।
--       ২. পেমেন্ট received (set_admission_payment_status / admin RPC-তে
--          p_payment_status = 'received'): এখনই ভর্তি সম্পন্ন — students টেবিলে
--          স্টুডেন্ট যোগ/হালনাগাদ (admission_row_id = ভর্তি রেকর্ডের UUID),
--          তারপর student_registrations থেকে সেই রেজিস্ট্রেশন সারি মুছে ফেলা হয়
--          (রেজিস্ট্রেশন মুছলেও ভর্তি রেকর্ডে সব তথ্য থেকে যায়)।
--   • ব্যাচ মুছে ফেললে ওই ব্যাচের সব স্টুডেন্টও ডাটাবেস থেকেই মুছে যায় —
--     students.batch_id FK-এর ON DELETE CASCADE নিশ্চিত করা হয় (ভাগ ১)।

-- ============================================================================
-- ভাগ ১: ব্যাচ ডিলিট করলে ওই ব্যাচের সব স্টুডেন্ট মুছে যাওয়া নিশ্চিত করা
--         (base schema-তে FK আগে থেকেই cascade; পুরনো ডাটাবেসেও নিশ্চিত করা হয়)
-- ============================================================================

do $$
declare
  r record;
begin
  for r in
    select conname, confdeltype
      from pg_constraint
     where conrelid = 'public.students'::regclass
       and contype = 'f'
       and confrelid = 'public.batches'::regclass
  loop
    if r.confdeltype <> 'c' then
      execute format('alter table public.students drop constraint %I', r.conname);
    end if;
  end loop;

  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.students'::regclass
       and contype = 'f'
       and confrelid = 'public.batches'::regclass
       and confdeltype = 'c'
  ) then
    alter table public.students
      add constraint students_batch_id_fkey
      foreign key (batch_id) references public.batches(id) on delete cascade;
  end if;
end $$;


-- ============================================================================
-- ভাগ ২: students.registration_id — কোন রেজিস্ট্রেশন থেকে স্টুডেন্ট তৈরি
--         (ডুপ্লিকেট স্টুডেন্ট ঠেকাতে এক রেজিস্ট্রেশনে একটির বেশি নয়)
-- ============================================================================

alter table public.students
  add column if not exists registration_id uuid;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.students'::regclass
       and conname = 'students_registration_id_fkey'
  ) then
    alter table public.students
      add constraint students_registration_id_fkey
      foreign key (registration_id) references public.student_registrations(id) on delete set null;
  end if;
end $$;

create unique index if not exists students_registration_id_key
  on public.students (registration_id) where registration_id is not null;

-- students.phone / whatsapp ঘরায় রেজিস্ট্রেশনের ক্যানোনিকাল ফরম্যাটের শেষের
-- দেশের কোড (যেমন " BD") রাখা হয় না — "+8801303208659 BD" → "+8801303208659"
update public.students
   set phone = regexp_replace(btrim(phone), '[[:space:]]+[A-Za-z]{2}$', '')
 where phone ~ '[[:space:]]+[A-Za-z]{2}$';

update public.students
   set whatsapp = regexp_replace(btrim(whatsapp), '[[:space:]]+[A-Za-z]{2}$', '')
 where whatsapp is not null
   and whatsapp ~ '[[:space:]]+[A-Za-z]{2}$';


-- ============================================================================
-- ভাগ ৩: student_admissions — ভর্তি রেকর্ড (Registration শিটের ভর্তি অংশ)
--         Payment fields: payment_method, payment_method_name, account_number,
--         trx_id, amount, opinion; Admission ID: IIM-ADM-#######।
-- ============================================================================

create table if not exists public.student_admissions (
  id                  uuid primary key default gen_random_uuid(),
  registration_id     uuid references public.student_registrations(id) on delete set null,
  batch_id            uuid not null references public.batches(id) on delete cascade,
  student_id          uuid references public.students(id) on delete set null,
  admission_id        text not null unique,
  full_name           text,
  phone               text,
  whatsapp            text,
  facebook            text,
  institution         text,
  referral_id         text,
  reg_id              text,
  payment_method      text not null check (char_length(btrim(payment_method)) between 1 and 100),
  payment_method_name text,
  account_number      text not null check (char_length(btrim(account_number)) between 6 and 40),
  trx_id              text,
  amount              numeric(12,2) not null check (amount > 0),
  opinion             text not null check (char_length(btrim(opinion)) between 1 and 2000),
  payment_status      text not null default 'pending' check (payment_status in ('pending', 'received')),
  student_created     boolean not null default false,
  created_by          uuid references auth.users(id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint student_admissions_registration_key unique (registration_id)
);

create unique index if not exists student_admissions_registration_key
  on public.student_admissions (registration_id);

-- পুরনো (আগে তৈরি) student_admissions টেবিলেও payment_status / student_created যোগ (additive)
alter table public.student_admissions
  add column if not exists payment_status text not null default 'pending';
alter table public.student_admissions
  add column if not exists student_created boolean not null default false;

-- ভর্তি রেকর্ডেই শিক্ষার্থীর সম্পূর্ণ তথ্য রাখা হয় — রেজিস্ট্রেশন মুছে গেলেও থাকে
alter table public.student_admissions add column if not exists full_name   text;
alter table public.student_admissions add column if not exists phone       text;
alter table public.student_admissions add column if not exists whatsapp    text;
alter table public.student_admissions add column if not exists facebook    text;
alter table public.student_admissions add column if not exists institution text;
alter table public.student_admissions add column if not exists referral_id text;
alter table public.student_admissions add column if not exists reg_id      text;

-- রেজিস্ট্রেশন মুছে ফেললে ভর্তি রেকর্ড যেন মুছে না যায়: registration_id nullable +
-- FK ON DELETE SET NULL
update public.student_admissions a
   set full_name   = coalesce(a.full_name,   r.full_name),
       phone       = coalesce(a.phone,       r.phone),
       whatsapp    = coalesce(a.whatsapp,    r.whatsapp),
       facebook    = coalesce(a.facebook,    r.facebook),
       institution = coalesce(a.institution, r.institution),
       referral_id = coalesce(a.referral_id, r.referral_id),
       reg_id      = coalesce(a.reg_id,      r.reg_id)
  from public.student_registrations r
 where a.registration_id = r.id
   and (a.full_name is null or a.phone is null or a.reg_id is null);

alter table public.student_admissions alter column registration_id drop not null;

do $$
declare
  r record;
begin
  for r in
    select conname
      from pg_constraint
     where conrelid = 'public.student_admissions'::regclass
       and contype = 'f'
       and confrelid = 'public.student_registrations'::regclass
  loop
    execute format('alter table public.student_admissions drop constraint %I', r.conname);
  end loop;
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.student_admissions'::regclass
       and conname = 'student_admissions_registration_id_fkey'
  ) then
    alter table public.student_admissions
      add constraint student_admissions_registration_id_fkey
      foreign key (registration_id) references public.student_registrations(id) on delete set null;
  end if;
end $$;

-- students.admission_row_id — students সারি ভর্তি রেকর্ডের UUID-তে যুক্ত
-- (একই ভর্তি রেকর্ডে একাধিক স্টুডেন্ট নয়)
alter table public.students
  add column if not exists admission_row_id uuid;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.students'::regclass
       and conname = 'students_admission_row_id_fkey'
  ) then
    alter table public.students
      add constraint students_admission_row_id_fkey
      foreign key (admission_row_id) references public.student_admissions(id) on delete set null;
  end if;
end $$;

create unique index if not exists students_admission_row_id_key
  on public.students (admission_row_id) where admission_row_id is not null;

-- পুরনো স্টুডেন্টদের ভর্তি রেকর্ডের UUID-তে যুক্ত করা
update public.students s
   set admission_row_id = x.admission_row_id
  from (
    select s2.id as student_id,
           (select a.id
              from public.student_admissions a
             where a.student_id = s2.id
                or (s2.registration_id is not null and a.registration_id = s2.registration_id)
                or (s2.admission_id is not null and a.admission_id = s2.admission_id)
             order by (a.student_id = s2.id) desc, a.created_at
             limit 1) as admission_row_id
      from public.students s2
  ) x
 where x.student_id = s.id
   and x.admission_row_id is not null
   and s.admission_row_id is null;

-- students-এর তথ্য ভর্তি রেকর্ডের সাথে মিলিয়ে নেওয়া (ভর্তি রেকর্ডই মূল উৎস)
update public.students s
   set name         = coalesce(nullif(left(btrim(a.full_name), 80), ''), s.name),
       phone        = coalesce(nullif(regexp_replace(btrim(coalesce(a.phone, '')), '[[:space:]]+[A-Za-z]{2}$', ''), ''), s.phone),
       whatsapp     = coalesce(nullif(regexp_replace(btrim(coalesce(a.whatsapp, '')), '[[:space:]]+[A-Za-z]{2}$', ''), ''), s.whatsapp),
       facebook     = coalesce(nullif(btrim(a.facebook), ''), s.facebook),
       institution  = coalesce(nullif(btrim(a.institution), ''), s.institution),
       referral_id  = coalesce(nullif(btrim(a.referral_id), ''), s.referral_id),
       reg_id       = coalesce(nullif(btrim(a.reg_id), ''), s.reg_id),
       admission_id = coalesce(nullif(btrim(a.admission_id), ''), s.admission_id)
  from public.student_admissions a
 where s.admission_row_id = a.id;

-- পুরনো ভর্তি সম্পন্ন রেজিস্ট্রেশন সারি এখানে মোছা হয় না — আগের ডাটা অপরিবর্তিত থাকে।
-- (নতুন ভর্তি সম্পন্ন হলে complete_admission_record নিজের রেজিস্ট্রেশন সারি মুছে ফেলে;
--  পুরনো সারি থেকে গেলেও ডুপ্লিকেট চেক, মাইগ্রেশন ও ড্যাশবোর্ড সেটি সামলায়)

-- রেজিস্ট্রেশনের তথ্য সম্পাদনা হলে সংশ্লিষ্ট ভর্তি রেকর্ডের তথ্যও হালনাগাদ
create or replace function public.sync_admission_from_registration()
returns trigger language plpgsql security definer
set search_path = public, pg_catalog
as $$
begin
  update public.student_admissions
     set full_name   = new.full_name,
         phone       = new.phone,
         whatsapp    = new.whatsapp,
         facebook    = new.facebook,
         institution = new.institution,
         referral_id = new.referral_id,
         reg_id      = new.reg_id
   where registration_id = new.id;
  return new;
end $$;

drop trigger if exists student_registrations_sync_admission_trg on public.student_registrations;
create trigger student_registrations_sync_admission_trg
  after update on public.student_registrations
  for each row execute function public.sync_admission_from_registration();

-- আগে ভর্তি সম্পন্ন হওয়া রেকর্ডে স্টুডেন্ট নতুন তৈরি হয়েছিল ধরে নেওয়া হয় (revert-এ কাজে লাগে)
update public.student_admissions a
   set student_created = true
  from public.students s
 where s.id = a.student_id
   and (s.admission_row_id = a.id
        or (s.registration_id is not null and s.registration_id = a.registration_id))
   and a.student_id is not null
   and a.student_created = false;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.student_admissions'::regclass
       and conname = 'student_admissions_payment_status_check'
  ) then
    alter table public.student_admissions
      add constraint student_admissions_payment_status_check
      check (payment_status in ('pending', 'received'));
  end if;
end $$;

-- আগের নিয়মে ভর্তি সম্পন্ন হওয়া (স্টুডেন্ট তৈরি) রেকর্ডগুলো 'received' ধরা হয় —
-- নতুন pending আবেদনে student_id null থাকে, তাই এতে হাত পড়ে না
update public.student_admissions
   set payment_status = 'received'
 where payment_status = 'pending'
   and student_id is not null;

create index if not exists student_admissions_created_idx
  on public.student_admissions (created_at desc);
create index if not exists student_admissions_batch_idx
  on public.student_admissions (batch_id);
create index if not exists student_admissions_admission_id_idx
  on public.student_admissions (admission_id);

-- updated_at স্বয়ংক্রিয় রাখা — base schema-র শেয়ার্ড public.set_updated_at()
drop trigger if exists student_admissions_updated_at_trg on public.student_admissions;
create trigger student_admissions_updated_at_trg
  before update on public.student_admissions
  for each row execute function public.set_updated_at();

create sequence if not exists public.student_admissions_adm_seq;

-- RLS: সদস্যরা পড়তে পারে; সম্পাদনা/মুছে ফেলা শুধু admin; insert শুধু RPC-তে।
alter table public.student_admissions enable row level security;

drop policy if exists "student admissions read" on public.student_admissions;
-- ভর্তির পেমেন্ট তথ্য (অ্যাকাউন্ট নাম্বার, trx, মতামত) শুধু Admin/উস্তাজা/
-- স্টাফ দেখবে। আগে সব সদস্য (এমনকি marketing-member) সরাসরি API দিয়ে
-- সব ভর্তির পেমেন্ট তথ্য পড়তে পারত।
create policy "student admissions read" on public.student_admissions
  for select to authenticated
  using (public.is_staff());

drop policy if exists "student admissions update" on public.student_admissions;
create policy "student admissions update" on public.student_admissions
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "student admissions delete" on public.student_admissions;
create policy "student admissions delete" on public.student_admissions
  for delete to authenticated
  using (public.is_admin());

revoke all on public.student_admissions from anon;
revoke insert, delete on public.student_admissions from authenticated;
grant select, update, delete on public.student_admissions to authenticated;


-- ============================================================================
-- ভাগ ৪: RPC — admission_open_batch() : ভর্তি চালু ব্যাচ (সর্বশেষ তৈরি)
--         পাবলিক ফর্মের ব্যানার ও অটো-সিলেকশন এর উপর চলে; anon চালাতে পারে।
-- ============================================================================

create or replace function public.admission_open_batch()
returns jsonb language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  b public.batches%rowtype;
begin
  select * into b from public.batches
    where admission_open
    order by created_at desc, id desc
    limit 1;

  if b.id is null then
    return jsonb_build_object('status', 'closed');
  end if;

  return jsonb_build_object(
    'status', 'open',
    'batch_id', b.id,
    'batch_name', b.name,
    'class_start_date', b.class_start_date
  );
end $$;


-- ============================================================================
-- ভাগ ৫: ইন্টার্নাল হেল্পার — next_student_roll() / create_admission_pending()
--         / complete_admission_record() — পাবলিক/অ্যাডমিন RPC-র মূল কাজ
--         (সরাসরি grant করা হয় না)।
-- ============================================================================

-- ব্যাচের চলমান সংখ্যার রোলগুলোর সর্বোচ্চ + ১ (ব্যস্ত রোল এড়িয়ে পরের ফাঁকা রোল)
create or replace function public.next_student_roll(p_batch_id uuid)
returns text language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_roll text;
begin
  select ((coalesce(max(roll::numeric), 0) + 1)::text) into v_roll
    from public.students
   where batch_id = p_batch_id and is_active and roll ~ '^[0-9]+$';
  if v_roll is null or v_roll = '' then v_roll := '1'; end if;

  while exists (
    select 1 from public.students
     where batch_id = p_batch_id and is_active
       and lower(roll) = lower(v_roll)
  ) loop
    v_roll := ((v_roll::numeric) + 1)::text;
  end loop;
  return v_roll;
end $$;

revoke all on function public.next_student_roll(uuid) from public, anon, authenticated;

create or replace function public.create_admission_pending(
  p_registration_id     uuid,
  p_payment_method      text,
  p_payment_method_name text,
  p_account_number      text,
  p_trx_id              text,
  p_amount              numeric,
  p_opinion             text,
  p_created_by          uuid
)
returns jsonb language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_reg        public.student_registrations%rowtype;
  v_batch      public.batches%rowtype;
  v_adm_id     text;
  v_pay_method text;
  v_pay_name   text;
  v_account    text;
  v_trx        text;
  v_opinion    text;
  v_amount     numeric;
begin
  -- রেজিস্ট্রেশন লক করে পড়া — একই রেজিস্ট্রেশনে সমান্তরালে দুইবার আবেদন আটকায়
  select * into v_reg from public.student_registrations
    where id = p_registration_id for update;

  if v_reg.id is null then
    raise exception 'রেজিস্ট্রেশন পাওয়া যায়নি';
  end if;

  -- --- ডুপ্লিকেট ভর্তি আবেদন আটকানো ---
  select admission_id into v_adm_id
    from public.student_admissions where registration_id = v_reg.id;
  if v_adm_id is not null then
    raise exception 'এই রেজিস্ট্রেশন আগেই ভর্তি আবেদন করা হয়েছে (Admission ID: %)', v_adm_id;
  end if;
  -- রেজিস্ট্রেশন এডিটে শুধু "ভর্তি হয়েছে" ফ্ল্যাগ বসানো হলে (students রো
  -- ছাড়া) সেটি পুরোনো/অসম্পূর্ণ তথ্য — ফ্ল্যাগটি নিজে থেকে পরিষ্কার করে
  -- ভর্তি আবেদন চালু রাখি। সত্যিই স্টুডেন্ট তৈরি হলে তবেই আটকাবে।
  if v_reg.admitted then
    if exists (select 1 from public.students s where s.registration_id = v_reg.id) then
      raise exception 'এই রেজিস্ট্রেশন আগেই ভর্তি হিসেবে চিহ্নিত আছে';
    end if;
    update public.student_registrations
       set admitted = false
     where id = v_reg.id;
  end if;

  -- --- ইনপুট যাচাই ---
  v_pay_method := btrim(coalesce(p_payment_method, ''));
  v_pay_name   := btrim(coalesce(p_payment_method_name, ''));
  v_trx        := btrim(coalesce(p_trx_id, ''));
  v_opinion    := btrim(coalesce(p_opinion, ''));
  v_amount     := coalesce(p_amount, 0);

  if v_pay_method = '' then
    raise exception 'পেমেন্ট মাধ্যম নির্বাচন করুন।';
  end if;
  if v_pay_method = 'অন্য' and v_pay_name = '' then
    raise exception 'পেমেন্ট মাধ্যমের নাম লিখুন।';
  end if;
  if char_length(v_pay_name) > 1000 or char_length(v_trx) > 100 then
    raise exception 'কোনো একটি field-এর data অতিরিক্ত বড়।';
  end if;

  v_account := regexp_replace(
    translate(coalesce(p_account_number, ''), '০১২৩৪৫৬৭৮৯', '0123456789'),
    '[^0-9+]', '', 'g');
  if v_account = '' then
    raise exception 'যে নাম্বার থেকে টাকা পাঠিয়েছেন তা লিখুন।';
  end if;
  if v_account !~ '^(\+?880|0)1[3-9][0-9]{8}$' then
    raise exception 'সঠিক বিকাশ/অ্যাকাউন্ট নাম্বার দিন (যেমনঃ 01XXXXXXXXX)।';
  end if;

  if v_amount <= 0 then
    raise exception 'ভর্তি হাদিয়ার পরিমান দিন।';
  end if;
  if v_opinion = '' then
    raise exception 'আপনার মতামত লিখুন।';
  end if;
  if char_length(v_opinion) > 2000 then
    raise exception 'মতামত ২০০০ অক্ষরের বেশি হতে পারবে না।';
  end if;

  -- --- ভর্তি চালু ব্যাচ (সর্বশেষ তৈরি) — পাবলিক ফর্মে ব্যাচ সিলেক্ট থাকে না ---
  select * into v_batch from public.batches
    where admission_open
    order by created_at desc, id desc
    limit 1;
  if v_batch.id is null then
    raise exception 'এই মুহূর্তে কোনো ব্যাচে ভর্তি চালু নেই। অনুগ্রহ করে পরে আবার চেষ্টা করুন।';
  end if;

  -- --- ভর্তি রেকর্ড (Admission ID: IIM-ADM-#######) — পেমেন্ট স্ট্যাটাস ডিফল্ট pending ---
  -- পেমেন্ট received না হওয়া পর্যন্ত স্টুডেন্ট students টেবিলে (মূল ব্যাচে) যায় না
  v_adm_id := 'IIM-ADM-' || lpad(nextval('public.student_admissions_adm_seq')::text, 7, '0');

  insert into public.student_admissions
    (registration_id, batch_id, admission_id, full_name, phone, whatsapp, facebook, institution, referral_id, reg_id,
     payment_method, payment_method_name, account_number, trx_id, amount, opinion, payment_status, created_by)
  values
    (v_reg.id, v_batch.id, v_adm_id, v_reg.full_name, v_reg.phone, v_reg.whatsapp, v_reg.facebook, v_reg.institution, v_reg.referral_id, v_reg.reg_id,
     v_pay_method, nullif(v_pay_name, ''), v_account, nullif(v_trx, ''), v_amount, v_opinion, 'pending', p_created_by);

  return jsonb_build_object(
    'status', 'success',
    'admissionId', v_adm_id,
    'regId', v_reg.reg_id,
    'batch', v_batch.name,
    'batch_id', v_batch.id,
    'whatsapp_group_link', v_batch.whatsapp_group_link,
    'messenger_group_link', v_batch.messenger_group_link,
    'payment_status', 'pending',
    'message', 'ভর্তি আবেদন সফলভাবে জমা হয়েছে — পেমেন্ট যাচাই বাকি।'
  );
end $$;


create or replace function public.complete_admission_record(
  p_admission_row_id uuid,
  p_created_by       uuid
)
returns jsonb language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_adm        public.student_admissions%rowtype;
  v_reg        public.student_registrations%rowtype;
  v_batch      public.batches%rowtype;
  v_student    public.students%rowtype;
  v_roll       text;
  v_attempt    int := 0;
  v_phone_dig  text;
  v_created    boolean := false;
  v_linked     boolean := false;
  v_reroll     boolean := false;
  v_old_roll   text;
  v_phone      text;
  v_wa         text;
  v_reg_row    uuid;
begin
  select * into v_adm from public.student_admissions
    where id = p_admission_row_id for update;

  if v_adm.id is null then
    raise exception 'ভর্তি রেকর্ড পাওয়া যায়নি';
  end if;

  v_reg_row := v_adm.registration_id;

  -- রেজিস্ট্রেশন এখনো থাকলে সর্বশেষ তথ্য ভর্তি রেকর্ডে কপি করা হয়
  -- (এরপর রেজিস্ট্রেশন সারি মুছে ফেলা হবে)
  if v_reg_row is not null then
    select * into v_reg from public.student_registrations
      where id = v_reg_row for update;
    if v_reg.id is not null then
      update public.student_admissions
         set full_name   = v_reg.full_name,
             phone       = v_reg.phone,
             whatsapp    = v_reg.whatsapp,
             facebook    = v_reg.facebook,
             institution = v_reg.institution,
             referral_id = v_reg.referral_id,
             reg_id      = v_reg.reg_id
       where id = v_adm.id
       returning * into v_adm;
    end if;
  end if;

  if coalesce(btrim(v_adm.full_name), '') = '' then
    raise exception 'ভর্তি রেকর্ডে শিক্ষার্থীর তথ্য পাওয়া যায়নি';
  end if;

  select * into v_batch from public.batches where id = v_adm.batch_id;
  if v_batch.id is null then
    raise exception 'ব্যাচ পাওয়া যায়নি';
  end if;

  -- ভর্তি রেকর্ডের ক্যানোনিকাল ফোন "+8801303208659 BD" → স্টুডেন্টে "+8801303208659"
  -- (শেষের দেশের কোড বাদ, কারণ students.phone/whatsapp সাদা ফরম্যাটে থাকে)
  v_phone := regexp_replace(btrim(coalesce(v_adm.phone, '')), '[[:space:]]+[A-Za-z]{2}$', '');
  v_wa := nullif(regexp_replace(btrim(coalesce(v_adm.whatsapp, '')), '[[:space:]]+[A-Za-z]{2}$', ''), '');

  -- আগেই received হয়ে ভর্তি সম্পন্ন হলে সেই ফলাফলই ফেরত (idempotent)
  if v_adm.payment_status = 'received' and v_adm.student_id is not null then
    select * into v_student from public.students where id = v_adm.student_id;
    return jsonb_build_object(
      'status', 'success',
      'admissionId', v_adm.admission_id,
      'regId', v_adm.reg_id,
      'batch', v_batch.name,
      'batch_id', v_batch.id,
      'student_id', v_student.id,
      'roll', v_student.roll,
      'payment_status', 'received',
      'message', 'ভর্তি সফলভাবে সম্পন্ন হয়েছে।'
    );
  end if;

  -- --- স্টুডেন্ট তৈরি/পুনঃব্যবহার (ডুপ্লিকেট নয়) — ভর্তি রেকর্ডের UUID দিয়ে যুক্ত ---
  -- আগে এই ভর্তির সাথেই যুক্ত স্টুডেন্ট খোঁজা হয় (admission UUID → Admission ID →
  -- রেজিস্ট্রেশন লিংক → রেজিস্ট্রেশন আইডি); পেমেন্ট pending করে আবার received
  -- করলেও সেই একই স্টুডেন্ট ফেরে, নতুন সারি বা ডুপ্লিকেট তৈরি হয় না।
  select * into v_student from public.students
    where admission_row_id = v_adm.id limit 1;

  if v_student.id is null then
    select * into v_student from public.students
      where admission_id = v_adm.admission_id limit 1;
  end if;

  if v_student.id is null and v_reg_row is not null then
    select * into v_student from public.students
      where registration_id = v_reg_row limit 1;
  end if;

  if v_student.id is null and coalesce(btrim(v_adm.reg_id), '') <> '' then
    select * into v_student from public.students
      where reg_id = btrim(v_adm.reg_id) limit 1;
  end if;

  if v_student.id is not null then
    v_linked := true;
  end if;

  if v_student.id is null then
    -- ফোন ক্যানোনিকাল ফর্ম্যাট ভিন্ন হলেও (+880... BD vs 01...) ডিজিট মিলিয়ে চেক;
    -- 880/00880 প্রিফিক্স এলে 0 ধরে নেওয়া হয় (বাংলাদেশী নাম্বার)
    v_phone_dig := regexp_replace(
      regexp_replace(coalesce(v_adm.phone, ''), '[^0-9]', '', 'g'),
      '^(00)?880', '0');
    select * into v_student from public.students
      where batch_id = v_batch.id
        and is_active
        and lower(btrim(name)) = lower(btrim(v_adm.full_name))
        and regexp_replace(
              regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g'),
              '^(00)?880', '0') = v_phone_dig
      limit 1;
  end if;

  if v_student.id is not null then
    -- আগের স্টুডেন্টকেই এই ভর্তি রেকর্ডে যুক্ত করা হয় (নতুন ডুপ্লিকেট নয়);
    -- অন্য ব্যাচে থাকলে ভর্তির ব্যাচে সরানো হয়, আর রোল সংঘর্ষ হলে (ধরা যাক
    -- অন্য স্টুডেন্ট একই রোল নিয়ে সক্রিয়) পরের ফাঁকা রোল নেওয়া হয়।
    v_created := v_linked;
    v_old_roll := v_student.roll;
    v_reroll := (v_student.batch_id is distinct from v_batch.id);
    loop
      v_attempt := v_attempt + 1;
      begin
        if v_reroll then
          v_roll := public.next_student_roll(v_batch.id);
        else
          v_roll := v_old_roll;
        end if;
        update public.students
           set batch_id = v_batch.id,
               roll = v_roll,
               is_active = true,
               admission_row_id = v_adm.id,
               registration_id = null,
               name = left(btrim(v_adm.full_name), 80),
               phone = v_phone,
               whatsapp = coalesce(v_wa, whatsapp),
               facebook = coalesce(nullif(btrim(v_adm.facebook), ''), facebook),
               institution = coalesce(nullif(btrim(v_adm.institution), ''), institution),
               referral_id = coalesce(nullif(btrim(v_adm.referral_id), ''), referral_id),
               reg_id = coalesce(nullif(btrim(v_adm.reg_id), ''), reg_id),
               admission_id = v_adm.admission_id
         where id = v_student.id
         returning * into v_student;
        exit;
      exception when unique_violation then
        if v_attempt >= 5 then
          raise exception 'রোল নাম্বার তৈরি করা যায়নি — আবার চেষ্টা করুন।';
        end if;
        -- রোল সংঘর্ষ ধরে পরের চেষ্টায় নতুন (ফাঁকা) রোল নেওয়া হয়
        v_reroll := true;
      end;
    end loop;
  else
    -- নতুন স্টুডেন্ট — ব্যাচের পরবর্তী ফাঁকা রোল (সংঘর্ষ হলে আবার চেষ্টা)
    loop
      v_attempt := v_attempt + 1;
      begin
        v_roll := public.next_student_roll(v_batch.id);
        insert into public.students
          (batch_id, admission_row_id, name, roll, phone, whatsapp,
           facebook, institution, referral_id, reg_id, admission_id, is_active, created_by)
        values
          (v_batch.id, v_adm.id, left(btrim(v_adm.full_name), 80), v_roll, v_phone, v_wa,
           nullif(btrim(v_adm.facebook), ''), nullif(btrim(v_adm.institution), ''),
           nullif(btrim(v_adm.referral_id), ''), nullif(btrim(v_adm.reg_id), ''),
           v_adm.admission_id, true, p_created_by)
        returning * into v_student;
        v_created := true;
        exit;
      exception when unique_violation then
        if v_attempt >= 5 then
          raise exception 'রোল নাম্বার তৈরি করা যায়নি — আবার চেষ্টা করুন।';
        end if;
      end;
    end loop;
  end if;

  -- --- পেমেন্ট received + স্টুডেন্ট লিংক ---
  update public.student_admissions
     set payment_status = 'received',
         student_id = v_student.id,
         student_created = v_created
   where id = v_adm.id;

  -- --- ভর্তি সম্পন্ন হলে রেজিস্ট্রেশন টেবিল থেকে সারি মুছে ফেলা ---
  -- (সব তথ্য ভর্তি রেকর্ডে সংরক্ষিত আছে; students.admission_row_id দিয়ে যুক্ত)
  if v_reg_row is not null then
    delete from public.student_registrations where id = v_reg_row;
  end if;

  return jsonb_build_object(
    'status', 'success',
    'admissionId', v_adm.admission_id,
    'regId', v_adm.reg_id,
    'batch', v_batch.name,
    'batch_id', v_batch.id,
    'student_id', v_student.id,
    'roll', v_student.roll,
    'payment_status', 'received',
    'message', 'ভর্তি সফলভাবে সম্পন্ন হয়েছে।'
  );
end $$;

-- পেমেন্ট received → pending ফেরানো: ভর্তি সম্পন্নের প্রভাব প্রত্যাহার
-- (নিজে তৈরিকৃত স্টুডেন্ট নিষ্ক্রিয়, পুনঃব্যবহৃত স্টুডেন্টের লিংক শুধু সরানো)
create or replace function public.revert_admission_completion(p_admission_row_id uuid)
returns jsonb language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_adm public.student_admissions%rowtype;
begin
  select * into v_adm from public.student_admissions
    where id = p_admission_row_id for update;
  if v_adm.id is null then
    raise exception 'ভর্তি রেকর্ড পাওয়া যায়নি';
  end if;

  if v_adm.student_id is not null then
    if v_adm.student_created then
      -- নতুন তৈরি স্টুডেন্ট নিষ্ক্রিয় হয় কিন্তু admission_row_id থেকে যায় —
      -- পেমেন্ট আবার received করলে একই স্টুডেন্টই পুনরায় সক্রিয় হবে
      update public.students
         set is_active = false, registration_id = null
       where id = v_adm.student_id
         and (admission_row_id = v_adm.id or admission_row_id is null);
    else
      update public.students
         set admission_row_id = null, registration_id = null
       where id = v_adm.student_id
         and (admission_row_id = v_adm.id or admission_row_id is null);
    end if;
  end if;

  -- student_created আগের মতোই থাকে (true হলে): পুনরায় received করলে একই
  -- স্টুডেন্ট সক্রিয় হয়, আবার pending করলে তাকেই আবার তালিকা থেকে সরানো যায়
  update public.student_admissions
     set payment_status = 'pending', student_id = null
   where id = v_adm.id;

  return jsonb_build_object(
    'status', 'success',
    'admissionId', v_adm.admission_id,
    'regId', v_adm.reg_id,
    'batch_id', v_adm.batch_id,
    'payment_status', 'pending',
    'message', 'পেমেন্ট স্ট্যাটাস pending করা হয়েছে — স্টুডেন্ট ব্যাচ থেকে সরানো হয়েছে।'
  );
end $$;

revoke all on function public.create_admission_pending(uuid, text, text, text, text, numeric, text, uuid)
  from public, anon, authenticated;
revoke all on function public.complete_admission_record(uuid, uuid)
  from public, anon, authenticated;
revoke all on function public.revert_admission_completion(uuid)
  from public, anon, authenticated;

-- পুরনো এক-ধাপের ফাংশন (আগের সংস্করণে তৈরি থাকলে) সরিয়ে ফেলা
drop function if exists public.complete_admission(uuid, text, text, text, text, numeric, text, uuid);


-- ============================================================================
-- ভাগ ৬: RPC — register_admission() : পাবলিক এডমিশন ফর্মের সাবমিশন (anon)
--         পেমেন্ট স্ট্যাটাস ডিফল্ট 'pending' — ভর্তি আবেদন জমা হয়, তবে পেমেন্ট
--         received না হওয়া পর্যন্ত স্টুডেন্ট মূল ব্যাচে যায় না।
-- ============================================================================

-- Turnstile টোকেন যোগ হওয়ায় পুরনো সিগনেচারের ওভারলোড সরানো হচ্ছে
drop function if exists public.register_admission(text, text, text, text, text, numeric, text);

create or replace function public.register_admission(
  p_reg_id              text,
  p_payment_method      text,
  p_payment_method_name text default '',
  p_account_number      text default '',
  p_trx_id              text default '',
  p_amount              numeric default 0,
  p_opinion             text default '',
  p_turnstile_token     text default ''   -- Cloudflare Turnstile CAPTCHA টোকেন (সার্ভার-যাচাই)
)
returns jsonb language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_reg_id text := upper(btrim(coalesce(p_reg_id, '')));
  v_reg    public.student_registrations%rowtype;
begin
  -- CAPTCHA টোকেন সার্ভারে যাচাই (sql/registration-security.sql)
  perform public._turnstile_verify(p_turnstile_token);

  if v_reg_id = '' then
    raise exception 'Registration ID আবশ্যক।';
  end if;

  select * into v_reg from public.student_registrations where reg_id = v_reg_id;
  if v_reg.id is null then
    raise exception 'এই Registration ID খুঁজে পাওয়া যায়নি। সঠিক আইডি দিন।';
  end if;

  -- একই রেজিস্ট্রেশনে ১০ মিনিটে সর্বোচ্চ ৫টি ভর্তি আবেদন চেষ্টা
  if public._throttle_limit('adm:' || v_reg.id::text, 5, interval '10 minutes') then
    raise exception 'এই রেজিস্ট্রেশন থেকে খুব বেশি ভর্তি আবেদন হয়েছে — কিছুক্ষণ পরে আবার চেষ্টা করুন।';
  end if;

  return public.create_admission_pending(
    v_reg.id, p_payment_method, p_payment_method_name, p_account_number,
    p_trx_id, p_amount, p_opinion, null
  );
end $$;


-- ============================================================================
-- ভাগ ৭: RPC — admin_register_admission() : ড্যাশবোর্ডের ভর্তি পেজ থেকে
--         এডমিনের ভর্তি আবেদন/প্রসেস করা (শুধু admin)।
--         p_payment_status: 'pending' (ডিফল্ট — স্টুডেন্ট ব্যাচে যায় না) অথবা
--         'received' (সাথে সাথেই ভর্তি সম্পন্ন)।
--         p_full_name দেওয়া থাকলে শিক্ষার্থীর ব্যক্তিগত তথ্যও যাচাই করে
--         registration ও ভর্তি রেকর্ডে হালনাগাদ করা হয়; হাদিয়ার পরিমাণ ও
--         রেফারেল আইডি অনুযায়ী রেফারেল কমিশন হিসাব করে ফেরত দেওয়া হয়
--         (marketing_ledger() / marketing_pending_ledger() dynamic)।
-- ============================================================================

drop function if exists public.admin_register_admission(uuid, text, text, text, text, numeric, text);
drop function if exists public.admin_register_admission(uuid, text, text, text, text, numeric, text, text);

create or replace function public.admin_register_admission(
  p_registration_id     uuid,
  p_payment_method      text,
  p_payment_method_name text default '',
  p_account_number      text default '',
  p_trx_id              text default '',
  p_amount              numeric default 0,
  p_opinion             text default '',
  p_payment_status      text default 'pending',
  p_full_name           text default null,
  p_phone               text default null,
  p_phone_country       text default '',
  p_whatsapp            text default '',
  p_whatsapp_country    text default '',
  p_facebook            text default '',
  p_institution         text default '',
  p_referral_id         text default ''
)
returns jsonb language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_reg         public.student_registrations%rowtype;
  v_status      text := lower(btrim(coalesce(p_payment_status, 'pending')));
  v_res         jsonb;
  v_row_id      uuid;
  v_name        text;
  v_institution text;
  v_facebook    text;
  v_referral    text;
  v_phone_raw   text;
  v_wa_raw      text;
  v_phone_canon text;
  v_wa_canon    text;
  v_amt         numeric;
  v_ref         text;
  v_ref_percent numeric;
  v_ref_comm    numeric;
begin
  if auth.uid() is null then
    raise exception 'লগইন করা আবশ্যক';
  end if;

  select * into v_reg from public.student_registrations where id = p_registration_id;
  if v_reg.id is null then
    raise exception 'রেজিস্ট্রেশন পাওয়া যায়নি';
  end if;
  if not public.is_admin() then
    raise exception 'ভর্তি প্রসেস করার অধিকার শুধু admin-এর';
  end if;
  if v_status not in ('pending', 'received') then
    raise exception 'পেমেন্ট স্ট্যাটাস সঠিক নয়';
  end if;

  /* শিক্ষার্থীর তথ্য — p_full_name দেওয়া থাকলে যাচাই ও হালনাগাদ (পুরনো
     শুধু-পেমেন্ট কল এলে আগের রেজিস্ট্রেশন তথ্যই ব্যবহৃত হয়) */
  if p_full_name is not null then
    v_name := btrim(coalesce(p_full_name, ''));
    v_institution := btrim(coalesce(p_institution, ''));
    v_facebook := btrim(coalesce(p_facebook, ''));
    v_referral := btrim(coalesce(p_referral_id, ''));

    if v_name = '' then
      raise exception 'নাম লিখুন';
    end if;
    if char_length(v_name) > 80 then
      raise exception 'নাম ৮০ অক্ষরের বেশি হতে পারবে না';
    end if;
    if char_length(v_institution) > 1000 or char_length(v_facebook) > 1000
       or char_length(v_referral) > 1000 then
      raise exception 'কোনো একটি field-এর data অতিরিক্ত বড়।';
    end if;

    v_phone_raw := regexp_replace(
      translate(coalesce(p_phone, ''), '০১২৩৪৫৬৭৮৯', '0123456789'),
      '[^0-9+]', '', 'g');
    if v_phone_raw = '' then
      raise exception 'ফোন নম্বর দিন';
    end if;
    if v_phone_raw !~ '^\+?[0-9]{8,15}$' then
      raise exception 'সঠিক ফোন নাম্বার দিন (দেশের কোড সহ)।';
    end if;
    v_phone_canon := public.canonical_registration_phone(v_phone_raw, coalesce(p_phone_country, ''));

    v_wa_raw := regexp_replace(
      translate(coalesce(p_whatsapp, ''), '০১২৩৪৫৬৭৮৯', '0123456789'),
      '[^0-9+]', '', 'g');
    if v_wa_raw <> '' and v_wa_raw !~ '^\+?[0-9]{8,15}$' then
      raise exception 'সঠিক WhatsApp নাম্বার দিন (দেশের কোড সহ)।';
    end if;
    if v_wa_raw <> '' then
      v_wa_canon := public.canonical_registration_phone(v_wa_raw, coalesce(p_whatsapp_country, ''));
    else
      v_wa_canon := null;
    end if;

    if v_facebook <> '' and v_facebook !~* '^(https?://)?(www\.|web\.|m\.|fb\.)?facebook\.com/(profile\.php\?id=[0-9]+|[A-Za-z0-9._-]+)(/.*|\?.*)?$' then
      raise exception 'শুধুমাত্র সঠিক Facebook প্রোফাইল/আইডির লিংক দিন (facebook.com/...)।';
    end if;
    if v_wa_raw = '' and v_facebook = '' then
      raise exception 'WhatsApp নম্বর অথবা Facebook আইডি — যেকোনো একটি অবশ্যই দিতে হবে।';
    end if;

    /* রেজিস্ট্রেশন সারি হালনাগাদ — create_admission_pending ও
       complete_admission_record এই তথ্যই ভর্তি রেকর্ডে কপি করে */
    update public.student_registrations
       set full_name = v_name,
           phone = v_phone_canon,
           whatsapp = nullif(v_wa_canon, ''),
           facebook = nullif(v_facebook, ''),
           institution = nullif(v_institution, ''),
           referral_id = nullif(v_referral, '')
     where id = v_reg.id;
  end if;

  v_res := public.create_admission_pending(
    v_reg.id, p_payment_method, p_payment_method_name, p_account_number,
    p_trx_id, p_amount, p_opinion, auth.uid()
  );

  if v_status = 'received' then
    select id into v_row_id from public.student_admissions
      where registration_id = v_reg.id;
    v_res := public.complete_admission_record(v_row_id, auth.uid());
  end if;

  /* নতুন হাদিয়ার পরিমাণ ও রেফারেল অনুযায়ী কমিশন (marketing_ledger dynamic
     হিসাবের সমান) ফেরত দেওয়া হয় — UI টোস্টে দেখাতে ও যাচাই করতে */
  select a.id, a.amount, a.referral_id
    into v_row_id, v_amt, v_ref
    from public.student_admissions a
   where a.admission_id = (v_res->>'admissionId')
   limit 1;

  if coalesce(btrim(v_ref), '') <> '' then
    select mp.commission_percent,
           round(v_amt * mp.commission_percent / 100.0, 2)
      into v_ref_percent, v_ref_comm
      from public.marketing_profiles mp
     where lower(btrim(mp.referral_code)) = lower(btrim(v_ref))
     limit 1;
  end if;

  return v_res || jsonb_build_object(
    'amount', v_amt,
    'referral_id', v_ref,
    'referral_percent', v_ref_percent,
    'referral_commission', v_ref_comm
  );
end $$;


-- ============================================================================
-- ভাগ ৭ক: RPC — set_admission_payment_status() : ভর্তি হাদিয়ার পেমেন্ট স্ট্যাটাস
--          'pending' → 'received' করলে ভর্তি সম্পন্ন হয় (স্টুডেন্ট ব্যাচে যায়,
--          রেজিস্ট্রেশন admitted)। 'received' → 'pending' করলে সম্পন্নের প্রভাব
--          প্রত্যাহার হয় — স্টুডেন্ট ব্যাচের তালিকা থেকে সরে যায়, admitted = false।
-- ============================================================================

create or replace function public.set_admission_payment_status(
  p_id     uuid,
  p_status text
)
returns jsonb language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_adm    public.student_admissions%rowtype;
  v_status text := lower(btrim(coalesce(p_status, '')));
begin
  if auth.uid() is null then
    raise exception 'লগইন করা আবশ্যক';
  end if;

  if v_status not in ('pending', 'received') then
    raise exception 'পেমেন্ট স্ট্যাটাস সঠিক নয়';
  end if;

  select * into v_adm from public.student_admissions where id = p_id;
  if v_adm.id is null then
    raise exception 'ভর্তি রেকর্ড পাওয়া যায়নি';
  end if;
  if not public.is_admin() then
    raise exception 'পেমেন্ট স্ট্যাটাস বদলানোর অধিকার শুধু admin-এর';
  end if;

  if v_status = 'received' then
    return public.complete_admission_record(v_adm.id, auth.uid());
  end if;

  -- pending ফেরানো: আগে received থাকলে ভর্তি সম্পন্নের প্রভাব প্রত্যাহার
  if v_adm.payment_status = 'received' then
    return public.revert_admission_completion(v_adm.id);
  end if;

  return jsonb_build_object(
    'status', 'success',
    'admissionId', v_adm.admission_id,
    'batch_id', v_adm.batch_id,
    'payment_status', 'pending',
    'message', 'পেমেন্ট স্ট্যাটাস pending আছে।'
  );
end $$;


-- ============================================================================
-- ভাগ ৭খ: RPC — admin_update_admission() : ভর্তি রেকর্ডের পেমেন্ট তথ্য ও
--          শিক্ষার্থীর ব্যক্তিগত তথ্য সম্পাদনা (শুধু admin; payment_status
--          আলাদা টগলে বদলায়)। হাদিয়ার পরিমাণ বদলালে marketing_ledger() /
--          marketing_pending_ledger() তাৎক্ষণিক নতুন পরিমাণের উপরই রেফারেল
--          কমিশন হিসাব করে (কমিশন আলাদা করে সংরক্ষিত থাকে না)।
-- ============================================================================

-- পুরনো ৭-আর্গুমেন্টের ওভারলোড সরানো হচ্ছে (নাহলে PostgREST RPC ডাকতে দ্বিধা করে)
drop function if exists public.admin_update_admission(uuid, text, text, text, text, numeric, text);

create or replace function public.admin_update_admission(
  p_id                  uuid,
  p_payment_method      text,
  p_payment_method_name text default '',
  p_account_number      text default '',
  p_trx_id              text default '',
  p_amount              numeric default 0,
  p_opinion             text default '',
  p_full_name           text default null,
  p_phone               text default null,
  p_phone_country       text default '',
  p_whatsapp            text default '',
  p_whatsapp_country    text default '',
  p_facebook            text default '',
  p_institution         text default '',
  p_referral_id         text default ''
)
returns jsonb language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_adm         public.student_admissions%rowtype;
  v_pay_method  text := btrim(coalesce(p_payment_method, ''));
  v_pay_name    text := btrim(coalesce(p_payment_method_name, ''));
  v_trx         text := btrim(coalesce(p_trx_id, ''));
  v_opinion     text := btrim(coalesce(p_opinion, ''));
  v_amount      numeric := coalesce(p_amount, 0);
  v_account     text;
  v_name        text;
  v_institution text;
  v_facebook    text;
  v_referral    text;
  v_phone_raw   text;
  v_wa_raw      text;
  v_phone_canon text;
  v_wa_canon    text;
  v_phone       text;
  v_whatsapp    text;
  v_ref_percent numeric;
  v_ref_comm    numeric;
begin
  if auth.uid() is null then
    raise exception 'লগইন করা আবশ্যক';
  end if;

  select * into v_adm from public.student_admissions where id = p_id for update;
  if v_adm.id is null then
    raise exception 'ভর্তি রেকর্ড পাওয়া যায়নি';
  end if;
  if not public.is_admin() then
    raise exception 'ভর্তি রেকর্ড সম্পাদনার অধিকার শুধু admin-এর';
  end if;

  if v_pay_method = '' then
    raise exception 'পেমেন্ট মাধ্যম নির্বাচন করুন।';
  end if;
  if v_pay_method = 'অন্য' and v_pay_name = '' then
    raise exception 'পেমেন্ট মাধ্যমের নাম লিখুন।';
  end if;
  if char_length(v_pay_name) > 1000 or char_length(v_trx) > 100 then
    raise exception 'কোনো একটি field-এর data অতিরিক্ত বড়।';
  end if;

  v_account := regexp_replace(
    translate(coalesce(p_account_number, ''), '০১২৩৪৫৬৭৮৯', '0123456789'),
    '[^0-9+]', '', 'g');
  if v_account = '' then
    raise exception 'যে নাম্বার থেকে টাকা পাঠিয়েছেন তা লিখুন।';
  end if;
  if v_account !~ '^(\+?880|0)1[3-9][0-9]{8}$' then
    raise exception 'সঠিক বিকাশ/অ্যাকাউন্ট নাম্বার দিন (যেমনঃ 01XXXXXXXXX)।';
  end if;

  if v_amount <= 0 then
    raise exception 'ভর্তি হাদিয়ার পরিমান দিন।';
  end if;
  if v_opinion = '' then
    raise exception 'আপনার মতামত লিখুন।';
  end if;
  if char_length(v_opinion) > 2000 then
    raise exception 'মতামত ২০০০ অক্ষরের বেশি হতে পারবে না।';
  end if;

  /* শিক্ষার্থীর ব্যক্তিগত তথ্য — p_full_name দেওয়া থাকলে যাচাই ও হালনাগাদ
     (পুরনো শুধু-পেমেন্ট কল এলে আগের তথ্য অপরিবর্তিত থাকে) */
  if p_full_name is not null then
    v_name := btrim(coalesce(p_full_name, ''));
    v_institution := btrim(coalesce(p_institution, ''));
    v_facebook := btrim(coalesce(p_facebook, ''));
    v_referral := btrim(coalesce(p_referral_id, ''));

    if v_name = '' then
      raise exception 'নাম লিখুন';
    end if;
    if char_length(v_name) > 80 then
      raise exception 'নাম ৮০ অক্ষরের বেশি হতে পারবে না';
    end if;
    if char_length(v_institution) > 1000 or char_length(v_facebook) > 1000
       or char_length(v_referral) > 1000 then
      raise exception 'কোনো একটি field-এর data অতিরিক্ত বড়।';
    end if;

    v_phone_raw := regexp_replace(
      translate(coalesce(p_phone, ''), '০১২৩৪৫৬৭৮৯', '0123456789'),
      '[^0-9+]', '', 'g');
    if v_phone_raw = '' then
      raise exception 'ফোন নম্বর দিন';
    end if;
    if v_phone_raw !~ '^\+?[0-9]{8,15}$' then
      raise exception 'সঠিক ফোন নাম্বার দিন (দেশের কোড সহ)।';
    end if;
    v_phone_canon := public.canonical_registration_phone(v_phone_raw, coalesce(p_phone_country, ''));
    v_phone := regexp_replace(v_phone_canon, '[[:space:]]+[A-Za-z]{2}$', '');

    v_wa_raw := regexp_replace(
      translate(coalesce(p_whatsapp, ''), '০১২৩৪৫৬৭৮৯', '0123456789'),
      '[^0-9+]', '', 'g');
    if v_wa_raw <> '' and v_wa_raw !~ '^\+?[0-9]{8,15}$' then
      raise exception 'সঠিক WhatsApp নাম্বার দিন (দেশের কোড সহ)।';
    end if;
    if v_wa_raw <> '' then
      v_wa_canon := public.canonical_registration_phone(v_wa_raw, coalesce(p_whatsapp_country, ''));
      v_whatsapp := regexp_replace(v_wa_canon, '[[:space:]]+[A-Za-z]{2}$', '');
    else
      v_wa_canon := null;
      v_whatsapp := null;
    end if;

    if v_facebook <> '' and v_facebook !~* '^(https?://)?(www\.|web\.|m\.|fb\.)?facebook\.com/(profile\.php\?id=[0-9]+|[A-Za-z0-9._-]+)(/.*|\?.*)?$' then
      raise exception 'শুধুমাত্র সঠিক Facebook প্রোফাইল/আইডির লিংক দিন (facebook.com/...)।';
    end if;
    if v_wa_raw = '' and v_facebook = '' then
      raise exception 'WhatsApp নম্বর অথবা Facebook আইডি — যেকোনো একটি অবশ্যই দিতে হবে।';
    end if;
  end if;

  update public.student_admissions
     set payment_method = v_pay_method,
         payment_method_name = nullif(v_pay_name, ''),
         account_number = v_account,
         trx_id = nullif(v_trx, ''),
         amount = v_amount,
         opinion = v_opinion,
         full_name = case when p_full_name is not null then v_name else full_name end,
         phone = case when p_full_name is not null then v_phone_canon else phone end,
         whatsapp = case when p_full_name is not null then nullif(v_wa_canon, '') else whatsapp end,
         facebook = case when p_full_name is not null then nullif(v_facebook, '') else facebook end,
         institution = case when p_full_name is not null then nullif(v_institution, '') else institution end,
         referral_id = case when p_full_name is not null then nullif(v_referral, '') else referral_id end
   where id = v_adm.id
   returning * into v_adm;

  /* লিংকড students সারি-ও একই সাথে হালনাগাদ (খালি করা ফিল্ডসহ) */
  if p_full_name is not null then
    update public.students
       set name = left(v_name, 80),
           phone = v_phone,
           whatsapp = nullif(v_whatsapp, ''),
           facebook = nullif(v_facebook, ''),
           institution = nullif(v_institution, ''),
           referral_id = nullif(v_referral, '')
     where admission_row_id = v_adm.id
        or (v_adm.student_id is not null and id = v_adm.student_id);
  end if;

  /* রেফারেল থাকলে নতুন হাদিয়ার উপর রেফারারের কমিশন (শতাংশ অনুযায়ী) ফেরত */
  if coalesce(v_adm.referral_id, '') <> '' then
    select mp.commission_percent,
           round(v_adm.amount * mp.commission_percent / 100.0, 2)
      into v_ref_percent, v_ref_comm
      from public.marketing_profiles mp
     where lower(btrim(mp.referral_code)) = lower(btrim(v_adm.referral_id))
     limit 1;
  end if;

  return jsonb_build_object(
    'status', 'success',
    'admissionId', v_adm.admission_id,
    'payment_status', v_adm.payment_status,
    'amount', v_adm.amount,
    'referral_id', v_adm.referral_id,
    'referral_percent', v_ref_percent,
    'referral_commission', v_ref_comm,
    'message', 'ভর্তি রেকর্ড সংরক্ষণ হয়েছে।'
  );
end $$;


-- ============================================================================
-- ভাগ ৭গ: RPC — admin_delete_admission() : ভর্তি রেকর্ড মুছে ফেলা (শুধু admin)।
--          received থাকলে আগে ভর্তি সম্পন্নের প্রভাব প্রত্যাহার হয় (স্টুডেন্ট
--          ব্যাচের তালিকা থেকে সরে, registration admitted = false), তারপর রেকর্ড মুছে যায়।
-- ============================================================================

create or replace function public.admin_delete_admission(p_id uuid)
returns jsonb language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_adm public.student_admissions%rowtype;
  v_rev jsonb;
begin
  if auth.uid() is null then
    raise exception 'লগইন করা আবশ্যক';
  end if;

  select * into v_adm from public.student_admissions where id = p_id for update;
  if v_adm.id is null then
    raise exception 'ভর্তি রেকর্ড পাওয়া যায়নি';
  end if;
  if not public.is_admin() then
    raise exception 'ভর্তি রেকর্ড মুছে ফেলার অধিকার শুধু admin-এর';
  end if;

  v_rev := public.revert_admission_completion(v_adm.id);
  delete from public.student_admissions where id = v_adm.id;

  return jsonb_build_object(
    'status', 'success',
    'admissionId', v_adm.admission_id,
    'batch_id', v_adm.batch_id,
    'message', 'ভর্তি রেকর্ড মুছে ফেলা হয়েছে।'
  );
end $$;


-- ============================================================================
-- ভাগ ৭ঘ: RPC — admin_migrate_registration() / admin_migrate_admission()
--          ড্যাশবোর্ড থেকে রেজিস্ট্রেশন বা ভর্তি রেকর্ডের ব্যাচ মাইগ্রেশন (শুধু admin)।
--          • রেজিস্ট্রেশন মাইগ্রেশন: রেজিস্ট্রেশন নতুন ব্যাচে যায়; এর pending
--            ভর্তি আবেদন থাকলে সেটিও নতুন ব্যাচে যায়।
--          • ভর্তি মাইগ্রেশন: ভর্তি রেকর্ড নতুন ব্যাচে যায়; ভর্তি সম্পন্ন হয়ে
--            স্টুডেন্ট থাকলে স্টুডেন্টও নতুন ব্যাচে নতুন (ফাঁকা) রোলে যায়।
--            লিংকড রেজিস্ট্রেশন থাকলে সেটিও নতুন ব্যাচে যায়।
-- ============================================================================

create or replace function public.admin_migrate_registration(
  p_registration_id uuid,
  p_batch_id        uuid
)
returns jsonb language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_reg            public.student_registrations%rowtype;
  v_batch          public.batches%rowtype;
  v_old_batch_name text;
  v_adm_id         text;
  v_student_linked boolean := false;
begin
  if auth.uid() is null then
    raise exception 'লগইন করা আবশ্যক';
  end if;
  if not public.is_admin() then
    raise exception 'ব্যাচ মাইগ্রেশন করার অধিকার শুধু admin-এর';
  end if;

  select * into v_reg from public.student_registrations
    where id = p_registration_id for update;
  if v_reg.id is null then
    raise exception 'রেজিস্ট্রেশন পাওয়া যায়নি';
  end if;

  select * into v_batch from public.batches where id = p_batch_id;
  if v_batch.id is null then
    raise exception 'ব্যাচ পাওয়া যায়নি';
  end if;

  select name into v_old_batch_name from public.batches where id = v_reg.batch_id;

  if v_reg.batch_id = v_batch.id then
    return jsonb_build_object(
      'status', 'already',
      'regId', v_reg.reg_id,
      'batch', v_batch.name,
      'batch_id', v_batch.id,
      'message', 'রেজিস্ট্রেশন আগেই এই ব্যাচে আছে।'
    );
  end if;

  -- ভর্তি সম্পন্ন রেজিস্ট্রেশন শুধু সরানো যায় না — স্টুডেন্ট/ভর্তি রেকর্ড পুরনো ব্যাচে
  -- থেকে যেত। পুরনো ভর্তি সম্পন্ন সারি থাকলেও এই নিয়ম খাটে।
  if coalesce(v_reg.admitted, false) then
    raise exception 'এই রেজিস্ট্রেশন আগেই ভর্তি সম্পন্ন হয়েছে — ভর্তি রেকর্ড বা স্টুডেন্টস পেজ থেকে ব্যাচ বদলান।';
  end if;
  if to_regclass('public.student_admissions') is not null then
    if exists (
      select 1 from public.student_admissions a
       where a.registration_id = v_reg.id
         and (a.payment_status = 'received' or a.student_id is not null)
    ) then
      raise exception 'এই রেজিস্ট্রেশন আগেই ভর্তি সম্পন্ন হয়েছে — ভর্তি রেকর্ড থেকে ব্যাচ মাইগ্রেশন করুন।';
    end if;
  end if;
  if exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'students'
       and column_name = 'registration_id'
  ) then
    execute 'select exists (select 1 from public.students where registration_id = $1)'
      into v_student_linked using v_reg.id;
    if v_student_linked then
      raise exception 'এই রেজিস্ট্রেশন আগেই ভর্তি সম্পন্ন হয়েছে — স্টুডেন্টস পেজ থেকে ব্যাচ বদলান।';
    end if;
  end if;

  update public.student_registrations
     set batch_id = v_batch.id
   where id = v_reg.id;

  -- এই রেজিস্ট্রেশনের pending ভর্তি আবেদন থাকলে সেটিও নতুন ব্যাচে যায়
  if to_regclass('public.student_admissions') is not null then
    update public.student_admissions
       set batch_id = v_batch.id
     where registration_id = v_reg.id
       and payment_status = 'pending'
       and student_id is null;
    select admission_id into v_adm_id from public.student_admissions
      where registration_id = v_reg.id
      order by created_at desc
      limit 1;
  end if;

  return jsonb_build_object(
    'status', 'success',
    'regId', v_reg.reg_id,
    'admissionId', v_adm_id,
    'old_batch_id', v_reg.batch_id,
    'old_batch', v_old_batch_name,
    'batch', v_batch.name,
    'batch_id', v_batch.id,
    'message', 'রেজিস্ট্রেশন "' || coalesce(v_old_batch_name, '—') || '" থেকে "' || v_batch.name || '" ব্যাচে মাইগ্রেট হয়েছে।'
  );
end $$;


create or replace function public.admin_migrate_admission(
  p_admission_row_id uuid,
  p_batch_id         uuid
)
returns jsonb language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_adm           public.student_admissions%rowtype;
  v_batch         public.batches%rowtype;
  v_student       public.students%rowtype;
  v_old_batch_name text;
  v_roll          text;
  v_attempt       int := 0;
  v_moved_student boolean := false;
begin
  if auth.uid() is null then
    raise exception 'লগইন করা আবশ্যক';
  end if;
  if not public.is_admin() then
    raise exception 'ব্যাচ মাইগ্রেশন করার অধিকার শুধু admin-এর';
  end if;

  select * into v_adm from public.student_admissions
    where id = p_admission_row_id for update;
  if v_adm.id is null then
    raise exception 'ভর্তি রেকর্ড পাওয়া যায়নি';
  end if;

  select * into v_batch from public.batches where id = p_batch_id;
  if v_batch.id is null then
    raise exception 'ব্যাচ পাওয়া যায়নি';
  end if;

  select name into v_old_batch_name from public.batches where id = v_adm.batch_id;

  if v_adm.batch_id = v_batch.id then
    return jsonb_build_object(
      'status', 'already',
      'admissionId', v_adm.admission_id,
      'batch', v_batch.name,
      'batch_id', v_batch.id,
      'message', 'ভর্তি রেকর্ড আগেই এই ব্যাচে আছে।'
    );
  end if;

  -- ভর্তি সম্পন্ন হয়ে স্টুডেন্ট থাকলে তাকে নতুন ব্যাচে নতুন (ফাঁকা) রোলে নেওয়া হয়
  if to_regclass('public.students') is not null then
    select * into v_student from public.students
      where admission_row_id = v_adm.id
         or (v_adm.student_id is not null and id = v_adm.student_id)
      order by (admission_row_id = v_adm.id) desc, created_at
      limit 1;
  end if;

  if v_student.id is not null then
    loop
      v_attempt := v_attempt + 1;
      begin
        v_roll := public.next_student_roll(v_batch.id);
        update public.students
           set batch_id = v_batch.id,
               roll = v_roll,
               is_active = case when v_adm.payment_status = 'received' then true else is_active end,
               admission_row_id = v_adm.id
         where id = v_student.id
         returning * into v_student;
        v_moved_student := true;
        exit;
      exception when unique_violation then
        if v_attempt >= 5 then
          raise exception 'রোল নাম্বার তৈরি করা যায়নি — আবার চেষ্টা করুন।';
        end if;
      end;
    end loop;
  end if;

  update public.student_admissions
     set batch_id = v_batch.id,
         student_id = coalesce(v_adm.student_id, v_student.id)
   where id = v_adm.id;

  -- লিংকড রেজিস্ট্রেশন থাকলে সেটিও নতুন ব্যাচে যায়
  if v_adm.registration_id is not null then
    update public.student_registrations
       set batch_id = v_batch.id
     where id = v_adm.registration_id;
  end if;

  return jsonb_build_object(
    'status', 'success',
    'admissionId', v_adm.admission_id,
    'regId', v_adm.reg_id,
    'old_batch_id', v_adm.batch_id,
    'old_batch', v_old_batch_name,
    'batch', v_batch.name,
    'batch_id', v_batch.id,
    'student_id', v_student.id,
    'roll', v_student.roll,
    'student_moved', v_moved_student,
    'message', 'ভর্তি রেকর্ড "' || coalesce(v_old_batch_name, '—') || '" থেকে "' || v_batch.name || '" ব্যাচে মাইগ্রেট হয়েছে।'
  );
end $$;


-- ============================================================================
-- ভাগ ৮: Grants
-- ============================================================================

grant execute on function public.admission_open_batch() to anon, authenticated;
grant execute on function public.register_admission(text, text, text, text, text, numeric, text, text)
  to anon, authenticated;
grant execute on function public.admin_register_admission(
  uuid, text, text, text, text, numeric, text, text, text, text, text, text, text, text, text, text)
  to authenticated;
grant execute on function public.set_admission_payment_status(uuid, text)
  to authenticated;
grant execute on function public.admin_update_admission(
  uuid, text, text, text, text, numeric, text, text, text, text, text, text, text, text, text)
  to authenticated;
grant execute on function public.admin_delete_admission(uuid)
  to authenticated;
grant execute on function public.admin_migrate_registration(uuid, uuid)
  to authenticated;
grant execute on function public.admin_migrate_admission(uuid, uuid)
  to authenticated;
