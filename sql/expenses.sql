-- ইক্বরা ইসলামিক মাদরাসা — আয়-বণ্টন ও খরচের হিসাব (ভর্তি হাদিয়া + মাসিক হাদিয়া)
-- চালানোর ক্রম: base sql/supabase-schema.sql → sql/student-registrations.sql
--               → sql/admissions.sql → sql/marketing.sql → sql/ustaza-registration.sql
--               → sql/hadiya.sql → এই ফাইল (সবার শেষে)।
-- পুনরায় চালানো নিরাপদ (additive, idempotent)।
--
-- কী করে:
--   • expense_settings — প্রতিষ্ঠানভিত্তিক বণ্টনের শতাংশ (admin পরিবর্তন করতে পারে):
--       ভর্তি হাদিয়া (payment_status = 'received'):
--         আই টি ১০%, প্রধান উস্তাজা ১৫%, সহ-উস্তাজা ১৫%
--         (ব্যাচের সব সহ-উস্তাজার মধ্যে সমান ভাগ)। মার্কেটিংয়ের আলাদা শতাংশ
--         সেটিং নেই — রেফারেলের মার্কেটিং প্রোফাইলে নির্ধারিত শতাংশ অনুযায়ী
--         রেফারার কমিশন পান (marketing_ledger), বাকিটা অন্যান্য খাতে যায়।
--       মাসিক হাদিয়া (status = 'verified'):
--         প্রধান উস্তাজা ২০%, সহ-উস্তাজা ৪০% (সমান ভাগ),
--         আই টি ২৫%, বাকিটা অন্যান্য খাত।
--     কোনো শতাংশ কমালে/বাড়ালে বা কোনো ব্যাচে উস্তাজা নির্ধারিত না থাকলে
--     বাকি টাকা স্বয়ংক্রিয়ভাবে অন্যান্য খাতে যায়। শতাংশের যোগফল ১০০-এর বেশি নয়।
--   • expense_other_spends — অন্যান্য খাত থেকে admin-এর খরচের এন্ট্রি
--     (অন্যান্য খাতের অবশিষ্টের বেশি খরচ backend-এ প্রত্যাখ্যাত হয়)।
--   • ভাগ ৩-এর ustaza_hadiya_earnings() ও my_ustaza_income() এখানে নতুন বণ্টন
--     অনুযায়ী প্রতিস্থাপিত — উস্তাজা শুধু নিজের পাওনা অংশ দেখেন (ভর্তি ও মাসিক
--     হাদিয়া দুটো থেকেই, ব্যাচভিত্তিক)। request_ustaza_withdrawal() ও
--     admin_process_ustaza_withdrawal_request()-ও নতুন হিসাবই ব্যবহার করে;
--     request প্রথমে গ্রহণ, পরে payment details দিয়ে সম্পন্ন হয়; সম্পন্ন
--     payout edit করা যায় এবং নিরাপদে cancel করলে balance/expense reverse হয়।
--     পুরনো অনুরোধে expense link না থাকলে, প্রক্রিয়াকরণের কাছাকাছি সময়ে
--     সম্ভাব্য একই-পরিমাণ খরচ ২৪ ঘণ্টার মধ্যে না থাকলেই কেবল expense
--     reversal ছাড়া cancel করা যায়।
--   • admin_expense_report() — admin-এর সম্পূর্ণ হিসাব: মোট আয়, খাতভিত্তিক বণ্টন,
--     ব্যাচভিত্তিক হিসাব, অন্যান্য খাতের খরচ ও অবশিষ্ট।
--   • RLS: দুটি টেবিলই শুধু admin পড়তে পারে; লেখা শুধু RPC-র মাধ্যমে।
-- ============================================================================


-- ============================================================================
-- ভাগ ১: টেবিল — বণ্টনের শতাংশ ও অন্যান্য খাতের খরচ
-- ============================================================================

create table if not exists public.expense_settings (
  id                             smallint primary key default 1 check (id = 1),
  admission_it_percent           numeric(5,2) not null default 10
                                 check (admission_it_percent >= 0 and admission_it_percent <= 100),
  admission_primary_percent      numeric(5,2) not null default 15
                                 check (admission_primary_percent >= 0 and admission_primary_percent <= 100),
  admission_assistant_percent    numeric(5,2) not null default 15
                                 check (admission_assistant_percent >= 0 and admission_assistant_percent <= 100),
  hadiya_primary_percent         numeric(5,2) not null default 20
                                 check (hadiya_primary_percent >= 0 and hadiya_primary_percent <= 100),
  hadiya_assistant_percent       numeric(5,2) not null default 40
                                 check (hadiya_assistant_percent >= 0 and hadiya_assistant_percent <= 100),
  hadiya_it_percent              numeric(5,2) not null default 25
                                 check (hadiya_it_percent >= 0 and hadiya_it_percent <= 100),
  updated_by                     uuid references auth.users(id) on delete set null,
  updated_at                     timestamptz not null default now()
);

-- পুরনো সংস্করণে থাকা ভর্তি-হাদিয়ার মার্কেটিং শতাংশ কলাম এখন আর লাগে না
-- (রেফারেলের মার্কেটিং প্রোফাইলের শতাংশই ব্যবহৃত হয়) — থাকলে সরিয়ে দেওয়া হয়
alter table public.expense_settings drop column if exists admission_marketing_percent;

-- একক প্রতিষ্ঠান: এক সারির সেটিংস (id = 1) — পুরনো টেবিলেও id/PK নিশ্চিত করা হয়
do $$
begin
  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'expense_settings' and column_name = 'id'
  ) then
    alter table public.expense_settings add column id smallint not null default 1 check (id = 1);
  end if;
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.expense_settings'::regclass and contype = 'p'
  ) then
    alter table public.expense_settings add primary key (id);
  end if;
end $$;

drop trigger if exists expense_settings_updated_at_trg on public.expense_settings;
create trigger expense_settings_updated_at_trg
  before update on public.expense_settings
  for each row execute function public.set_updated_at();

create table if not exists public.expense_other_spends (
  id           uuid primary key default gen_random_uuid(),
  amount       numeric(12,2) not null check (amount > 0),
  description  text not null check (char_length(btrim(description)) between 1 and 300),
  spent_on     date not null default current_date,
  created_by   uuid references auth.users(id) on delete set null,
  created_at   timestamptz not null default now()
);

alter table public.expense_other_spends
  add column if not exists reversed_at timestamptz,
  add column if not exists reversed_by uuid references auth.users(id) on delete set null;

alter table public.ustaza_withdrawal_requests
  add column if not exists expense_spend_id uuid;
alter table public.marketing_withdrawal_requests
  add column if not exists expense_spend_id uuid;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.ustaza_withdrawal_requests'::regclass
       and conname = 'ustaza_withdrawal_requests_expense_spend_id_fkey'
  ) then
    alter table public.ustaza_withdrawal_requests
      add constraint ustaza_withdrawal_requests_expense_spend_id_fkey
      foreign key (expense_spend_id) references public.expense_other_spends(id) on delete set null;
  end if;
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.marketing_withdrawal_requests'::regclass
       and conname = 'marketing_withdrawal_requests_expense_spend_id_fkey'
  ) then
    alter table public.marketing_withdrawal_requests
      add constraint marketing_withdrawal_requests_expense_spend_id_fkey
      foreign key (expense_spend_id) references public.expense_other_spends(id) on delete set null;
  end if;
end $$;

with matches as (
  select q.id as request_id, w.id as withdrawal_id,
         count(*) over (partition by q.id) as request_matches,
         count(*) over (partition by w.id) as withdrawal_matches
    from public.ustaza_withdrawal_requests q
    join public.ustaza_withdrawals w
      on w.user_id = q.user_id
     and w.amount = q.amount
     and w.withdrawn_at = q.processed_at
     and w.created_by = q.processed_by
   where q.status = 'approved'
     and q.withdrawal_id is null
     and q.processed_at is not null
     and q.processed_by is not null
)
update public.ustaza_withdrawal_requests q
   set withdrawal_source = 'ustaza',
       withdrawal_id = m.withdrawal_id
  from matches m
 where q.id = m.request_id
   and m.request_matches = 1
   and m.withdrawal_matches = 1;

with matches as (
  select q.id as request_id, s.id as spend_id,
         count(*) over (partition by q.id) as request_matches,
         count(*) over (partition by s.id) as spend_matches
    from public.ustaza_withdrawal_requests q
    join public.expense_other_spends s
      on s.amount = q.amount
     and s.created_at = q.processed_at
     and s.created_by = q.processed_by
   where q.status = 'approved'
     and q.withdrawal_id is not null
     and q.expense_spend_id is null
     and q.processed_at is not null
     and q.processed_by is not null
)
update public.ustaza_withdrawal_requests q
   set expense_spend_id = m.spend_id
  from matches m
 where q.id = m.request_id
   and m.request_matches = 1
   and m.spend_matches = 1;

with matches as (
  select q.id as request_id, s.id as spend_id,
         count(*) over (partition by q.id) as request_matches,
         count(*) over (partition by s.id) as spend_matches
    from public.marketing_withdrawal_requests q
    join public.expense_other_spends s
      on s.amount = q.amount
     and s.created_at = q.processed_at
     and s.created_by = q.processed_by
   where q.status = 'approved'
     and q.withdrawal_source = 'marketing'
     and q.withdrawal_id is not null
     and q.expense_spend_id is null
     and q.processed_at is not null
     and q.processed_by is not null
)
update public.marketing_withdrawal_requests q
   set expense_spend_id = m.spend_id
  from matches m
 where q.id = m.request_id
   and m.request_matches = 1
   and m.spend_matches = 1;

