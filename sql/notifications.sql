-- ইক্বরা ইসলামিক মাদরাসা — নোটিফিকেশন সিস্টেম (ডাটাবেস অংশ)
-- চালানোর ক্রম: base sql/supabase-schema.sql → sql/student-registrations.sql
--               → sql/admissions.sql → sql/hadiya.sql → sql/result-sheets.sql
--               → sql/user-notes.sql → এই ফাইল।
-- পুনরায় চালানো নিরাপদ (idempotent)।
--
-- কী করে:
--   • notifications টেবিল — সব নোটিফিকেশন সংরক্ষিত থাকে (টাইটেল, বডি, রুট, কোন
--     রোলে যাবে = audience)। ট্রিগারEvents:
--       - student_registrations INSERT → নতুন রেজিস্ট্রেশন (সবার জন্য)
--       - student_admissions INSERT    → নতুন ভর্তি (সবার জন্য)
--       - hadiya_submissions INSERT    → নতুন হাদিয়া জমা (শুধু admin)
--       - result_sheets draft → published → ফলাফল প্রকাশ (admin + ustaza)
--       - user_notes INSERT            → নতুন নোট (শুধু admin)
--       - sessions INSERT/UPDATE (ড্যাশবোর্ড থেকে হাজিরা জমা) → হাজিরা জমা হয়েছে (শুধু admin)
--   • notification_reads টেবিল — কোন ইউজার কোন নোটিফিকেশন পড়েছে (unread count)।
--   • RPC: my_notifications(), my_unread_notification_count(),
--          mark_notifications_read(), mark_all_notifications_read()।
--   • অটো-ক্লিনআপ: ১০ দিনের বেশি পুরনো সব নোটিফিকেশন স্বয়ংক্রিয়ভাবে মুছে যায়
--     (notification_reads সহ, CASCADE-তে)। pg_cron থাকলে প্রতিদিন ০৪:০০-এ
--     purge_old_notifications(10) চলে; যেকোনো সময়ে my_notifications /
--     my_unread_notification_count কল হলেও পুরনো রো মুছে যায়।
--   • notifications টেবিল supabase_realtime publication-এ যোগ করা হয়, যাতে
--     ব্রাউজার সরাসরি নতুন নোটিফিকেশন শুনে ডিভাইসে দেখাতে পারে।
--
-- Realtime-এ RLS প্রযোজ্য — notifications-select policy সদস্যদের পড়তে দেয়।
-- নতুন ইভেন্ট যোগ করতে চাইলে একটি ট্রিগার/ফাংশন দিয়ে notifications-এ ইনসার্ট
-- করুন (js/notifications.js আলাদা বদলানো লাগবে না)।

-- ============================================================================
-- ভাগ ১: টেবিল — notifications ও notification_reads
-- ============================================================================

create table if not exists public.notifications (
  id          uuid primary key default gen_random_uuid(),
  event       text not null check (char_length(btrim(event)) between 1 and 100),
  title       text not null check (char_length(btrim(title)) between 1 and 200),
  body        text not null default '',
  route       text,
  audience    text[] not null default array['admin', 'ustaza', 'marketing-leader'],
  created_at  timestamptz not null default now()
);

create index if not exists notifications_created_idx
  on public.notifications (created_at desc);

create table if not exists public.notification_reads (
  notification_id uuid not null references public.notifications(id) on delete cascade,
  user_id         uuid not null references auth.users(id) on delete cascade,
  read_at         timestamptz not null default now(),
  primary key (notification_id, user_id)
);

create index if not exists notification_reads_user_idx
  on public.notification_reads (user_id, notification_id);

-- RLS: শুধু নিজের রোলের audience-এ থাকা নোটিফিকেশন পড়া যায়; ইনসার্ট শুধু
-- ট্রিগার/ফাংশনের মাধ্যমে। (আগে সব সদস্য সব সারি পড়তে পারত — admin-এর
-- হাদিয়া/হাজিরা/ফোন-সংক্রান্ত নোটিফিকেশনও মার্কেটিং সদস্যরা দেখত।)
alter table public.notifications enable row level security;

drop policy if exists "notifications read" on public.notifications;
create policy "notifications read" on public.notifications
  for select to authenticated
  using (
    exists (
      select 1 from public.memberships m
       where m.user_id = auth.uid()
         and m.role = any (notifications.audience)
    )
  );

revoke all on public.notifications from anon;
revoke insert, update, delete on public.notifications from authenticated;
grant select on public.notifications to authenticated;

-- পঠিত-অবস্থা শুধু নিজের জন্য লেখা/পড়া/মুছে ফেলা
alter table public.notification_reads enable row level security;

