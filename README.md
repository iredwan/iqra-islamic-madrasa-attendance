# Iqra Islamic Madrasa Attendance

The public home page is the Iqra Islamic Madrasa course landing page. The
separate attendance app supports account setup, staff registration, and batches
students, attendance entry, reports, result sheets, and member administration.

## Technology

- HTML, CSS, and browser JavaScript. The landing page uses Bootstrap 5; the
  attendance app uses vanilla JavaScript.
- The attendance app uses Supabase for authentication and application data.
- Dashboard route shells load the Supabase JavaScript UMD client from jsDelivr;
  the landing page loads Bootstrap and Google Fonts remotely.
- All landing-page forms submit directly to Supabase backend RPCs: student
  registration (`register_student`, `sql/student-registrations.sql`), admission
  (`register_admission`, `sql/admissions.sql`) and hadiya
  (`register_hadiya`, `sql/hadiya.sql`). No Google Form/Apps Script integration
  is used.
- No package manifest, build step, or automated test runner is configured.

## Project layout

```text
.
├── index.html                 # Public course landing page and root entry
├── dashboard/
│   ├── index.html
│   ├── overview/index.html
│   ├── attendance/index.html
│   ├── reports/index.html
│   ├── students/index.html
│   ├── batches/                 # Batch management (shell + js/css)
│   ├── registrations/index.html
│   ├── hadiya/                # Monthly hadiya management (shell + js/css)
│   ├── results/
│   │   ├── index.html
│   │   ├── add-mark/          # Mark-entry sub-page (shell + js/css)
│   │   ├── results.js
│   │   └── results.css
│   ├── admin/index.html
│   └── <feature>/
│       ├── index.html
│       ├── <feature>.js
│       └── <feature>.css
├── login/index.html
├── register/index.html        # redirects to /ustaza-register/
├── ustaza-register/           # Public ustadha registration (two-step email OTP)
├── staff-register/            # Public staff registration (two-step email OTP)
├── js/
│   ├── auth.js
│   ├── landing.js
│   ├── phone-input.js          # Shared PhoneInput widget
│   ├── result-calc.js
│   └── main.js                 # Shared app core, shell, auth and startup
├── results/
│   ├── index.html
│   ├── results.js
│   └── results.css
├── css/
│   ├── landing.css
│   ├── base/tokens.css
│   ├── base/reset.css
│   └── main.css
├── assets/
│   ├── logo/
│   ├── fonts/
│   ├── icons/
│   └── images/logo/
├── sql/supabase-schema.sql
├── sql/registration-security.sql  # Turnstile সার্ভার-যাচাই + রেট-লিমিট
├── sql/student-registrations.sql
├── sql/admissions.sql
├── sql/students.sql
├── sql/hadiya.sql
├── sql/expenses.sql
├── sql/notifications.sql
├── sql/marketing.sql
├── sql/result-sheets.sql
├── sql/user-notes.sql
├── sql/ustaza-registration.sql
├── sql/profile.sql
├── sql/staff-registration.sql
├── AGENTS.md
├── .github/copilot-instructions.md
├── .kilocode/rules/project-rules.md
└── docs/
```

See [docs/architecture.md](docs/architecture.md) for the current file
responsibilities and data flow.

## Run locally

Serve the repository root over HTTP; opening `index.html` directly with
`file://` is not a supported development setup. For example, if Python is
installed, run this from the project root:

```sh
python -m http.server 8000
```

Then open <http://localhost:8000> for the course landing page. A static server
such as the VS Code Live Server extension is also suitable. The landing page
uses external CDN/font hosts and submits its forms to Supabase RPCs via
`js/config.js`. The dashboard is at
`/dashboard/`; features have direct paths such as `/dashboard/attendance/`,
`/dashboard/reports/`, `/dashboard/students/`, `/dashboard/batches/`,
`/dashboard/registrations/`, and `/dashboard/results/`.
Mark entry opens as a sub-page at
`/dashboard/results/add-mark/?sheet=<id>`.
The public result page is at `/results/`; use `?exam=<slug>` to open a specific
published exam. View navigation does not use hashes. Login and registration
pages live at `/login/`, `/ustaza-register/` (ustadha) and `/staff-register/`
(staff); legacy `/register/` redirects to `/ustaza-register/`. Successful login
opens the dashboard.