with matches as (
  select uq.id as ustaza_request_id, mq.id as marketing_request_id,
         count(*) over (partition by uq.id) as ustaza_matches,
         count(*) over (partition by mq.id) as marketing_matches
    from public.ustaza_withdrawal_requests uq
    join public.marketing_withdrawal_requests mq
      on mq.user_id = uq.user_id
     and mq.amount = uq.amount
     and mq.created_at = uq.created_at
   where (
       (uq.status in ('pending', 'processing') and mq.status in ('pending', 'processing'))
       or (uq.status = 'approved' and mq.status = 'approved'
           and uq.processed_at = mq.processed_at
           and uq.processed_by = mq.processed_by)
     )
     and (mq.withdrawal_id is null or mq.withdrawal_source is null)
     and mq.linked_ustaza_request_id is null
)
update public.marketing_withdrawal_requests mq
   set linked_ustaza_request_id = m.ustaza_request_id,
       withdrawal_source = 'ustaza',
       withdrawal_id = uq.withdrawal_id,
       expense_spend_id = uq.expense_spend_id
  from matches m
  join public.ustaza_withdrawal_requests uq on uq.id = m.ustaza_request_id
 where mq.id = m.marketing_request_id
   and m.ustaza_matches = 1
   and m.marketing_matches = 1;

create index if not exists expense_other_spends_date_idx
  on public.expense_other_spends (spent_on desc, created_at desc);

-- RLS — শুধু admin পড়তে পারে; লেখা শুধু RPC-র মাধ্যমে
alter table public.expense_settings enable row level security;
drop policy if exists "expense settings read" on public.expense_settings;
create policy "expense settings read" on public.expense_settings
  for select to authenticated
  using (public.is_admin());
revoke all on public.expense_settings from anon;
revoke insert, update, delete on public.expense_settings from authenticated;
grant select on public.expense_settings to authenticated;

alter table public.expense_other_spends enable row level security;
drop policy if exists "expense other spends read" on public.expense_other_spends;
create policy "expense other spends read" on public.expense_other_spends
  for select to authenticated
  using (public.is_admin());
revoke all on public.expense_other_spends from anon;
revoke insert, update, delete on public.expense_other_spends from authenticated;
grant select on public.expense_other_spends to authenticated;


-- ============================================================================
-- ভাগ ২: ইন্টারনাল হেল্পার — ব্যাচের বৈধ সহ-উস্তাজাদের তালিকা
--   সহ-উস্তাজা = assistant_ustaza_ids-এর এমন সদস্য যিনি এই মাদ্রাসার
--   'ustaza' অথবা 'admin' রোলের; প্রধান উস্তাজা ও ডুপ্লিকেট বাদ; ক্রম স্থির।
--   (Admin-কে ব্যাচের সহ-উস্তাজা হিসেবে দায়িত্ব দেওয়া গেলে তিনিও তাঁর অংশ
--   পান — প্রধান উস্তাজার মতোই। অন্য রোলের অংশ "অন্যান্য খাত"-এ যায়।)
-- ============================================================================

-- সদস্যটি কি আয়ের অংশ পাওয়ার যোগ্য (ustaza, অথবা ব্যাচের উস্তাজা
-- হিসেবে দায়িত্ব পাওয়া admin)? অন্য রোল হলে তার অংশ "অন্যান্য খাত"-এ
-- যাবে, বাতিল হবে না — হিসাবের যোগফল ঠিক থাকবে)
create or replace function public._expense_is_ustaza(p_user_id uuid)
returns boolean language sql stable security definer
set search_path = public, pg_catalog
as $$
  select exists (
    select 1 from public.memberships m
     where m.user_id = p_user_id
       and m.role in ('ustaza', 'admin')
  );
$$;

revoke all on function public._expense_is_ustaza(uuid) from public, anon, authenticated;

create or replace function public._expense_assistants(
  p_primary     uuid,
  p_assistants  uuid[]
)
returns uuid[]
language sql stable security definer
set search_path = public, pg_catalog
as $$
  select coalesce(array_agg(x order by x), array[]::uuid[])
    from (
      select distinct u.x
        from unnest(coalesce(p_assistants, array[]::uuid[])) as u(x)
        join public.memberships m
          on m.user_id = u.x
         and m.role in ('ustaza', 'admin')
       where u.x is not null
         and u.x is distinct from p_primary
    ) s;
$$;

revoke all on function public._expense_assistants(uuid, uuid[]) from public, anon, authenticated;


-- ============================================================================
-- ভাগ ৩: উস্তাজার নিজের আয় (ভর্তি হাদিয়া + মাসিক হাদিয়া) — নতুন বণ্টন
--   • ustaza_income_rows(): ব্যাচভিত্তিক নিজের পাওনা (ভর্তি ও মাসিক আলাদা)
--   • ustaza_hadiya_earnings(): আগেরই রিটার্ন-শেইপ (batch_id, batch_name, earning)
--   • my_ustaza_income(): প্রোফাইলের জন্য শুধু নিজের অংশের সারসংক্ষেপ
--   • টাকার হিসাব সেন্টে (bigint) করা হয়: floor(amount × percent) সেন্ট;
--     সহ-উস্তাজাদের ভাগ সমানভাবে ভাগ করে অবশিষ্ট ১ সেন্টগুলো ক্রমানুসারে দেওয়া হয়,
--     যাতে সবার যোগফল ঠিক বরাদ্দের সমান হয় এবং বাকিটা অন্যান্য খাতে থাকে।
-- ============================================================================

create or replace function public.ustaza_income_rows(p_user_id uuid)
returns table (
  batch_id          uuid,
  batch_name        text,
  is_primary        boolean,
  assistant_count   int,
  admission_earning numeric,
  hadiya_earning    numeric
)
language plpgsql stable security definer
set search_path = public, pg_catalog
as $$
declare
  v_ap numeric;
  v_aa numeric;
  v_hp numeric;
  v_ha numeric;
begin
  if p_user_id is null or not public._expense_is_ustaza(p_user_id) then return; end if;

  select e.admission_primary_percent, e.admission_assistant_percent,
         e.hadiya_primary_percent, e.hadiya_assistant_percent
    into v_ap, v_aa, v_hp, v_ha
    from public.expense_settings e
;
  v_ap := coalesce(v_ap, 15);
  v_aa := coalesce(v_aa, 15);
  v_hp := coalesce(v_hp, 20);
  v_ha := coalesce(v_ha, 40);

  return query
  with mb as (
    select b.id, b.name, b.primary_ustaza_id,
           (b.primary_ustaza_id = p_user_id) as is_lead,
           public._expense_assistants(b.primary_ustaza_id, b.assistant_ustaza_ids) as asst
      from public.batches b
     where b.primary_ustaza_id = p_user_id
        or p_user_id = any(coalesce(b.assistant_ustaza_ids, array[]::uuid[]))
  ),
  adm_rows as (
    select mb.id, mb.name, mb.is_lead,
           cardinality(mb.asst) as asst_n,
           array_position(mb.asst, p_user_id) - 1 as pos,
           floor(a.amount * v_ap)::bigint as primary_c,
           floor(a.amount * v_aa)::bigint as assistant_c
      from mb
      join public.student_admissions a on a.batch_id = mb.id
     where a.payment_status = 'received'
  ),
  had_rows as (
    select mb.id, mb.name, mb.is_lead,
           cardinality(mb.asst) as asst_n,
           array_position(mb.asst, p_user_id) - 1 as pos,
           floor(h.amount * v_hp)::bigint as primary_c,
           floor(h.amount * v_ha)::bigint as assistant_c
      from mb
      join public.hadiya_submissions h on h.batch_id = mb.id
     where h.status = 'verified'
  ),
  adm_calc as (
    select r.id, r.name, r.is_lead, r.asst_n,
           case when r.is_lead then r.primary_c
                when r.asst_n > 0 and r.pos >= 0 then
                  (r.assistant_c / r.asst_n)
                  + case when r.pos < (r.assistant_c % r.asst_n) then 1 else 0 end
                else 0 end as share_c
      from adm_rows r
  ),
  had_calc as (
    select r.id, r.name, r.is_lead, r.asst_n,
           case when r.is_lead then r.primary_c
                when r.asst_n > 0 and r.pos >= 0 then
                  (r.assistant_c / r.asst_n)
                  + case when r.pos < (r.assistant_c % r.asst_n) then 1 else 0 end
                else 0 end as share_c
      from had_rows r
  ),
  combined as (
    select c.id, c.name, c.is_lead, c.asst_n,
           c.share_c as adm_c, 0::bigint as had_c
      from adm_calc c
    union all
    select c.id, c.name, c.is_lead, c.asst_n,
           0::bigint as adm_c, c.share_c as had_c
      from had_calc c
  )
  select c.id, c.name,
         bool_or(c.is_lead) as is_primary,
         max(c.asst_n)::int as assistant_count,
         round(sum(c.adm_c)::numeric / 100.0, 2)::numeric as admission_earning,
         round(sum(c.had_c)::numeric / 100.0, 2)::numeric as hadiya_earning
    from combined c
   group by c.id, c.name
  having sum(c.adm_c) + sum(c.had_c) > 0
   order by c.name;
end $$;

revoke all on function public.ustaza_income_rows(uuid) from public, anon, authenticated;

-- আগের রিটার্ন-শেইপ (ব্যাচভিত্তিক মোট নিজের আয়) — ভাগ ৩-এর RPC-গুলো এটি ব্যবহার করে
create or replace function public.ustaza_hadiya_earnings(p_user_id uuid)
returns table (batch_id uuid, batch_name text, earning numeric)
language sql stable security definer
set search_path = public, pg_catalog
as $$
  select r.batch_id, r.batch_name,
         round(coalesce(r.admission_earning, 0) + coalesce(r.hadiya_earning, 0), 2)::numeric as earning
    from public.ustaza_income_rows(p_user_id) r;
$$;

revoke all on function public.ustaza_hadiya_earnings(uuid) from public, anon, authenticated;

