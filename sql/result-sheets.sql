-- ইক্বরা ইসলামিক মাদরাসা — পরীক্ষার রেজাল্ট সিস্টেম
-- Supabase SQL Editor-এ base supabase-schema.sql চালানোর পর এটি চালান।
-- পুনরায় চালানো নিরাপদ (additive, idempotent); প্রোডাকশনে আগে ব্যাকআপ ও রিভিউ করুন।

-- ============================================================================
-- ভাগ ১৪: পরীক্ষার রেজাল্ট সিস্টেম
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

create table if not exists public.result_sheets (
  id            uuid primary key default gen_random_uuid(),
  madrasa_id    uuid not null references public.madrasas(id) on delete cascade,
  name          text not null check (char_length(btrim(name)) between 1 and 120),
  slug          text not null check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  start_date    date not null,
  end_date      date not null,
  behavior_max  numeric(6,2) not null default 5 check (behavior_max >= 0 and behavior_max <= 100),
  status        text not null default 'draft' check (status in ('draft','published')),
  published_at  timestamptz,
  snapshot      jsonb,
  created_by    uuid not null references auth.users(id) on delete restrict,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint result_sheets_date_check check (end_date >= start_date),
  constraint result_sheets_madrasa_slug_key unique (madrasa_id, slug)
);

alter table public.result_sheets
  add column if not exists snapshot jsonb,
  add column if not exists published_at timestamptz,
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists batch_ids uuid[] not null default '{}';

