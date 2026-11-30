-- ============================================================================
-- Personal user notes
-- Run this script in the Supabase SQL Editor. Safe to run more than once.
-- ============================================================================

begin;

create table if not exists public.user_notes (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  madrasa_id uuid references public.madrasas(id) on delete cascade,
  title      text not null check (char_length(btrim(title)) between 1 and 120),
  details    text not null check (char_length(btrim(details)) between 1 and 20000),
  visibility text not null default 'only_me'
    check (visibility in ('only_me', 'everyone')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.user_notes add column if not exists madrasa_id uuid references public.madrasas(id) on delete cascade;
alter table public.user_notes add column if not exists visibility text;
update public.user_notes n
set madrasa_id = (
  select m.madrasa_id
  from public.memberships m
  where m.user_id = n.user_id
  order by m.joined_at
  limit 1
)
where n.madrasa_id is null;
update public.user_notes
set visibility = 'only_me'
where visibility is null;
alter table public.user_notes alter column visibility set default 'only_me';
alter table public.user_notes alter column visibility set not null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'user_notes_visibility_check'
      and conrelid = 'public.user_notes'::regclass
  ) then
    alter table public.user_notes
      add constraint user_notes_visibility_check
      check (visibility in ('only_me', 'everyone'));
  end if;
end $$;

create index if not exists user_notes_user_updated_idx
  on public.user_notes (user_id, updated_at desc);
create index if not exists user_notes_madrasa_visibility_idx
  on public.user_notes (madrasa_id, visibility, updated_at desc);

alter table public.user_notes enable row level security;

drop policy if exists "user notes read own" on public.user_notes;
create policy "user notes read own" on public.user_notes
  for select to authenticated
  using (
    user_id = auth.uid()
    or exists (
      select 1 from public.memberships admin_m
      where admin_m.user_id = auth.uid()
        and admin_m.madrasa_id = user_notes.madrasa_id
        and admin_m.role = 'admin'
    )
    or (
      visibility = 'everyone'
      and exists (
        select 1 from public.memberships member_m
        where member_m.user_id = auth.uid()
          and member_m.madrasa_id = user_notes.madrasa_id
      )
    )
  );

drop policy if exists "user notes insert own" on public.user_notes;
create policy "user notes insert own" on public.user_notes
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.memberships member_m
      where member_m.user_id = auth.uid()
        and member_m.madrasa_id = user_notes.madrasa_id
    )
  );

drop policy if exists "user notes update own" on public.user_notes;
create policy "user notes update own" on public.user_notes
  for update to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.memberships member_m
      where member_m.user_id = auth.uid()
        and member_m.madrasa_id = user_notes.madrasa_id
    )
  );

drop policy if exists "user notes delete own" on public.user_notes;
create policy "user notes delete own" on public.user_notes
  for delete to authenticated
  using (user_id = auth.uid());

grant usage on schema public to authenticated;
grant select, insert, update, delete on public.user_notes to authenticated;

commit;