## ফলাফলের সংক্ষিপ্ত ব্যবহার

1. Supabase SQL Editor-এ পরিবর্তন করার আগে বর্তমান ডাটাবেস ব্যাকআপ ও স্কিমা
   পরিবর্তন রিভিউ করুন। আগে `sql/supabase-schema.sql` চালান; এরপর
   `sql/result-sheets.sql` পেস্ট করে Run করুন। রেজাল্ট ফাইলটি পুনরায় চালানো
   যাবে।
2. Admin `/dashboard/results/` থেকে পরীক্ষার নাম, তারিখ সীমা, আচরণের পূর্ণমান
   ও অংশগ্রহণকারী ব্যাচ বেছে শিট তৈরি করেন; নির্বাচিত ব্যাচের সব সক্রিয়
   শিক্ষার্থী স্বয়ংক্রিয়ভাবে শিটে যুক্ত হয় — পরে ব্যাচে নতুন শিক্ষার্থী
   যোগ হলে সে-ও খসড়া শিটে যুক্ত হয়ে যায়। প্রকাশিত শিটে নতুন শিক্ষার্থী
   প্রকাশিত ফলাফলে দেখাবে না; তাকে যুক্ত করতে শিট আনপাবলিশ করে নম্বর দিয়ে
   আবার প্রকাশ করতে হয়।
3. শিট কার্ডে ক্লিক করলে নম্বর এন্ট্রি পেজ (`/dashboard/results/add-mark/?sheet=<id>`)
   খোলে; Admin বা উস্তাজা সেখানে প্রত্যেক শিক্ষার্থীর আচরণ ও মৌখিক নম্বর সেভ করেন।
   যাদের উভয় নম্বর নেই তারা `অপেক্ষমাণ` থাকে এবং র‍্যাঙ্ক পায় না।
4. Admin রিক্যালকুলেট করে সব নম্বর যাচাই করে তারপর `প্রকাশ করো` চাপেন।
   পাবলিক পাতাটি `/results/` বা নির্দিষ্ট পরীক্ষার `/results/?exam=<slug>`।

## Supabase setup

For the attendance app, review `sql/supabase-schema.sql` and run the
complete script in the Supabase Dashboard's SQL Editor. The script documents
its supported schema upgrades and is designed to be re-runnable. Back up
important data and review database changes before applying them in production.
First-time single-institution setup: create the initial admin user in Supabase
Auth, log in at `/login/`, and complete the one-time institution setup screen
(which makes that user the Admin).
Feature-specific SQL is kept in separate repeatable migrations.

Recommended run order (each file is repeatable):

```text
sql/supabase-schema.sql
→ sql/registration-security.sql
→ sql/result-sheets.sql
→ sql/user-notes.sql
→ sql/student-registrations.sql
→ sql/admissions.sql
→ sql/students.sql
→ sql/hadiya.sql
→ sql/marketing.sql
→ sql/expenses.sql
→ sql/notifications.sql
→ sql/ustaza-registration.sql
→ sql/profile.sql
→ sql/staff-registration.sql
```

`sql/expenses.sql` needs `marketing_ledger()` from `sql/marketing.sql`, so run
marketing first even though the sections below are grouped by feature.

- Run `sql/registration-security.sql` right after the base schema to add
  server-side Cloudflare Turnstile verification and shared rate limits for the
  public registration, admission and hadiya RPCs. Without a Turnstile secret
  in `private.registration_security` the CAPTCHA check stays off (the site keeps
  working); after you add the secret it is enforced. Setup steps are in the
  file header. The file is repeatable.
- Run `sql/result-sheets.sql` for the exam result feature after the base
  schema is available.
- Run `sql/student-registrations.sql` for the landing-page student
  registration feature (adds `batches.registration_open`, the independent
  per-batch `batches.admission_open` ("ভর্তি চালু") that places admitted
  registrations directly into that batch, per-batch WhatsApp/Messenger group
  links (`batches.whatsapp_group_link`, `batches.messenger_group_link`),
  batch lead/assistant ustazas (`batches.primary_ustaza_id` plus
  `batches.assistant_ustaza_ids`), the
  optional `batches.class_start_date` used
  by the landing page's free-class date pill, and the `student_registrations`
  table with its public RPCs). Re-run the file after updates — it is
  repeatable.