-- উস্তাজার মোট আয়ের হিসাব: হাদিয়া (ভর্তি + মাসিক) + মার্কেটিং কমিশন।
-- উত্তোলন ও অপেক্ষমাণ অনুরোধ দুই সিস্টেমের (হাদিয়া + মার্কেটিং) যোগফল —
-- যাতে প্রোফাইল ও মার্কেটিং পেজে একই ব্যালেন্স থাকে এবং দুইবার তোলা না যায়;
-- দুই সিস্টেমে একই user/amount/time-এর mirror row থাকলে একবারই গণনা হয়।
-- request table status/history রাখে; withdrawals table কেবল paid ledger।
create or replace function public._ustaza_income_totals(p_user_id uuid)
returns table (
  admission_earnings numeric,
  hadiya_earnings    numeric,
  marketing_earnings numeric,
  marketing_pending  numeric,
  withdrawn          numeric,
  pending_requests   numeric
)
language sql stable security definer
set search_path = public, pg_catalog
as $$
  with had as (
    select coalesce(sum(coalesce(r.admission_earning, 0)), 0)::numeric as adm,
           coalesce(sum(coalesce(r.hadiya_earning, 0)), 0)::numeric as mon
      from public.ustaza_income_rows(p_user_id) r
  ),
  mkt as (
    select coalesce((select sum(l.commission) from public.marketing_ledger() l
                      where l.earner_id = p_user_id), 0)::numeric as earned,
           coalesce((select sum(l.commission) from public.marketing_pending_ledger() l
                      where l.earner_id = p_user_id), 0)::numeric as pending
  ),
  wd as (
    select coalesce(sum(x.amount), 0)::numeric as total
      from (
        select w.amount from public.ustaza_withdrawals w
         where w.user_id = p_user_id and w.cancelled_at is null
        union all
        select mw.amount from public.marketing_withdrawals mw
         where mw.user_id = p_user_id and mw.cancelled_at is null
           and not exists (
             select 1 from public.ustaza_withdrawals uw
              where uw.user_id = mw.user_id
                and uw.amount = mw.amount
                and uw.withdrawn_at = mw.withdrawn_at
           )
      ) x
  ),
  rq as (
    select coalesce(sum(y.amount), 0)::numeric as total
      from (
        select q.amount from public.ustaza_withdrawal_requests q
         where q.user_id = p_user_id and q.status in ('pending', 'processing')
        union all
        select mq.amount from public.marketing_withdrawal_requests mq
         where mq.user_id = p_user_id
           and mq.status in ('pending', 'processing')
           and not exists (
             select 1 from public.ustaza_withdrawal_requests uq
              where uq.user_id = mq.user_id
                and uq.amount = mq.amount
                and uq.created_at = mq.created_at
           )
      ) y
  )
  select had.adm, had.mon, mkt.earned, mkt.pending, wd.total, rq.total
    from had cross join mkt cross join wd cross join rq;
$$;

revoke all on function public._ustaza_income_totals(uuid) from public, anon, authenticated;

-- একজন সদস্যের বর্তমান হিসাবের ব্যালেন্স (হাদিয়া + ভর্তি + মার্কেটিং আয় থেকে
-- মোট উত্তোলন ও অপেক্ষমাণ অনুরোধ বাদ) — উত্তোলনের অনুরোধের তালিকায় admin-কে
-- দেখানোর জন্য। ustaza_income_rows() শুধু উস্তাজাদের জন্য আয় দেয়, তাই শুধু
-- মার্কেটিং সদস্যের ক্ষেত্রে এতে শুধু মার্কেটিং কমিশনই আসে।
create or replace function public._user_account_balance(p_user_id uuid)
returns numeric language sql stable security definer
set search_path = public, pg_catalog
as $$
  select greatest(round(
           coalesce(t.admission_earnings, 0) + coalesce(t.hadiya_earnings, 0)
           + coalesce(t.marketing_earnings, 0)
           - coalesce(t.withdrawn, 0) - coalesce(t.pending_requests, 0), 2), 0)::numeric
    from public._ustaza_income_totals(p_user_id) t;
$$;

revoke all on function public._user_account_balance(uuid) from public, anon, authenticated;

-- আমার (উস্তাজার) আয় ও উত্তোলনের সারসংক্ষেপ — শুধু নিজের পাওনা অংশ
create or replace function public.ustaza_hadiya_month_rows(p_user_id uuid)
returns table (
  month       text,
  batch_id    uuid,
  batch_name  text,
  earning     numeric
)
language plpgsql stable security definer
set search_path = public, pg_catalog
as $$
declare
  v_hp numeric;
  v_ha numeric;
begin
  if p_user_id is null or not public._expense_is_ustaza(p_user_id) then return; end if;

  select e.hadiya_primary_percent, e.hadiya_assistant_percent
    into v_hp, v_ha
    from public.expense_settings e;
  v_hp := coalesce(v_hp, 20);
  v_ha := coalesce(v_ha, 40);

  return query
  with mb as (
    select b.id, b.name, b.primary_ustaza_id,
           (b.primary_ustaza_id = p_user_id) as is_lead,
           public._expense_assistants(b.primary_ustaza_id, b.assistant_ustaza_ids) as asst
      from public.batches b
     where b.primary_ustaza_id = p_user_id
        or p_user_id = any(coalesce(b.assistant_ustaza_ids, array[]::uuid[]))
  ),
  had_rows as (
    select mb.id, mb.name, mb.is_lead, h.month,
           cardinality(mb.asst) as asst_n,
           array_position(mb.asst, p_user_id) - 1 as pos,
           floor(h.amount * v_hp)::bigint as primary_c,
           floor(h.amount * v_ha)::bigint as assistant_c
      from mb
      join public.hadiya_submissions h on h.batch_id = mb.id
     where h.status = 'verified'
  ),
  had_calc as (
    select r.id, r.name, r.month,
           case when r.is_lead then r.primary_c
                when r.asst_n > 0 and r.pos >= 0 then
                  (r.assistant_c / r.asst_n)
                  + case when r.pos < (r.assistant_c % r.asst_n) then 1 else 0 end
                else 0 end as share_c
      from had_rows r
  )
  select hc.month, hc.id, hc.name,
         round(sum(hc.share_c)::numeric / 100.0, 2) as earning
    from had_calc hc
   where btrim(coalesce(hc.month, '')) <> ''
   group by hc.month, hc.id, hc.name
   order by (case hc.month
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
               else 99 end), hc.name;
end $$;

revoke all on function public.ustaza_hadiya_month_rows(uuid) from public, anon, authenticated;

create or replace function public.my_ustaza_income()
returns jsonb language plpgsql security definer stable
set search_path = public, pg_catalog
as $$
declare
  v_uid       uuid := auth.uid();
  v_role      text;
  v_adm       numeric := 0;
  v_had       numeric := 0;
  v_mkt       numeric := 0;
  v_mkt_pend  numeric := 0;
  v_withdrawn numeric := 0;
  v_pending   numeric := 0;
  v_available numeric := 0;
  v_earn_all  numeric := 0;
  v_ap        numeric;
  v_aa        numeric;
  v_hp        numeric;
  v_ha        numeric;
begin
  if v_uid is null then raise exception 'লগইন করা আবশ্যক'; end if;

  select m.role into v_role
    from public.memberships m
   where m.user_id = v_uid;
  if v_role is null then
    raise exception 'এই মাদ্রাসায় আপনার সদস্যপদ পাওয়া যায়নি';
  end if;
  -- উস্তাজা এবং ব্যাচের প্রধান উস্তাজা হিসেবে দায়িত্ব পাওয়া Admin
  if v_role not in ('ustaza', 'admin') then
    return jsonb_build_object('is_ustaza', false);
  end if;

  select e.admission_primary_percent, e.admission_assistant_percent,
         e.hadiya_primary_percent, e.hadiya_assistant_percent
    into v_ap, v_aa, v_hp, v_ha
    from public.expense_settings e
