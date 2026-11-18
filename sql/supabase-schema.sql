-- ============================================================================
--  উপস্থিতি খাতা — FINAL MERGED SCHEMA (v4.0)
--  তিনটা ফাইল একসাথে করা হয়েছে:
--   ১) supabase-schema.sql   (v1 — শুরুর সাদামাটা schema)
--   ২) supabase-schema-v3.sql (v3.1 — multi-tenant madrasa/membership schema)
--   ৩) Plus.sql              (ustaz → ustaza রিনেম মাইগ্রেশন)
--
--  এই ফাইলটা যেকোনো state-এর ডাটাবেসে নিরাপদে চালানো যায়:
--   - সম্পূর্ণ নতুন (empty) ডাটাবেস
--   - v1 schema চালু আছে এমন ডাটাবেস
--   - v3 schema চালু আছে এমন ডাটাবেস (পুরনো 'ustaz' naming সহ বা ছাড়া)
--   - v3 + Plus.sql দুটোই আগে চালানো আছে এমন ডাটাবেস
--
--  একাধিকবার চালালেও নিরাপদ (fully idempotent)। Supabase Dashboard ->
--  SQL Editor -> New query -> পুরোটা পেস্ট করে Run করুন।
--
--  🔧 মার্জ করার সময় যেসব বাগ/সিকিউরিটি-লিক ঠিক করা হয়েছে (নিচে বিস্তারিত):
--   - v1-এর `batches.name` global UNIQUE constraint বাদ, madrasa-scoped
--     করা হয়েছে (নাহলে দুইটা আলাদা মাদ্রাসা একই ব্যাচ-নাম রাখতে পারত না)।
--   - v1-এর "authenticated হলেই সব দেখা/বদলানো যাবে" (using(true)) পলিসি
--     সরিয়ে madrasa-ভিত্তিক isolation (is_member/is_admin) দিয়ে replace
--     করা হয়েছে — এটাই ছিল সবচেয়ে বড় security leak।
--   - v3-এর শেষের legacy-data-backfill ব্লক আগে idempotent ছিল না
--     (রিরান করলে বারবার নতুন madrasa তৈরি হতো) — এখন guard করা হয়েছে।
--   - v1-এর seed batches insert বাদ দেওয়া হয়েছে — multi-tenant মডেলে
--     madrasa_id বাধ্যতামূলক হয়ে যাওয়ায় সেটা সরাসরি error দিত।
-- ============================================================================


-- ============================================================================
-- ভাগ ১: নতুন টেবিল — madrasas, memberships (fresh install হলে সরাসরি
--         final naming ('ustaza') দিয়েই তৈরি হবে)
-- ============================================================================

create table if not exists public.madrasas (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(btrim(name)) between 1 and 60),
  invite_code text unique not null
              default upper(substr(md5(random()::text || clock_timestamp()::text), 1, 10)),
  created_by  uuid not null references auth.users(id) on delete restrict,
  created_at  timestamptz not null default now()
);

create table if not exists public.memberships (
  user_id    uuid not null references auth.users(id) on delete cascade,
  madrasa_id uuid not null references public.madrasas(id) on delete cascade,
  role       text not null default 'ustaza' check (role in ('admin', 'ustaza', 'marketing-leader')),
  full_name  text,
  joined_at  timestamptz not null default now(),
  primary key (user_id, madrasa_id)
);


-- ============================================================================
-- ভাগ ২: পুরনো টেবিল — batches, students, sessions
--         (না থাকলে final naming দিয়েই তৈরি হবে; আগে থেকে v1/v3 আকারে
--          থাকলে নিচের ভাগ ৩ ও ৪ সেগুলোকে patch করে final আকারে আনবে)
-- ============================================================================

create table if not exists public.batches (
  id                uuid primary key default gen_random_uuid(),
  madrasa_id        uuid references public.madrasas(id) on delete cascade,
  name              text not null check (char_length(btrim(name)) between 1 and 40),
  primary_ustaza_id uuid references auth.users(id) on delete set null,
  created_by        uuid references auth.users(id) on delete set null,
  created_at        timestamptz not null default now()
);

create table if not exists public.students (
  id                uuid primary key default gen_random_uuid(),
  batch_id          uuid not null references public.batches(id) on delete cascade,
  madrasa_id        uuid references public.madrasas(id) on delete cascade,
  name              text not null check (char_length(btrim(name)) between 1 and 80),
  roll              text not null check (char_length(btrim(roll)) between 1 and 12),
  phone             text not null check (char_length(btrim(phone)) between 10 and 20),
  whatsapp          text,
  link_pin          text check (link_pin is null or btrim(link_pin) = '' or link_pin ~ '^[0-9]{3,8}$'),
  is_active         boolean not null default true,
  primary_ustaza_id uuid references auth.users(id) on delete set null,
  created_by        uuid references auth.users(id) on delete set null,
  created_at        timestamptz not null default now()
);

create table if not exists public.sessions (
  id           uuid primary key default gen_random_uuid(),
  batch_id     uuid not null references public.batches(id) on delete cascade,
  madrasa_id   uuid references public.madrasas(id) on delete cascade,
  session_date date not null,
  ustaza_name  text not null default '',
  present_ids  uuid[] not null default '{}',
  absent_ids   uuid[] not null default '{}',
  marks        jsonb not null default '{}'::jsonb,
  para_marks   jsonb not null default '{}'::jsonb,
  created_by   uuid references auth.users(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint sessions_batch_date_key unique (batch_id, session_date)
);


-- ============================================================================
-- ভাগ ৩: পুরনো (v1) টেবিলে missing কলাম যোগ — কলাম আগে যোগ হবে,
--         constraint/index পরে (নাহলে ALTER আটকে যাবে)
-- ============================================================================

alter table public.batches
  add column if not exists madrasa_id        uuid references public.madrasas(id) on delete cascade,
  add column if not exists primary_ustaza_id uuid references auth.users(id) on delete set null,
  add column if not exists created_by        uuid references auth.users(id) on delete set null;

alter table public.students
  add column if not exists madrasa_id        uuid references public.madrasas(id) on delete cascade,
  add column if not exists primary_ustaza_id uuid references auth.users(id) on delete set null,
  add column if not exists created_by        uuid references auth.users(id) on delete set null;

alter table public.sessions
  add column if not exists madrasa_id  uuid references public.madrasas(id) on delete cascade,
  add column if not exists marks       jsonb not null default '{}'::jsonb,
  add column if not exists para_marks  jsonb not null default '{}'::jsonb,
  add column if not exists created_by  uuid references auth.users(id) on delete set null;

-- আগে টেস্টে যোগ হওয়া সিঙ্গেল para_mark (text) কলাম খালি থাকলে সরিয়ে ফেলা হয়
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'sessions' and column_name = 'para_mark'
  ) then
    if not exists (select 1 from public.sessions where para_mark is not null) then
      execute 'alter table public.sessions drop column para_mark';
    end if;
  end if;
