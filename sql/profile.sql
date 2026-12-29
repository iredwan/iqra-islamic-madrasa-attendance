-- ইক্বরা ইসলামিক মাদরাসা — Profile (নিজের প্রোফাইল ব্যবস্থাপনা)
-- চালানোর ক্রম: base sql/supabase-schema.sql → sql/marketing.sql →
--               sql/ustaza-registration.sql → এই ফাইল (profile.sql)।
-- পুনরায় চালানো নিরাপদ (idempotent)।
--
-- • get_my_profile(): লগইন করা সদস্যের নিজের membership + ustaza_profiles তথ্য
--   (ফোন, WhatsApp, Facebook, শিক্ষাগত যোগ্যতা, পেআউট, জেলা/উপজেলা) ফেরত দেয়।
-- • update_my_profile(): আগের সংস্করণের শুধু-নাম RPC — পুরনো ক্লায়েন্টের জন্য
--   অপরিবর্তিত রাখা হয়েছে।
-- • save_my_profile(): লগইন করা সদস্য নিজের সব প্রোফাইল ক্ষেত্র (ইমেইল ছাড়া)
--   একসাথে সম্পাদন করতে পারে — memberships.full_name ও নিজের ustaza_profiles
--   সারি (না থাকলে তৈরি) আপডেট হয়। অন্য কারো তথ্য বদলানো সম্ভব নয়।
--   ইমেইল/পাসওয়ার্ড Supabase Auth-এ থাকে; ইমেইল এখানে সম্পাদনযোগ্য নয়।
-- • মোবাইল ও WhatsApp — যেকোনো দেশের নাম্বার গ্রহণযোগ্য (_normalize_phone);
--   বিকাশ/নগদ/রকেট পেআউট নাম্বার আগের মতোই বাংলাদেশী (_normalize_bd_mobile)।

create or replace function public.update_my_profile(p_full_name text)
returns jsonb language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid  uuid := auth.uid();
  v_name text := btrim(regexp_replace(coalesce(p_full_name, ''), '\s+', ' ', 'g'));
  v_rows integer;
begin
  if v_uid is null then
    raise exception 'লগইন করা আবশ্যক';
  end if;
  if char_length(v_name) < 2 or char_length(v_name) > 60 then
    raise exception 'নাম ২ থেকে ৬০ অক্ষরের হতে হবে।';
  end if;

  update public.memberships
     set full_name = v_name
   where user_id = v_uid;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    raise exception 'এই মাদ্রাসায় আপনার সদস্যপদ পাওয়া যায়নি';
  end if;

  return jsonb_build_object('status', 'success', 'full_name', v_name);
end $$;

revoke all on function public.update_my_profile(text) from public, anon;
grant execute on function public.update_my_profile(text) to authenticated;


create or replace function public.get_my_profile()
returns jsonb language plpgsql security definer stable
set search_path = public, pg_catalog
as $$
declare
  v_uid        uuid := auth.uid();
  v_email      text := lower(btrim(coalesce(auth.jwt() ->> 'email', '')));
  v_membership jsonb;
  v_profile    jsonb;
  v_mkt        jsonb;
  v_merged     jsonb;
begin
  if v_uid is null then
    raise exception 'লগইন করা আবশ্যক';
  end if;

  select jsonb_build_object(
           'full_name', m.full_name,
           'role', m.role,
           'joined_at', m.joined_at)
    into v_membership
    from public.memberships m
   where m.user_id = v_uid;

  if v_membership is null then
    raise exception 'এই মাদ্রাসায় আপনার সদস্যপদ পাওয়া যায়নি';
  end if;

  select to_jsonb(p) - 'created_at' - 'updated_at'
    into v_profile
    from public.ustaza_profiles p
   where p.user_id = v_uid
   limit 1;

  /* marketing মেম্বার হলে তাঁর রেজিস্ট্রেশন রো (marketing_members) —
     রেজিস্ট্রেশনের সব তথ্য (ফোন, WhatsApp, ফেসবুক, পেআউট, জেলা-উপজেলা,
     সোশ্যাল প্রোফাইল) উস্তাজা প্রোফাইলে না থাকলে এখান থেকে দেখানো হয় */
  select to_jsonb(mm) into v_mkt
    from public.marketing_members mm
   where (mm.user_id = v_uid or (mm.user_id is null and v_email <> '' and lower(mm.email) = v_email))
   order by mm.created_at desc
   limit 1;

  v_merged := coalesce(v_profile, '{}'::jsonb);
  if v_mkt is not null then
    v_merged := v_merged || jsonb_build_object(
      'full_name', coalesce(nullif(v_merged->>'full_name', ''), v_mkt->>'full_name'),
      'email', coalesce(nullif(v_merged->>'email', ''), v_mkt->>'email'),
      'phone', coalesce(nullif(v_merged->>'phone', ''), v_mkt->>'phone'),
      'whatsapp', coalesce(nullif(v_merged->>'whatsapp', ''), v_mkt->>'whatsapp'),
      'facebook_link', coalesce(nullif(v_merged->>'facebook_link', ''), v_mkt->>'facebook_link'),
      'payout_operator', coalesce(nullif(v_merged->>'payout_operator', ''), v_mkt->>'payout_operator'),
      'payout_number', coalesce(nullif(v_merged->>'payout_number', ''), v_mkt->>'payout_number'),
      'upazila', coalesce(nullif(v_merged->>'upazila', ''), v_mkt->>'upazila'),
      'district', coalesce(nullif(v_merged->>'district', ''), v_mkt->>'district'),
      'social_profile', coalesce(nullif(v_merged->>'social_profile', ''), v_mkt->>'social_profile')
    );
  end if;

  return jsonb_build_object(
    'status', 'success',
    'membership', v_membership,
    'profile', coalesce(v_merged, '{}'::jsonb),
    'marketing_member', coalesce(v_mkt, '{}'::jsonb)
  );