;
  v_ap := coalesce(v_ap, 15);
  v_aa := coalesce(v_aa, 15);
  v_hp := coalesce(v_hp, 20);
  v_ha := coalesce(v_ha, 40);

  select t.admission_earnings, t.hadiya_earnings, t.marketing_earnings,
         t.marketing_pending, t.withdrawn, t.pending_requests
    into v_adm, v_had, v_mkt, v_mkt_pend, v_withdrawn, v_pending
    from public._ustaza_income_totals(v_uid) t;

  v_earn_all := round(coalesce(v_adm, 0) + coalesce(v_had, 0) + coalesce(v_mkt, 0), 2);
  v_available := greatest(round(coalesce(v_adm, 0) + coalesce(v_had, 0) + coalesce(v_mkt, 0)
                               - coalesce(v_withdrawn, 0) - coalesce(v_pending, 0), 2), 0);

  return jsonb_build_object(
    'is_ustaza', true,
    'rules', jsonb_build_object(
      'admission_primary_percent', v_ap,
      'admission_assistant_percent', v_aa,
      'hadiya_primary_percent', v_hp,
      'hadiya_assistant_percent', v_ha
    ),
    'batches', coalesce((
      select jsonb_agg(jsonb_build_object(
        'batch_id', r.batch_id,
        'batch_name', r.batch_name,
        'is_primary', r.is_primary,
        'assistant_count', r.assistant_count,
        'admission_earning', r.admission_earning,
        'hadiya_earning', r.hadiya_earning,
        'earning', round(coalesce(r.admission_earning, 0) + coalesce(r.hadiya_earning, 0), 2)
      ) order by r.batch_name)
      from public.ustaza_income_rows(v_uid) r
    ), '[]'::jsonb),
    'hadiya_by_month', coalesce((
      select jsonb_agg(jsonb_build_object(
        'month', m.month,
        'batch_id', m.batch_id,
        'batch_name', m.batch_name,
        'earning', m.earning
      ) order by (case m.month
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
                     else 99 end), m.batch_name)
      from public.ustaza_hadiya_month_rows(v_uid) m
    ), '[]'::jsonb),
    'marketing_earnings', coalesce((
      select jsonb_agg(jsonb_build_object(
        'admission_id', l.admission_id,
        'reg_id', l.reg_id,
        'student_name', l.student_name,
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
    'marketing_pending_earnings', coalesce((
      select jsonb_agg(jsonb_build_object(
        'admission_id', l.admission_id,
        'reg_id', l.reg_id,
        'student_name', l.student_name,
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
    'totals', jsonb_build_object(
      'earnings', v_earn_all,
      'admission_earnings', round(coalesce(v_adm, 0), 2),
      'hadiya_earnings', round(coalesce(v_had, 0), 2),
      'marketing_earnings', round(coalesce(v_mkt, 0), 2),
      'marketing_pending', round(coalesce(v_mkt_pend, 0), 2),
      'withdrawn', round(coalesce(v_withdrawn, 0), 2),
      'pending_withdrawals', round(coalesce(v_pending, 0), 2),
      'available', v_available
    ),
    -- প্রতিটি উত্তোলনের একটাই সচল অনুরোধ দেখানো হয়: ustaza_withdrawal_requests-এর
    -- প্রতিটি অনুরোধ (source = 'hadiya'); marketing_withdrawal_requests থেকে
    -- শুধু সেগুলো যুক্ত হয় যেগুলোর (user_id, amount, created_at) হাদিয়ার তালিকায়
    -- নেই (পুরনো/marketing পেজ থেকে করা ডুপ্লিকেট অনুরোধ একবারই দেখানোর জন্য)।
    'requests', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', x.id, 'amount', x.amount, 'note', x.note, 'status', x.status,
        'admin_note', x.admin_note, 'created_at', x.created_at,
        'processed_at', x.processed_at, 'source', x.source,
        'accepted_at', x.accepted_at, 'cancelled_at', x.cancelled_at,
        'sender_number', x.sender_number, 'transaction_id', x.transaction_id
      ) order by x.created_at desc)
      from (
        select q.id, q.amount, q.note, q.status, q.admin_note, q.created_at,
               q.processed_at, q.accepted_at, q.cancelled_at,
               q.sender_number, q.transaction_id, 'hadiya'::text as source
          from public.ustaza_withdrawal_requests q
         where q.user_id = v_uid
        union all
        select q.id, q.amount, q.note, q.status, q.admin_note, q.created_at,
               q.processed_at, q.accepted_at, q.cancelled_at,
               q.sender_number, q.transaction_id, 'marketing'::text as source
          from public.marketing_withdrawal_requests q
         where q.user_id = v_uid
           and not exists (
             select 1 from public.ustaza_withdrawal_requests uq
              where uq.user_id = v_uid
                and uq.amount = q.amount
                and uq.created_at = q.created_at
           )
      ) x
    ), '[]'::jsonb),
    -- প্রদত্ত উত্তোলনও একবারই দেখানো হয়: একই (amount, withdrawn_at) দুই
    -- সিস্টেমে থাকলে marketing-এর সারিটি বাদ।
    'withdrawals', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', x.id, 'amount', x.amount, 'note', x.note,
        'withdrawn_at', x.withdrawn_at, 'cancelled_at', x.cancelled_at,
        'source', x.source
      ) order by x.withdrawn_at desc)
      from (
        select w.id, w.amount, w.note, w.withdrawn_at, w.cancelled_at, 'hadiya'::text as source
          from public.ustaza_withdrawals w
         where w.user_id = v_uid
        union all
        select w.id, w.amount, w.note, w.withdrawn_at, w.cancelled_at, 'marketing'::text as source
          from public.marketing_withdrawals w
         where w.user_id = v_uid
           and not exists (
             select 1 from public.ustaza_withdrawals uw
              where uw.user_id = v_uid
                and uw.amount = w.amount
                and uw.withdrawn_at = w.withdrawn_at
           )
      ) x
    ), '[]'::jsonb)
  );
end $$;

revoke all on function public.my_ustaza_income() from public, anon;
grant execute on function public.my_ustaza_income() to authenticated;


-- ============================================================================
-- ভাগ ৪: উত্তোলনের অনুরোধ — নতুন আয়ের হিসাব অনুযায়ী প্রতিস্থাপন
--   (লক এখন ustaza_hadiya_shares-এর বদলে memberships সারিতে)
-- ============================================================================

create or replace function public.request_ustaza_withdrawal(
  p_amount     numeric,
  p_note       text default ''
)
returns jsonb language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid       uuid := auth.uid();
  v_amount    numeric := round(coalesce(p_amount, 0), 2);
  v_note      text := nullif(btrim(coalesce(p_note, '')), '');
  v_role      text;
  v_earn      numeric := 0;
  v_withdrawn numeric := 0;
  v_pending   numeric := 0;
  v_available numeric := 0;
  v_id        uuid;
begin
  if v_uid is null then raise exception 'লগইন করা আবশ্যক'; end if;
  if v_amount <= 0 then raise exception 'সঠিক পরিমাণ লিখুন'; end if;
  if char_length(coalesce(v_note, '')) > 200 then
    raise exception 'নোট অতিরিক্ত বড়';
  end if;

  select m.role into v_role
    from public.memberships m
   where m.user_id = v_uid
   for update;
  if v_role is null then raise exception 'এই মাদ্রাসায় আপনার সদস্যপদ পাওয়া যায়নি'; end if;
  if v_role not in ('ustaza', 'admin') then raise exception 'টাকা তোলার অনুরোধ শুধু উস্তাজা করতে পারেন'; end if;

  select t.admission_earnings + t.hadiya_earnings + t.marketing_earnings,
         t.withdrawn, t.pending_requests
    into v_earn, v_withdrawn, v_pending
    from public._ustaza_income_totals(v_uid) t;

  v_available := round(coalesce(v_earn, 0) - coalesce(v_withdrawn, 0) - coalesce(v_pending, 0), 2);
  if v_available <= 0 then raise exception 'আপনার তোলার মতো টাকা নেই'; end if;
  if v_amount > v_available then
    raise exception 'আপনার তোলার জন্য প্রস্তুত টাকার (সর্বোচ্চ % টাকা) চেয়ে বেশি অনুরোধ করা যাবে না', round(v_available, 2);
  end if;

  insert into public.ustaza_withdrawal_requests (user_id, amount, note)
  values (v_uid, v_amount, v_note)
  returning id into v_id;

  return jsonb_build_object('status', 'success', 'id', v_id, 'amount', v_amount,
    'available_after', round(v_available - v_amount, 2));
end $$;

revoke all on function public.request_ustaza_withdrawal(numeric, text) from public, anon;
grant execute on function public.request_ustaza_withdrawal(numeric, text) to authenticated;

drop function if exists public.admin_process_ustaza_withdrawal_request(uuid, text, text);