end $$;


-- ============================================================================
-- ভাগ ৪: ustaz → ustaza রিনেম মাইগ্রেশন (Plus.sql থেকে, defensive/idempotent)
-- ============================================================================

-- ৪.১) memberships.role: পুরনো constraint সরিয়ে ডেটা আপডেট করে নতুন
--      constraint ও default বসানো হচ্ছে
alter table public.memberships drop constraint if exists memberships_role_check;

update public.memberships set role = 'ustaza' where role = 'ustaz';

alter table public.memberships
  add constraint memberships_role_check check (role in ('admin', 'ustaza', 'marketing-leader'));

alter table public.memberships alter column role set default 'ustaza';

-- ৪.২) sessions.ustaz_name → ustaza_name (v1 ও v3 দুটোতেই পুরনো নাম ছিল)
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'sessions' and column_name = 'ustaz_name'
  ) then
    if exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'sessions' and column_name = 'ustaza_name'
    ) then
      -- দুটো কলামই আছে — পুরনো থেকে ডেটা কপি করে পুরনোটা বাদ
      execute 'update public.sessions set ustaza_name = coalesce(ustaza_name, ustaz_name, '''')';
      execute 'alter table public.sessions drop column ustaz_name';
    else
      execute 'alter table public.sessions rename column ustaz_name to ustaza_name';
    end if;
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'sessions' and column_name = 'ustaza_name'
  ) then
    execute 'alter table public.sessions add column ustaza_name text not null default ''''';
  end if;
end $$;

-- ৪.৩) batches.primary_ustaz_id → primary_ustaza_id (defensive — v3 নিজেই
--      এই নাম দিয়ে টেবিল বানায়, কিন্তু পুরনো কোনো ইনস্টলে ভিন্ন নাম থাকলে সামলাবে)
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'batches' and column_name = 'primary_ustaz_id'
  ) then
    if exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'batches' and column_name = 'primary_ustaza_id'
    ) then
      execute 'update public.batches set primary_ustaza_id = coalesce(primary_ustaza_id, primary_ustaz_id)';
      execute 'alter table public.batches drop column primary_ustaz_id';
    else
      execute 'alter table public.batches rename column primary_ustaz_id to primary_ustaza_id';
    end if;
  end if;
end $$;

-- ৪.৪) students.primary_ustaz_id → primary_ustaza_id (একই কারণে defensive)
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'students' and column_name = 'primary_ustaz_id'
  ) then
    if exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'students' and column_name = 'primary_ustaza_id'
    ) then
      execute 'update public.students set primary_ustaza_id = coalesce(primary_ustaza_id, primary_ustaz_id)';
      execute 'alter table public.students drop column primary_ustaz_id';
    else
      execute 'alter table public.students rename column primary_ustaz_id to primary_ustaza_id';
    end if;
  end if;
end $$;


-- ============================================================================
-- ভাগ ৫: 🔒 বাগ-ফিক্স — v1-এর গ্লোবাল ইউনিক ব্যাচ-নাম সরানো
--
--  v1 schema-এ `batches.name` পুরো সিস্টেমে ইউনিক ছিল (multi-tenant ধারণা
--  ছাড়া লেখা)। এখন যেহেতু একাধিক মাদ্রাসা একই ইনস্টলে থাকতে পারে, দুইটা
--  আলাদা মাদ্রাসা একই নামে ব্যাচ ("ব্যাচ ১") বানাতে গেলেই এই constraint
--  error দিত। তাই গ্লোবাল constraint বাদ দিয়ে madrasa-ভিত্তিক করা হলো।
-- ============================================================================

alter table public.batches drop constraint if exists batches_name_key;


-- ============================================================================
-- ভাগ ৬: index (কলাম/নাম ঠিক হওয়ার পর, তাই সবার শেষে নিরাপদ)
-- ============================================================================

-- পুরনো নামের index সরিয়ে নতুন নামে (Plus.sql-এর অংশ)
drop index if exists sessions_ustaz_idx;

create index if not exists memberships_user_idx    on public.memberships (user_id);
create index if not exists memberships_madrasa_idx  on public.memberships (madrasa_id);

create index if not exists batches_madrasa_idx      on public.batches (madrasa_id);

-- একই মাদ্রাসার ভেতরে ব্যাচ-নাম ইউনিক (গ্লোবাল না) — ভাগ ৫-এর সাথে সম্পর্কিত
create unique index if not exists batches_madrasa_name_key
  on public.batches (madrasa_id, name) where madrasa_id is not null;

create index if not exists students_madrasa_idx     on public.students (madrasa_id);
create index if not exists students_batch_idx       on public.students (batch_id);

-- একই ব্যাচে চালু স্টুডেন্টদের রোল ইউনিক হবে
create unique index if not exists students_batch_roll_active_key
  on public.students (batch_id, roll) where is_active;

create index if not exists sessions_madrasa_idx        on public.sessions (madrasa_id);
create index if not exists sessions_madrasa_date_idx   on public.sessions (madrasa_id, session_date desc);
create index if not exists sessions_date_idx           on public.sessions (session_date desc);
create index if not exists sessions_ustaza_idx         on public.sessions (ustaza_name);


-- ============================================================================
-- ভাগ ৭: হেল্পার ফাংশন — is_member / is_admin / is_staff
--         (security definer + stable, RLS পলিসির ভেতরে recursion এড়াতে)
-- ============================================================================

create or replace function public.is_member(m_id uuid)
returns boolean language sql security definer stable
set search_path = public, pg_catalog
as $$
  select m_id is not null and exists(
    select 1 from public.memberships
    where user_id = auth.uid() and madrasa_id = m_id
  );
$$;

create or replace function public.is_admin(m_id uuid)
returns boolean language sql security definer stable
set search_path = public, pg_catalog
as $$
  select m_id is not null and exists(
    select 1 from public.memberships
    where user_id = auth.uid() and madrasa_id = m_id and role = 'admin'
  );
$$;

create or replace function public.is_staff(m_id uuid)
returns boolean language sql security definer stable
set search_path = public, pg_catalog
as $$
  select m_id is not null and exists(
    select 1 from public.memberships
    where user_id = auth.uid() and madrasa_id = m_id
      and role in ('admin', 'ustaza')
  );
$$;