drop policy if exists "notification reads read" on public.notification_reads;
create policy "notification reads read" on public.notification_reads
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "notification reads insert" on public.notification_reads;
create policy "notification reads insert" on public.notification_reads
  for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "notification reads delete" on public.notification_reads;
create policy "notification reads delete" on public.notification_reads
  for delete to authenticated
  using (user_id = auth.uid());

revoke all on public.notification_reads from anon;
grant select, insert, delete on public.notification_reads to authenticated;


-- ============================================================================
-- ভাগ ২: ট্রিগার — নতুন ইভেন্ট হলে notifications-এ রো তৈরি
--         (security definer — কলকারীর RLS নির্বিশেষে ইনসার্ট হয়)
-- ============================================================================

create or replace function public.notify_new_registration()
returns trigger language plpgsql security definer
set search_path = public, pg_catalog
as $$
begin
  insert into public.notifications (event, title, body, route, audience)
  values ('registration.created', 'নতুন রেজিস্ট্রেশন', concat_ws(E'\n',
      coalesce(nullif(btrim(new.full_name), ''), 'নতুন স্টুডেন্ট')
        || case when new.reg_id is not null then ' — ' || new.reg_id else '' end,
      nullif(btrim(coalesce(new.phone, '')), '')
    ), 'registrations', array['admin', 'ustaza', 'marketing-leader']);
  return new;
end $$;

drop trigger if exists student_registrations_notify_trg on public.student_registrations;
create trigger student_registrations_notify_trg
  after insert on public.student_registrations
  for each row execute function public.notify_new_registration();


create or replace function public.notify_new_admission()
returns trigger language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_name text;
begin
  v_name := nullif(btrim(coalesce(new.full_name, '')), '');
  if v_name is null and new.registration_id is not null then
    select full_name into v_name from public.student_registrations where id = new.registration_id;
  end if;
  insert into public.notifications (event, title, body, route, audience)
  values ('admission.created', 'নতুন ভর্তি', concat_ws(E'\n',
      concat_ws(' — ',
        nullif(btrim(coalesce(v_name, '')), ''),
        'Admission ID: ' || coalesce(new.admission_id, '—')
      ),
      case when new.amount is not null
        then 'হাদিয়া: ' || trim_scale(new.amount)::text || ' টাকা'
      end
    ), 'admissions', array['admin', 'ustaza', 'marketing-leader']);
  return new;
end $$;

drop trigger if exists student_admissions_notify_trg on public.student_admissions;
create trigger student_admissions_notify_trg
  after insert on public.student_admissions
  for each row execute function public.notify_new_admission();


create or replace function public.notify_result_published()
returns trigger language plpgsql security definer
set search_path = public, pg_catalog
as $$
begin
  if new.status = 'published' and coalesce(old.status, '') <> 'published' then
    insert into public.notifications (event, title, body, route, audience)
    values ('result.published', 'ফলাফল প্রকাশিত হয়েছে', coalesce(nullif(btrim(new.name), ''), 'রেজাল্ট শিট') || ' প্রকাশ করা হয়েছে।', 'results', array['admin', 'ustaza']);
  end if;
  return new;
end $$;

drop trigger if exists result_sheets_notify_publish_trg on public.result_sheets;
create trigger result_sheets_notify_publish_trg
  after update of status on public.result_sheets
  for each row execute function public.notify_result_published();


-- নতুন নোট (user_notes INSERT) — শুধু admin-কে জানানো হয়
create or replace function public.notify_new_note()
returns trigger language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_author text;
begin

  select coalesce(nullif(btrim(m.full_name), ''), '') into v_author
    from public.memberships m
   where m.user_id = new.user_id
   limit 1;

  insert into public.notifications (event, title, body, route, audience)
  values ('note.created', 'নতুন নোট', concat_ws(E'\n',
      coalesce(nullif(btrim(new.title), ''), 'নতুন নোট')
        || case when coalesce(v_author, '') <> '' then ' — ' || v_author else '' end,
      left(btrim(coalesce(new.details, '')), 200)
    ), 'notes', array['admin']);
  return new;
end $$;

do $$
begin
  if to_regclass('public.user_notes') is not null then
    drop trigger if exists user_notes_notify_trg on public.user_notes;
    create trigger user_notes_notify_trg
      after insert on public.user_notes
      for each row execute function public.notify_new_note();
  end if;
end $$;


-- হাজিরা জমা (sessions INSERT/UPDATE) — শুধু admin-কে জানানো হয়।
-- শিক্ষার্থীদের লিংক-হাজিরা (anon link_submit RPC, auth.uid() null) থেকে বারবার
-- নোটিফিকেশন এড়াতে শুধু লগইনকৃত ব্যবহারকারীর সেভেই ট্রিগার কাজ করে।
create or replace function public.notify_attendance_submitted()
returns trigger language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_batch   text;
  v_present int;
  v_total   int;