- Run `sql/admissions.sql` after `sql/student-registrations.sql` to enable
  the admission system (adds the `student_admissions` table with its full
  student info columns and `payment_status` pending/received flow, the public
  `register_admission` / `admission_open_batch` RPCs, the admin-only
  `admin_register_admission` and `set_admission_payment_status` RPCs, links
  students to the admission UUID via `students.admission_row_id`, and guarantees
  batch deletion cascades to that batch's students). When payment is received,
  the registration row is copied into the admission record and then deleted;
  the admission record keeps all data. Existing completed registrations are
  migrated the same way. The file is repeatable.
- Run `sql/students.sql` after `sql/admissions.sql` to enable direct student
  creation and editing from the Students page: adds `facebook`, `institution`,
  `referral_id`, `reg_id` and `admission_id` columns to `students`, and the
  `admin_add_student()` / `admin_update_student()` RPCs. Direct add creates the
  admission record (next `IIM-REG-#######` and `IIM-ADM-#######` numbers, no
  separate registration row) and links the student by `admission_row_id`; edit
  updates the admission record and the linked student. A trigger keeps the
  `students` columns synced from the admission record, so marketing referral
  commission and expense-fund accounting follow the usual flow. The file is
  repeatable.
- Run `sql/hadiya.sql` after `sql/admissions.sql` (and after
  `sql/marketing.sql` if already applied) to store landing-page monthly hadiya
  submissions in Supabase: creates `hadiya_submissions` (`IIM-HAD-#######`
  ids), admin-read RLS, the public `register_hadiya` RPC that validates the
  Admission ID and derives the batch from `student_admissions`, and the
  admin-only `admin_update_hadiya` / `admin_set_hadiya_status` /
  `admin_delete_hadiya` RPCs for the admin-only `/dashboard/hadiya/` management
  page (verify/reject, edit, delete). It also adds ustaza income and withdrawal
  requests: `ustaza_hadiya_shares` (each ustaza's hadiya share percentage, set by
  admin), `ustaza_withdrawals`, `ustaza_withdrawal_requests`, and the RPCs
  `my_ustaza_income` (the ustaza's own share only), `request_ustaza_withdrawal`,
  `admin_set_ustaza_hadiya_share`, `admin_ustaza_withdrawal_requests` and
  `admin_process_ustaza_withdrawal_request`. Withdrawal requests are accepted
  first, then completed after payment; completed payout details can be edited.
  Cancelling a completed payout restores the available balance and reverses its
  linked expense, and should only be used when payment was not sent or returned.
  Re-run the file after updates. The file is repeatable.
- Run `sql/expenses.sql` after `sql/hadiya.sql` and `sql/marketing.sql` to enable the income
  distribution and expense tracking system for admission hadiya and monthly
  hadiya: creates `expense_settings` (admin-editable percentages with the
  defaults: admission hadiya — IT 10%, principal ustaza 15%, assistant ustazas
  15% split equally; the referrer's marketing commission comes from their
  marketing profile percentage (via `marketing_ledger`), and the rest goes to
  the other fund; monthly hadiya —
  principal ustaza 20%, assistant ustazas 40% split equally, IT 25%, rest to
  other fund) and `expense_other_spends` (admin-recorded spending from the
  other fund), replaces the ustaza income functions so each ustaza sees only
  their own share from both sources (batch-wise) plus any marketing commission
  in the same total and withdrawal balance, and adds the admin-only RPCs
  `admin_expense_report`, `admin_save_expense_settings`,
  `admin_add_expense_other_spend` and `admin_delete_expense_other_spend` for
  the admin-only `/dashboard/expenses/` page. The per-ustaza
  `ustaza_hadiya_shares` percentage from `sql/hadiya.sql` is superseded and no
  longer used (its table and RPC remain for compatibility). Re-run the file
  after updates; it is repeatable.
- Run `sql/notifications.sql` after the schema, registration, admission,
  hadiya and result migrations to enable notifications: it creates the `notifications`
  and `notification_reads` tables with triggers for new registrations, new
  admissions, new hadiya submissions (admin only, routes to `/dashboard/hadiya/`),
  published results, new notes and attendance submissions, the
  notification RPCs (with a 10-day auto-delete cleanup via pg_cron or on
  RPC access), and adds the
  tables to the `supabase_realtime` publication (plus `result_sheets` replica
  identity FULL). The file is repeatable. (Realtime must also be enabled for
  the Supabase project.)
- Attendance reports (`sessions`) are kept for 60 days. The base schema defines
  `purge_old_sessions(p_days default 60)`, schedules a daily `pg_cron` job
  (`purge-old-sessions`) when `pg_cron` is available, and the Reports page also
  calls it on open. Running `sql/supabase-schema.sql` immediately deletes
  reports whose `session_date` is older than 60 days.
- Run `sql/marketing.sql` after the migrations above to enable the marketing system: new
  `marketing-member` role, `marketing_profiles` (referral code, commission %,
  leader link), `marketing_withdrawals`, `marketing_withdrawal_requests` (member
  withdrawal requests validated against the available balance and processed by
  admins in two steps: accept, then complete after payment), received/pending
  commission ledgers and self-only dashboard RPCs, and
  RLS so marketing leaders/members only see registrations/students from their
  own (or their team's) referral links. The file is repeatable — re-run it to
  apply the withdrawal-request table/RPCs and pending-commission additions.
- Run `sql/ustaza-registration.sql` after `sql/marketing.sql` to enable the Ustaza
  registration/profile system: new `ustaza_profiles` table (name as per NID/BRC,
  educational qualifications, phone, WhatsApp, Facebook profile link, bKash/Nagad/
  Rocket/bank account details, upazila, district), migration of every existing
  `ustaza` membership into the table (public registrations store the verified
  auth account's `user_id`), a trigger that creates a stub profile when a membership becomes
  `ustaza`, the public `register_ustaza` RPC (email verified first via Supabase
  Auth OTP — the two-step `/ustaza-register/` form; no invite code is needed
  for the single institution), and admin-only `admin_save_ustaza`
  (also used to designate an ustaza as admin) / `admin_set_ustaza_approved`
  (approve or revoke an ustaza profile) / `admin_delete_ustaza` RPCs. The new
  admin-only `/dashboard/ustaza/` page manages ustadha approvals, edits and
  deletions. The file is repeatable.
- Run `sql/profile.sql` (after `sql/ustaza-registration.sql`) to enable
  self-service profile viewing/editing: `get_my_profile` returns the caller's
  membership + own `ustaza_profiles` row, `save_my_profile` updates their name
  and all personal profile fields (email stays read-only in Supabase Auth), and
  the older `update_my_profile` name-only RPC is kept for compatibility. The
  file is repeatable.
- The schema is single-madrasa: there is no `madrasas` table, no
  `invite_code` and no `madrasa_id` column. The institution name lives in
  the single-row `public.institution` table (`id = 1`), `institution_status()`
  reports it, and `setup_institution(p_name)` may create a missing row only
  for an existing Admin.
  Re-running `sql/supabase-schema.sql` on a database from the old
  multi-madrasa schema converts it in place without losing data (the
  institution name and every other row are kept; old madrasa-scoped
  functions, policies, `madrasa_id` columns and the `madrasas` table are
  dropped). The file is repeatable. Public users cannot bootstrap the first
  Admin; an existing Admin may add another Admin from the Admin page, and the
  initial Admin must be provisioned by the trusted Supabase project owner.
- Run `sql/staff-registration.sql` (after `sql/profile.sql`) to
  enable Staff Registration: adds `ustaza_profiles.designation` and the
  `check_staff_email` / `register_staff` / `admin_save_staff` /
  `admin_set_staff_approved` / `admin_delete_staff` RPCs. The public
  separate `/staff-register/` form collects only the necessary staff information (name,
  designation, education, phone, WhatsApp, district/upazila; no Facebook or
  payout fields) and uses the same two-step OTP + admin-approval workflow while
  remaining separate from Ustaza Registration (`ustaza_profiles` / role `ustaza`).
  The admin-only `/dashboard/staff/` page manages staff approvals/edits; the
  existing `/ustaza-register/` and `/dashboard/ustaza/` remain active for
  ustadhas. The file is repeatable.
- Run `sql/user-notes.sql` for the personal notes feature.

### Supabase Auth email (OTP) setup

The two-step registration forms (`ustaza-register/`, `staff-register/`, `marketing-register/`) send
a 6-digit verification code by email (login itself is email + password). Supabase Auth chooses
the email template by account state, so **both** templates must include the
`{{ .Token }}` variable (Dashboard → Authentication → Email Templates):

- **Confirm sign up** — sent when email confirmation is on and the address is
  new or not yet confirmed (the first OTP/signup request for that email).
  Without `{{ .Token }}` it only carries a confirmation link ("Follow the link
  below to confirm this email address…"), so no code arrives.
- **Magic link or OTP** — sent once the email is confirmed.

Recommended Auth settings: Email OTP Length `6`, Email OTP Expiration `3600`.
The built-in Supabase email service allows only **2 emails per hour per
project** and one request per address every **60 seconds**; configure Custom
SMTP (Authentication → SMTP Settings, e.g. Resend / SendGrid / SES) with a
verified sender so codes arrive reliably and Gmail does not delay or spam them.
`/register/` now redirects to `/ustaza-register/`; both ustadha and staff registration set the account password on the verified OTP session.

### Turnstile CAPTCHA setup

The HTML pages now contain the real Cloudflare Turnstile site key
(`0x4AAAAAAHIaunTZga-ALw9f`) in all 9 widgets (`index.html`,
`ustaza-register/index.html`, `staff-register/index.html` and
`marketing-register/index.html`). Server-side verification starts as soon as
the matching Secret Key is saved in Supabase SQL Editor (the case for the
widget's domain):

```sql
insert into private.registration_security (id, turnstile_secret)
values (1, 'YOUR-TURNSTILE-SECRET')
on conflict (id) do update
  set turnstile_secret = excluded.turnstile_secret, updated_at = now();
```

After this, every public registration, admission and hadiya RPC verifies the
CAPTCHA token on the server (`sql/registration-security.sql`).

New features that add tables, policies, triggers, or RPC functions should get
their own `sql/<feature>.sql` migration; do not add feature-only SQL to the
base `sql/supabase-schema.sql` file.

When an existing feature is edited, add or adjust its database changes in that
feature's own SQL file. For example, notes changes belong in
`sql/user-notes.sql`, and result-system changes belong in
`sql/result-sheets.sql`. The base `sql/supabase-schema.sql` is for shared base
schema changes, not feature-only follow-up migrations.

The browser app uses a Supabase publishable key. Never put a service-role key
or other private credential in frontend code. Protect database data with the
configured Supabase authentication and row-level security policies.

## Development and validation

Read [AGENTS.md](AGENTS.md), then the relevant sections of
[docs/architecture.md](docs/architecture.md) and
[docs/development-guide.md](docs/development-guide.md) before changing the app.
There are no project-defined `npm`, build, lint, or automated test commands.
Use the development guide's browser smoke checks and report what you actually
validated.

## AI coding instructions

Both tools use [AGENTS.md](AGENTS.md) as the common governance source.
GitHub Copilot's repository-wide entry point is
[.github/copilot-instructions.md](.github/copilot-instructions.md).
Kilo Code supports root `AGENTS.md` and this repository's
[.kilocode/rules/project-rules.md](.kilocode/rules/project-rules.md). Kilo
documents `.kilocode/rules/` as a backward-compatible legacy location; see its
[custom rules documentation](https://kilo.ai/docs/customize/custom-rules) for
the current `kilo.jsonc` / `.kilo/rules/` configuration. Copilot documents
[repository custom instructions](https://docs.github.com/en/copilot/how-tos/copilot-on-github/customize-copilot/add-custom-instructions/add-repository-instructions)
and [AGENTS.md support](https://docs.github.com/en/copilot/customizing-copilot/adding-repository-custom-instructions-for-github-copilot).