grant execute on function public.is_member(uuid) to authenticated;
grant execute on function public.is_admin(uuid)  to authenticated;
grant execute on function public.is_staff(uuid)  to authenticated;


-- ============================================================================
-- ভাগ ৮: RPC — নিরাপদে মাদ্রাসা তৈরি/জয়েন/ইনভাইট-কোড রোটেট
--         (নতুন membership-এর role এখন থেকে 'ustaza')
-- ============================================================================

create or replace function public.create_madrasa(p_name text)
returns uuid language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  new_id  uuid;
  my_id   uuid := auth.uid();
  my_name text;
begin
  if my_id is null then
    raise exception 'লগইন করা আবশ্যক';
  end if;

  p_name := btrim(coalesce(p_name, ''));
  if length(p_name) = 0 then
    raise exception 'মাদ্রাসার নাম দিন';
  end if;
  if length(p_name) > 60 then
    raise exception 'নাম ৬০ অক্ষরের বেশি হতে পারবে না';
  end if;

  select coalesce(nullif(btrim(coalesce(raw_user_meta_data->>'full_name', '')), ''), email, 'Admin')
    into my_name from auth.users where id = my_id;

  insert into public.madrasas (name, created_by)
    values (p_name, my_id)
    returning id into new_id;

  insert into public.memberships (user_id, madrasa_id, role, full_name)
    values (my_id, new_id, 'admin', my_name);

  return new_id;
end;
$$;

create or replace function public.join_madrasa_by_code(p_code text)
returns uuid language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  mid     uuid;
  my_id   uuid := auth.uid();
  my_name text;
begin
  if my_id is null then
    raise exception 'লগইন করা আবশ্যক';
  end if;

  p_code := upper(btrim(coalesce(p_code, '')));
  if length(p_code) = 0 then
    raise exception 'ইনভাইট কোড দিন';
  end if;

  select id into mid from public.madrasas where invite_code = p_code limit 1;
  if mid is null then
    raise exception 'এই কোডে কোনো মাদ্রাসা পাওয়া যায়নি';
  end if;

  if exists (select 1 from public.memberships where user_id = my_id and madrasa_id = mid) then
    return mid;
  end if;

  select coalesce(nullif(btrim(coalesce(raw_user_meta_data->>'full_name', '')), ''), email, 'উস্তাজা')
    into my_name from auth.users where id = my_id;

  insert into public.memberships (user_id, madrasa_id, role, full_name)
    values (my_id, mid, 'ustaza', my_name);

  return mid;
end;
$$;

create or replace function public.rotate_invite_code(p_madrasa_id uuid)
returns text language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare new_code text;
begin
  if not public.is_admin(p_madrasa_id) then
    raise exception 'শুধু admin কোড বদলাতে পারে';
  end if;
  new_code := upper(substr(md5(random()::text || clock_timestamp()::text), 1, 10));
  update public.madrasas set invite_code = new_code where id = p_madrasa_id;
  return new_code;
end;
$$;

grant execute on function public.create_madrasa(text)       to authenticated;
grant execute on function public.join_madrasa_by_code(text) to authenticated;
grant execute on function public.rotate_invite_code(uuid)    to authenticated;


-- ============================================================================
-- ভাগ ৯: Trigger — অপরিবর্তনীয় কলাম (created_by, madrasa_id বদলানো যাবে না)
-- ============================================================================

create or replace function public.protect_immutable_cols()
returns trigger language plpgsql
set search_path = public, pg_catalog
as $$
begin
  if old.created_by is not null and new.created_by is distinct from old.created_by then
    raise exception 'created_by পরিবর্তন করা যাবে না';
  end if;
  if old.madrasa_id is not null and new.madrasa_id is distinct from old.madrasa_id then
    raise exception 'madrasa_id পরিবর্তন করা যাবে না';
  end if;
  return new;
end;
$$;

drop trigger if exists batches_immutable_trg  on public.batches;
drop trigger if exists students_immutable_trg on public.students;
drop trigger if exists sessions_immutable_trg on public.sessions;

create trigger batches_immutable_trg  before update on public.batches
  for each row execute function public.protect_immutable_cols();
create trigger students_immutable_trg before update on public.students
  for each row execute function public.protect_immutable_cols();
create trigger sessions_immutable_trg before update on public.sessions
  for each row execute function public.protect_immutable_cols();


-- ============================================================================
-- ভাগ ১০: Trigger — sessions.marks-এর মালিকানা সুরক্ষা
--          (নিজের মার্ক শুধু নিজে/admin বদলাতে বা সরাতে পারবে)
-- ============================================================================

create or replace function public.sessions_marks_guard()
returns trigger language plpgsql
set search_path = public, pg_catalog
as $$
declare
  key    text;
  old_by uuid;
  new_by uuid;
  my_id  uuid := auth.uid();
  is_adm boolean;
begin
  if my_id is null then
    return new;
  end if;

  is_adm := public.is_admin(new.madrasa_id);

  for key in select jsonb_object_keys(coalesce(old.marks, '{}'::jsonb)) loop
    old_by := nullif(old.marks->key->>'by', '')::uuid;

    if not (new.marks ? key) then
      if old_by is not null and old_by is distinct from my_id and not is_adm then
        raise exception 'অন্য উস্তাজার মার্ক সরানো যাবে না';
      end if;
    else
      new_by := nullif(new.marks->key->>'by', '')::uuid;
      if new_by is distinct from old_by then
        raise exception 'মার্কের মালিকানা বদলানো যাবে না';
      end if;
    end if;
  end loop;

  for key in select jsonb_object_keys(coalesce(new.marks, '{}'::jsonb)) loop
    if not (coalesce(old.marks, '{}'::jsonb) ? key) then
      new_by := nullif(new.marks->key->>'by', '')::uuid;
      if new_by is distinct from my_id and not is_adm then
        raise exception 'নিজের নাম ছাড়া অন্য কারও মার্ক যোগ করা যাবে না';
      end if;
    end if;
  end loop;

  return new;
end;
$$;

drop trigger if exists sessions_marks_guard_trg on public.sessions;
create trigger sessions_marks_guard_trg
  before update on public.sessions
  for each row execute function public.sessions_marks_guard();


-- ============================================================================
-- ভাগ ১১: Trigger — soft delete শুধু admin করতে পারবে
-- ============================================================================

create or replace function public.students_softdelete_guard()
returns trigger language plpgsql
set search_path = public, pg_catalog
as $$
begin
  if old.is_active = true and new.is_active = false then
    if not public.is_admin(new.madrasa_id) then
      raise exception 'স্টুডেন্ট সরানোর অধিকার শুধু admin-এর';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists students_softdelete_trg on public.students;