create or replace function public.admin_process_ustaza_withdrawal_request(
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
  v_req        public.ustaza_withdrawal_requests%rowtype;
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
  v_name       text := '';
begin
  if auth.uid() is null then raise exception 'লগইন করা আবশ্যক'; end if;
  select * into v_req
    from public.ustaza_withdrawal_requests
   where id = p_id
   for update;
  if v_req.id is null then raise exception 'উত্তোলনের অনুরোধ পাওয়া যায়নি'; end if;
  if not public.is_admin() then
    raise exception 'উত্তোলনের অনুরোধ প্রসেস করার অধিকার শুধু admin-এর';
  end if;

  if v_action = 'accept' then
    if v_req.status <> 'pending' then
      raise exception 'শুধু অপেক্ষমাণ অনুরোধ গ্রহণ করা যাবে';
    end if;
    update public.ustaza_withdrawal_requests
       set status = 'processing', accepted_by = auth.uid(), accepted_at = now()
     where id = v_req.id;
    update public.marketing_withdrawal_requests
       set status = 'processing', accepted_by = auth.uid(), accepted_at = now(),
           linked_ustaza_request_id = v_req.id, withdrawal_source = 'ustaza'
     where user_id = v_req.user_id
       and amount = v_req.amount
       and created_at = v_req.created_at
       and status = 'pending'
       and (linked_ustaza_request_id is null or linked_ustaza_request_id = v_req.id);
    return jsonb_build_object('status', 'success', 'request_status', 'processing');
  elsif v_action = 'reject' then
    if v_req.status not in ('pending', 'processing') then
      raise exception 'শুধু অপেক্ষমাণ বা গ্রহণ করা অনুরোধ প্রত্যাখ্যান করা যাবে';
    end if;
    update public.ustaza_withdrawal_requests
       set status = 'rejected', admin_note = v_note,
           processed_by = auth.uid(), processed_at = now()
     where id = v_req.id;
    update public.marketing_withdrawal_requests
       set status = 'rejected', admin_note = v_note,
           processed_by = auth.uid(), processed_at = now()
     where linked_ustaza_request_id = v_req.id
       and status in ('pending', 'processing');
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
    update public.ustaza_withdrawal_requests
       set sender_number = v_sender_number,
           transaction_id = v_transaction_id,
           payout_updated_by = auth.uid(), payout_updated_at = now()
     where id = v_req.id;
    update public.marketing_withdrawal_requests
       set sender_number = v_sender_number,
           transaction_id = v_transaction_id,
           payout_updated_by = auth.uid(), payout_updated_at = now()
     where linked_ustaza_request_id = v_req.id
       and status = 'approved';
    return jsonb_build_object('status', 'success', 'request_status', 'approved');
  elsif v_action = 'cancel' then
    if v_req.status <> 'approved' then
      raise exception 'শুধু সম্পন্ন অনুরোধ বাতিল করা যাবে';
    end if;
    if v_req.withdrawal_source <> 'ustaza' or v_req.withdrawal_id is null then
      raise exception 'এই অনুরোধের প্রদত্ত উত্তোলন রেকর্ডের সাথে নিরাপদে মেলানো যায়নি';
    end if;
    if v_req.expense_spend_id is null then
      if v_req.processed_at is null or v_req.processed_by is null then
        raise exception 'খরচের link নেই এবং অনুরোধ সম্পন্নের তথ্য অসম্পূর্ণ; নিরাপদে বাতিল করা যাচ্ছে না';
      end if;
      if exists (
        select 1
          from public.expense_other_spends s
         where s.amount = v_req.amount
           and s.created_at between v_req.processed_at - interval '24 hours'
                                and v_req.processed_at + interval '24 hours'
      ) then
        raise exception 'সম্ভাব্য খরচের রেকর্ড আছে কিন্তু request-এর সাথে link নেই; আগে ম্যানুয়ালি মিলিয়ে নিন';
      end if;
    end if;
    update public.ustaza_withdrawals
       set cancelled_at = now(), cancelled_by = auth.uid()
     where id = v_req.withdrawal_id
       and user_id = v_req.user_id
       and cancelled_at is null;
    if not found then
      raise exception 'প্রদত্ত উত্তোলনটি পাওয়া যায়নি বা আগেই বাতিল হয়েছে';
    end if;
    if v_req.expense_spend_id is not null then
      update public.expense_other_spends
         set reversed_at = now(), reversed_by = auth.uid()
       where id = v_req.expense_spend_id
         and reversed_at is null;
      if not found then
        raise exception 'খরচের রেকর্ড পাওয়া যায়নি বা আগেই reverse হয়েছে';
      end if;
    end if;
    update public.ustaza_withdrawal_requests
       set status = 'cancelled', cancelled_by = auth.uid(), cancelled_at = now()
     where id = v_req.id;
    update public.marketing_withdrawal_requests
       set status = 'cancelled', cancelled_by = auth.uid(), cancelled_at = now()
     where linked_ustaza_request_id = v_req.id
       and status = 'approved';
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

    perform 1 from public.memberships m
     where m.user_id = v_req.user_id
     for update;
    select t.admission_earnings + t.hadiya_earnings + t.marketing_earnings,
           t.withdrawn, t.pending_requests
      into v_earn, v_withdrawn, v_other_pend
      from public._ustaza_income_totals(v_req.user_id) t;
    -- pending_requests-এ এই অনুরোধটিও আছে, তাই সেটি বাদ দিয়ে যাচাই করা হয়
    v_available := round(coalesce(v_earn, 0) - coalesce(v_withdrawn, 0)
                         - (coalesce(v_other_pend, 0) - v_req.amount), 2);
    if v_req.amount > v_available then
      raise exception 'উস্তাজার বর্তমান ব্যালেন্স (সর্বোচ্চ % টাকা) যথেষ্ট নয়', round(v_available, 2);
    end if;

    insert into public.ustaza_withdrawals (user_id, amount, note, created_by)
    values (v_req.user_id, v_req.amount, nullif(btrim(concat_ws(' · ', v_req.note, v_note)), ''), auth.uid())
    returning id into v_wid;

    select coalesce(nullif(btrim(m.full_name), ''),
                    nullif(btrim(u.email), ''),
                    'উস্তাজা')
      into v_name
      from auth.users u
      left join public.memberships m on m.user_id = u.id
     where u.id = v_req.user_id
     limit 1;

    insert into public.expense_other_spends (amount, description, spent_on, created_by)
    values (
      v_req.amount,
      left('উস্তাজা উত্তোলন — ' || v_name
        || case when nullif(btrim(coalesce(v_req.note, '')), '') is not null
                then ' · ' || btrim(v_req.note) else '' end
        || case when v_note is not null then ' · Admin: ' || v_note else '' end, 300),
      (now() at time zone 'Asia/Dhaka')::date,
      auth.uid()
    )
    returning id into v_spend_id;

    update public.ustaza_withdrawal_requests
       set status = 'approved', admin_note = v_note,
           sender_number = v_sender_number,
           transaction_id = v_transaction_id,
           withdrawal_source = 'ustaza',
           withdrawal_id = v_wid,
           expense_spend_id = v_spend_id,
           processed_by = auth.uid(), processed_at = now()
     where id = v_req.id;

    update public.marketing_withdrawal_requests
       set status = 'approved', admin_note = v_note,
           sender_number = v_sender_number,
           transaction_id = v_transaction_id,
           withdrawal_source = 'ustaza',
           withdrawal_id = v_wid,
           expense_spend_id = v_spend_id,
           linked_ustaza_request_id = v_req.id,
           processed_by = auth.uid(), processed_at = now()
     where user_id = v_req.user_id
       and amount = v_req.amount
       and created_at = v_req.created_at
       and status = 'processing'
       and (linked_ustaza_request_id is null or linked_ustaza_request_id = v_req.id);

    return jsonb_build_object('status', 'success', 'request_status', 'approved', 'withdrawal_id', v_wid);
  else
    raise exception 'অজানা অ্যাকশন: accept, complete, reject, edit_payout অথবা cancel দিন';
  end if;
end $$;

revoke all on function public.admin_process_ustaza_withdrawal_request(uuid, text, text, text, text) from public, anon;
grant execute on function public.admin_process_ustaza_withdrawal_request(uuid, text, text, text, text) to authenticated;


-- ============================================================================
-- ভাগ ৫: Admin RPC — শতাংশ সেটিংস ও সম্পূর্ণ হিসাব রিপোর্ট
-- ============================================================================

-- admin — বণ্টনের শতাংশ সংরক্ষণ (প্রতিটি ০–১০০; যোগফল ১০০-এর বেশি নয়)
-- ভর্তি হাদিয়ায় মার্কেটিংয়ের শতাংশ এখানে নেই — রেফারেলের মার্কেটিং প্রোফাইলের
-- শতাংশ অনুযায়ী রেফারার কমিশন পান, বাকিটা অন্যান্য খাতে যায়।
drop function if exists public.admin_save_expense_settings(uuid, numeric, numeric, numeric, numeric, numeric, numeric, numeric);
create or replace function public.admin_save_expense_settings(
  p_admission_it          numeric,
  p_admission_primary     numeric,
  p_admission_assistant   numeric,
  p_hadiya_primary        numeric,
  p_hadiya_assistant      numeric,
  p_hadiya_it             numeric
)
returns jsonb language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_ai numeric := round(coalesce(p_admission_it, 0), 2);
  v_ap numeric := round(coalesce(p_admission_primary, 0), 2);
  v_aa numeric := round(coalesce(p_admission_assistant, 0), 2);
  v_hp numeric := round(coalesce(p_hadiya_primary, 0), 2);
  v_ha numeric := round(coalesce(p_hadiya_assistant, 0), 2);
  v_hi numeric := round(coalesce(p_hadiya_it, 0), 2);
begin
  if auth.uid() is null then raise exception 'লগইন করা আবশ্যক'; end if;
  if not public.is_admin() then
    raise exception 'শতাংশ সেট করার অধিকার শুধু admin-এর';
  end if;

  if v_ai < 0 or v_ai > 100 or v_ap < 0 or v_ap > 100 or v_aa < 0 or v_aa > 100
     or v_hp < 0 or v_hp > 100 or v_ha < 0 or v_ha > 100 or v_hi < 0 or v_hi > 100 then
    raise exception 'প্রতিটি শতাংশ ০ থেকে ১০০-এর মধ্যে হতে হবে';
  end if;
  if v_ai + v_ap + v_aa > 100 then
    raise exception 'ভর্তি হাদিয়ার শতাংশের যোগফল ১০০-এর বেশি হতে পারবে না (বর্তমান যোগফল %)', v_ai + v_ap + v_aa;
  end if;
  if v_hp + v_ha + v_hi > 100 then
    raise exception 'মাসিক হাদিয়ার শতাংশের যোগফল ১০০-এর বেশি হতে পারবে না (বর্তমান যোগফল %)', v_hp + v_ha + v_hi;
  end if;

  insert into public.expense_settings
    (admission_it_percent, admission_primary_percent, admission_assistant_percent, hadiya_primary_percent, hadiya_assistant_percent, hadiya_it_percent, updated_by)
  values
    (v_ai, v_ap, v_aa, v_hp, v_ha, v_hi, auth.uid())
  on conflict (id) do update
    set admission_it_percent = excluded.admission_it_percent,
        admission_primary_percent = excluded.admission_primary_percent,
        admission_assistant_percent = excluded.admission_assistant_percent,
        hadiya_primary_percent = excluded.hadiya_primary_percent,
        hadiya_assistant_percent = excluded.hadiya_assistant_percent,
        hadiya_it_percent = excluded.hadiya_it_percent,
        updated_by = auth.uid();

  return jsonb_build_object('status', 'success', 'settings', jsonb_build_object(
    'admission_it_percent', v_ai,
    'admission_primary_percent', v_ap,
    'admission_assistant_percent', v_aa,
    'hadiya_primary_percent', v_hp,
    'hadiya_assistant_percent', v_ha,
    'hadiya_it_percent', v_hi
  ));
end $$;

revoke all on function public.admin_save_expense_settings(numeric, numeric, numeric, numeric, numeric, numeric) from public, anon;
grant execute on function public.admin_save_expense_settings(numeric, numeric, numeric, numeric, numeric, numeric) to authenticated;

-- admin — সম্পূর্ণ আয়-বণ্টন ও খরচের হিসাব
drop function if exists public.admin_expense_report();
drop function if exists public.admin_expense_report(uuid);
drop function if exists public.admin_expense_report(uuid, text);

create or replace function public.admin_expense_report(
  p_batch_id uuid default null,
  p_month    text default '',
  p_search   text default ''
)
returns jsonb language plpgsql security definer stable
set search_path = public, pg_catalog
as $$
declare
  v_result jsonb;
begin
  if auth.uid() is null then raise exception 'লগইন করা আবশ্যক'; end if;
  if not public.is_admin() then
    raise exception 'হিসাব দেখার অধিকার শুধু admin-এর';
  end if;

  with cfg as (
    select
      coalesce(e.admission_it_percent, 10) as admission_it_percent,
      coalesce(e.admission_primary_percent, 15) as admission_primary_percent,
      coalesce(e.admission_assistant_percent, 15) as admission_assistant_percent,
      coalesce(e.hadiya_primary_percent, 20) as hadiya_primary_percent,
      coalesce(e.hadiya_assistant_percent, 40) as hadiya_assistant_percent,
      coalesce(e.hadiya_it_percent, 25) as hadiya_it_percent
      from (select 1 as one) o
      left join public.expense_settings e on e.id = 1
  ),
  mkt as (
    -- রেফারেলের মার্কেটিং প্রোফাইলের শতাংশ অনুযায়ী প্রকৃত কমিশন
    -- (member-এর direct + leader-এর team অংশ) — marketing_ledger()-ই ভাগ করে দেয়
    select l.admission_row_id,
           sum(round(l.commission * 100))::bigint as marketing_c
      from public.marketing_ledger() l
     group by l.admission_row_id
  ),
  a_base as (
    select a.id, a.batch_id, a.amount,
           case when public._expense_is_ustaza(b.primary_ustaza_id)
                then b.primary_ustaza_id end as primary_id,
           public._expense_assistants(b.primary_ustaza_id, b.assistant_ustaza_ids) as asst,
           (p_batch_id is null or a.batch_id = p_batch_id) as in_filter
      from public.student_admissions a
      join public.batches b on b.id = a.batch_id
     where a.payment_status = 'received'
  ),
  a_calc as (
    select ab.id, ab.batch_id, ab.in_filter,
           round(ab.amount * 100)::bigint as total_c,
           coalesce(mk.marketing_c, 0)::bigint as marketing_c,
           floor(ab.amount * c.admission_it_percent)::bigint as it_c,
           case when ab.primary_id is not null
                then floor(ab.amount * c.admission_primary_percent)::bigint else 0 end as primary_c,
           case when cardinality(ab.asst) > 0
                then floor(ab.amount * c.admission_assistant_percent)::bigint else 0 end as assistant_c
      from a_base ab
      left join mkt mk on mk.admission_row_id = ab.id
      cross join cfg c
  ),
  a_final as (
    select id, batch_id, in_filter, total_c, marketing_c, it_c, primary_c, assistant_c,
           total_c - marketing_c - it_c - primary_c - assistant_c as other_c
      from a_calc
  ),
  h_base as (
    select h.id, h.batch_id, h.amount, h.month,
           case when b.id is not null and public._expense_is_ustaza(b.primary_ustaza_id)
                then b.primary_ustaza_id end as primary_id,
           public._expense_assistants(b.primary_ustaza_id, b.assistant_ustaza_ids) as asst,
           (p_batch_id is null or h.batch_id = p_batch_id) as batch_ok,
           (btrim(coalesce(p_month, '')) = '' or h.month = btrim(p_month)) as month_ok
      from public.hadiya_submissions h
      left join public.batches b on b.id = h.batch_id
     where h.status = 'verified'
  ),
  h_calc as (
    select hb.id, hb.batch_id,
           round(hb.amount * 100)::bigint as total_c,
           floor(hb.amount * c.hadiya_it_percent)::bigint as it_c,
           case when hb.primary_id is not null
                then floor(hb.amount * c.hadiya_primary_percent)::bigint else 0 end as primary_c,
           case when cardinality(hb.asst) > 0
                then floor(hb.amount * c.hadiya_assistant_percent)::bigint else 0 end as assistant_c,
           (coalesce(hb.batch_ok, false) and hb.month_ok) as in_filter
      from h_base hb
      cross join cfg c
  ),
  h_final as (
    select id, batch_id, in_filter, total_c, it_c, primary_c, assistant_c,
           total_c - it_c - primary_c - assistant_c as other_c
      from h_calc
  ),
  adm_tot as (
    select count(*)::int as cnt,
           coalesce(sum(total_c), 0)::bigint as total_c,
           coalesce(sum(marketing_c), 0)::bigint as marketing_c,
           coalesce(sum(it_c), 0)::bigint as it_c,
           coalesce(sum(primary_c), 0)::bigint as primary_c,
           coalesce(sum(assistant_c), 0)::bigint as assistant_c,
           coalesce(sum(other_c), 0)::bigint as other_c
      from a_final
     where in_filter
  ),
  had_tot as (
    select count(*)::int as cnt,
           coalesce(sum(total_c), 0)::bigint as total_c,
           coalesce(sum(it_c), 0)::bigint as it_c,
           coalesce(sum(primary_c), 0)::bigint as primary_c,
           coalesce(sum(assistant_c), 0)::bigint as assistant_c,
           coalesce(sum(other_c), 0)::bigint as other_c
      from h_final
     where in_filter
  ),
  a_batch as (
    select batch_id,
           sum(total_c) as total_c, sum(marketing_c) as marketing_c, sum(it_c) as it_c,
           sum(primary_c) as primary_c, sum(assistant_c) as assistant_c, sum(other_c) as other_c
      from a_final
     where in_filter
     group by batch_id
  ),
  h_batch as (
    select batch_id,
           sum(total_c) as total_c, sum(it_c) as it_c, sum(primary_c) as primary_c,
           sum(assistant_c) as assistant_c, sum(other_c) as other_c
      from h_final
     where in_filter
     group by batch_id
  ),
  fund as (
    -- অন্যান্য খাতের বরাদ্দ ও মোট খরচ সবসময় সব ব্যাচ/সব মাসের (ফিল্টার-নিরপেক্ষ)
    select (coalesce((select sum(other_c) from a_final), 0)::bigint
            + coalesce((select sum(other_c) from h_final), 0)::bigint) as allocated_c,
           coalesce((select sum(s.amount) from public.expense_other_spends s
                      where s.reversed_at is null), 0) as spent
  ),
  b_keys as (
    select batch_id from a_batch
    union
    select batch_id from h_batch
  ),
  batches_json as (
    select coalesce(jsonb_agg(jsonb_build_object(
             'batch_id', k.batch_id,
             'name', coalesce(b.name, 'ব্যাচ নেই'),
             'principal_name', coalesce((
               select nullif(btrim(m.full_name), '')
                 from public.memberships m
                where m.user_id = b.primary_ustaza_id
                limit 1
             ), ''),
             'assistant_count', cardinality(public._expense_assistants(b.primary_ustaza_id, b.assistant_ustaza_ids)),
             'admission_total', round(coalesce(ab.total_c, 0)::numeric / 100.0, 2),
             'hadiya_total', round(coalesce(hb.total_c, 0)::numeric / 100.0, 2),
             'marketing', round(coalesce(ab.marketing_c, 0)::numeric / 100.0, 2),
             'it', round((coalesce(ab.it_c, 0) + coalesce(hb.it_c, 0))::numeric / 100.0, 2),
             'primary_ustaza', round((coalesce(ab.primary_c, 0) + coalesce(hb.primary_c, 0))::numeric / 100.0, 2),
             'assistant_ustaza', round((coalesce(ab.assistant_c, 0) + coalesce(hb.assistant_c, 0))::numeric / 100.0, 2),
             'other', round((coalesce(ab.other_c, 0) + coalesce(hb.other_c, 0))::numeric / 100.0, 2),
             'admission_marketing', round(coalesce(ab.marketing_c, 0)::numeric / 100.0, 2),
             'admission_it', round(coalesce(ab.it_c, 0)::numeric / 100.0, 2),
             'admission_primary_ustaza', round(coalesce(ab.primary_c, 0)::numeric / 100.0, 2),
             'admission_assistant_ustaza', round(coalesce(ab.assistant_c, 0)::numeric / 100.0, 2),
             'admission_other', round(coalesce(ab.other_c, 0)::numeric / 100.0, 2),
             'hadiya_it', round(coalesce(hb.it_c, 0)::numeric / 100.0, 2),
             'hadiya_primary_ustaza', round(coalesce(hb.primary_c, 0)::numeric / 100.0, 2),
             'hadiya_assistant_ustaza', round(coalesce(hb.assistant_c, 0)::numeric / 100.0, 2),
             'hadiya_other', round(coalesce(hb.other_c, 0)::numeric / 100.0, 2)
           ) order by coalesce(b.name, 'ব্যাচ নেই')), '[]'::jsonb) as j
      from b_keys k
      left join public.batches b on b.id = k.batch_id
      left join a_batch ab on ab.batch_id is not distinct from k.batch_id
      left join h_batch hb on hb.batch_id is not distinct from k.batch_id
  ),
  spends as (
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', s.id, 'amount', s.amount, 'description', s.description,
             'spent_on', s.spent_on, 'created_at', s.created_at,
             'reversed_at', s.reversed_at, 'reversed_by', s.reversed_by
           ) order by s.spent_on desc, s.created_at desc), '[]'::jsonb) as j,
           coalesce(sum(s.amount) filter (where s.reversed_at is null), 0) as filtered_total
      from public.expense_other_spends s
     where (btrim(coalesce(p_search, '')) = ''
            or s.description ilike '%' || btrim(p_search) || '%')
       and (btrim(coalesce(p_month, '')) = ''
            or extract(month from s.spent_on) = (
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
  )
  , a_entries as (
    -- Received ভর্তি হাদিয়ার প্রতিটি এন্ট্রি — খরচের টেবিলে আয় হিসাবে দেখানো হবে
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', x.id,
             'admission_id', x.admission_id,
             'student_name', x.full_name,
             'batch_id', x.batch_id,
             'batch_name', x.batch_name,
             'amount', x.amount,
             'created_at', x.created_at
           ) order by x.created_at desc), '[]'::jsonb) as j
      from (
        select a.id, a.admission_id, a.batch_id, a.amount, a.created_at,
               coalesce(nullif(btrim(a.full_name), ''), 'ভর্তি শিক্ষার্থী') as full_name,
               coalesce(b.name, 'ব্যাচ নেই') as batch_name
          from public.student_admissions a
          left join public.batches b on b.id = a.batch_id
         where a.payment_status = 'received'
           and (p_batch_id is null or a.batch_id = p_batch_id)
           and btrim(coalesce(p_month, '')) = ''
      ) x
  )
  , h_entries as (
    -- মাসিক হাদিয়ার প্রতিটি যাচাইকৃত এন্ট্রি — যে মাসের জন্য টাকা এসেছে (month)
    -- সেই সূত্র ধরে দেখানো হয়; ব্যাচ ও মাস ফিল্টার এখানেও প্রযোজ্য
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', x.id, 'hadiya_id', x.hadiya_id, 'admission_id', x.admission_id,
             'student_name', x.student_name, 'batch_id', x.batch_id,
             'batch_name', x.batch_name, 'month', x.month, 'amount', x.amount,
             'created_at', x.created_at
           ) order by x.created_at desc), '[]'::jsonb) as j,
           count(*)::int as cnt,
           coalesce(sum(x.amount), 0) as total
      from (
        select h.id, h.hadiya_id, h.admission_id, h.month, h.amount, h.created_at,
               h.batch_id,
               coalesce(nullif(btrim(a.full_name), ''),
                        nullif(btrim(r.full_name), ''), '') as student_name,
               coalesce(b.name, nullif(btrim(h.batch_name), ''), 'ব্যাচ নেই') as batch_name
          from public.hadiya_submissions h
          left join public.student_admissions a on a.id = h.admission_row_id
          left join public.student_registrations r on r.id = a.registration_id
          left join public.batches b on b.id = h.batch_id
         where h.status = 'verified'
           and (p_batch_id is null or h.batch_id = p_batch_id)
           and (btrim(coalesce(p_month, '')) = '' or h.month = btrim(p_month))
      ) x
  )
  select jsonb_build_object(
    'settings', jsonb_build_object(
      'admission_it_percent', c.admission_it_percent,
      'admission_primary_percent', c.admission_primary_percent,
      'admission_assistant_percent', c.admission_assistant_percent,
      'hadiya_primary_percent', c.hadiya_primary_percent,
      'hadiya_assistant_percent', c.hadiya_assistant_percent,
      'hadiya_it_percent', c.hadiya_it_percent
    ),
    'admission', jsonb_build_object(
      'count', at.cnt,
      'total', round(at.total_c::numeric / 100.0, 2),
      'breakdown', jsonb_build_object(
        'marketing', round(at.marketing_c::numeric / 100.0, 2),
        'it', round(at.it_c::numeric / 100.0, 2),
        'primary_ustaza', round(at.primary_c::numeric / 100.0, 2),
        'assistant_ustaza', round(at.assistant_c::numeric / 100.0, 2),
        'other', round(at.other_c::numeric / 100.0, 2)
      )
    ),
    'hadiya', jsonb_build_object(
      'count', ht.cnt,
      'total', round(ht.total_c::numeric / 100.0, 2),
      'breakdown', jsonb_build_object(
        'primary_ustaza', round(ht.primary_c::numeric / 100.0, 2),
        'assistant_ustaza', round(ht.assistant_c::numeric / 100.0, 2),
        'it', round(ht.it_c::numeric / 100.0, 2),
        'other', round(ht.other_c::numeric / 100.0, 2)
      )
    ),
    'totals', jsonb_build_object(
      'income', round((at.total_c + ht.total_c)::numeric / 100.0, 2),
      'marketing', round(at.marketing_c::numeric / 100.0, 2),
      'it', round((at.it_c + ht.it_c)::numeric / 100.0, 2),
      'primary_ustaza', round((at.primary_c + ht.primary_c)::numeric / 100.0, 2),
      'assistant_ustaza', round((at.assistant_c + ht.assistant_c)::numeric / 100.0, 2),
      'other', round((at.other_c + ht.other_c)::numeric / 100.0, 2)
    ),
    'other_fund', jsonb_build_object(
      'allocated', round(fd.allocated_c::numeric / 100.0, 2),
      'spent', round(fd.spent, 2),
      'balance', round(fd.allocated_c::numeric / 100.0 - fd.spent, 2),
      'filtered_spent', round(sp.filtered_total, 2)
    ),
    'batches', bj.j,
    'admission_entries', ae.j,
    'hadiya_entries', he.j,
    'spends', sp.j
  )
  into v_result
  from cfg c
  cross join adm_tot at
  cross join had_tot ht
  cross join batches_json bj
  cross join spends sp
  cross join h_entries he
  cross join a_entries ae
  cross join fund fd;

  return v_result;
