/* =========================================================
   ইক্বরা ইসলামিক মাদরাসা (IIM) — কেন্দ্রীয় Supabase কনফিগারেশন
   ---------------------------------------------------------
   Supabase project URL ও publishable key শুধু এখানেই থাকে।
   বাকি সব স্ক্রিপ্ট (main.js, landing.js, results, marketing-register,
   staff-register) এই একটি জায়গা থেকে window.IIM_SUPABASE_CONFIG
   পড়ে — আলাদা করে একই মান 여러 ফাইলে রাখা হয় না।

   নোট: publishable key ব্রাউজারে পাবলিক থাকা স্বাভাবিক; আসল নিরাপত্তা
   Supabase RLS ও RPC-তে থাকে। এখানে কখনো service-role key বসাবেন না।
   ========================================================= */
(function (global) {
  'use strict';
  if (global.IIM_SUPABASE_CONFIG) return;
  global.IIM_SUPABASE_CONFIG = {
    url: 'https://virqmsvqbyzkufzqfjts.supabase.co',
    key: 'sb_publishable_zgnj0H7H3CiG6knyyNvqFw_WrdbTwo8'
  };
})(typeof window !== 'undefined' ? window : globalThis);