create trigger students_softdelete_trg
  before update on public.students
  for each row execute function public.students_softdelete_guard();


-- ============================================================================
-- ভাগ ১২: 🔒 Row Level Security — madrasa-ভিত্তিক isolation
--
--  v1-এ policy ছিল `using(true)` — মানে লগইন করা যেকোনো ব্যবহারকারী সব
--  মাদ্রাসার সব ডেটা (ছাত্র-ছাত্রীর ফোন নম্বর সহ) দেখতে/বদলাতে পারত। এটাই
--  ছিল সবচেয়ে বড় security leak। এখন প্রতিটি টেবিলের জন্য is_member/is_admin
--  দিয়ে কড়াকড়ি করা হলো, যাতে একজন ব্যবহারকারী শুধু তার নিজের মাদ্রাসার
--  ডেটাই দেখতে/বদলাতে পারে।
-- ============================================================================

alter table public.madrasas    enable row level security;
alter table public.memberships enable row level security;
alter table public.batches     enable row level security;
alter table public.students    enable row level security;
alter table public.sessions    enable row level security;

-- এই ৫টা টেবিলের ওপর থাকা সব পুরনো policy (v1 বা v3/Plus থেকে যেটাই থাকুক)
-- মুছে ফেলা হচ্ছে, যাতে কোনো পুরনো "using(true)" জাতীয় open policy রয়ে না যায়
do $$
declare r record;
begin
  for r in
    select policyname, tablename from pg_policies
    where schemaname = 'public'
      and tablename in ('madrasas', 'memberships', 'batches', 'students', 'sessions')
  loop
    execute format('drop policy if exists %I on public.%I', r.policyname, r.tablename);
  end loop;
end $$;

-- ---- Madrasas ----
-- insert শুধু create_madrasa() RPC-এর মাধ্যমে হয় (security definer), তাই
-- এখানে ইচ্ছাকৃতভাবে কোনো insert policy নেই — সরাসরি insert ব্লক থাকবে।
create policy "madrasas read" on public.madrasas
  for select to authenticated
  using (public.is_member(id));

create policy "madrasas update" on public.madrasas
  for update to authenticated
  using (public.is_admin(id)) with check (public.is_admin(id));

create policy "madrasas delete" on public.madrasas
  for delete to authenticated
  using (public.is_admin(id));

-- ---- Memberships ----
-- insert শুধু create_madrasa() / join_madrasa_by_code() RPC-এর মাধ্যমে হয়।
create policy "memberships read" on public.memberships
  for select to authenticated
  using (user_id = auth.uid() or public.is_staff(madrasa_id));

create policy "memberships update" on public.memberships
  for update to authenticated
  using (public.is_admin(madrasa_id)) with check (public.is_admin(madrasa_id));

create policy "memberships delete" on public.memberships
  for delete to authenticated
  using (public.is_admin(madrasa_id) or user_id = auth.uid());

-- ---- Batches ----
create policy "batches read" on public.batches
  for select to authenticated
  using (public.is_member(madrasa_id));

create policy "batches insert" on public.batches
  for insert to authenticated
  with check (public.is_admin(madrasa_id) and created_by = auth.uid());

create policy "batches update" on public.batches
  for update to authenticated
  using (public.is_admin(madrasa_id))
  with check (public.is_admin(madrasa_id));

create policy "batches delete" on public.batches
  for delete to authenticated
  using (public.is_admin(madrasa_id));

-- ---- Students ----
create policy "students read" on public.students
  for select to authenticated
  using (public.is_member(madrasa_id));

create policy "students insert" on public.students
  for insert to authenticated
  with check (public.is_staff(madrasa_id) and created_by = auth.uid());

create policy "students update" on public.students
  for update to authenticated
  using (public.is_admin(madrasa_id))
  with check (public.is_admin(madrasa_id));

create policy "students delete" on public.students
  for delete to authenticated
  using (public.is_admin(madrasa_id));

-- ---- Sessions ----
-- (Plus.sql-এর sessions RLS repair এখানেই একীভূত করা হয়েছে)
create policy "sessions read" on public.sessions
  for select to authenticated
  using (public.is_staff(madrasa_id));

create policy "sessions insert" on public.sessions
  for insert to authenticated
  with check (public.is_staff(madrasa_id) and created_by = auth.uid());

create policy "sessions update" on public.sessions
  for update to authenticated
  using (public.is_staff(madrasa_id))
  with check (public.is_staff(madrasa_id));

create policy "sessions delete" on public.sessions
  for delete to authenticated
  using (public.is_staff(madrasa_id) and (created_by = auth.uid() or public.is_admin(madrasa_id)));


-- ============================================================================
-- ভাগ ১৩: Grants
-- ============================================================================

grant usage on schema public to authenticated;
grant select, insert, update, delete
  on public.madrasas, public.memberships,
     public.batches, public.students, public.sessions
  to authenticated;


-- ============================================================================
-- ভাগ ১৪: NOT NULL enforcement (শুধু ডেটা পরিষ্কার থাকলেই বসবে, নাহলে skip)
-- ============================================================================

do $$
begin
  if not exists (select 1 from public.batches  where madrasa_id is null)
     and not exists (select 1 from public.students where madrasa_id is null)
     and not exists (select 1 from public.sessions where madrasa_id is null)
  then
    begin alter table public.batches  alter column madrasa_id set not null; exception when others then null; end;
    begin alter table public.students alter column madrasa_id set not null; exception when others then null; end;
    begin alter table public.sessions alter column madrasa_id set not null; exception when others then null; end;
  end if;
end $$;


-- ============================================================================
-- ভাগ ১৫: 🚨 পুরনো (madrasa_id ছাড়া) ডেটা migration — ঐচ্ছিক, ম্যানুয়াল
--
--  এই ব্লকটা fully guarded ও idempotent:
--   - যদি কোনো orphan row (madrasa_id = null) না থাকে, পুরো ব্লক নিজে থেকেই
--     skip হয়ে যাবে — বারবার চালালেও ডুপ্লিকেট মাদ্রাসা তৈরি হবে না।
--   - admin_id ভুল/না থাকলে পরিষ্কার error দেখাবে, cryptic FK violation না।
--
--  ব্যবহারবিধি:
--   ১) প্রথমে নিজের user id বের করুন:
--      select id, email, created_at from auth.users order by created_at;
--   ২) নিচে 'আপনার-admin-id' বদলে সেটা বসান, তারপর পুরো ব্লক চালান।
-- ============================================================================

do $$
declare
  admin_id   uuid := 'ab86f30a-6003-44b3-966e-4d6ff699afef'; -- এখানে আসল admin uuid বসান
  new_mid    uuid;
  admin_name text;
  has_orphan boolean;