create table if not exists public.result_sheet_students (
  sheet_id    uuid not null references public.result_sheets(id) on delete cascade,
  student_id  uuid not null references public.students(id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (sheet_id, student_id)
);

create table if not exists public.result_marks (
  sheet_id     uuid not null references public.result_sheets(id) on delete cascade,
  student_id   uuid not null references public.students(id) on delete cascade,
  oral         numeric(6,2),
  oral_absent  boolean not null default false,
  behavior     numeric(6,2),
  entered_by   uuid not null references auth.users(id) on delete restrict,
  updated_at   timestamptz not null default now(),
  primary key (sheet_id, student_id),
  check (oral is null or (oral >= 0)),
  check (behavior is null or (behavior >= 0))
);

alter table public.result_marks
  add column if not exists oral_absent boolean not null default false,
  add column if not exists entered_by uuid references auth.users(id) on delete restrict,
  add column if not exists updated_at timestamptz not null default now();

-- অনুপস্থিত থাকলে মৌখিক নম্বর রাখা যাবে না।
alter table public.result_marks drop constraint if exists result_marks_oral_absent_check;
alter table public.result_marks
  add constraint result_marks_oral_absent_check check (not oral_absent or oral is null);

create index if not exists result_sheets_madrasa_status_idx
  on public.result_sheets (madrasa_id, status, end_date desc);
create index if not exists result_sheet_students_student_idx
  on public.result_sheet_students (student_id);
create index if not exists result_marks_entered_by_idx
  on public.result_marks (entered_by);

alter table public.result_sheets enable row level security;
alter table public.result_sheet_students enable row level security;
alter table public.result_marks enable row level security;

drop policy if exists "result sheets read" on public.result_sheets;
create policy "result sheets read" on public.result_sheets
  for select to authenticated
  using (public.is_member(madrasa_id));

drop policy if exists "result sheets insert" on public.result_sheets;
create policy "result sheets insert" on public.result_sheets
  for insert to authenticated
  with check (public.is_admin(madrasa_id) and created_by = auth.uid());

drop policy if exists "result sheets update" on public.result_sheets;
create policy "result sheets update" on public.result_sheets
  for update to authenticated
  using (public.is_admin(madrasa_id))
  with check (public.is_admin(madrasa_id));

drop policy if exists "result sheets delete" on public.result_sheets;
create policy "result sheets delete" on public.result_sheets
  for delete to authenticated
  using (public.is_admin(madrasa_id));

drop policy if exists "result sheet students read" on public.result_sheet_students;
create policy "result sheet students read" on public.result_sheet_students
  for select to authenticated
  using (exists (
    select 1 from public.result_sheets s
    where s.id = sheet_id and public.is_member(s.madrasa_id)
  ));

drop policy if exists "result sheet students admin insert" on public.result_sheet_students;
create policy "result sheet students admin insert" on public.result_sheet_students
  for insert to authenticated
  with check (exists (
    select 1 from public.result_sheets s
    where s.id = sheet_id and public.is_admin(s.madrasa_id)
  ));

drop policy if exists "result sheet students admin delete" on public.result_sheet_students;
create policy "result sheet students admin delete" on public.result_sheet_students
  for delete to authenticated
  using (exists (
    select 1 from public.result_sheets s
    where s.id = sheet_id and public.is_admin(s.madrasa_id)
  ));

drop policy if exists "result marks read" on public.result_marks;
create policy "result marks read" on public.result_marks
  for select to authenticated
  using (exists (
    select 1 from public.result_sheets s
    where s.id = sheet_id and public.is_member(s.madrasa_id)
  ));

drop policy if exists "result marks staff upsert" on public.result_marks;
create policy "result marks staff upsert" on public.result_marks
  for insert to authenticated
  with check (
    entered_by = auth.uid()
    and exists (
      select 1 from public.result_sheets s
      where s.id = sheet_id and s.status = 'draft'
        and public.is_staff(s.madrasa_id)
    )
  );

drop policy if exists "result marks staff update" on public.result_marks;
create policy "result marks staff update" on public.result_marks
  for update to authenticated
  using (
    exists (
      select 1 from public.result_sheets s
      where s.id = sheet_id and s.status = 'draft'
        and public.is_staff(s.madrasa_id)
    )
  )
  with check (
    entered_by = auth.uid()
    and exists (
      select 1 from public.result_sheets s
      where s.id = sheet_id and s.status = 'draft'
        and public.is_staff(s.madrasa_id)
    )
  );

drop policy if exists "result marks admin delete" on public.result_marks;
create policy "result marks admin delete" on public.result_marks
  for delete to authenticated
  using (exists (
    select 1 from public.result_sheets s
    where s.id = sheet_id and s.status = 'draft'
      and public.is_admin(s.madrasa_id)
  ));

drop function if exists public.upsert_result_mark(uuid, uuid, numeric, numeric);
drop function if exists public.upsert_result_mark(uuid, uuid, numeric, numeric, boolean, boolean);

create or replace function public.upsert_result_mark(
  p_sheet_id uuid,
  p_student_id uuid,
  p_oral numeric,
  p_behavior numeric,
  p_save_oral boolean default true,
  p_save_behavior boolean default true,
  p_oral_absent boolean default false
)
returns public.result_marks language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  sh public.result_sheets;
  st public.students;
  existing public.result_marks;
  attendance_total integer;
  reading_total integer;
  oral_max numeric;
  effective_oral numeric;
  effective_behavior numeric;
  effective_absent boolean;
  out_row public.result_marks;
begin
  select * into sh from public.result_sheets where id = p_sheet_id;
  if sh.id is null then raise exception 'রেজাল্ট শিট পাওয়া যায়নি'; end if;
  if sh.status <> 'draft' then raise exception 'প্রকাশিত শিটের নম্বর এখানে সরাসরি বদলানো যাবে না'; end if;
  if not public.is_staff(sh.madrasa_id) then raise exception 'নম্বর এন্ট্রির অনুমতি নেই'; end if;
  if not p_save_oral and not p_save_behavior then
    raise exception 'আচরণ বা মৌখিক অন্তত একটি নম্বর দিতে হবে';
  end if;
  if p_save_oral and p_oral_absent and p_oral is not null then
    raise exception 'অনুপস্থিত থাকলে মৌখিক নম্বর দেয়া যাবে না';
  end if;
  if not exists (
    select 1 from public.result_sheet_students rs
    where rs.sheet_id = p_sheet_id and rs.student_id = p_student_id
  ) then raise exception 'শিক্ষার্থী এই শিটের তালিকায় নেই'; end if;
  select * into st from public.students where id = p_student_id and madrasa_id = sh.madrasa_id;
  if st.id is null then raise exception 'শিক্ষার্থী পাওয়া যায়নি'; end if;

  select * into existing
  from public.result_marks
  where sheet_id = p_sheet_id and student_id = p_student_id;

  effective_absent := case
    when p_save_oral then coalesce(p_oral_absent, false)
    else coalesce(existing.oral_absent, false) end;
  effective_oral := case
    when effective_absent then null
    when p_save_oral then p_oral
    else existing.oral end;
  effective_behavior := case when p_save_behavior then p_behavior else existing.behavior end;

  select count(*)::integer into attendance_total
  from public.sessions s
  where s.madrasa_id = sh.madrasa_id and s.batch_id = st.batch_id
    and s.session_date between sh.start_date and sh.end_date;
  select count(*)::integer into reading_total
  from public.sessions s
  where s.madrasa_id = sh.madrasa_id and s.batch_id = st.batch_id
    and s.session_date between sh.start_date and sh.end_date
    and exists (
      select 1
      from jsonb_each_text(coalesce(s.para_marks, '{}'::jsonb)) pm(sid, mark)
      where coalesce(btrim(pm.mark), '') <> ''
    );

  oral_max := 100 - attendance_total - reading_total - sh.behavior_max;
  if oral_max < 0 then raise exception 'উপস্থিতি, পড়া আদায় ও আচরণের যোগফল ১০০ ছাড়িয়েছে'; end if;
  if p_save_oral and not p_oral_absent and p_oral is not null and (p_oral < 0 or p_oral > oral_max) then
    raise exception 'মৌখিক নম্বর ০ থেকে %s-এর মধ্যে হতে হবে', trim(to_char(oral_max,'FM999999990.99'));
  end if;
  if p_save_behavior and p_behavior is not null and (p_behavior < 0 or p_behavior > sh.behavior_max) then
    raise exception 'আচরণের নম্বর ০ থেকে %s-এর মধ্যে হতে হবে', trim(to_char(sh.behavior_max,'FM999999990.99'));
  end if;
  if effective_oral is not null and (effective_oral < 0 or effective_oral > oral_max) then
    raise exception 'মৌখিক নম্বর ০ থেকে %s-এর মধ্যে হতে হবে', trim(to_char(oral_max,'FM999999990.99'));
  end if;
  if effective_behavior is not null and (effective_behavior < 0 or effective_behavior > sh.behavior_max) then
    raise exception 'আচরণের নম্বর ০ থেকে %s-এর মধ্যে হতে হবে', trim(to_char(sh.behavior_max,'FM999999990.99'));
  end if;
  if effective_absent and effective_oral is not null then
    raise exception 'অনুপস্থিত থাকলে মৌখিক নম্বর দেয়া যাবে না';
  end if;

  insert into public.result_marks (sheet_id, student_id, oral, oral_absent, behavior, entered_by, updated_at)
  values (p_sheet_id, p_student_id, effective_oral, effective_absent, effective_behavior, auth.uid(), clock_timestamp())
  on conflict (sheet_id, student_id) do update
    set oral = excluded.oral,
        oral_absent = excluded.oral_absent,
        behavior = excluded.behavior,
        entered_by = auth.uid(),
        updated_at = clock_timestamp()
  returning * into out_row;
  return out_row;
end $$;

grant execute on function public.upsert_result_mark(uuid, uuid, numeric, numeric, boolean, boolean, boolean) to authenticated;

-- টেবিলে সরাসরি লেখা হলেও পূর্ণমানের সীমা ডেটাবেসেই যাচাই হয় (RPC/ফ্রন্টএন্ডের হিসাবের সাথে একই সূত্র)।
create or replace function public.validate_result_mark_limits()
returns trigger language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  sh public.result_sheets;
  st public.students;
  session_total integer;
  reading_total integer;
  oral_max numeric;
begin
  select * into sh from public.result_sheets where id = new.sheet_id;
  if sh.id is null then raise exception 'রেজাল্ট শিট পাওয়া যায়নি'; end if;
  select * into st from public.students where id = new.student_id;
  if st.id is null then raise exception 'শিক্ষার্থী পাওয়া যায়নি'; end if;

  if new.oral_absent and new.oral is not null then
    raise exception 'অনুপস্থিত থাকলে মৌখিক নম্বর দেয়া যাবে না';
  end if;

  if new.behavior is not null and (new.behavior < 0 or new.behavior > sh.behavior_max) then
    raise exception 'আচরণের নম্বর ০ থেকে %s-এর মধ্যে হতে হবে', trim(to_char(sh.behavior_max,'FM999999990.99'));
  end if;

  if new.oral is not null then
    select count(*)::integer into session_total
    from public.sessions s
    where s.madrasa_id = sh.madrasa_id and s.batch_id = st.batch_id
      and s.session_date between sh.start_date and sh.end_date;
    select count(*)::integer into reading_total
    from public.sessions s
    where s.madrasa_id = sh.madrasa_id and s.batch_id = st.batch_id
      and s.session_date between sh.start_date and sh.end_date
      and exists (
        select 1
        from jsonb_each_text(coalesce(s.para_marks, '{}'::jsonb)) pm(sid, mark)
        where coalesce(btrim(pm.mark), '') <> ''
      );
    oral_max := 100 - session_total - reading_total - sh.behavior_max;
    if new.oral < 0 or new.oral > oral_max then
      raise exception 'মৌখিক নম্বর ০ থেকে %s-এর মধ্যে হতে হবে', trim(to_char(oral_max,'FM999999990.99'));
    end if;
  end if;

  return new;
end $$;

drop trigger if exists result_marks_limits_trg on public.result_marks;
create trigger result_marks_limits_trg
  before insert or update on public.result_marks
  for each row execute function public.validate_result_mark_limits();

-- শিটের ব্যাচগুলোর সক্রিয় শিক্ষার্থী যারা এখনো শিটে নেই তাদের যোগ করে।
-- প্রকাশিত শিটের স্ন্যাপশট এতে বদলায় না — নতুন শিক্ষার্থী দেখাতে হলে
-- শিট আনপাবলিশ করে নম্বর দিয়ে আবার প্রকাশ করতে হয়।
create or replace function public.sync_result_sheet_students(p_sheet_id uuid)
returns integer language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  sh public.result_sheets;
  added integer := 0;
begin
  select * into sh from public.result_sheets where id = p_sheet_id;
  if sh.id is null then raise exception 'রেজাল্ট শিট পাওয়া যায়নি'; end if;
  if not public.is_staff(sh.madrasa_id) then raise exception 'রেজাল্ট শিট আপডেট করার অনুমতি নেই'; end if;

  -- পুরনো শিটে batch_ids খালি থাকলে বর্তমান শিক্ষার্থীদের ব্যাচ থেকে সেট হয়
  if sh.batch_ids is null or coalesce(array_length(sh.batch_ids, 1), 0) = 0 then
    update public.result_sheets s2
      set batch_ids = sub.batches
    from (
      select array_agg(distinct st.batch_id) as batches
      from public.result_sheet_students rs
      join public.students st on st.id = rs.student_id
      where rs.sheet_id = sh.id
    ) sub
    where s2.id = sh.id and sub.batches is not null;
    select * into sh from public.result_sheets where id = p_sheet_id;
  end if;

  insert into public.result_sheet_students (sheet_id, student_id)
  select sh.id, s.id
  from public.students s
  where s.madrasa_id = sh.madrasa_id
    and s.is_active
    and s.batch_id = any(sh.batch_ids)
  on conflict (sheet_id, student_id) do nothing;

  get diagnostics added = row_count;
  return added;
end $$;

grant execute on function public.sync_result_sheet_students(uuid) to authenticated;

create or replace function public.publish_result_sheet(
  p_sheet_id uuid,
  p_snapshot jsonb
)
returns public.result_sheets language plpgsql security invoker
set search_path = public, pg_catalog
as $$
declare sh public.result_sheets;
begin
  select * into sh from public.result_sheets where id = p_sheet_id;
  if sh.id is null then raise exception 'রেজাল্ট শিট পাওয়া যায়নি'; end if;
  if not public.is_admin(sh.madrasa_id) then raise exception 'শুধু admin প্রকাশ করতে পারবেন'; end if;
  if p_snapshot is null or jsonb_typeof(p_snapshot) <> 'array' then raise exception 'সঠিক ফলাফল স্ন্যাপশট দেয়া হয়নি'; end if;
  update public.result_sheets
    set status = 'published', snapshot = p_snapshot, published_at = clock_timestamp(), updated_at = clock_timestamp()
    where id = p_sheet_id
  returning * into sh;
  return sh;
end $$;

grant execute on function public.publish_result_sheet(uuid, jsonb) to authenticated;

create or replace function public.unpublish_result_sheet(p_sheet_id uuid)
returns public.result_sheets language plpgsql security invoker
set search_path = public, pg_catalog
as $$
declare sh public.result_sheets;
begin
  select * into sh from public.result_sheets where id = p_sheet_id;
  if sh.id is null then raise exception 'রেজাল্ট শিট পাওয়া যায়নি'; end if;
  if not public.is_admin(sh.madrasa_id) then raise exception 'শুধু admin প্রকাশ বন্ধ করতে পারবেন'; end if;
  update public.result_sheets
    set status = 'draft', published_at = null, updated_at = clock_timestamp()
    where id = p_sheet_id
  returning * into sh;
  return sh;
end $$;

grant execute on function public.unpublish_result_sheet(uuid) to authenticated;

create or replace function public.list_published_result_sheets(p_madrasa_id uuid default null)
returns table(id uuid, name text, slug text, start_date date, end_date date, published_at timestamptz)
language sql stable security definer
set search_path = public, pg_catalog
as $$
  select s.id, s.name, s.slug, s.start_date, s.end_date, s.published_at
  from public.result_sheets s
  where s.status = 'published'
    and (p_madrasa_id is null or s.madrasa_id = p_madrasa_id)
  order by s.published_at desc nulls last, s.name;
$$;

grant execute on function public.list_published_result_sheets(uuid) to anon, authenticated;

create or replace function public.get_published_result(p_slug text)
returns jsonb language sql stable security definer
set search_path = public, pg_catalog
as $$
  select jsonb_build_object(
    'id', s.id,
    'name', s.name,
    'slug', s.slug,
    'start_date', s.start_date,
    'end_date', s.end_date,
    'behavior_max', s.behavior_max,
    'published_at', s.published_at,
    'rows', coalesce(s.snapshot, '[]'::jsonb)
  )
  from public.result_sheets s
  where s.status = 'published' and s.slug = lower(trim(p_slug))
  limit 1;
$$;

grant execute on function public.get_published_result(text) to anon, authenticated;
