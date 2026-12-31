-- ============================================================================
-- ইক্বরা ইসলামিক মাদরাসা — রেজিস্ট্রেশন নিরাপত্তা (CAPTCHA সার্ভার-যাচাই)
-- চালানোর ক্রম:
--   sql/supabase-schema.sql → এই ফাইল → বাকি সব ফিচার মাইগ্রেশন
--   (student-registrations, admissions, hadiya, ustaza-registration,
--    staff-registration, marketing)। ফাইলটি পুনরায় চালানো নিরাপদ।
--
-- কেন: আগে Cloudflare Turnstile শুধু ব্রাউজারে যাচাই হতো (আর HTML-এ
-- টেস্ট sitekey ছিল, যা সবসময় পাস করে)। তাই স্ক্রিপ্ট দিয়ে CAPTCHA
-- এড়িয়ে পাবলিক RPC ডাকা যেত। এখন প্রতিটি পাবলিক রেজিস্ট্রেশন RPC
-- টোকেনটি Cloudflare-এর কাছে সার্ভার থেকে যাচাই করে।
--
-- একবারের সেটআপ (অবশ্যই করবেন):
--   ১. Cloudflare Dashboard → Turnstile → Add widget → আপনার ডোমেইন দিন।
--      একটি Site Key ও Secret Key পাবেন।
--   ২. HTML-এর data-sitekey="1x00000000000000000000AA" গুলো আপনার আসল
--      Site Key দিয়ে বদলান (index.html, ustaza-register/index.html,
--      staff-register/index.html, marketing-register/index.html)।
--   ৩. নিচের কমান্ডে Secret Key বসিয়ে Supabase SQL Editor-এ চালান:
--        insert into private.registration_security (id, turnstile_secret)
--        values (1, 'আপনার-SECRET-KEY')
--        on conflict (id) do update set turnstile_secret = excluded.turnstile_secret,
--                                      updated_at = now();
--   ৪. function update করার আগে secret-এর মান না দেখিয়ে status যাচাই করুন:
--        select exists (
--          select 1 from private.registration_security
--          where id = 1 and btrim(coalesce(turnstile_secret, '')) <> ''
--        ) as turnstile_secret_configured;
--      ফল true না হলে function update করবেন না; secret সেট করুন, তারপর আবার
--      যাচাই করুন। Secret অনুপস্থিত থাকলে public submission বন্ধ থাকবে।
--
-- Non-production test setup (শুধু আলাদা test project-এ):
--   Site Key:   1x00000000000000000000AA
--   Secret Key: 1x0000000000000000000000000000000AA
--   এই dummy key pair শুধু Cloudflare validation test-এর জন্য; production-এ
--   ব্যবহার করবেন না। Test project-এর HTML-এ test Site Key এবং ওই project-এর
--   private.registration_security row-এ test Secret Key রাখুন।
--   Secret সেট করলে সঙ্গে সঙ্গে সব পাবলিক রেজিস্ট্রেশনে বাধ্যতামূলক হয়।
--   এছাড়া admissions / hadiya / student-registrations ফাইলে থাকা
--   RPC-ভিত্তিক রেট-লিমিটও সক্রিয় থাকে।
-- ============================================================================

do $$
begin
  create schema if not exists private;
  revoke all on schema private from public, anon, authenticated;
exception when others then
  raise notice 'private schema সেটআপে সমস্যা: %', sqlerrm;
end $$;

create table if not exists private.registration_security (
  id              int primary key default 1 check (id = 1),
  turnstile_secret text not null default '',
  enforce         boolean not null default true,
  updated_at      timestamptz not null default now()
);

revoke all on private.registration_security from public, anon, authenticated;
insert into private.registration_security (id) values (1) on conflict (id) do nothing;

-- pg_net: Supabase-এ HTTP কলের জন্য আগে থেকেই থাকে; না থাকলে চালু করার চেষ্টা
do $$
begin
  begin
    execute 'create extension if not exists pg_net';
  exception when others then
    raise notice 'pg_net চালু করা যায়নি — Turnstile সার্ভার-যাচাই তখনই কাজ করবে যখন এটি পাওয়া যাবে (%)', sqlerrm;
  end;
end $$;

-- CAPTCHA এখন বাধ্যতামূলক কি না (UI/ডকুমেন্টেশনের জন্য)
create or replace function public.turnstile_required()
returns boolean language sql security definer stable
set search_path = public, pg_catalog
as $$
  select coalesce((
    select s.enforce and btrim(coalesce(s.turnstile_secret, '')) <> ''
      from private.registration_security s
     where s.id = 1
  ), false);
$$;

revoke all on function public.turnstile_required() from public, anon, authenticated;
grant execute on function public.turnstile_required() to anon, authenticated;