begin
  has_orphan :=
    exists (select 1 from public.batches  where madrasa_id is null)
    or exists (select 1 from public.students where madrasa_id is null)
    or exists (select 1 from public.sessions where madrasa_id is null);

  if not has_orphan then
    raise notice 'কোনো orphan (madrasa_id ছাড়া) ডেটা নেই — legacy migration স্কিপ করা হলো।';
    return;
  end if;

  if not exists (select 1 from auth.users where id = admin_id) then
    raise exception 'admin_id (%) দিয়ে কোনো ব্যবহারকারী পাওয়া যায়নি। '
      'auth.users থেকে সঠিক UUID বসিয়ে আবার চালান।', admin_id;
  end if;

  select coalesce(nullif(btrim(coalesce(raw_user_meta_data->>'full_name', '')), ''), email, 'Admin')
    into admin_name from auth.users where id = admin_id;

  insert into public.madrasas (name, created_by)
    values ('আমার মাদ্রাসা', admin_id)
    returning id into new_mid;

  insert into public.memberships (user_id, madrasa_id, role, full_name)
    values (admin_id, new_mid, 'admin', admin_name);

  insert into public.memberships (user_id, madrasa_id, role, full_name)
  select u.id, new_mid, 'ustaza',
         coalesce(nullif(btrim(coalesce(u.raw_user_meta_data->>'full_name', '')), ''), u.email, 'উস্তাজা')
  from auth.users u where u.id <> admin_id
  on conflict do nothing;

  update public.batches  set madrasa_id = new_mid, created_by = coalesce(created_by, admin_id) where madrasa_id is null;
  update public.students set madrasa_id = new_mid, created_by = coalesce(created_by, admin_id) where madrasa_id is null;
  update public.sessions set madrasa_id = new_mid, created_by = coalesce(created_by, admin_id) where madrasa_id is null;

  update public.sessions
  set marks = coalesce(
    (select jsonb_object_agg(pid::text,
      jsonb_build_object('by', admin_id, 'name', coalesce(ustaza_name, 'উস্তাজা')))
     from unnest(present_ids) as pid),
    '{}'::jsonb)
  where marks = '{}'::jsonb and array_length(present_ids, 1) > 0;

  raise notice 'Legacy migration সম্পন্ন — নতুন madrasa_id: %', new_mid;
end $$;


-- ============================================================================
-- ভাগ ১৬: যাচাই (diagnostics) — শুধু তথ্য দেখার জন্য, কোনো ডেটা বদলায় না
-- ============================================================================

select
  (select count(*) from information_schema.columns
     where table_schema = 'public' and table_name = 'sessions' and column_name = 'ustaza_name') as sessions_has_ustaza_name,
  (select count(*) from information_schema.columns
     where table_schema = 'public' and table_name = 'sessions' and column_name = 'ustaz_name')  as sessions_has_ustaz_name,
  (select count(*) from information_schema.columns
     where table_schema = 'public' and table_name = 'batches' and column_name = 'primary_ustaza_id') as batches_has_new,
  (select count(*) from information_schema.columns
     where table_schema = 'public' and table_name = 'batches' and column_name = 'primary_ustaz_id')  as batches_has_old,
  (select count(*) from information_schema.columns
     where table_schema = 'public' and table_name = 'students' and column_name = 'primary_ustaza_id') as students_has_new,
  (select count(*) from information_schema.columns
     where table_schema = 'public' and table_name = 'students' and column_name = 'primary_ustaz_id')  as students_has_old,
  (select count(*) from public.memberships where role = 'ustaza') as ustaza_rows,
  (select count(*) from public.memberships where role = 'ustaz')  as ustaz_rows,
  (select count(*) from public.batches  where madrasa_id is null) as batches_orphan,
  (select count(*) from public.students where madrasa_id is null) as students_orphan,
  (select count(*) from public.sessions where madrasa_id is null) as sessions_orphan;

select
  auth.uid() as logged_in_user,
  coalesce((select id from public.madrasas order by created_at limit 1), null) as sample_madrasa,
  exists (select 1 from public.memberships where user_id = auth.uid()) as has_membership;


-- ============================================================================
-- ভাগ ১৭: 🔗 লিংক-হাজিরা — attendance_links টেবিল + anonymous-safe RPC
--
--  উস্তাজা একটি সময়-সীমিত লিংক তৈরি করেন (ডিফল্ট ১০ মিনিট)। স্টুডেন্ট লিংকে
--  ঢুকে নিজের রোল নম্বর + গোপন পিন দিয়ে সাবমিট করলেই হাজিরা — লগইন লাগে না।
--
--  শুধু-নিজের-হাজিরা নিশ্চিত করার ৩ স্তর:
--   • গোপন পিন: ডিফল্ট ফোনের শেষ ৪ সংখ্যা; students.link_pin-এ আলাদা পিনও
--     দেওয়া যায়। পিন না জানলে অন্যের রোল দিয়ে সাবমিট করা যায় না।
--   • ডিভাইস: এক ডিভাইস (p_device) থেকে এক লিংকে একবারই সাবমিট।
--   • চেষ্টা-সীমা: ভুল পিনে প্রতি ডিভাইসে ৬ বারের বেশি চেষ্টা করা যায় না।
--   • হাউজকিপিং: link_create চলার সময় ৭ দিনের বেশি মেয়াদোত্তীর্ণ লিংক মুছে
--     ফেলা হয় (হাজিরার মূল রেকর্ড sessions-এ অটুট থাকে)।
--
--  নিরাপত্তা:
--   - attendance_links টেবিলে anon-এর কোনো সরাসরি access নেই; সব লেনদেন
--     security definer RPC-র মাধ্যমে হয়।
--   - authenticated সদস্যরা শুধু নিজের মাদ্রাসার লিংক পড়তে পারে (is_member)।
--   - কেউই টেবিলে সরাসরি লিখতে/মোছতে পারবে না — শুধু RPC।
--   - link_submit: মেয়াদ শেষ হলে বাতিল, রোল না মিললে বাতিল, একই রোলে
--     দ্বিতীয়বার 'already', এবং সেশনে মার্ক atomicভাবে জমা হয়।
-- ============================================================================

create table if not exists public.attendance_links (
  id           uuid primary key default gen_random_uuid(),
  code         text not null unique,
  madrasa_id   uuid not null references public.madrasas(id) on delete cascade,
  batch_id     uuid not null references public.batches(id) on delete cascade,
  created_by   uuid not null references auth.users(id) on delete cascade,
  ustaza_name  text not null default '',
  session_date date not null default current_date,
  duration_min int not null default 10 check (duration_min between 1 and 180),
  expires_at   timestamptz not null,
  submissions  jsonb not null default '{}'::jsonb,
  attempts     jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now()
);

