-- ইক্বরা ইসলামিক মাদ্রাসা — স্টুডেন্টস পেজ থেকে সরাসরি স্টুডেন্ট যোগ
-- চালানোর ক্রম: sql/supabase-schema.sql → sql/student-registrations.sql → sql/admissions.sql → এই ফাইল।
-- পুনরায় চালানো নিরাপদ (additive, idempotent); প্রোডাকশনে আগে ব্যাকআপ ও রিভিউ করুন।
--
-- কী করে:
--   • students টেবিলে রেজিস্ট্রেশন ফর্মের সব তথ্য (facebook, institution, referral_id)
--     ও স্বয়ংক্রিয় আইডি (reg_id — IIM-REG-#######, admission_id — IIM-ADM-#######) যোগ করে।
--   • পুরনো স্টুডেন্টদের লিংকড student_registrations / student_admissions থেকে এই
--     কলামগুলোতে তথ্য ভরে দেয় (backfill)।
--   • admin_add_student() RPC — Students পেজের "নতুন" ফর্ম থেকে স্টুডেন্ট যোগ করে:
--       – student_registrations-এ রেজিস্ট্রেশন রেকর্ড (reg_id: IIM-REG-#######)
--       – students-এ স্টুডেন্ট রেকর্ড (ধারাবাহিক রোল — next_student_roll(), রোল না দিলে)
--       – Admission ID (IIM-ADM-#######) — দুই সিকোয়েন্সই চলমান ধারা অনুসরণ করে

-- ============================================================================
-- ভাগ ১: students টেবিলে নতুন কলাম ও ইউনিক ইনডেক্স
-- ============================================================================

alter table public.students add column if not exists facebook     text;
alter table public.students add column if not exists institution  text;
alter table public.students add column if not exists referral_id  text;
alter table public.students add column if not exists reg_id       text;
alter table public.students add column if not exists admission_id text;

create unique index if not exists students_reg_id_key
  on public.students (reg_id) where reg_id is not null;
create unique index if not exists students_admission_id_key
  on public.students (admission_id) where admission_id is not null;

-- পুরনো স্টুডেন্টদের তথ্য লিংকড রেজিস্ট্রেশন/ভর্তি রেকর্ড থেকে ভরা
update public.students s
   set facebook     = coalesce(s.facebook, r.facebook),
       institution  = coalesce(s.institution, r.institution),
       referral_id  = coalesce(s.referral_id, r.referral_id),
       reg_id       = coalesce(s.reg_id, r.reg_id)
  from public.student_registrations r
 where s.registration_id = r.id
   and (s.facebook is null or s.institution is null
        or s.referral_id is null or s.reg_id is null);

update public.students s
   set admission_id = coalesce(s.admission_id, a.admission_id)
  from public.student_admissions a
 where a.registration_id = s.registration_id
   and s.admission_id is null;

-- ============================================================================
-- ভাগ ২: admin_add_student() — রেজিস্ট্রেশন নম্বর ও Admission ID স্বয়ংক্রিয়
--         জেনারেশন সহ সরাসরি স্টুডেন্ট যোগ (admin ও ustaza)
-- ============================================================================

-- পুরনো সিগনেচারগুলো (দেশের কোড / amount / payment_status ছাড়া) সরিয়ে নতুন ওভারলোড
drop function if exists public.admin_add_student(uuid, text, text, text, text, text, text, text, text);
drop function if exists public.admin_add_student(uuid, text, text, text, text, text, text, text, text, numeric, text);

create or replace function public.admin_add_student(
  p_batch_id         uuid,
  p_full_name        text,
  p_phone            text,
  p_phone_country    text default '',
  p_whatsapp         text default '',
  p_whatsapp_country text default '',
  p_facebook       text default '',
  p_institution    text default '',
  p_referral_id    text default '',
  p_roll           text default '',
  p_link_pin       text default '',
  p_amount         numeric default 0,
  p_payment_status text default 'received'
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
  v_pin         text;
  v_roll        text;
  v_amount      numeric;
  v_status      text;
  v_batch       public.batches%rowtype;
  v_adm_row_id  uuid;
  v_reg_id      text;
  v_admission_id text;
  v_student     public.students%rowtype;
  v_phone_canon text;
  v_wa_canon    text;
  v_attempt     int := 0;
begin
  if auth.uid() is null then
    raise exception 'লগইন করা আবশ্যক';
  end if;

  -- Students পেজে নতুন স্টুডেন্ট যোগ করতে পারে শুধু admin ও ustaza
  if not exists (
    select 1 from public.memberships
    where user_id = auth.uid() and role in ('admin', 'ustaza')
  ) then
    raise exception 'স্টুডেন্ট যোগ করার অধিকার শুধু admin ও উস্তাজার';
  end if;

  select * into v_batch from public.batches where id = p_batch_id;
  if v_batch.id is null then
    raise exception 'ব্যাচ পাওয়া যায়নি';
  end if;

  v_name        := btrim(coalesce(p_full_name, ''));
  v_institution := btrim(coalesce(p_institution, ''));
  v_facebook    := btrim(coalesce(p_facebook, ''));
  v_referral    := btrim(coalesce(p_referral_id, ''));

  if v_name = '' then
    raise exception 'পূর্ণ নাম আবশ্যক।';
  end if;
  if char_length(v_name) > 80 then
    raise exception 'নাম ৮০ অক্ষরের বেশি হতে পারবে না।';
  end if;
  if char_length(v_institution) > 1000 or char_length(v_facebook) > 1000
     or char_length(v_referral) > 1000 then
    raise exception 'কোনো একটি field-এর data অতিরিক্ত বড়।';
  end if;

  -- ফোন নাম্বার (আবশ্যক)
  v_phone_raw := regexp_replace(
    translate(coalesce(p_phone, ''), '০১২৩৪৫৬৭৮৯', '0123456789'),
    '[^0-9+]', '', 'g');
  if v_phone_raw = '' then
    raise exception 'ফোন নাম্বার আবশ্যক।';
  end if;
  if v_phone_raw !~ '^\+?[0-9]{8,15}$' then
    raise exception 'সঠিক ফোন নাম্বার দিন (দেশের কোড সহ)।';
  end if;
  -- ভর্তি রেকর্ডে ক্যানোনিকাল ফরম্যাট ("+8801712345678 BD") রাখা হয়;
  -- students.phone-এ শেষের দেশের কোড (" BD") রাখা হয় না
  v_phone_canon := public.canonical_registration_phone(v_phone_raw, coalesce(p_phone_country, ''));
  v_phone := regexp_replace(v_phone_canon, '[[:space:]]+[A-Za-z]{2}$', '');

  -- WhatsApp (ঐচ্ছিক)
  v_wa_raw := regexp_replace(
    translate(coalesce(p_whatsapp, ''), '০১২৩৪৫৬৭৮৯', '0123456789'),
    '[^0-9+]', '', 'g');
  if v_wa_raw <> '' and v_wa_raw !~ '^\+?[0-9]{8,15}$' then
    raise exception 'সঠিক WhatsApp নাম্বার দিন (দেশের কোড সহ)।';
  end if;
  if v_wa_raw <> '' then
    v_wa_canon := public.canonical_registration_phone(v_wa_raw, coalesce(p_whatsapp_country, ''));
    v_whatsapp := regexp_replace(v_wa_canon, '[[:space:]]+[A-Za-z]{2}$', '');
  end if;

  -- Facebook (ঐচ্ছিক) — রেজিস্ট্রেশন ফর্মের একই নিয়ম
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

  -- লিংক-হাজিরার গোপন পিন (ঐচ্ছিক)
  v_pin := btrim(translate(coalesce(p_link_pin, ''), '০১২৩৪৫৬৭৮৯', '0123456789'));
  if v_pin <> '' and v_pin !~ '^[0-9]{3,8}$' then
    raise exception 'পিন ৩-৮ ডিজিটের সংখ্যা হবে।';
  end if;

  -- রোল: খালি হলে ব্যাচের চলমান ধারা অনুযায়ী পরবর্তী রোল (next_student_roll)
  v_roll := btrim(translate(coalesce(p_roll, ''), '০১২৩৪৫৬৭৮৯', '0123456789'));
  if v_roll <> '' and char_length(v_roll) > 12 then
    raise exception 'রোল ১২ অক্ষরের বেশি হতে পারবে না।';
  end if;
  if v_roll <> '' and exists (
    select 1 from public.students
     where batch_id = v_batch.id and is_active and lower(roll) = lower(v_roll)
  ) then
    raise exception 'এই রোলে স্টুডেন্ট আগেই আছে';
  end if;

  -- ভর্তি হাদিয়া ও পেমেন্ট স্ট্যাটাস
  v_amount := coalesce(p_amount, 0);
  if v_amount <= 0 then
    raise exception 'ভর্তি হাদিয়ার পরিমাণ দিন।';
  end if;
  if v_amount > 9999999999 then
    raise exception 'ভর্তি হাদিয়ার পরিমাণ অতিরিক্ত বড়।';
  end if;
  v_status := lower(btrim(coalesce(p_payment_status, 'received')));
  if v_status not in ('pending', 'received') then
    raise exception 'পেমেন্ট স্ট্যাটাস সঠিক নয়';
  end if;

  -- আইডি জেনারেশন — চলমান সিকোয়েন্স অনুযায়ী (IIM-REG-#######, IIM-ADM-#######)
  v_reg_id := 'IIM-REG-' || lpad(nextval('public.student_registrations_reg_seq')::text, 7, '0');
  v_admission_id := 'IIM-ADM-' || lpad(nextval('public.student_admissions_adm_seq')::text, 7, '0');

  -- ভর্তি রেকর্ডই শিক্ষার্থীর সম্পূর্ণ তথ্যের মূল উৎস — সরাসরি স্টুডেন্ট যোগেও
  -- আলাদা রেজিস্ট্রেশন সারি রাখা হয় না (রেজিস্ট্রেশন আইডি ধারাবাহিকতা রক্ষা করে)
  -- referral_id কোনো marketing_profiles.referral_code-এর সাথে মিললে
  -- marketing_ledger() স্বয়ংক্রিয়ভাবে রেফারারের শতাংশ অনুযায়ী কমিশন হিসাব করে;
  -- payment_status = 'received' হলে admin_expense_report()-এ ভর্তি হাদিয়া
  -- আয় হিসেবে ধরা হয় (কমিশন বাদে বাকিটা other fund / খরচের হিসাবে যায়)।
  insert into public.student_admissions
    (registration_id, batch_id, admission_id, full_name, phone, whatsapp,
     facebook, institution, referral_id, reg_id,
     payment_method, payment_method_name, account_number, trx_id,
     amount, opinion, payment_status, student_created, created_by)
  values
    (null, v_batch.id, v_admission_id, left(v_name, 1000), v_phone_canon,
     nullif(v_wa_canon, ''), nullif(v_facebook, ''), nullif(v_institution, ''), nullif(v_referral, ''), v_reg_id,
     'direct', 'অফিসে সরাসরি ভর্তি', 'DIRECT-ADD', null,
     v_amount, 'Students পেজ থেকে সরাসরি যোগ করা হয়েছে', v_status, true, auth.uid())
  returning id into v_adm_row_id;

  -- স্টুডেন্ট রেকর্ড — admission_row_id দিয়ে ভর্তি রেকর্ডের UUID-তে যুক্ত;
  -- রোল না দিলে ধারাবাহিক রোলে (সংঘর্ষ হলে আবার চেষ্টা)
  loop
    v_attempt := v_attempt + 1;
    begin
      if v_roll = '' then
        v_roll := public.next_student_roll(v_batch.id);
      end if;
      insert into public.students
        (batch_id, admission_row_id, name, roll, phone, whatsapp, link_pin,
         facebook, institution, referral_id, reg_id, admission_id,
         is_active, created_by)
      values
        (v_batch.id, v_adm_row_id, left(v_name, 80), v_roll, v_phone,
         nullif(v_whatsapp, ''), nullif(v_pin, ''),
         nullif(v_facebook, ''), nullif(v_institution, ''), nullif(v_referral, ''),
         v_reg_id, v_admission_id, true, auth.uid())
      returning * into v_student;
      exit;
    exception when unique_violation then
      if v_attempt >= 5 then
        raise exception 'রোল নাম্বার তৈরি করা যায়নি — আবার চেষ্টা করুন।';
      end if;
      v_roll := '';
    end;
  end loop;

  update public.student_admissions
     set student_id = v_student.id
   where id = v_adm_row_id;

  return jsonb_build_object(
    'status', 'success',
    'student_id', v_student.id,
    'regId', v_reg_id,
    'admissionId', v_admission_id,
    'roll', v_student.roll,
    'amount', v_amount,
    'paymentStatus', v_status,
    'student', to_jsonb(v_student),
    'message', 'স্টুডেন্ট যোগ হয়েছে।'
  );
end $$;

revoke all on function public.admin_add_student(uuid, text, text, text, text, text, text, text, text, text, text, numeric, text)
  from public, anon, authenticated;
grant execute on function public.admin_add_student(uuid, text, text, text, text, text, text, text, text, text, text, numeric, text)
  to authenticated;

-- ============================================================================
-- ভাগ ৩: students টেবিলের তথ্য ভর্তি রেকর্ড (student_admissions) থেকে সিঙ্ক
--         students.admission_row_id = student_admissions.id (UUID);
--         নাম, ফোন, WhatsApp, Facebook, প্রতিষ্ঠান, রেফারেল আইডি, রেজিস্ট্রেশন
--         আইডি ও Admission ID ভর্তি রেকর্ড থেকে কপি হয় — students-এ আলাদা করে
--         নতুন তথ্য রাখা হয় না। পুরনো (admission_row_id ছাড়া) সারির জন্য
--         registration_id ভিত্তিক পুরনো সিঙ্ক ফলব্যাক হিসেবে থাকে।
-- ============================================================================

create or replace function public.students_sync_link_fields()
returns trigger language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  a        public.student_admissions%rowtype;
  r        public.student_registrations%rowtype;
  v_adm_id text;
begin
  if new.admission_row_id is not null then
    select * into a from public.student_admissions where id = new.admission_row_id;
    if a.id is not null then
      new.name := coalesce(nullif(left(btrim(a.full_name), 80), ''), new.name);
      new.phone := coalesce(nullif(regexp_replace(btrim(coalesce(a.phone, '')), '[[:space:]]+[A-Za-z]{2}$', ''), ''), new.phone);
      new.whatsapp := coalesce(nullif(regexp_replace(btrim(coalesce(a.whatsapp, '')), '[[:space:]]+[A-Za-z]{2}$', ''), ''), new.whatsapp);
      new.facebook := coalesce(nullif(btrim(a.facebook), ''), new.facebook);
      new.institution := coalesce(nullif(btrim(a.institution), ''), new.institution);
      new.referral_id := coalesce(nullif(btrim(a.referral_id), ''), new.referral_id);
      new.reg_id := coalesce(nullif(btrim(a.reg_id), ''), new.reg_id);
      new.admission_id := coalesce(nullif(btrim(a.admission_id), ''), new.admission_id);
      return new;
    end if;
  end if;
  if new.registration_id is null then
    return new;
  end if;
  select * into r from public.student_registrations where id = new.registration_id;
  if r.id is not null then
    new.facebook    := coalesce(new.facebook, r.facebook);
    new.institution := coalesce(new.institution, r.institution);
    new.referral_id := coalesce(new.referral_id, r.referral_id);
    new.reg_id      := coalesce(new.reg_id, r.reg_id);
  end if;
  if new.admission_id is null then
    select admission_id into v_adm_id from public.student_admissions
      where registration_id = new.registration_id limit 1;
    if v_adm_id is not null then
      new.admission_id := v_adm_id;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists students_sync_link_fields_trg on public.students;
create trigger students_sync_link_fields_trg
  before insert or update on public.students
  for each row execute function public.students_sync_link_fields();

-- ভর্তি রেকর্ডের তথ্য সম্পাদনা হলে তার সাথে যুক্ত students সারিও হালনাগাদ
create or replace function public.students_sync_from_admission()
returns trigger language plpgsql security definer
set search_path = public, pg_catalog
as $$
begin
  update public.students
     set name = coalesce(nullif(left(btrim(new.full_name), 80), ''), name),
         phone = coalesce(nullif(regexp_replace(btrim(coalesce(new.phone, '')), '[[:space:]]+[A-Za-z]{2}$', ''), ''), phone),
         whatsapp = coalesce(nullif(regexp_replace(btrim(coalesce(new.whatsapp, '')), '[[:space:]]+[A-Za-z]{2}$', ''), ''), whatsapp),
         facebook = coalesce(nullif(btrim(new.facebook), ''), facebook),
         institution = coalesce(nullif(btrim(new.institution), ''), institution),
         referral_id = coalesce(nullif(btrim(new.referral_id), ''), referral_id),
         reg_id = coalesce(nullif(btrim(new.reg_id), ''), reg_id),
         admission_id = coalesce(nullif(btrim(new.admission_id), ''), admission_id)
   where admission_row_id = new.id;
  return new;
end $$;

drop trigger if exists student_admissions_sync_students_trg on public.student_admissions;
create trigger student_admissions_sync_students_trg
  after update of full_name, phone, whatsapp, facebook, institution, referral_id, reg_id, admission_id
  on public.student_admissions
  for each row execute function public.students_sync_from_admission();

-- ============================================================================
-- ভাগ ৪: admin_update_student() — Students পেজ থেকে স্টুডেন্ট সম্পাদনা (admin)।
--         ব্যক্তিগত তথ্য ভর্তি রেকর্ডে (student_admissions) লেখা হয় এবং
--         students সারি admission_row_id দিয়ে সেই রেকর্ড থেকেই সিঙ্ক থাকে।
-- ============================================================================

create or replace function public.admin_update_student(
  p_id               uuid,
  p_name             text,
  p_phone            text,
  p_phone_country    text default '',
  p_whatsapp         text default '',
  p_whatsapp_country text default '',
  p_facebook         text default '',
  p_institution      text default '',
  p_referral_id      text default '',
  p_roll             text default '',
  p_link_pin         text default ''
)
returns jsonb language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_student     public.students%rowtype;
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
  v_pin         text;
  v_roll        text;
begin
  if auth.uid() is null then
    raise exception 'লগইন করা আবশ্যক';
  end if;
  if not public.is_admin() then
    raise exception 'স্টুডেন্ট সম্পাদনার অধিকার শুধু admin-এর';
  end if;

  select * into v_student from public.students where id = p_id for update;
  if v_student.id is null then
    raise exception 'স্টুডেন্ট পাওয়া যায়নি';
  end if;

  v_name        := btrim(coalesce(p_name, ''));
  v_institution := btrim(coalesce(p_institution, ''));
  v_facebook    := btrim(coalesce(p_facebook, ''));
  v_referral    := btrim(coalesce(p_referral_id, ''));
  v_roll        := btrim(translate(coalesce(p_roll, ''), '০১২৩৪৫৬৭৮৯', '0123456789'));

  if v_name = '' then
    raise exception 'নাম লিখুন';
  end if;
  if char_length(v_name) > 80 then
    raise exception 'নাম ৮০ অক্ষরের বেশি হতে পারবে না';
  end if;
  if v_roll = '' then
    raise exception 'রোল লিখুন';
  end if;
  if char_length(v_roll) > 12 then
    raise exception 'রোল ১২ অক্ষরের বেশি হতে পারবে না';
  end if;
  if char_length(v_institution) > 1000 or char_length(v_facebook) > 1000
     or char_length(v_referral) > 1000 then
    raise exception 'কোনো একটি field-এর data অতিরিক্ত বড়।';
  end if;
  if exists (
    select 1 from public.students
     where batch_id = v_student.batch_id and is_active
       and lower(roll) = lower(v_roll) and id <> v_student.id
  ) then
    raise exception 'এই রোলে স্টুডেন্ট আগেই আছে';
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
  end if;

  if v_facebook <> '' and v_facebook !~* '^(https?://)?(www\.|web\.|m\.|fb\.)?facebook\.com/(profile\.php\?id=[0-9]+|[A-Za-z0-9._-]+)(/.*|\?.*)?$' then
    raise exception 'শুধুমাত্র সঠিক Facebook প্রোফাইল/আইডির লিংক দিন (facebook.com/...)।';
  end if;
  if v_wa_raw = '' and v_facebook = '' then
    raise exception 'WhatsApp নম্বর অথবা Facebook আইডি — যেকোনো একটি অবশ্যই দিতে হবে।';
  end if;

  v_pin := btrim(translate(coalesce(p_link_pin, ''), '০১২৩৪৫৬৭৮৯', '0123456789'));
  if v_pin <> '' and v_pin !~ '^[0-9]{3,8}$' then
    raise exception 'পিন ৩-৮ ডিজিটের সংখ্যা হবে।';
  end if;

  if v_student.admission_row_id is not null then
    update public.student_admissions
       set full_name   = left(v_name, 1000),
           phone       = v_phone_canon,
           whatsapp    = nullif(v_wa_canon, ''),
           facebook    = nullif(v_facebook, ''),
           institution = nullif(v_institution, ''),
           referral_id = nullif(v_referral, '')
     where id = v_student.admission_row_id;
  end if;

  update public.students
     set name = v_name,
         roll = v_roll,
         phone = v_phone,
         whatsapp = nullif(v_whatsapp, ''),
         link_pin = nullif(v_pin, ''),
         facebook = nullif(v_facebook, ''),
         institution = nullif(v_institution, ''),
         referral_id = nullif(v_referral, '')
   where id = v_student.id
   returning * into v_student;

  return jsonb_build_object(
    'status', 'success',
    'student', to_jsonb(v_student),
    'message', 'সংরক্ষণ হয়েছে।'
  );
end $$;

revoke all on function public.admin_update_student(uuid, text, text, text, text, text, text, text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.admin_update_student(uuid, text, text, text, text, text, text, text, text, text, text)
  to authenticated;

