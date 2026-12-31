# Architecture

## Overview

The project has a public Bengali Quran-course landing page and a separate
Bengali attendance app. The landing page uses Bootstrap 5 and its own browser
script; the attendance app is a static single-page interface using classic
JavaScript and Supabase. There is no package manager/build configuration or
ES-module setup.

The app is tailored for a single institution: there is no `madrasas` table,
no `invite_code` and no `madrasa_id` column. The institution name is stored in
the single-row `public.institution` table (`id = 1`); `institution_status()`
reads it. `setup_institution(p_name)` may create a missing institution row only
for an existing Admin; public first-user Admin bootstrap is disabled. The
initial Admin must be provisioned by the trusted Supabase project owner.
RLS helpers (`is_member()`, `is_admin()`, `is_staff()`) check the caller's
membership role only.
The existing implementation—not an idealized folder layout—is the
architectural source of truth. Keep changes local to existing files unless a
specific requirement justifies a new file or a migration.

## Current structure

| Path | Responsibility |
|---|---|
| `index.html` | Public course landing page, navigation, course information, and registration/admission/hadiya forms; also the static-hosting root entry point. |
| `dashboard/index.html` | Dashboard landing route at `/dashboard/`. |
| `dashboard/{overview,attendance,reports,students,batches,registrations,results,notes,ustaza,staff,admin,expenses,hadiya}/index.html` | Static shells for direct feature routes. Each loads the shared app script and sets a base URL for root-level assets. `dashboard/ustaza/` (Ustadha) and `dashboard/staff/` (Staff) are separate admin pages. |
| `dashboard/hadiya/` | Admin-only Hadiya management page (`index.html`, `hadiya.js`, `hadiya.css`) at `/dashboard/hadiya/`: the header has the batch selector (all batches or a specific batch; the last batch and tab persist in localStorage), followed by two tabs above the "হাদিয়া তালিকা" heading — "হাদিয়া তালিকা" and "উত্তোলন অনুরোধ". The হাদিয়া তালিকা tab contains the "হাদিয়া তালিকা" heading and count, totals (total / pending / verified / rejected / verified amount; loaded with separate per-batch+month count/sum queries and cache, not mixed with the list query), a "মাস অনুযায়ী দেখুন" month selector (সব মাস + the 12 month names used by the website hadiya form, saved as `had.lastMonth`), search and the list of landing-page `hadiya_submissions` (student name resolved through `student_admissions` → `student_registrations`, Admission ID, batch, month, payment method, account, Trx ID, amount, status, time); list/search/summary queries are always scoped to the selected batch (`batch_id`) and optional month (`month`) in the database with server-side batch/month search/caching, a verify↔pending switch (`admin_set_hadiya_status`), a shared `registration-modal` details card, a shared `registration-modal` edit dialog (month, payment method, account, Trx ID, amount, opinion, status via `admin_update_hadiya` + `admin_set_hadiya_status`) and delete confirm (`admin_delete_hadiya`). The উত্তোলন অনুরোধ tab contains the "উস্তাজার উত্তোলন অনুরোধ" card (`admin_ustaza_withdrawal_requests(p_status)`) with status filter pills (pending / processing / all / approved / rejected / cancelled with server counts): it defaults to pending and fetches each status on demand; pending requests can be accepted or rejected, processing requests can be completed after payout details are entered or rejected, and completed requests allow payout-detail edits or safe cancellation that restores balance and reverses the linked expense. |
| `dashboard/expenses/` | Admin-only income distribution and expense tracking page (`index.html`, `expenses.js`, `expenses.css`) at `/dashboard/expenses/`: loads `admin_expense_report` and shows total income, admission hadiya (received) and monthly hadiya (verified) totals, the per-head distribution (marketing, IT, principal ustaza, assistant ustazas split equally, other fund), a batch-wise breakdown table, and the other fund's allocated/spent/remaining amounts with the `expense_other_spends` list. A shared `registration-modal` "শতাংশ পরিবর্তন" form edits the seven distribution percentages (`admin_save_expense_settings`; each 0–100, each group's sum at most 100, remainder to other fund), and a shared `registration-modal` "অন্যান্য খাতের খরচ" form adds spending with the shared `dateField` (`admin_add_expense_other_spend`, limited to the remaining other-fund balance) with delete confirms (`admin_delete_expense_other_spend`). Its **উত্তোলন অনুরোধ** tab combines Marketing and Ustaza requests: **চলমান** shows pending/processing rows; **সম্পন্ন** lists approved withdrawals with the sender account, Trx ID, and completion time, using `admin_marketing_withdrawal_requests` and `admin_ustaza_withdrawal_requests`. |
| `dashboard/batches/` | Admin-only batch-management route: static shell plus `batches.js` and `batches.css`, served at `/dashboard/batches/`. Lists batches with per-batch student counts and a name/ustaza search; create and edit both open a centered dialog holding the name, primary-ustaza select, optional class start date, and registration checkbox, and deletion uses a confirm dialog. |
| `dashboard/results/add-mark/` | Mark-entry sub-page of the results feature: static shell plus `add-mark.js` and `add-mark.css`, served at `/dashboard/results/add-mark/?sheet=<id>`. |
| `login/index.html` | Login page and its login form markup at `/login/`: email + password (`#loginForm`). (The OTP login form and its set-password/approval-wait panels were removed — login is password-only.) |
| `register/index.html` | Redirects legacy `/register/` visitors to `/ustaza-register/`. |
| `staff-register/` | Separate public standalone "স্টাফ রেজিস্ট্রেশন" form (`index.html`, `staff-register.js`, `staff-register.css`) following the same two-step workflow as Ustaza Registration: step 1 sends and verifies a Supabase Auth email OTP (with `check_staff_email` before sending), step 2 collects only the necessary staff fields — পূর্ণ নাম, পদবি/ভূমিকা (`designation`), শিক্ষাগত যোগ্যতা, মোবাইল, WhatsApp, জেলা ও উপজেলা (via `BDGeo.searchPair`) — plus password/confirm, sets the password on the verified session (`PUT /auth/v1/user`), and submits via `register_staff` with that Bearer token. Facebook and payout/bank fields are not requested; no auto-login on success, and a `লগইন` button links to `../login/`. Staff profiles live in `staff_profiles` with membership role `staff`. |
| `js/config.js` | Single source of truth for the Supabase project URL and publishable key (`window.IIM_SUPABASE_CONFIG`); loaded before every script that creates a Supabase client or calls the REST/RPC endpoints. |
| `js/landing.js` | Landing-page tab navigation, reveal effects, and the Supabase-backed forms: registration (`register_student` RPC) with its open-batch banner, admission (`register_admission` RPC) with its admission-open batch banner (no manual batch select), and hadiya (`register_hadiya` RPC), plus referral-code lookup via `lookup_marketing_referrer`. Drives the free-class start-date pill (`#classStartPill`) and the entry announcement popup (`#floatingAnnouncement`, with a close button) from the nearest future batch start date (`upcoming_batches` → "<ব্যাচের নাম> এর ক্লাস শুরু <তারিখ>"), comparing dates in Dhaka time (`Asia/Dhaka`) regardless of the visitor's device timezone; when no future start date is available it shows the running batch names (`running_batches`) comma-separated on one line, and hides both when there is no data. With more than 3 running batches it shows only 2 names plus a `see more` button that opens the full list in the centered `registration-modal` popup on `#confirmHost`. Phone and Facebook validation delegates to `PhoneInput` from `js/phone-input.js`. A duplicate registration shows the existing Registration/Admission ID and batch with a batch-migration button (`migrate_my_registration`). No Google Form/Apps Script code remains. |
| `js/phone-input.js` | Shared classic-script international phone-input widget exposing `PhoneInput` (`attach`, `prepare`, `isValidNumber`, `isValidPhone` for any country, `storagePhone` → `01XXXXXXXXX` for BD / E.164 `+…` otherwise, `waitForUtils`, `number`, `countryIso`, `internationalValue`, `normalizeDigits`, `normalizeBdPhone`, `cleanPhoneString`, `ensureAssets`, plus the Bangladeshi mobile (`BD_PHONE_REGEX`), international (`INTERNATIONAL_PHONE_REGEX`) and Facebook URL rules). Loaded by the landing page before `js/landing.js`, by the public registration pages and on demand as the registrations/students/admissions view dependency. |
| `css/landing.css` | Visual styles for the public landing page. |
| `js/auth.js` | Supabase sign-in/sign-up handlers and form validation for the separate auth pages. `initLogin` handles email + password login (`signInWithPassword`); the two-step registration forms handle their own e-mail OTP verification. Exposes a small `AttendanceAuth` factory for `main.js` to supply app dependencies. |
| `js/main.js` | Shared application configuration, state, DOM helpers, data access, shell/navigation, workspace setup, and startup in a classic script (`startApp()` shows an "অনুমোদনের অপেক্ষায়" card with an again-check button instead of workspace setup when the signed-in user has no membership but a pending `approved = false` `ustaza_profiles` or `marketing_members` row). It also hosts the shared UI widgets — the attendance date bar, the reusable date picker (`dateField`: focus-to-open calendar-icon popup with English month/weekday labels and `DD/MM/YYYY` entry, min/max bounds, optional clear — used everywhere a date is entered instead of native `type="date"`), form fields (`formField`), form/field feedback (`formFeedback`, `fieldError`), submit-button busy/idle states (`buttonState`), search inputs (`searchInput`), empty states (`emptyState`), count headings (`countHeading`), centered modals on `confirmHost` (`openCenteredModal`), batch select, toasts, sheets, and confirm dialogs. It initializes the auth handlers and registers the dashboard shell. |
| `dashboard/<feature>/<feature>.js` | Feature-specific classic JavaScript beside that direct route's HTML, named after the feature folder (e.g. `dashboard/results/results.js`). |
| `dashboard/<feature>/<feature>.css` | Feature-specific styles beside that direct route's HTML, named after the feature folder. |
| `css/base/tokens.css` | CSS custom properties, color-scheme values, and local font-face definitions. Also carries the single shared intl-tel-input (v29) styling for every page — country selector colours mapped to the `:root` palette (`--iti-country-selector-bg`, `--iti-border-color`, `--iti-icon-color`, `--iti-hover-color`) so the dropdown follows light/dark mode, plus the inset focus ring on `.iti__search-input`. |
| `css/base/reset.css` | Small global reset, default elements, focus styles, and page wrapper. |
| `css/main.css` | App layout and component styles, responsive rules, and the rest of the UI styling. |
| `assets/logo/` | Logo and bKash images used by the public landing page. |
| `assets/images/` | App logo and other images. |
| `assets/icons/` | Icon assets. |
| `assets/fonts/` | Local Bengali font files. |
| `sql/supabase-schema.sql` | Supabase schema setup and migration SQL for the main application tables, plus the shared `is_member`/`is_admin`/`is_staff` helpers and the single `set_updated_at()` trigger function used by every feature table. Also defines `purge_old_sessions(p_days default 60)` for 60-day attendance report retention: deletes `sessions` with `session_date` older than 60 days, runs a daily `pg_cron` job `purge-old-sessions` when available, and deletes older reports when the schema file is run. |
| `sql/student-registrations.sql` | Standalone, repeatable Supabase migration for the landing-page student registrations: `batches.registration_open` toggle column, the independent per-batch `batches.admission_open` ("ভর্তি চালু") column, the optional `batches.class_start_date` column, the optional `batches.whatsapp_group_link` and `batches.messenger_group_link` columns, the `student_registrations` table, RLS, the `IIM-REG-` counter sequence, the `canonical_registration_phone` phone/WhatsApp validation helper, and the public `register_student` / `registration_open_batch` (returns the open registration batch's `class_start_date`, the `running_batches` name list and the `upcoming_batches` future-date list) plus staff `set_batch_registration` and the `admin_register_student` RPC (any authenticated member can add a registration from the dashboard). `register_student` checks the same name + phone across all batches and `student_admissions`; a duplicate returns `status: 'exists'` (existing IDs, old batch, open target batch, `can_migrate`). Public `migrate_my_registration(reg_id, phone, phone_country)` moves a registration and its pending admission to the open registration batch after the Registration ID + phone match. |
| `sql/admissions.sql` | Standalone, repeatable Supabase migration (run after `sql/student-registrations.sql`) for the admission system: `students.registration_id` link, `students.admission_row_id` foreign key to the admission UUID, the `student_admissions` table (one admission per registration, `IIM-ADM-#######` ids, full student info columns `full_name`/`phone`/`whatsapp`/`facebook`/`institution`/`referral_id`/`reg_id` copied from the registration, payment/trx/amount/opinion fields, `payment_status` `pending`/`received` defaulting to `pending`, `registration_id` nullable with `ON DELETE SET NULL` so deleting the registration keeps the admission), RLS, `admission_open_batch()` (returns the latest-created `admission_open` batch), public `register_admission()` and admin-only `admin_register_admission()` RPCs that create the admission as `pending` (no student is added to the batch yet; `admin_register_admission()` can also apply edited student information to the registration/admission and returns the referral commission for the entered amount), the admin-only `set_admission_payment_status()` RPC that on `received` completes the admission (places the student into the admission's batch linked by `admission_row_id`, reusing an existing student instead of duplicating, then deletes the `student_registrations` row while the admission keeps all data), admin-only `admin_migrate_registration()` and `admin_migrate_admission()` batch-migration RPCs (admission migration moves the admission, its linked registration and a completed student with a new free roll), and a DO block enforcing `students.batch_id` ON DELETE CASCADE so deleting a batch removes its students. Also copy-on-write backfill for existing rows and pending registration edits. |
| `sql/students.sql` | Standalone, repeatable Supabase migration (run after `sql/admissions.sql`) for adding and editing students from the Students page: adds `facebook`, `institution`, `referral_id`, `reg_id` and `admission_id` columns to `students`, `admin_add_student()` RPC (admin/ustaza) that creates the `student_admissions` record directly (full student data, next `IIM-REG-#######` and `IIM-ADM-#######` numbers, admission fee and payment status, no separate registration row) and inserts the student linked by `admission_row_id` with the batch's next roll (`next_student_roll()`) unless a roll is supplied, and `admin_update_student()` (admin) that edits the admission record and the linked student. `students_sync_link_fields` and `student_admissions_sync_students_trg` keep the `students` copy synced from the admission record. A matching marketing referral ID earns the referrer's commission via `marketing_ledger()` and the remaining amount feeds the expense fund through `admin_expense_report()`. |
| `sql/hadiya.sql` | Standalone, repeatable Supabase migration (run after `sql/student-registrations.sql` and `sql/admissions.sql`) for monthly hadiya submissions: `hadiya_submissions` table (`IIM-HAD-#######` ids, Admission ID/batch/month/payment method/account/Trx ID/amount/opinion/status, plus `updated_at`/`verified_at`/`verified_by` with the shared `set_updated_at()` trigger), admin-read RLS, the public `register_hadiya()` RPC that validates the Admission ID, derives the batch from `student_admissions` and records the submission, and the admin-only `admin_update_hadiya()`, `admin_set_hadiya_status()` (`pending`/`verified`/`rejected`) and `admin_delete_hadiya()` RPCs used by `/dashboard/hadiya/`. Part 3 adds ustaza income and withdrawals: `ustaza_hadiya_shares` (`share_percent` 0–100 per ustaza, admin-only `admin_set_ustaza_hadiya_share`), `ustaza_withdrawals` (paid records) and `ustaza_withdrawal_requests` (`pending`/`processing`/`approved`/`rejected`/`cancelled`, own-read RLS), the internal `ustaza_hadiya_earnings()` helper (verified hadiya of batches where the ustaza is primary or assistant × share percent), `my_ustaza_income()` (the ustaza's own share, batch-wise income, totals, requests and paid withdrawals — no batch totals), `request_ustaza_withdrawal()` (validates against the available balance), `admin_ustaza_withdrawal_requests()` and `admin_process_ustaza_withdrawal_request()` (accepts then completes requests with sender account and Trx ID; completed payout details can be edited; safe cancellation restores the balance and reverses the linked expense). The per-ustaza `ustaza_hadiya_shares` percentage is superseded by `sql/expenses.sql`, which replaces the income calculation with the admin-configured distribution rules while keeping the old RPCs for compatibility. |
| `sql/expenses.sql` | Standalone, repeatable Supabase migration (run after `sql/hadiya.sql` and `sql/marketing.sql`) for income distribution and expense tracking: `expense_settings` (single-row, admin-editable percentages; defaults: admission hadiya — IT 10%, principal ustaza 15%, assistant ustazas 15% split equally, rest to other fund; monthly hadiya — principal ustaza 20%, assistant ustazas 40% split equally, IT 25%, rest to other fund; admin-read RLS), `expense_other_spends` (amount/description/`spent_on`, admin-read RLS), the internal `_expense_assistants()` helper (valid assistant ustazas of a batch, sorted, excluding the principal), and replaced ustaza income functions: `ustaza_income_rows()` / `ustaza_hadiya_earnings()` compute the ustaza's own share in cents from received admission hadiya and verified monthly hadiya (principal percent, or equal share of the assistant pool with remaining cents distributed in order; unassigned shares stay in the other fund), `_ustaza_income_totals()` combines the ustaza's hadiya share with her marketing commission (and subtracts withdrawals/pending requests from both systems), `my_ustaza_income()` returns only the caller's own share (batch-wise admission/monthly split, marketing earnings and pending commission, combined totals/requests/withdrawals, current percentages), and `request_ustaza_withdrawal()` / `admin_process_ustaza_withdrawal_request()` use the combined calculation and lock the membership row; requests move through pending, processing, and approved, require validated payout details on completion, allow completed payout details to be edited, and reverse the linked withdrawal and expense on cancellation while restoring balance. Admission marketing is not a setting: `admin_expense_report()` uses the referrer's actual commission from `marketing_ledger()` (member direct + leader team share) and puts the remainder in the other fund. Also adds admin-only `admin_expense_report()`, `admin_save_expense_settings()`, `admin_add_expense_other_spend()` and `admin_delete_expense_other_spend()` (spending cannot exceed the remaining other-fund balance). |
| `sql/user-notes.sql` | Standalone, repeatable Supabase SQL Editor migration for the personal notes table, policies, and grants. |
| `sql/result-sheets.sql` | Standalone, repeatable Supabase migration for result sheets, marks, RLS, and public snapshot RPCs. |
| `js/notifications.js`, `notifications-sw.js` | Notification client (`window.IIMNotify`, classic script loaded before `js/main.js` in every shell): subscribes to Supabase Realtime INSERTs on the `notifications` table, filters by the user's role against the row `audience` or the user's id in `user_ids`, delivers Web Notifications to the device (`notifications-sw.js` service worker `showNotification`, `new Notification` fallback), requests permission once automatically (no on/off toggle), keeps the live unread count, and wraps the `my_notifications` / `my_unread_notification_count` / `mark_notifications_read` / `mark_all_notifications_read` RPCs. `main.js` renders the topbar bell (opens `/dashboard/notifications/` and shows the unread badge) and calls `IIMNotify.init(...)` after login. |
| `sql/notifications.sql` | Standalone, repeatable Supabase migration (run after the base, registration, admission, hadiya and result migrations): creates `notifications` (with `user_ids uuid[]` for targeting specific users) and `notification_reads`, with RLS that lets a user read a row when their membership role is in its `audience` array or their auth id is in `user_ids`. Triggers record ustaza / staff / marketing-member registrations (admin only), student registration and admission form submissions (admin, ustaza and the marketing member whose referral code was used; admin's admission row opens `admissions`, the others open `registrations`), hadiya submissions (`hadiya_submissions` INSERT, admin only), draft → published result sheets (admin + ustaza only), new notes (`user_notes` INSERT, admin only), attendance submissions (`sessions` INSERT/UPDATE from authenticated dashboard saves, admin only), new ustaza/marketing withdrawal requests (admin only) and approved withdrawal requests (only the requester). Routes carry query data (date, batch, q, tab) so clicking a notification opens the exact page/record; the `my_notifications` / `my_unread_notification_count` / `mark_notifications_read` / `mark_all_notifications_read` RPCs, a `purge_old_notifications()` cleanup (pg_cron daily job when available, plus opportunistic 10-day deletion inside `my_notifications` / `my_unread_notification_count`), adds `notifications` (and the source tables) to the `supabase_realtime` publication, and sets `result_sheets` replica identity to FULL. |
| `sql/marketing.sql` | Standalone, repeatable Supabase migration (run after the other feature migrations) for the marketing system: `marketing-member` role, server-side paginated/filtered admin RPCs `admin_marketing_members_page(...)` (`status`/`leader`/`role`/search + limit/offset, returns `{ total, rows }` across registrations and profile-only memberships), `admin_marketing_withdrawals_page(...)` (status default `pending` + name/email/phone/referral-code search) and `admin_marketing_leaders()` (leader list for the filter dropdown), while `admin_sync_marketing_member_accounts()` now returns only a status object instead of the full list, `marketing_profiles` (referral code, commission %, `leader_id`), `marketing_withdrawals` (paid withdrawals), `marketing_withdrawal_requests` (member-submitted requests with `pending`/`processing`/`approved`/`rejected`/`cancelled` status; admins accept, complete with payout details, edit completed payout details, or safely cancel completed requests, which restores available balance and reverses linked expenses; requester history includes status and payment details),  the `marketing_members` registration table (with `approved` boolean default false; new sign-ups are pending) and `register_marketing_member` (authenticated only; requires the caller's Supabase Auth JWT email to match the submitted email from the email OTP, uses the single institution, and only inserts the pending row — `admin_set_marketing_member_approved(p_id, p_approved)` grants/revokes the `marketing-member` membership, linking the auth user by `user_id` or `email`), a read-own `marketing members read own` policy for applicants / `admin_update_marketing_member` / `admin_delete_marketing_member` RPCs, commission ledgers `marketing_ledger()` (received admissions → Total Earnings) and `marketing_pending_ledger()` (unreceived admissions → Pending Amount), both using direct % and leader override % = leader% − member%, the self-only dashboard RPC `my_marketing_dashboard()` (returns enrollments, referrals, earnings, pending earnings, withdrawals and withdrawal requests), admin RPCs, `lookup_marketing_referrer()`, `check_marketing_member_email(p_email)` (anon — step-1 pre-OTP check: format valid, not already registered in `marketing_members`, and not a verified `auth.users` account that already has a `memberships` row — unverified auth users and verified emails without a membership get an OTP), and RLS restricting marketing roles to their own/team referral registrations and students. |
| `sql/profile.sql` | Standalone, repeatable Supabase migration (run after `sql/ustaza-registration.sql`) for self-service profile management: authenticated-only `update_my_profile(p_full_name)` (kept for compatibility, display name only), `get_my_profile()` (returns the caller's membership, own `ustaza_profiles` row and — for marketing members — fills missing/empty fields from their own `marketing_members` registration row, e.g. phone, WhatsApp, Facebook, payout, district/upazila, `social_profile`, plus a `marketing_member` object) and `save_my_profile(...)` (updates `memberships.full_name` and upserts the caller's own `ustaza_profiles` row with all personal fields — name, education, phone, WhatsApp, Facebook link, payout operator/number/details including `upay`, district/upazila — validated and with duplicate phone blocked, and mirrors the saved values back to the caller's `marketing_members` registration row when one exists (bank payout left untouched there); email stays in Supabase Auth and is not editable; anon revoked). The profile page also shows an "আপনার আয়" card only for `ustaza` members (`my_ustaza_income`): the ustaza's own share only, calculated with the `expense_settings` rules from both received admission hadiya and verified monthly hadiya of their batches (principal ustaza percent, or an equal share of the assistant ustazas' pool) plus her marketing commission (`marketing_ledger`), all in one total and available balance — batch-wise breakdown, marketing earnings list and totals, paid/pending/available amounts, and a shared `registration-modal` "টাকা তোলার অনুরোধ" form (`request_ustaza_withdrawal`) with the ustaza's requests and paid withdrawals, including admin sender-number/account and Trx ID on completed requests. |
| `sql/staff-registration.sql` | Standalone, repeatable migration (run after `sql/profile.sql`): adds the separate `staff_profiles` table (minimal staff fields only) and role `staff` (extends the memberships role check and `is_staff()`), the staff validator `_staff_profile_validate`, public `check_staff_email` / `register_staff` (authenticated via step-1 email OTP; stores a pending `staff_profiles` row), and admin-only `admin_save_staff`, `admin_set_staff_approved` (grants/revokes the `staff` membership so approved staff reach the dashboard) and `admin_delete_staff`. Does not modify `ustaza_profiles` or Ustadha registration. |
| `dashboard/profile/` | Direct-path Profile shell (`index.html`, `profile.js`, `profile.css`): shows the signed-in user's full profile (name, email, role, madrasa, join time, education, phone, WhatsApp, Facebook link, social profile name, payout details, district/upazila, plus read-only marketing info when applicable; for marketing members the missing `ustaza_profiles` fields are filled from their `marketing_members` registration row by `get_my_profile`) and lets the user edit every field except email via an **সম্পাদনা** button that opens the shared `registration-modal` card (`openCenteredModal` + `registration-backdrop`, same structure as the dashboard registration/admission modals) saving through `save_my_profile` (with PhoneInput — any country for phone/WhatsApp, BD-only wallet payout, values sent through `PhoneInput.storagePhone` —, BDGeo district/upazila dropdowns, Auth metadata name sync and live topbar subline refresh). Password change requires an email OTP flow first (`supabase.auth.signInWithOtp` → `verifyOtp({ type: 'email' })`) before `supabase.auth.updateUser({ password })`. Reached from the sidebar item fixed at the bottom of the drawer (label `Profile`), which is available to every role. |
| `sql/ustaza-registration.sql` | Standalone, repeatable Supabase migration (run after `sql/marketing.sql`): creates/updates `ustaza_profiles` (optionally linked to a `memberships` auth user: full name as per NID/BRC, educational qualifications, phone, WhatsApp, Facebook profile link, payout operator `bkash`/`nagad`/`rocket`/`upay`/`bank` + account number/details, upazila, district, verified `email`, `approved` boolean default false) with admin/self RLS select; `_normalize_phone(text)` stores Bangladeshi numbers as `01XXXXXXXXX` and other countries as E.164 (`+…`) and is used for phone/WhatsApp by `register_ustaza`, `admin_save_ustaza` and `save_my_profile` (wallet payout numbers stay on `_normalize_bd_mobile`); migrates every existing `ustaza` membership into a stub profile row; trigger `memberships_ustaza_profile_trg` auto-creates a stub profile whenever a membership role becomes `ustaza`; public `register_ustaza` RPC (authenticated only — requires the caller's Supabase Auth JWT email from the step-1 email OTP to match `p_email`; stores `user_id = auth.uid()`, duplicate email and phone blocked, pending approval), `check_ustaza_email(p_email)` (anon — step-1 pre-OTP check that the email is valid, not already present in `ustaza_profiles`, and not a verified `auth.users` account that already has a `memberships` row — unverified auth users and verified emails without a membership get an OTP); admin-only `admin_save_ustaza` (create/update profile, sync linked membership name, optionally promote linked `ustaza` membership to `admin` — never demotes), `admin_set_ustaza_approved(p_id, p_approved)` (approving links the auth user by `user_id`/`email` and creates a `memberships` row with role `ustaza` so the applicant reaches the dashboard; revoking removes that `ustaza` membership) and `admin_delete_ustaza` RPCs; |
| `ustaza-register/` | Separate public standalone "উস্তাজা রেজিস্ট্রেশন" form (`index.html`, `ustaza-register.js`, `ustaza-register.css`) unchanged for female teachers: name as per NID/BRC, educational qualifications, phone, WhatsApp, Facebook ID link, payout medium (bKash/Nagad/Rocket/bank) + account number (+ bank name/branch), district/upazila via `BDGeo.searchPair`, password/confirm. Step 1 verifies email via Supabase Auth OTP (`check_ustaza_email`), step 2 sets the password on the verified session and submits `register_ustaza`; profiles live in `ustaza_profiles` with membership role `ustaza`. Admin management is in `dashboard/ustaza/`. |
| `marketing-register/` | Public standalone registration form (`index.html`, `marketing-register.js`, `marketing-register.css`) for marketing members: name, email, phone, WhatsApp, social profile name, Facebook link, payout operator (bKash/Nagad/Rocket/Upay) + number, upazila, district. Two-step wizard: step 1 sends a code via Supabase Auth `POST /auth/v1/otp` (both the "Magic link or OTP" **and** "Confirm sign up" email templates must include `{{ .Token }}` — new/unconfirmed addresses get Confirm sign up — so the numeric code is shown in the email; Email OTP length 6–10 is accepted by the UI) and verifies it with `POST /auth/v1/verify` (access token kept in memory), before the OTP is sent, step 1 calls `check_marketing_member_email` and stops with the returned message when that email already has a marketing-member registration; step 2 carries **পাসওয়ার্ড** / confirm (`mmPassword`, `mmPasswordConfirm`, min 8 chars) — the password is set on the verified session (`PUT /auth/v1/user`) before `register_marketing_member` is called with that Bearer token (the single institution is used automatically); the success view shows the congratulatory message, “আরেকটি আবেদন করুন” and a `লগইন` button (`../login/`), with no auto-login; reuses Bootstrap/landing.css field classes, `error-msg` validation, the `PhoneInput` widget and the reusable searchable `BDGeo.searchPair` district/upazila picker from `js/bd-geo.js` (`mmDistrictSlot` / `mmUpazilaSlot`, inputs `mmDistrictInput` / `mmUpazilaInput`, bd-geo-data CDN); linked from the landing footer. |
| `js/main.js` drawer | Sidebar/drawer shell: fixed header, scrollable middle `.drawer-scroll` (role tabs, quick access, logout) and a fixed bottom `.drawer-bottom` containing the `Profile` item pinned to the bottom of the screen (`TABS`/`visibleTabs` include `profile`; dashboard grid omits it). |
| `dashboard/staff/` | Admin-only Staff management page (`index.html`, `staff.js`, `staff.css`): lists `staff` members and standalone `staff_profiles` registrations, showing name/designation/time/status; approve (`admin_set_staff_approved`, creates role `staff`), view (`openStaffView`), edit (`admin_save_staff`: name, designation, education, phone, WhatsApp, district/upazila, optional Admin designation) and delete (`admin_delete_staff` + membership) actions, plus a link to `/staff-register/`. Separate from `dashboard/ustaza/`. |
| `dashboard/admin/` | Admin panel (`index.html`, `admin.js`, `admin.css`): institution name (rename only; invite-code management was removed for the single institution) and the Admins list (edit name, remove, add another admin). Ustadha entries live in `dashboard/ustaza/`, Staff entries in `dashboard/staff/`, and Marketing Leader/Member management (role, leader, referral code, commission, name edit, remove) lives in `dashboard/marketing-members/`. |
| `dashboard/marketing-members/` | Admin-only Marketing Member page (`index.html`, `marketing-members.js`, `marketing-members.css`) with two tabs: **মেম্বার** and **উত্তোলন**. Data is never fetched in full — the server-side RPCs `admin_marketing_members_page` and `admin_marketing_withdrawals_page` (with `admin_marketing_leaders` for the filter dropdown) apply filters, search, total count and limit/offset paging (25 per page), with a short-lived in-memory page cache and 350 ms debounced search. The মেম্বার tab filters by status (`pending`/`approved`), marketing leader (shared searchable `searchSelect` combobox with the leader list or `none`; selecting a leader also includes that leader as the first row) and marketing role (leader/member or no profile — `মার্কেটিং সেট হয়নি`) plus search on name/email/phone/upazila/district/referral code; it lists every madrasa member — Admins, উস্তাজা and Marketing Leaders/Members — together with `marketing_members` registrations. Pending `marketing_members` rows (`approved = false`) show an 'অপেক্ষমাণ' badge and an 'অনুমোদন' button that opens the shared `registration-modal` approval form (সদস্যের প্রদর্শন নাম, ভূমিকা member/leader, ঐচ্ছিক রেফারেল কোড, কমিশন শতাংশ, ঐচ্ছিক লিডার); saving calls `admin_set_marketing_member_approved`, updates `memberships.full_name` and calls `admin_set_marketing_profile`. The edit modal manages marketing settings (role/leader/referral code/commission via `admin_set_marketing_profile`, which preserves Admin/উস্তাজা membership roles, or removes the marketing profile only). Deleting a member from the list or the edit modal calls `admin_purge_marketing_member`, which removes the member from `marketing_members`, `marketing_profiles`, `marketing_withdrawal_requests`, `marketing_withdrawals`, `ustaza_profiles`, `memberships` and `auth.users` (reassigning restrict-FK `created_by`/`entered_by` references to the acting admin). The উত্তোলন tab lists `marketing_withdrawal_requests` filtered by pending/processing/approved/rejected/cancelled/all and server-side search by name, email, phone or referral code; pending rows can be accepted or rejected, processing rows completed after payment or rejected, and completed rows allow payout edits or safe cancellation. View/Edit modals keep the `registration-modal` design used by `dashboard/staff/`. |
| `dashboard/marketing/` | Marketing section (`index.html`, `marketing.js`, `marketing.css`): self-only view for every signed-in user including admins — shows the user's own commission %, referral link (`?ref=<code>#registration`), registration/enrollment counts, Total Earnings, Pending Amount, withdrawn total, current/available balance and a withdrawal-request button (`request_marketing_withdrawal`). Detailed lists live in tabs: Registrations, Enrollments, Earnings (received + pending commission), Withdrawals (requests + paid withdrawals) and (for leaders) Team. |
| `dashboard/notifications/` | Hidden direct-path notification page (`index.html`, `notifications.js`, `notifications.css`): Facebook-style list of all notifications with event icons, relative Bengali timestamps, unread highlight and row click-through via `IIMOpenRoute` to the target view with its query data (e.g. `attendance?date=2026-12-28&batch=<id>`); marks listed notifications read when opened. Opened from the topbar bell (also reachable at `/dashboard/notifications/`). |
| `js/result-calc.js` | Shared attendance, reading, oral, behavior, ranking, mark-limit clamping, and oral-absent-aware validation calculations. |
| `results/index.html`, `results/results.js`, `results/results.css` | Public, no-login result page that reads published snapshots only. |
| `docs/` | Project architecture, development guidance, and changelog. |
| `AGENTS.md` | Shared project-wide development governance for coding agents. |
| `.github/copilot-instructions.md` | Minimal GitHub Copilot entry point referencing shared governance. |
| `.kilocode/rules/project-rules.md` | Minimal Kilo Code rule entry point referencing shared governance. |

There are no `pages/`, `components/`, or JavaScript module directories in the
current app. Do not create them simply to match a generic scaffold.

## Withdrawal request lifecycle

Marketing and Ustaza withdrawal requests use `pending` → `processing` →
`approved` (completed), with rejection possible before completion. Processing
requests continue to reserve their amount. Admins may edit sender account and
Trx ID after completion. A completed request may be cancelled only when its
payment was not sent or has been returned; the RPC atomically restores the
requester's available balance and reverses the linked expense while retaining
the withdrawal, request, and expense history. The existing migrations own this
flow: `sql/hadiya.sql`, `sql/marketing.sql`, then `sql/expenses.sql`.

## Runtime and data flow

1. `index.html` loads Bootstrap assets and `js/landing.js` for the public
   course landing page. Legacy attendance-share hashes are converted to
   `/dashboard/attendance/?link=...`. An inline head script peeks the
   Supabase session marker in `localStorage` (without loading Supabase) and
   sends signed-in visitors straight to `/dashboard/`; share and referral
   links (`?link=`, `#link=`, `?ref=`) are excluded from that redirect.
   The landing registration form (`#regForm`) submits to the public
   `register_student` Supabase RPC via `fetch` (`IIM-REG-#######` ids,
   `+<dial code><number> <ISO2>` phone storage, name+phone duplicate
   rejection with the previous registration number, 20-second duplicate
   submit limit, optional WhatsApp-or-Facebook contact rule, and the
   "ভর্তি হয়েছে কিনা" flag defaulting to no). The RPC saves each
    registration into the batch whose `registration_open` flag is on (the
    latest such batch), and `registration_open_batch()` feeds the form's
    open/closed banner, the course section's free-class start-date pill and
    the entry announcement popup: they show the open batch's future
    `class_start_date` as a Bengali date, show the comma-separated
    `running_batches` names when no future start date is available (date
    passed, empty, or registration closed), and are hidden when there is no
    announcement data (the popup can also be closed by the visitor).
    `get_public_stats()` (anon) feeds the landing page's bottom stats band
    (`#iimStats`, `initPublicStats()` in `js/landing.js`): running/completed
    batch counts and active student count animate with a Bengali count-up when
    scrolled into view.
    All three public forms (registration `#regForm`, admission `#admissionForm`,
   hadiya `#hadiyaForm`) carry a Cloudflare Turnstile widget above the submit
   button; `handleModularSubmit` requires `[name="cf-turnstile-response"]` to be
   non-empty after the existing field validation, forwards the token
   (`p_turnstile_token`) to every Supabase RPC and resets the widget after
   submission. `sql/registration-security.sql` adds server-side verification
   (`_turnstile_verify()`): once a Turnstile secret is saved in
   `private.registration_security`, every public registration/admission/hadiya
   RPC validates the token with Cloudflare and rejects fake tokens; per-key
   throttle limits also live in that file. All forms use the `iim-form` class and semantic field names
   (no Google Form `entry.*` fields). The `ustaza-register/`, `staff-register/` and `marketing-register/` public
   forms use the same Turnstile widget (same
   sitekey, callbacks and client-side token gate) and forward
   `p_turnstile_token` to `register_marketing_member`, `register_ustaza` and `register_staff`.
   Both RPCs are called with the step-1 verified session's Bearer token and
   reject the request when `auth.uid()` is null or the JWT email differs from
   `p_email`.
   Every widget is marked `data-theme="auto"`, so Turnstile picks its light or
   dark variant from `prefers-color-scheme`, matching the pages' own palettes
   (no page has a manual theme toggle).
   `ustaza-register/`, `staff-register/` and `marketing-register/` each hold two widgets, one per
   wizard step: step 1's sits beside the smaller "যাচাইকরণ কোড পাঠান" button and
   gates the email OTP request, step 2's gates the final submit; their scripts
   resolve the widget, token, error line and reset per step (`turnstileWrap(1|2)`).
   The registration RPC also returns the batch id and that batch's
   `whatsapp_group_link` / `messenger_group_link`, which the landing page uses
   to render the group buttons in the animated success overlay (no buttons when
   the batch has no links).
   The referral id is stored as given; the optional referrer-name verification
   calls the Supabase `lookup_marketing_referrer` RPC.
   The landing admission form (`#admissionForm`) has no batch selector: it
   fetches `admission_open_batch()` for its banner and submits to the public
   `register_admission` Supabase RPC, which resolves the latest-created
   `batches.admission_open` batch server-side and stores a single
   `student_admissions` record with the `IIM-ADM-#######` id and
   `payment_status = 'pending'` — the registration is not yet admitted and the
   student is not yet in the batch. The response also carries the admission
   batch's WhatsApp/Messenger group links, which `renderAdmissionGroupLinks()`
   uses to show group buttons in the animated admission success popup (none
   when the batch has no links). The hadiya form submits to the public
   `register_hadiya` Supabase RPC (`sql/hadiya.sql`), which validates the
   Admission ID, derives the batch from `student_admissions` and returns an
   `IIM-HAD-#######` hadiya id.
2. The dashboard and feature route shells and the auth route pages load the
   Supabase JavaScript UMD bundle from jsDelivr, then `js/auth.js`, then
   `js/main.js`. Every page (including the landing and public results pages)
   also loads `css/base/intro.css` and `js/intro.js`. An inline head script
   reads the `sessionStorage` intro marker: the first load of a session
   opens with the cinematic `.stage` logo intro (canvas particles, drawn
   circle, spinning ring, pointer 3D tilt — engine `js/intro.js`) that
   `main.js` holds until content is ready and then fades out, while static
   pages dismiss it after the entrance; every later load in the same tab
   renders the plain light loading splash (`.splash`, `intro-seen` variant)
   or no overlay at all on static pages. The auth script defines its factory
   before `main.js` creates
   it with app dependencies. Feature scripts are no longer loaded by the
   shells: `main.js` keeps a `VIEW_ASSETS` registry of each view's
   `dashboard/<feature>/<feature>.css` and `<feature>.js` (plus
   `js/result-calc.js` as a results dependency and `js/phone-input.js` as a
   registrations/students/admissions dependency), loads a view's assets on
   demand the first time that view renders, and registers them into the shared
   view registry before the view renders. Nested sub-pages such as
   `dashboard/results/add-mark/` are registered the same way (with
   `js/result-calc.js` as a dependency) and route as sub-tabs of their parent
   feature. A missing view script shows a
   visible error with a refresh action instead of a silent blank view.
3. `login/index.html` contains the login form markup; the standalone
   `ustaza-register/` and `staff-register/` pages own their separate
   registration forms and OTP workflows, while `register/index.html` redirects
   to `ustaza-register/`.
   `js/auth.js` validates and submits the login form; `js/main.js` manages app
   state, session setup, and navigation. App views use direct paths under
   `/dashboard/`; navigation updates browser history without hash routes.
   Unauthenticated visits redirect to `/login/`; successful login opens
   `/dashboard/`; `/login/`, `/ustaza-register/` and `/staff-register/` resolve directly to their
   directory-index pages on static hosting. On the auth pages the form stays
   hidden behind the splash until the session check completes: signed-in
   visits go straight to `/dashboard/` with no login flash, and logged-out
   visits reveal the form (an inline timeout in each shell reveals it as a
   safety net if scripts stall). The app shells provide the shared
   overlay, confirmation, and toast containers. The sidebar drawer lists the
    role-filtered views followed by the role-limited external quick links from
    the shared `externalLinksList()` helper, and scrolls within its own fixed
    container with a sticky header. Page refresh uses the browser's default
    pull-to-refresh; the app adds no custom reload gesture and does not
    disable the native one.
4. The app uses Supabase authentication and accesses the single institution (`institution`), membership,
   batch, student, attendance-session, and attendance-link data. Some
   operations use Supabase RPC functions defined in the schema.
   The result system uses additive result-sheet tables and the shared
   `js/result-calc.js` calculation helpers. `/dashboard/results/` is the
   sheet list where admins create sheets by picking batches only; every
   active student of the picked batches joins the sheet, the picked batch
   ids are stored on `result_sheets.batch_ids`, and the
   `sync_result_sheet_students` RPC re-adds newly enrolled active students
   of those batches each time the sheet opens. Students removed from a
   batch keep their stored sheet rows and marks. Opening a sheet navigates
   to the
   mark-entry sub-page `/dashboard/results/add-mark/?sheet=<id>`. Its back
   button returns through browser history when the sheet was opened from the
   list (tracked via `history.state`), otherwise it replaces the route back
   to the list, and legacy `/dashboard/results/?sheet=<id>` links redirect
   to the sub-page. On that page admins and ustazas enter oral and behavior
   marks with live totals, search, and per-student mark dialogs; admins also
   edit, recalculate, publish/unpublish, and delete the sheet, while ustazas
   see only the back button. Marks
   above a student's oral/behavior পূর্ণমান are rejected in the editor, by the
   `upsert_result_mark` RPC, and by the `result_marks_limits_trg` trigger on
   `result_marks`. Students marked absent for the oral exam (`oral_absent`)
   carry no oral mark — their total shows attendance + reading + behavior —
   are excluded from ranking, and display "অনুপস্থিত" instead of a rank. A
   published sheet stores a JSONB snapshot
   and is shown publicly through `get_published_result`; `/results/` never
   reads private student or attendance tables anonymously.
5. `/dashboard/overview/` and `/dashboard/reports/` are available to admins
   and ustazas. `/dashboard/students/` lists students by selected batch for
   admins, ustazas, and marketing leaders. Marketing leaders can only access
   the read-only student list; ustazas can add students, and only admins can
   manage batches or edit/remove students. RLS restricts attendance data and
   student inserts to admins/ustazas, while student edits/removals remain
   admin-only. Batch management lives in the admin-only `/dashboard/batches/`
   feature: a band search filters batches by name or primary-ustaza name, a
   "নতুন ব্যাচ" button beside the page heading opens a create dialog, and each
   card's edit action opens the
   same centered dialog in edit mode — both hold the batch name, the
   primary-ustaza
   select (`batches.primary_ustaza_id`, formerly on the admin panel) for the
   single lead ustaza plus a multi-select "সহকারী উস্তাজা" checkbox list
   (`batches.assistant_ustaza_ids uuid[]`, any number of assistant ustazas;
   the lead is excluded from the assistant list), the
   batch status select (`batches.status`: running/completed, shown as a
   চলমান/সম্পন্ন badge on cards), the
   independent per-batch admissions checkbox (`batches.admission_open`, saved
   directly with the batch), the optional WhatsApp/Messenger group link fields
   (`batches.whatsapp_group_link`, `batches.messenger_group_link`, shown as
   WhatsApp/Messenger link pills on the cards), and the registration checkbox
   (`set_batch_registration` RPC turns off the other open batches
   when one is turned on), with the small save button right-aligned at the
   bottom. Cards show the batch name with active status badges underneath on
   one line in the order `রেজিস্ট্রেশন চালু` (when `registration_open` is
   true) then `ভর্তি চালু` (when `admission_open` is true), both with the same
   green badge style (nothing if neither is open); student counts and other details open from the eye
   details modal; deletion uses a confirm dialog. Admissions open does not route website registrations -
   registration still goes to the `registration_open` batch; instead, when a
   registration is marked admitted (`admitted = true`) in the registrations
   edit modal, it is placed directly into the latest-created batch whose
   admissions are open (batch select auto-selected and locked while admitted).
   Deleting a batch removes every student in it (enforced by the
   `students.batch_id` ON DELETE CASCADE foreign key and by an explicit
   students delete before the batch row in the batches view). The students
   page keeps only the batch selector and links admins to the
   batch-management page.
   `/dashboard/admissions/` is the admin-only admission workspace: it lists
   registrations with their admission state (ভর্তি বাকি / ভর্তি সম্পন্ন +
   Admission ID), shows the current admission-open batch, and opens a
   centered admission modal pre-filled with the registration's student
   information (name, phone, WhatsApp, Facebook, institution answer, referral
   ID — all editable with shared `PhoneInput` validation) plus payment method,
   optional name for অন্য, account number, Trx ID, amount, payment status
   defaulting to Pending and opinion, and calls the admin-only
   `admin_register_admission` RPC (which updates the registration's student
   info, creates the admission, and returns the referrer's commission for the
   entered hadiya amount). Pending
   admissions show a "পেমেন্ট Received করুন" action that calls
   `set_admission_payment_status`; only on `received` does the registration
   become admitted and the student join the admission's batch, after which the
   batch student cache is invalidated and the row reloads as ভর্তি সম্পন্ন.
   Rows with an admission also carry a payment switch (pending ↔ received;
   reverting deactivates an admission-created student or unlinks a reused one)
   and edit/delete actions. The edit modal (shared `registration-modal` card)
   updates both the admission's payment fields and the student's personal
   information (name, phone, WhatsApp, Facebook, institution answer, referral
   ID) through `admin_update_admission`, which also updates the linked
   `students` row; referral commission is computed dynamically from the
   admission amount by `marketing_ledger()` / `marketing_pending_ledger()`, so
   changing the hadiya amount recalculates the referrer's commission.
   `admin_delete_admission` reverts completion and removes the admission row.
   `/dashboard/registrations/` lists the landing-page student registrations
   for admins and ustazas with totals and search; admins can flip the
   "ভর্তি হয়েছে কিনা" flag inline and edit every stored field (name,
   phone, WhatsApp, Facebook, institution answer, referral id, admitted,
   batch) through a centered edit modal. Each row also offers an eye
   details modal, a soft-background eye action button, and (when those
   numbers exist) direct `tel:` dial and `https://wa.me/…` WhatsApp chat
   links with the `assets/icons/whatsapp.png` icon. A "নতুন" button lets admins register
   a student by hand (offline/phone submissions). Both the new-registration
   and edit modals use the same centered `confirmHost` card
   (`registration-modal`), scrollable body and fixed non-scrolling action
   footer, inline per-field errors, and the same
   name/phone/WhatsApp/Facebook validation
   (empty required phone, optional contact fields checked only when filled).
   The new modal defaults the batch to the currently open one, and the
   admin-only `admin_register_student` RPC
   inserts the row while
   generating the `IIM-REG-#######` id from the same server-side sequence
   as the public form; the edit modal shows a batch selector (plus the
   admitted flag) and saves the canonical phone/WhatsApp values. Both modals'
   phone and WhatsApp inputs use `intl-tel-input`
   (fullscreen country popup, stored country prefilled on edit) and are
   validated per selected country
   exactly like the landing form; both registration RPCs re-validate
   every number server-side via `canonical_registration_phone` (E.164
   sanity check for any country, canonical `+8801XXXXXXXXX BD` storage
    for country-less `0`/`880`-prefixed submissions). Registration rows
    are readable by madrasa
    members; admins can update them (inline admitted flag, edit modal, and
    permanent row deletion behind a confirm dialog — deletion enforced by
    an admin-only delete policy); anonymous visitors reach them
    exclusively through the public RPCs.
6. The script keeps transient UI state in memory and uses `localStorage` for
   selected cached data/device information; private student caches are cleared
   on logout.
7. Admins and ustazas can create, edit, copy, and delete personal notes. The
   `user_notes` table stores each note with a `only_me` or `everyone`
   visibility value and the active madrasa. Owners can edit/delete their own
   notes; admins can read every note within their madrasa but cannot edit or
   delete another user's note. Run `sql/user-notes.sql` in Supabase SQL Editor
   to enable the notes feature without rerunning the full schema.

`sql/supabase-schema.sql` is part of the frontend's data contract. It includes
schema setup/upgrades, row-level security, and RPC behavior. Review it together
with its call sites before changing either side. Database changes require
appropriate backup, authorization, and validation; do not make a production
database change as part of routine local work.

## Supabase migration organization

- `sql/supabase-schema.sql` owns the base application schema and existing
  cross-feature contracts.
- Feature-specific additive schema belongs in a standalone repeatable file
  under `sql/`, such as `sql/user-notes.sql` or `sql/result-sheets.sql`.
- A feature migration must document whether `sql/supabase-schema.sql` or
  another migration is required first.
- Editing an existing feature means editing or extending that feature's
  existing SQL migration, not its base schema file. For example, Notes SQL
  changes belong in `sql/user-notes.sql`, and result SQL changes belong in
  `sql/result-sheets.sql`.
- Feature migrations must be idempotent, preserve existing data, avoid
  destructive changes, and keep RLS and public RPC exposure narrowly scoped.

## Styling and assets

The app shells and auth route pages load `tokens.css`, then `reset.css`, then
`main.css`. The public landing page also loads `tokens.css` for the shared
locally hosted Bengali-only font faces, followed by its separate `landing.css`.
Feature stylesheets (`dashboard/<feature>/<feature>.css`) are injected by
`main.js` on demand together with their view script, keyed by the single
`ASSET_VERSION` constant, so every shell — including the dashboard landing
shell — loads only the core stylesheets. `assets/fonts/` holds the self-hosted
Hind Siliguri faces declared in `tokens.css` as the only site-wide font:
`HindSiliguri-300*.woff2` (Light, OS/2 `usWeightClass = 300`, name "Hind Siliguri
Light") and `HindSiliguri-Bold*.woff2` (Bold, 700) — each in Bengali, Latin and
Latin-ext subsets; `font-weight` is limited to 300 and 700 everywhere,
`font-synthesis` is `none`, and `tokens.css` also overrides Bootstrap Icons'
`.bi::before { font-weight: 400 !important }` to 300. The
landing page also loads `tokens.css` for these shared font faces.
Preserve the order: font declarations and tokens must load before styles that
use them. Nested page shells set a base URL so relative asset paths resolve
from the project root.

Login and registration styles remain in `css/main.css`, while their markup is
in the separate HTML pages and their validation/submit logic is in `js/auth.js`.

Asset references are relative to the project root in HTML/JavaScript. Font
references in `css/base/tokens.css` are relative to that stylesheet. Verify
both types of paths if any referenced file is moved.

## Architectural constraints

- Feature folders and their files are named after the feature:
  `dashboard/<feature>/` contains `index.html`, `<feature>.js`, and
  `<feature>.css` (for example `dashboard/results/results.js`); top-level
  route folders follow the same rule (`results/results.js`). Keep every shell
  reference in sync whenever a feature is created or renamed.
- Preserve the single-page shell, existing view navigation, IDs, classes,
  Supabase contracts, role restrictions, and attendance behavior.
- Continue using plain browser JavaScript and existing script patterns. The
  app is not currently written as native ES modules; converting it is an
  architectural migration, not a prerequisite for ordinary changes.
- Keep secrets out of browser code. A publishable key is public; database
  authorization must be enforced by Supabase policies and RPCs.
- Every modal in every feature must use the shared registration-modal design
  (the modal opened from the **নতুন** / Register button on
  `dashboard/registrations/`): `openCenteredModal` on `confirmHost` with
  `backdropClass:'registration-backdrop'` and `lockScroll:true`, a
  `div.modal-card.registration-modal` card containing `.modal-close`, an `<h3>`
  header, `form.registration-modal-form` → scrollable
  `div.registration-modal-body`, and a non-shrinking `div.modal-actions`
  footer outside the scrolling body. Shared styles live in `css/main.css`
  (`.registration-modal`, `.registration-backdrop`,
  `.registration-modal-body`); do not use `openSheet` or custom card markup
  for modals, and do not place action buttons inside scrollable content.
- Avoid adding dependencies, build tooling, or new layers without a demonstrated
  need. Do not reorganize the repository for theoretical scalability.