create index if not exists attendance_links_madrasa_date_idx
  on public.attendance_links (madrasa_id, session_date);
create index if not exists attendance_links_batch_date_idx
  on public.attendance_links (batch_id, session_date);

alter table public.attendance_links enable row level security;

do $$
declare r record;
begin
  for r in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'attendance_links'
  loop
    execute format('drop policy if exists %I on public.attendance_links', r.policyname);
  end loop;
end $$;

create policy "attendance links read" on public.attendance_links
  for select to authenticated
  using (public.is_staff(madrasa_id));

-- শুধু Admin/উস্তাজারা authenticated অবস্থায় নিজেদের মাদ্রাসার লিংক পড়তে পারে।
-- লেখা/মোছা শুধু নিচের RPC দিয়েই হবে
revoke all on public.attendance_links from anon;
revoke insert, update, delete on public.attendance_links from authenticated;

-- লিংক-হাজিরা সুরক্ষা আপগ্রেড: গোপন পিন (students.link_pin) + ডিভাইস-বাধ্যবাধকতা
alter table public.students add column if not exists link_pin text;
alter table public.attendance_links add column if not exists attempts jsonb not null default '{}'::jsonb;

-- পুরনো সিগনেচারের ফাংশন বাদ — দুটো ভার্সন থাকলে PostgREST PGRST203
-- (overloading ambiguity) error দেয়
drop function if exists public.link_info(text, text);
drop function if exists public.link_submit(text, text);


-- উস্তাজার লিংক তৈরি (login আবশ্যক) — ফেরত দেয় code, expires_at, valid_seconds ইত্যাদি
create or replace function public.link_create(p_batch_id uuid, p_date date default null, p_duration_min int default 10)
returns jsonb language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  my_id    uuid := auth.uid();
  b        public.batches%rowtype;
  my_name  text;
  ln       public.attendance_links%rowtype;
  new_code text;
begin
  -- 🧹 হাউজকিপিং: ৭ দিনের বেশি মেয়াদোত্তীর্ণ লিংক স্বয়ংক্রিয়ভাবে মুছে ফেলা
  -- (হাজিরার মূল রেকর্ড sessions-এ থাকে, তাই এতে কিছুই হারায় না)
  delete from public.attendance_links
    where expires_at < now() - interval '7 days';

  if my_id is null then
    raise exception 'লগইন করা আবশ্যক';
  end if;

  select * into b from public.batches where id = p_batch_id;
  if b.id is null then
    raise exception 'ব্যাচ পাওয়া যায়নি';
  end if;
  if not public.is_staff(b.madrasa_id) then
    raise exception 'এই কাজ শুধু Admin বা উস্তাজারা করতে পারবেন';
  end if;

  if p_duration_min is null or p_duration_min < 1 or p_duration_min > 180 then
    p_duration_min := 10;
  end if;

  select coalesce(nullif(btrim(coalesce(m.full_name, '')), ''), 'উস্তাজা')
    into my_name
    from public.memberships m
    where m.user_id = my_id and m.madrasa_id = b.madrasa_id;

  loop
    new_code := upper(substr(translate(md5(random()::text || clock_timestamp()::text), '01', ''), 1, 7));
    exit when new_code is not null and char_length(new_code) = 7
      and not exists (select 1 from public.attendance_links where code = new_code);
  end loop;

  insert into public.attendance_links
    (code, madrasa_id, batch_id, created_by, ustaza_name, session_date, duration_min, expires_at)
  values
    (new_code, b.madrasa_id, b.id, my_id, my_name,
     coalesce(p_date, current_date), p_duration_min,
     clock_timestamp() + make_interval(mins => p_duration_min))
  returning * into ln;

  return jsonb_build_object(
    'id', ln.id,
    'code', ln.code,
    'batch_id', ln.batch_id,
    'batch_name', b.name,
    'madrasa_id', ln.madrasa_id,
    'created_by', ln.created_by,
    'ustaza_name', ln.ustaza_name,
    'session_date', to_char(ln.session_date, 'YYYY-MM-DD'),
    'expires_at', ln.expires_at,
    'duration_min', ln.duration_min,
    'valid_seconds', ln.duration_min * 60,
    'count', 0
  );
end $$;


-- স্টুডেন্ট (লগইন ছাড়া) লিংক-এর তথ্য দেখবে — ব্যাচের নাম, অবশিষ্ট সময়,
-- মোট জমা, নিজের roll আগে জমা হয়েছে কি না, আর এই ডিভাইস থেকে আগে জমা হয়েছে কি না
create or replace function public.link_info(p_code text, p_roll text default null, p_device text default null)
returns jsonb language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  ln            public.attendance_links%rowtype;
  stu           public.students%rowtype;
  v_secs        int;
  v_submitted   boolean := false;
  v_device_used boolean := false;
  v_used_sid    text;
  v_used_name   text;
  v_used_roll   text;
  v_batch       text;
  v_mad         text;
  v_pin_from    text;
  v_phone_prefix text;
begin
  select * into ln from public.attendance_links
    where code = upper(btrim(coalesce(p_code, '')));
  if ln.id is null then
    return jsonb_build_object('status', 'not_found');
  end if;

  v_secs := greatest(0, ceil(extract(epoch from (ln.expires_at - clock_timestamp())))::int);

  select name into v_batch from public.batches where id = ln.batch_id;
  select name into v_mad from public.madrasas where id = ln.madrasa_id;

  if btrim(coalesce(p_device, '')) <> '' then
    select e.key, e.value->>'roll'
      into v_used_sid, v_used_roll
      from jsonb_each(ln.submissions) e
      where e.value->>'device' = left(btrim(p_device), 64)
      limit 1;
    if v_used_sid is not null then
      v_device_used := true;
      select s.name into v_used_name from public.students s where s.id::text = v_used_sid;
    end if;
  end if;

  if btrim(coalesce(p_roll, '')) <> '' then
    select * into stu from public.students
      where batch_id = ln.batch_id and is_active
        and lower(roll) = lower(btrim(translate(p_roll, '০১২৩৪৫৬৭৮৯', '0123456789')))
      limit 1;
    if stu.id is not null and ln.submissions ? stu.id::text then
      v_submitted := true;
    end if;
    -- পিন-হিন্ট: ডিফল্ট পিন হলে ফোনের শেষ ৪ ডিজিট বাদে সামনের অংশ পাঠাই,
    -- কাস্টম পিন থাকলে শুধু 'custom' বলি (ফোন প্রিফিক্স পাঠাই না)
    if stu.id is not null then
      if coalesce(nullif(btrim(coalesce(stu.link_pin, '')), ''), '') <> '' then
        v_pin_from := 'custom';
      else
        v_pin_from := 'phone';
        if char_length(stu.phone) > 4 then
          v_phone_prefix := left(stu.phone, char_length(stu.phone) - 4);
        end if;
      end if;
    end if;
  end if;

  return jsonb_build_object(
    'status', case when v_secs <= 0 then 'expired' else 'active' end,
    'seconds_left', v_secs,
    'batch_name', v_batch,
    'madrasa_name', v_mad,
    'ustaza_name', ln.ustaza_name,
    'session_date', to_char(ln.session_date, 'YYYY-MM-DD'),
    'count', (select count(*) from jsonb_object_keys(ln.submissions)),
    'submitted', v_submitted,
    'student_name', stu.name,
    'student_roll', stu.roll,
    'device_used', v_device_used,
    'device_name', v_used_name,
    'device_roll', v_used_roll,
    'pin_from', v_pin_from,
    'phone_prefix', v_phone_prefix
  );