end $$;

revoke all on function public.get_my_profile() from public, anon;
grant execute on function public.get_my_profile() to authenticated;


create or replace function public.save_my_profile(
  p_full_name       text,
  p_education       text default '',
  p_phone           text default '',
  p_whatsapp        text default '',
  p_facebook_link   text default '',
  p_payout_operator text default '',
  p_payout_number   text default '',
  p_payout_details  text default '',
  p_upazila         text default '',
  p_district        text default ''
)
returns jsonb language plpgsql security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid      uuid := auth.uid();
  v_name     text := btrim(regexp_replace(coalesce(p_full_name, ''), '\s+', ' ', 'g'));
  v_edu      text := nullif(btrim(coalesce(p_education, '')), '');
  v_phone    text;
  v_wa       text;
  v_fb       text := nullif(btrim(coalesce(p_facebook_link, '')), '');
  v_op       text := nullif(lower(btrim(coalesce(p_payout_operator, ''))), '');
  v_pay      text;
  v_details  text := nullif(btrim(coalesce(p_payout_details, '')), '');
  v_upazila  text := nullif(btrim(coalesce(p_upazila, '')), '');
  v_district text := nullif(btrim(coalesce(p_district, '')), '');
  v_pay_raw  text;
  v_rows     integer;
  v_row      public.ustaza_profiles%rowtype;
  v_profile  jsonb;
  v_email    text := lower(btrim(coalesce(auth.jwt() ->> 'email', '')));
  v_social   text;