-- পাবলিক রেজিস্ট্রেশন RPC-গুলো এটি কল করে (security definer ভেতরে)।
-- Secret অনুপস্থিত থাকলে public submission বন্ধ হয়। Secret থাকলে
-- enforce=false CAPTCHA যাচাই এড়ায়; enforce=true হলে Cloudflare যাচাই চলে।
create or replace function public._turnstile_verify(p_token text)
returns void language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_secret   text;
  v_enforce  boolean;
  v_token    text := btrim(coalesce(p_token, ''));
  v_req_id    bigint;
  v_status    int;
  v_body_text text;
  v_body      jsonb;
  v_deadline  timestamptz;
begin
  select btrim(coalesce(s.turnstile_secret, '')), s.enforce
    into v_secret, v_enforce
    from private.registration_security s
   where s.id = 1;

  if coalesce(v_secret, '') = '' then
    raise exception 'নিরাপত্তা যাচাই সেবা সেট আপ না থাকায় public submission সাময়িক বন্ধ আছে — admin-এর সাথে যোগাযোগ করুন।';
  end if;

  if not coalesce(v_enforce, false) then
    return;
  end if;

  if v_token = '' then
    raise exception 'নিরাপত্তা যাচাই (CAPTCHA) সম্পন্ন হয়নি — পেজ রিলোড করে আবার চেষ্টা করুন।';
  end if;
  if char_length(v_token) > 2048 then
    raise exception 'CAPTCHA টোকেন সঠিক নয়।';
  end if;

  if to_regclass('net._http_response') is null then
    raise exception 'CAPTCHA যাচাই সেবা চালু নেই — admin-এর সাথে যোগাযোগ করুন।';
  end if;

  select net.http_post(
    url     := 'https://challenges.cloudflare.com/turnstile/v0/siteverify',
    body    := jsonb_build_object('secret', v_secret, 'response', v_token),
    headers := '{"Content-Type":"application/json"}'::jsonb,
    timeout_milliseconds := 4000
  ) into v_req_id;

  v_deadline := clock_timestamp() + interval '5 seconds';
  loop
    select r.status_code, r.content
      into v_status, v_body_text
      from net._http_response r
     where r.id = v_req_id;
    exit when v_body_text is not null or clock_timestamp() > v_deadline;
    perform pg_sleep(0.15);
  end loop;

  if v_body_text is null then
    raise exception 'CAPTCHA যাচাই করা যায়নি — একটু পরে আবার চেষ্টা করুন।';
  end if;
  begin
    v_body := v_body_text::jsonb;
  exception when others then
    v_body := null;
  end;
  if v_body is null then
    raise exception 'CAPTCHA যাচাই সেবার উত্তর বোঝা যায়নি — একটু পরে আবার চেষ্টা করুন।';
  end if;
  if coalesce((v_body ->> 'success')::boolean, false) is not true then
    raise exception 'CAPTCHA যাচাই ব্যর্থ হয়েছে — পেজ রিলোড করে আবার চেষ্টা করুন।';
  end if;
end $$;

revoke all on function public._turnstile_verify(text) from public, anon, authenticated;

-- ============================================================================
-- ভাগ ২: পাবলিক সাবমিশন রেট-লিমিট
--   একই কী (ফোন/অ্যাডমিশন আইডি/রেজিস্ট্রেশন আইডি) দিয়ে অল্প সময়ে
--   বারবার সাবমিট আটকায়। পাশাপাশি দুই অনুরোধেও কাজ করে (row lock)।
-- ============================================================================

create table if not exists private.registration_throttle (
  key        text primary key,
  hits       int not null default 0,
  window_at  timestamptz not null default now()
);

revoke all on private.registration_throttle from public, anon, authenticated;

-- সীমা ছাড়ালে true ফেরত দেয় (তখন caller exception তুলবে)
create or replace function public._throttle_limit(p_key text, p_limit int, p_window interval)
returns boolean language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_key text := left(btrim(coalesce(p_key, '')), 200);
  v_row private.registration_throttle%rowtype;
begin
  if v_key = '' then return false; end if;

  insert into private.registration_throttle (key) values (v_key)
  on conflict (key) do nothing;

  select * into v_row from private.registration_throttle where key = v_key for update;

  if v_row.window_at < clock_timestamp() - p_window then
    update private.registration_throttle
       set hits = 1, window_at = clock_timestamp()
     where key = v_key;
    return false;
  end if;

  update private.registration_throttle
     set hits = v_row.hits + 1
   where key = v_key;

  -- মাঝেমধ্যে পুরনো কী পরিষ্কার (১% সম্ভাবনা)
  if random() < 0.01 then
    delete from private.registration_throttle
     where window_at < clock_timestamp() - interval '2 days';
  end if;

  return (v_row.hits + 1) > greatest(coalesce(p_limit, 1), 1);
end $$;

revoke all on function public._throttle_limit(text, int, interval)
  from public, anon, authenticated;

-- পুরনো কী মাঝেমধ্যে পরিষ্কার (প্রতিটি RPC-তে ১% সম্ভাবনায়)
create or replace function public._throttle_cleanup()
returns void language sql security definer
set search_path = public, pg_catalog
as $$
  delete from private.registration_throttle
   where window_at < clock_timestamp() - interval '2 days';
$$;

revoke all on function public._throttle_cleanup() from public, anon, authenticated;