begin
  if auth.uid() is null then return new; end if;

  select b.name into v_batch from public.batches b where b.id = new.batch_id;
  v_present := coalesce(array_length(new.present_ids, 1), 0);
  v_total := v_present + coalesce(array_length(new.absent_ids, 1), 0);

  insert into public.notifications (event, title, body, route, audience)
  values ('attendance.submitted', 'হাজিরা জমা হয়েছে', concat_ws(E'\n',
      concat_ws(' · ',
        coalesce(v_batch, 'ব্যাচ'),
        to_char(new.session_date, 'YYYY-MM-DD')
      ),
      'উপস্থিত: ' || v_present || ' / ' || v_total
        || case when coalesce(btrim(new.ustaza_name), '') <> ''
            then ' — ' || btrim(new.ustaza_name) else '' end
    ), 'attendance', array['admin']);
  return new;
end $$;

drop trigger if exists sessions_notify_attendance_trg on public.sessions;
create trigger sessions_notify_attendance_trg
  after insert or update on public.sessions
  for each row execute function public.notify_attendance_submitted();


-- নতুন হাদিয়া জমা (hadiya_submissions INSERT) — শুধু admin-কে জানানো হয়
create or replace function public.notify_new_hadiya()
returns trigger language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_reg_id uuid;
  v_name   text;
  v_batch  text;
begin

  if new.admission_row_id is not null then
    select full_name, registration_id into v_name, v_reg_id
      from public.student_admissions where id = new.admission_row_id;
  end if;
  if coalesce(btrim(coalesce(v_name, '')), '') = '' and v_reg_id is not null then
    select full_name into v_name from public.student_registrations where id = v_reg_id;
  end if;
  if new.batch_id is not null then
    select name into v_batch from public.batches where id = new.batch_id;
  end if;

  insert into public.notifications (event, title, body, route, audience)
  values ('hadiya.created', 'নতুন হাদিয়া জমা হয়েছে', concat_ws(E'\n',
      concat_ws(' — ',
        nullif(btrim(coalesce(v_name, '')), ''),
        coalesce(new.hadiya_id, '—')
      ),
      concat_ws(' · ',
        'Admission ID: ' || coalesce(new.admission_id, '—'),
        coalesce(nullif(btrim(coalesce(v_batch, '')), ''), nullif(btrim(coalesce(new.batch_name, '')), '')),
        nullif(btrim(coalesce(new.month, '')), '')
      ),
      'হাদিয়া: ' || trim_scale(new.amount)::text || ' টাকা'
        || case when coalesce(btrim(new.payment_method), '') <> ''
            then ' — ' || btrim(new.payment_method) else '' end
    ), 'hadiya', array['admin']);
  return new;
end $$;

do $$
begin
  if to_regclass('public.hadiya_submissions') is not null then
    drop trigger if exists hadiya_submissions_notify_trg on public.hadiya_submissions;
    create trigger hadiya_submissions_notify_trg
      after insert on public.hadiya_submissions
      for each row execute function public.notify_new_hadiya();
  end if;
end $$;


-- ============================================================================
-- ভাগ ৩: RPC — নোটিফিকেশন তালিকা, unread সংখ্যা ও পঠিত চিহ্নিতকরণ
-- ============================================================================

-- পুরনো নোটিফিকেশন মোছে (ডিফল্ট ১০ দিনের বেশি পুরনো; notification_reads
-- FK-এর ON DELETE CASCADE-এ সাথে সাথে মুছে যায়)
create or replace function public.purge_old_notifications(p_days int default 10)
returns int language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_days  int := greatest(coalesce(p_days, 10), 1);
  v_count int;
begin
  delete from public.notifications
   where created_at < clock_timestamp() - make_interval(days => v_days);
  get diagnostics v_count = row_count;
  return coalesce(v_count, 0);
end $$;

revoke all on function public.purge_old_notifications(int) from public, anon, authenticated;

create or replace function public.my_notifications(p_limit int default 100)
returns table (
  id uuid, event text, title text, body text, route text,
  created_at timestamptz, is_read boolean
)
language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid  uuid := auth.uid();
  v_role text;