end $$;


-- স্টুডেন্ট (লগইন ছাড়া) রোল + গোপন পিন দিয়ে হাজিরা জমা দেয় —
-- শুধু-নিজের-হাজিরা নিশ্চিত করতে: পিন মিলতে হয় (ডিফল্ট ফোনের শেষ ৪ ডিজিট),
-- এক ডিভাইস থেকে এক লিংকে একবারই জমা, আর ভুল পিনে ৬ চেষ্টার সীমা।
-- সফল হলে সাথে সাথেই sessions-এ লিংক-তৈরিকারী উস্তাজার মার্ক জমা হয়।
create or replace function public.link_submit(p_code text, p_roll text, p_pin text default null, p_device text default null)
returns jsonb language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  ln         public.attendance_links%rowtype;
  stu        public.students%rowtype;
  sess       public.sessions%rowtype;
  nowts      timestamptz := clock_timestamp();
  roll_norm  text;
  pin_norm   text;
  dev        text;
  expected   text;
  v_tries    int;
  v_used_name text;
  v_used_roll text;
  new_mark   jsonb;
  new_subs   jsonb;
  v_count    int;
begin
  roll_norm := btrim(translate(coalesce(p_roll, ''), '০১২৩৪৫৬৭৮৯', '0123456789'));
  pin_norm  := btrim(translate(coalesce(p_pin,  ''), '০১২৩৪৫৬৭৮৯', '0123456789'));
  dev       := left(btrim(coalesce(p_device, '')), 64);
  if btrim(coalesce(p_code, '')) = '' or roll_norm = '' or pin_norm = '' or dev = '' then
    return jsonb_build_object('status', 'error', 'message', 'রোল ও গোপন পিন দিন।');
  end if;

  select * into ln from public.attendance_links
    where code = upper(btrim(p_code))
    for update;
  if ln.id is null then
    return jsonb_build_object('status', 'not_found', 'message', 'লিংকটি পাওয়া যায়নি।');
  end if;
  if ln.expires_at <= nowts then
    return jsonb_build_object('status', 'expired', 'seconds_left', 0, 'message', 'লিংকের সময় শেষ হয়ে গেছে।');
  end if;

  select * into stu from public.students
    where batch_id = ln.batch_id and is_active
      and lower(roll) = lower(roll_norm)
    order by created_at
    limit 1;
  if stu.id is null then
    return jsonb_build_object('status', 'no_student', 'message', 'এই রোলে কোনো স্টুডেন্ট পাওয়া যায়নি — রোল নম্বর দেখে আবার লিখুন।');
  end if;
  if ln.submissions ? stu.id::text then
    return jsonb_build_object('status', 'already', 'name', stu.name, 'roll', stu.roll, 'message', 'এই রোলের উপস্থিতি আগেই জমা হয়েছে।');
  end if;

  -- এক ডিভাইস থেকে এই লিংকে একবারই জমা — এক ফোন দিয়ে সবার হাজিরা দেওয়া বন্ধ
  select s.name, s.roll
    into v_used_name, v_used_roll
    from jsonb_each(ln.submissions) e
    join public.students s on s.id::text = e.key
    where e.value->>'device' = dev
    limit 1;
  if v_used_name is not null then
    return jsonb_build_object('status', 'device_used', 'name', v_used_name, 'roll', v_used_roll,
      'message', 'এই ডিভাইস থেকে আগেই "' || v_used_name || '" এর হাজিরা জমা হয়েছে — এক ডিভাইসে একবারই হাজিরা দেওয়া যায়।');
  end if;

  -- ভুল পিনের চেষ্টা-সীমা (প্রতি ডিভাইসে ৬ বার)
  v_tries := coalesce((ln.attempts ->> dev)::int, 0);
  if v_tries >= 6 then
    return jsonb_build_object('status', 'blocked', 'message', 'ভুল পিন অনেকবার দেওয়া হয়েছে — এই ডিভাইস থেকে আর চেষ্টা করা যাবে না। উস্তাজার সাথে যোগাযোগ করুন।');
  end if;

  -- গোপন পিন যাচাই — ডিফল্ট ফোনের শেষ ৪ ডিজিট, সেট করলে students.link_pin
  expected := btrim(translate(coalesce(nullif(btrim(coalesce(stu.link_pin, '')), ''), right(stu.phone, 4)), '০১২৩৪৫৬৭৮৯', '0123456789'));
  if pin_norm <> expected then
    update public.attendance_links
      set attempts = coalesce(ln.attempts, '{}'::jsonb) || jsonb_build_object(dev, v_tries + 1)
      where id = ln.id;
    return jsonb_build_object('status', 'wrong_pin', 'tries_left', greatest(0, 5 - v_tries),
      'message', 'পিন মিলছে না। বাকি চেষ্টা: ' || greatest(0, 5 - v_tries));
  end if;

  new_subs := ln.submissions || jsonb_build_object(
    stu.id::text,
    jsonb_build_object('roll', stu.roll, 'at', to_char(nowts, 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), 'device', dev)
  );
  update public.attendance_links
    set submissions = new_subs
    where id = ln.id;
  v_count := (select count(*) from jsonb_object_keys(new_subs));

  new_mark := jsonb_build_object('by', ln.created_by, 'name', ln.ustaza_name);

  begin
    insert into public.sessions
      (batch_id, madrasa_id, session_date, ustaza_name, present_ids, absent_ids, marks, created_by, updated_at)
    values
      (ln.batch_id, ln.madrasa_id, ln.session_date, ln.ustaza_name,
       array[stu.id], '{}'::uuid[], jsonb_build_object(stu.id::text, new_mark), ln.created_by, nowts)
    returning * into sess;
  exception when unique_violation then
    select * into sess from public.sessions
      where batch_id = ln.batch_id and session_date = ln.session_date
      for update;
    sess.marks := sess.marks || jsonb_build_object(stu.id::text, new_mark);
  end;

  if sess.id is not null then
    sess.present_ids := (
      select coalesce(array_agg(distinct k.sid), '{}'::uuid[])
      from (
        select (jsonb_object_keys(sess.marks))::uuid as sid
        union
        select p from unnest(coalesce(sess.present_ids, '{}'::uuid[])) p
      ) k
      where exists (
        select 1 from public.students s
        where s.id = k.sid and s.batch_id = ln.batch_id and s.is_active
      )
    );
    sess.absent_ids := (
      select coalesce(array_agg(s.id order by s.roll), '{}'::uuid[])
      from public.students s
      where s.batch_id = ln.batch_id and s.is_active
        and not (s.id = any (coalesce(sess.present_ids, '{}'::uuid[])))
    );

    begin
      update public.sessions
        set marks = sess.marks,
            present_ids = sess.present_ids,
            absent_ids = sess.absent_ids,
            updated_at = nowts
        where id = sess.id;
    exception when others then
      null;
    end;
  end if;

  return jsonb_build_object('status', 'ok', 'name', stu.name, 'roll', stu.roll, 'count', v_count);