end $$;

revoke all on function public.admin_expense_report(uuid, text, text) from public, anon;
grant execute on function public.admin_expense_report(uuid, text, text) to authenticated;

-- admin — উস্তাজার মোট আয়ের তালিকা (উস্তাজা পেজের নতুন ট্যাব):
--   প্রতিটি উস্তাজা তাঁর ব্যাচগুলো থেকে যা পাবেন, সব মিলিয়ে —
--     • ভর্তি হাদিয়া (payment_status = 'received') — ustaza_income_rows()-এর
--       নিয়মেই (প্রধান %, সহ-উস্তাজাদের সমান ভাগ)
--     • মাসিক হাদিয়া (status = 'verified') — একই নিয়মে, মাস অনুযায়ী ফিল্টারযোগ্য
--     • মার্কেটিং বোনাস — marketing_ledger() থেকে তাঁর (earner_id) কমিশন;
--       ভর্তি চলমান (admission_open) ব্যাচের ভর্তির কমিশন।
--   p_month : '' = সব মাস (মাসিক হাদিয়া সব মাস + সব ভর্তি হাদিয়া + সব মার্কেটিং
--       বোনাস); নাহলে শুধু ওই মাসের মাসিক হাদিয়া + (ভর্তি চালু ব্যাচ থাকলে)
--       ওই ব্যাচের ভর্তি হাদিয়া ও মার্কেটিং বোনাস — ভর্তি চালু না থাকলে
--       ভর্তিবিষয়ক কোনো ডাটা (ভর্তি হাদিয়া/মার্কেটিং) দেখানো হয় না।
--   p_search: উস্তাজার নাম দিয়ে সার্চ।
--   ফেরত দেয় { rows, total_amount, total_admission, total_hadiya, total_marketing,
--   total_marketing_active, active_batch_name, active_batch_open }।
create or replace function public.admin_ustaza_income_list(
  p_month  text default '',
  p_search text default ''
)
returns jsonb language plpgsql security definer stable
set search_path = public, pg_catalog
as $$
declare
  v_month       text := btrim(coalesce(p_month, ''));
  v_search      text := lower(btrim(coalesce(p_search, '')));
  v_open_batch  uuid;
  v_open_name   text;
  v_month_no    int;
  v_rows        jsonb := '[]'::jsonb;
  v_total       numeric := 0;
  v_admission   numeric := 0;
  v_hadiya      numeric := 0;
  v_marketing   numeric := 0;
  v_mkt_active  numeric := 0;