begin
  if v_uid is null then raise exception 'লগইন করা আবশ্যক'; end if;

  select m.role into v_role from public.memberships m
   where m.user_id = v_uid;
  if v_role is null then return; end if;

  -- ১০ দিনের বেশি পুরনো নোটিফিকেশন অটো-মুছে ফেলা (cron না থাকলেও নিশ্চিত)
  -- সদস্যপদ যাচাইয়ের পরেই — নাহলে অন্য মাদ্রাসার id দিয়েও কেউ মুছে ফেলতে পারত।
  delete from public.notifications n
   where n.created_at < clock_timestamp() - interval '10 days';

  return query
    select n.id, n.event, n.title, n.body, n.route, n.created_at,
           exists (select 1 from public.notification_reads r
                    where r.notification_id = n.id and r.user_id = v_uid) as is_read
      from public.notifications n
     where v_role = any(n.audience)
     order by n.created_at desc
     limit greatest(coalesce(p_limit, 100), 1);
end $$;

create or replace function public.my_unread_notification_count()
returns int language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid   uuid := auth.uid();
  v_role  text;
  v_count int;
begin
  if v_uid is null then return 0; end if;

  select m.role into v_role from public.memberships m
   where m.user_id = v_uid;
  if v_role is null then return 0; end if;

  -- ১০ দিনের বেশি পুরনো নোটিফিকেশন অটো-মুছে ফেলা (সদস্যপদ যাচাইয়ের পরে)
  delete from public.notifications n
   where n.created_at < clock_timestamp() - interval '10 days';

  select count(*) into v_count
    from public.notifications n
   where v_role = any(n.audience)
     and not exists (select 1 from public.notification_reads r
                      where r.notification_id = n.id and r.user_id = v_uid);
  return coalesce(v_count, 0);
end $$;

create or replace function public.mark_notifications_read(p_ids uuid[])
returns int language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid   uuid := auth.uid();
  v_count int;
begin
  if v_uid is null then raise exception 'লগইন করা আবশ্যক'; end if;

  insert into public.notification_reads (notification_id, user_id)
  select n.id, v_uid from public.notifications n
   where n.id = any(coalesce(p_ids, array[]::uuid[]))
     and exists (
       select 1 from public.memberships m
        where m.user_id = v_uid
          and m.role = any (n.audience)
     )
  on conflict (notification_id, user_id) do nothing;

  get diagnostics v_count = row_count;
  return coalesce(v_count, 0);
end $$;

create or replace function public.mark_all_notifications_read()
returns int language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid   uuid := auth.uid();
  v_role  text;
  v_count int;
begin
  if v_uid is null then raise exception 'লগইন করা আবশ্যক'; end if;

  select m.role into v_role from public.memberships m
   where m.user_id = v_uid;
  if v_role is null then return 0; end if;

  insert into public.notification_reads (notification_id, user_id)
  select n.id, v_uid from public.notifications n
   where v_role = any(n.audience)
     and not exists (select 1 from public.notification_reads r
                      where r.notification_id = n.id and r.user_id = v_uid)
  on conflict (notification_id, user_id) do nothing;

  get diagnostics v_count = row_count;
  return coalesce(v_count, 0);
end $$;

grant execute on function public.my_notifications(int) to authenticated;
grant execute on function public.my_unread_notification_count() to authenticated;
grant execute on function public.mark_notifications_read(uuid[]) to authenticated;
grant execute on function public.mark_all_notifications_read() to authenticated;


-- ============================================================================
-- ভাগ ৩ক: প্রতিদিন অটো-ক্লিনআপ (pg_cron থাকলে; Supabase-এ সাধারণত থাকে)
--         pg_cron না থাকলে/my_notifications RPC-র ভিতরের ক্লিনআপই কাজ করে।
-- ============================================================================

do $$
begin
  begin
    execute 'create extension if not exists pg_cron';
  exception when others then
    raise notice 'pg_cron Extension পাওয়া যায়নি/তৈরি করা যায়নি — RPC-র ক্লিনআপ ব্যবহার হবে (%)', sqlerrm;
    return;
  end;

  begin
    if exists (select 1 from cron.job where jobname = 'purge-old-notifications') then
      perform cron.unschedule('purge-old-notifications');
    end if;
    perform cron.schedule(
      'purge-old-notifications',
      '0 4 * * *',
      $cron$select public.purge_old_notifications(10)$cron$
    );
  exception when others then
    raise notice 'pg_cron job সেট করা যায়নি: %', sqlerrm;
  end;
end $$;


-- ============================================================================
-- ভাগ ৪: Realtime publication — নতুন নোটিফিকেশন ব্রাউজারে সরাসরি পৌঁছায়
-- ============================================================================

do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
end $$;

do $$
declare
  t text;
begin
  foreach t in array array['notifications', 'student_registrations', 'student_admissions', 'result_sheets']
  loop
    if to_regclass('public.' || t) is null then
      raise notice 'টেবিল নেই, বাদ: public.%', t;
      continue;
    end if;
    if not exists (
      select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- result_sheets UPDATE-এ old.status (draft → published শনাক্ত করতে)
alter table public.result_sheets replica identity full;