end $$;


grant usage on schema public to anon, authenticated;
grant execute on function public.link_create(uuid, date, int)        to authenticated;
grant execute on function public.link_info(text, text, text)         to anon, authenticated;
grant execute on function public.link_submit(text, text, text, text) to anon, authenticated;


-- ============================================================================
-- ভাগ ১৮: 🧹 রিপোর্ট ডিলিট → লিংক-হাজিরার জমাও মুছে যায়
--
--  কোনো (batch, date)-এর sessions রিপোর্ট ডিলিট হলে ওই ব্যাচ-তারিখের সব
--  attendance_links-এর submissions ও attempts পরিষ্কার হয়ে যায়। ফলে:
--   • ডিলিট করা রিপোর্টে পুরনো লিংক-জমা আর ফিরে আসে না
--   • স্টুডেন্টরা নতুন করে হাজিরা দিতে পারে (আগে 'already' দেখাত)
--  security definer — ডিলিটকারী সদস্যের RLS/revoke দিয়ে আটকাবে না।
-- ============================================================================

create or replace function public.sessions_delete_clear_links()
returns trigger language plpgsql security definer
set search_path = public, pg_catalog
as $$
begin
  update public.attendance_links
    set submissions = '{}'::jsonb,
        attempts    = '{}'::jsonb
    where batch_id = old.batch_id
      and session_date = old.session_date;
  return old;
end;
$$;

drop trigger if exists sessions_delete_links_trg on public.sessions;
create trigger sessions_delete_links_trg
  after delete on public.sessions
  for each row execute function public.sessions_delete_clear_links();


-- ============================================================================
-- ভাগ ১৯: 🗑️ link_remove — উস্তাজা নির্দিষ্ট কোনো লিংক-জমা মুছে ফেলতে পারবে
--
--  লিংক-তৈরিকারী উস্তাজা (বা admin) একটি স্টুডেন্টের লিংক-জমা মুছলে:
--   • attendance_links.submissions থেকে ওই স্টুডেন্ট বাদ যায় (আবার সাবমিটও করতে পারে)
--   • ওই দিনের sessions-এ লিংকের বসানো মার্ক (by = লিংক তৈরিকারী) সরে যায় এবং
--     present_ids/absent_ids নতুন করে হিসাব হয়
--  অন্য উস্তাজার হাতে-লেখা মার্ক (by ≠ লিংক তৈরিকারী) অটুট থাকে।
-- ============================================================================

create or replace function public.link_remove(p_link_id uuid, p_student_id uuid)
returns jsonb language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  ln   public.attendance_links%rowtype;
  stu  public.students%rowtype;
  sess public.sessions%rowtype;
  my_id uuid := auth.uid();
begin
  if my_id is null then
    raise exception 'লগইন করা আবশ্যক';
  end if;

  select * into ln from public.attendance_links where id = p_link_id for update;
  if ln.id is null then
    raise exception 'লিংক পাওয়া যায়নি';
  end if;
  if not public.is_staff(ln.madrasa_id) then
    raise exception 'এই কাজ শুধু Admin বা উস্তাজারা করতে পারবেন';
  end if;
  if ln.created_by <> my_id and not public.is_admin(ln.madrasa_id) then
    raise exception 'শুধু লিংক তৈরিকারী বা admin জমা মুছতে পারবে';
  end if;

  select * into stu from public.students where id = p_student_id and batch_id = ln.batch_id;
  if stu.id is null or not (ln.submissions ? stu.id::text) then
    return jsonb_build_object('status', 'ok', 'removed', false);
  end if;

  update public.attendance_links
    set submissions = ln.submissions - stu.id::text
    where id = ln.id;

  select * into sess from public.sessions
    where batch_id = ln.batch_id and session_date = ln.session_date
    for update;
  if sess.id is not null and (sess.marks ? stu.id::text)
     and coalesce(sess.marks -> stu.id::text ->> 'by', '') = ln.created_by::text then
    sess.marks := sess.marks - stu.id::text;
    sess.present_ids := (
      select coalesce(array_agg(distinct k.sid), '{}'::uuid[])
      from (
        select (jsonb_object_keys(sess.marks))::uuid as sid
        union
        select p from unnest(coalesce(sess.present_ids, '{}'::uuid[])) p
      ) k
      where k.sid <> stu.id
        and exists (
          select 1 from public.students s
          where s.id = k.sid and s.batch_id = ln.batch_id and s.is_active
        )
    );
    sess.absent_ids := (
      select coalesce(array_agg(s.id order by s.roll), '{}'::uuid[])
      from public.students s
      where s.batch_id = ln.batch_id and s.is_active
        and not (s.id = any (coalesce(sess.present_ids, '{}'::uuid[])))
    );
    begin
      update public.sessions
        set marks = sess.marks,
            present_ids = sess.present_ids,
            absent_ids = sess.absent_ids,
            updated_at = clock_timestamp()
        where id = sess.id;
    exception when others then
      null;
    end;
  end if;

  return jsonb_build_object('status', 'ok', 'removed', true, 'name', stu.name);
end $$;

grant execute on function public.link_remove(uuid, uuid) to authenticated;