begin
  if auth.uid() is null then raise exception 'লগইন করা আবশ্যক'; end if;
  if not public.is_admin() then
    raise exception 'উস্তাজার আয় দেখার অধিকার শুধু admin-এর';
  end if;

  v_month_no := case v_month
    when 'জানুয়ারি' then 1 when 'ফেব্রুয়ারি' then 2 when 'মার্চ' then 3
    when 'এপ্রিল' then 4 when 'মে' then 5 when 'জুন' then 6
    when 'জুলাই' then 7 when 'আগস্ট' then 8 when 'সেপ্টেম্বর' then 9
    when 'অক্টোবর' then 10 when 'নভেম্বর' then 11 when 'ডিসেম্বর' then 12
    else null end;

  select b.id, b.name into v_open_batch, v_open_name
    from public.batches b
   where b.admission_open
   order by b.created_at desc, b.id desc
   limit 1;

  with ustazas as (
    select m.user_id,
           coalesce(nullif(btrim(m.full_name), ''), 'উস্তাজা') as name,
           coalesce(nullif(btrim(p.payout_operator), ''), '') as payout_operator,
           coalesce(nullif(btrim(p.payout_number), ''), '') as payout_number,
           exists (
             select 1 from public.batches b
              where b.primary_ustaza_id = m.user_id
                 or m.user_id = any(coalesce(b.assistant_ustaza_ids, array[]::uuid[]))
           ) as has_batch
      from public.memberships m
      left join lateral (
        select x.payout_operator, x.payout_number
          from public.ustaza_profiles x
         where x.user_id = m.user_id
         limit 1
      ) p on true
     where m.role = 'ustaza'
        or (
          m.role = 'admin'
          and exists (
            select 1 from public.batches b
             where b.primary_ustaza_id = m.user_id
                or m.user_id = any(coalesce(b.assistant_ustaza_ids, array[]::uuid[]))
          )
        )
  ),
  had as (
    select u.user_id,
           coalesce(sum(case when v_month_no is null or r.batch_id = v_open_batch
                             then coalesce(r.admission_earning, 0) else 0 end), 0)::numeric as admission_earning,
           coalesce(sum(case when v_month_no is null
                             then coalesce(r.hadiya_earning, 0) else 0 end), 0)::numeric as hadiya_earning
      from ustazas u
      left join lateral public.ustaza_income_rows(u.user_id) r on true
     group by u.user_id
  ),
  had_month as (
    select u.user_id,
           coalesce(sum(coalesce(mr.earning, 0)), 0)::numeric as hadiya_month_earning
      from ustazas u
      left join lateral public.ustaza_hadiya_month_rows(u.user_id) mr
        on (v_month_no is null or mr.month = v_month)
     group by u.user_id
  ),
  mkt as (
    select u.user_id,
           coalesce(sum(case when v_month_no is null or l.batch_id = v_open_batch
                             then coalesce(l.commission, 0) else 0 end), 0)::numeric as marketing_earning,
           coalesce(sum(case when v_open_batch is not null and l.batch_id = v_open_batch
                             then coalesce(l.commission, 0) else 0 end), 0)::numeric as marketing_active_earning
      from ustazas u
      left join lateral public.marketing_ledger() l on l.earner_id = u.user_id
     group by u.user_id
  ),
  combined as (
    select u.user_id,
           u.name,
           u.payout_operator,
           u.payout_number,
           h.admission_earning,
           case when v_month_no is null then h.hadiya_earning else hm.hadiya_month_earning end as hadiya_earning,
           mk.marketing_earning,
           mk.marketing_active_earning
      from ustazas u
      join had h on h.user_id = u.user_id
      join had_month hm on hm.user_id = u.user_id
      join mkt mk on mk.user_id = u.user_id
     where (u.has_batch or h.admission_earning > 0 or h.hadiya_earning > 0
            or mk.marketing_earning > 0)
       and (v_search = ''
            or u.name ilike '%' || v_search || '%')
  )
  select
    coalesce(jsonb_agg(jsonb_build_object(
      'user_id', c.user_id,
      'name', c.name,
      'payout_operator', c.payout_operator,
      'payout_number', c.payout_number,
      'admission_earning', round(c.admission_earning, 2),
      'hadiya_earning', round(c.hadiya_earning, 2),
      'marketing_earning', round(c.marketing_earning, 2),
      'marketing_active_earning', round(c.marketing_active_earning, 2),
      'total', round(c.admission_earning + c.hadiya_earning + c.marketing_earning, 2)
    ) order by c.name), '[]'::jsonb),
    round(coalesce(sum(c.admission_earning + c.hadiya_earning + c.marketing_earning), 0), 2),
    round(coalesce(sum(c.admission_earning), 0), 2),
    round(coalesce(sum(c.hadiya_earning), 0), 2),
    round(coalesce(sum(c.marketing_earning), 0), 2),
    round(coalesce(sum(c.marketing_active_earning), 0), 2)
  into v_rows, v_total, v_admission, v_hadiya, v_marketing, v_mkt_active
  from combined c;

  return jsonb_build_object(
    'month', v_month,
    'active_batch_id', v_open_batch,
    'active_batch_name', coalesce(v_open_name, ''),
    'active_batch_open', (v_open_batch is not null),
    'rows', coalesce(v_rows, '[]'::jsonb),
    'total_amount', coalesce(v_total, 0),
    'total_admission', coalesce(v_admission, 0),
    'total_hadiya', coalesce(v_hadiya, 0),
    'total_marketing', coalesce(v_marketing, 0),
    'total_marketing_active', coalesce(v_mkt_active, 0)
  );