begin
  if v_uid is null then
    raise exception 'লগইন করা আবশ্যক';
  end if;

  if not exists (
    select 1 from public.memberships
     where user_id = v_uid
  ) then
    raise exception 'এই মাদ্রাসায় আপনার সদস্যপদ পাওয়া যায়নি';
  end if;

  if char_length(v_name) < 2 or char_length(v_name) > 120 then
    raise exception 'পূর্ণ নাম ২–১২০ অক্ষরের হতে হবে।';
  end if;
  if v_edu is not null and char_length(v_edu) > 200 then
    raise exception 'শিক্ষাগত যোগ্যতা সর্বোচ্চ ২০০ অক্ষরের হতে পারে।';
  end if;

  /* মোবাইল ও WhatsApp — যেকোনো দেশের নাম্বার (_normalize_phone:
     বাংলাদেশী 01XXXXXXXXX, অন্য দেশ E.164; sql/ustaza-registration.sql-এ সংজ্ঞায়িত) */
  if btrim(coalesce(p_phone, '')) <> '' then
    v_phone := public._normalize_phone(p_phone);
    if v_phone is null then
      raise exception 'সঠিক মোবাইল নাম্বার দিন (যেমন: 01712345678 বা +971501234567)।';
    end if;
  end if;
  if btrim(coalesce(p_whatsapp, '')) <> '' then
    v_wa := public._normalize_phone(p_whatsapp);
    if v_wa is null then
      raise exception 'সঠিক WhatsApp নাম্বার দিন (যেমন: 01712345678 বা +971501234567)।';
    end if;
  end if;

  if v_fb is not null then
    if char_length(v_fb) > 300
       or v_fb !~* '^(https?://)?(www\.|web\.|m\.|fb\.)?facebook\.com/(profile\.php\?id=[0-9]+|[A-Za-z0-9._-]+)(/.*|\?.*)?$' then
      raise exception 'সঠিক Facebook প্রোফাইল লিংক দিন (facebook.com/...)।';
    end if;
  end if;

  if v_op is null then
    v_pay := null;
    v_details := null;
  elsif v_op = 'bank' then
    v_pay_raw := translate(coalesce(p_payout_number, ''), '০১২৩৪৫৬৭৮৯', '0123456789');
    v_pay := nullif(btrim(regexp_replace(v_pay_raw, '[^0-9A-Za-z-]', '', 'g')), '');
    if v_pay is null or char_length(v_pay) < 4 or char_length(v_pay) > 40 then
      raise exception 'সঠিক ব্যাংক হিসাব নাম্বার দিন (৪–৪০ অক্ষর/সংখ্যা)।';
    end if;
    if v_details is null then
      raise exception 'ব্যাংকের নাম ও শাখা লিখুন।';
    end if;
  elsif v_op in ('bkash', 'nagad', 'rocket', 'upay') then
    v_pay := public._normalize_bd_mobile(p_payout_number);
    if v_pay is null then
      raise exception 'সঠিক বিকাশ/নগদ/রকেট/উপায় নাম্বার দিন (যেমন: 01712345678)।';
    end if;
  else
    raise exception 'টাকা গ্রহণের মাধ্যম নির্বাচন করুন (বিকাশ/নগদ/রকেট/উপায়/ব্যাংক)।';
  end if;

  if v_details is not null and char_length(v_details) > 200 then
    raise exception 'অতিরিক্ত তথ্য সর্বোচ্চ ২০০ অক্ষরের হতে পারে।';
  end if;
  if v_upazila is not null and char_length(v_upazila) > 100 then
    raise exception 'উপজেলা অতিরিক্ত বড়।';
  end if;
  if v_district is not null and char_length(v_district) > 100 then
    raise exception 'জেলা অতিরিক্ত বড়।';
  end if;

  /* marketing রেজিস্ট্রেশনের সোশ্যাল প্রোফাইল নাম (ustaza_profiles-এ কলাম নেই, তাই
     marketing_members থেকেই ধরে রাখা হয়) */
  select nullif(btrim(coalesce(mm.social_profile, '')), '') into v_social
    from public.marketing_members mm
   where (mm.user_id = v_uid or (mm.user_id is null and v_email <> '' and lower(mm.email) = v_email))
   order by mm.created_at desc
   limit 1;

  if v_phone is not null and exists (
    select 1 from public.ustaza_profiles
     where phone = v_phone
       and (user_id is distinct from v_uid)
  ) then
    raise exception 'এই মোবাইল নাম্বার দিয়ে আগেই প্রোফাইল তৈরি করা হয়েছে।';
  end if;

  update public.memberships
     set full_name = v_name
   where user_id = v_uid;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    raise exception 'এই মাদ্রাসায় আপনার সদস্যপদ পাওয়া যায়নি';
  end if;

  insert into public.ustaza_profiles
    (user_id, full_name, education, phone, whatsapp, facebook_link, payout_operator, payout_number, payout_details, upazila, district)
  values
    (v_uid, v_name, v_edu, v_phone, v_wa, v_fb, v_op, v_pay, v_details, v_upazila, v_district)
  on conflict (user_id) where user_id is not null
  do update set
    full_name = excluded.full_name,
    education = excluded.education,
    phone = excluded.phone,
    whatsapp = excluded.whatsapp,
    facebook_link = excluded.facebook_link,
    payout_operator = excluded.payout_operator,
    payout_number = excluded.payout_number,
    payout_details = excluded.payout_details,
    upazila = excluded.upazila,
    district = excluded.district
  returning * into v_row;

  /* marketing মেম্বার হলে তাঁর রেজিস্ট্রেশন রো-ও সিঙ্ক রাখা হয় (অ্যাডমিন তালিকায় মিলে থাকবে)
     — payout_operator-এ 'bank' থাকলে marketing_members-এর সীমাবদ্ধতার (bkash/nagad/rocket/upay)
     কারণে সেটি অপরিবর্তিত রাখা হয় */
  update public.marketing_members mm
     set full_name = v_name,
         phone = coalesce(v_phone, mm.phone),
         whatsapp = coalesce(v_wa, mm.whatsapp),
         facebook_link = coalesce(v_fb, mm.facebook_link),
         upazila = coalesce(v_upazila, mm.upazila),
         district = coalesce(v_district, mm.district),
         payout_operator = case when v_op in ('bkash','nagad','rocket','upay') then v_op else mm.payout_operator end,
         payout_number = case when v_op in ('bkash','nagad','rocket','upay') and v_pay is not null then v_pay else mm.payout_number end
   where (mm.user_id = v_uid
          or (mm.user_id is null and v_email <> '' and lower(mm.email) = v_email));

  v_profile := to_jsonb(v_row) - 'created_at' - 'updated_at';
  if v_social is not null and v_social <> '' then
    v_profile := coalesce(v_profile, '{}'::jsonb) || jsonb_build_object('social_profile', v_social);
  end if;

  return jsonb_build_object(
    'status', 'success',
    'full_name', v_name,
    'profile', coalesce(v_profile, '{}'::jsonb)
  );
end $$;

revoke all on function public.save_my_profile(text, text, text, text, text, text, text, text, text, text)
  from public, anon;
grant execute on function public.save_my_profile(text, text, text, text, text, text, text, text, text, text)
  to authenticated;