end $$;

revoke all on function public.admin_ustaza_income_list(text, text) from public, anon;
grant execute on function public.admin_ustaza_income_list(text, text) to authenticated;

-- admin — অন্যান্য খাতের খরচ যোগ করা (অবশিষ্টের বেশি নয়)
create or replace function public.admin_add_expense_other_spend(
  p_amount     numeric,
  p_description text,
  p_spent_on   date default null
)
returns jsonb language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid     uuid := auth.uid();
  v_amount  numeric := round(coalesce(p_amount, 0), 2);
  v_desc    text := btrim(coalesce(p_description, ''));
  v_date    date := coalesce(p_spent_on, (now() at time zone 'Asia/Dhaka')::date);
  v_balance numeric := 0;
  v_id      uuid;
begin
  if v_uid is null then raise exception 'লগইন করা আবশ্যক'; end if;
  if not public.is_admin() then
    raise exception 'খরচ যোগ করার অধিকার শুধু admin-এর';
  end if;
  if v_amount <= 0 then raise exception 'সঠিক খরচের পরিমাণ লিখুন'; end if;
  if v_amount > 1000000 then raise exception 'খরচের পরিমাণ অতিরিক্ত বড়'; end if;
  if v_desc = '' then raise exception 'খরচের বিবরণ লিখুন'; end if;
  if char_length(v_desc) > 300 then raise exception 'খরচের বিবরণ অতিরিক্ত বড়'; end if;
  if v_date is null then raise exception 'খরচের তারিখ দিন'; end if;
  if v_date > (now() at time zone 'Asia/Dhaka')::date then raise exception 'খরচের তারিখ ভবিষ্যতের হতে পারবে না'; end if;

  v_balance := coalesce((public.admin_expense_report() #>> '{other_fund,balance}')::numeric, 0);
  if v_amount > v_balance then
    raise exception 'অন্যান্য খাতে এত টাকা নেই (বর্তমান অবশিষ্ট % টাকা)', round(greatest(v_balance, 0), 2);
  end if;

  insert into public.expense_other_spends (amount, description, spent_on, created_by)
  values (v_amount, v_desc, v_date, v_uid)
  returning id into v_id;

  return jsonb_build_object('status', 'success', 'id', v_id);
end $$;

revoke all on function public.admin_add_expense_other_spend(numeric, text, date) from public, anon;
grant execute on function public.admin_add_expense_other_spend(numeric, text, date) to authenticated;

-- admin — অন্যান্য খাতের খরচের এন্ট্রি মুছে ফেলা
create or replace function public.admin_delete_expense_other_spend(p_id uuid)
returns jsonb language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_row public.expense_other_spends%rowtype;
begin
  if auth.uid() is null then raise exception 'লগইন করা আবশ্যক'; end if;
  select * into v_row from public.expense_other_spends where id = p_id for update;
  if v_row.id is null then raise exception 'খরচের এন্ট্রি পাওয়া যায়নি'; end if;
  if not public.is_admin() then
    raise exception 'খরচের এন্ট্রি মুছে ফেলার অধিকার শুধু admin-এর';
  end if;
  if v_row.reversed_at is not null then
    raise exception 'রিভার্স করা খরচের হিসাব মুছে ফেলা যাবে না';
  end if;
  if exists (
    select 1 from public.ustaza_withdrawal_requests q where q.expense_spend_id = v_row.id
    union all
    select 1 from public.marketing_withdrawal_requests q where q.expense_spend_id = v_row.id
  ) then
    raise exception 'উত্তোলনের অনুরোধের সাথে যুক্ত খরচের এন্ট্রি এখান থেকে মুছবেন না';
  end if;

  delete from public.expense_other_spends where id = v_row.id;
  return jsonb_build_object('status', 'success');
end $$;

revoke all on function public.admin_delete_expense_other_spend(uuid) from public, anon;
grant execute on function public.admin_delete_expense_other_spend(uuid) to authenticated;

-- admin — অন্যান্য খাতের খরচের এন্ট্রি সম্পাদনা করা
create or replace function public.admin_update_expense_other_spend(
  p_id          uuid,
  p_amount      numeric,
  p_description text,
  p_spent_on    date
)
returns jsonb language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_row    public.expense_other_spends%rowtype;
  v_amount numeric := round(coalesce(p_amount, 0), 2);
  v_desc   text := btrim(coalesce(p_description, ''));
  v_date   date := coalesce(p_spent_on, (now() at time zone 'Asia/Dhaka')::date);
  v_balance numeric := 0;
begin
  if auth.uid() is null then raise exception 'লগইন করা আবশ্যক'; end if;
  if not public.is_admin() then
    raise exception 'খরচ সম্পাদনার অধিকার শুধু admin-এর';
  end if;
  select * into v_row from public.expense_other_spends where id = p_id for update;
  if v_row.id is null then raise exception 'খরচের এন্ট্রি পাওয়া যায়নি'; end if;
  if v_row.reversed_at is not null then
    raise exception 'রিভার্স করা খরচের হিসাব সম্পাদনা করা যাবে না';
  end if;
  if exists (
    select 1 from public.ustaza_withdrawal_requests q where q.expense_spend_id = v_row.id
    union all
    select 1 from public.marketing_withdrawal_requests q where q.expense_spend_id = v_row.id
  ) then
    raise exception 'উত্তোলনের অনুরোধের সাথে যুক্ত খরচের এন্ট্রি এখান থেকে সম্পাদনা করবেন না';
  end if;
  if v_amount <= 0 then raise exception 'সঠিক খরচের পরিমাণ লিখুন'; end if;
  if v_amount > 1000000 then raise exception 'খরচের পরিমাণ অতিরিক্ত বড়'; end if;
  if v_desc = '' then raise exception 'খরচের বিবরণ লিখুন'; end if;
  if char_length(v_desc) > 300 then raise exception 'খরচের বিবরণ অতিরিক্ত বড়'; end if;
  if v_date > (now() at time zone 'Asia/Dhaka')::date then
    raise exception 'খরচের তারিখ ভবিষ্যতের হতে পারবে না';
  end if;

  v_balance := coalesce((public.admin_expense_report() #>> '{other_fund,balance}')::numeric, 0) + v_row.amount;
  if v_amount > v_balance then
    raise exception 'অন্যান্য খাতে এত টাকা নেই (বর্তমান অবশিষ্ট % টাকা)', round(greatest(v_balance, 0), 2);
  end if;

  update public.expense_other_spends
     set amount = v_amount,
         description = v_desc,
         spent_on = v_date
   where id = v_row.id;

  return jsonb_build_object('status', 'success', 'id', v_row.id);
end $$;

revoke all on function public.admin_update_expense_other_spend(uuid, numeric, text, date) from public, anon;
grant execute on function public.admin_update_expense_other_spend(uuid, numeric, text, date) to authenticated;
