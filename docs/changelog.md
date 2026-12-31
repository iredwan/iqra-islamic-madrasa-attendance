# Changelog

Significant project changes are recorded here. This log does not replace Git
history.

## [Unreleased]

### Add two-step withdrawal processing and safe cancellation

- `sql/marketing.sql`, `sql/hadiya.sql`, and `sql/expenses.sql`: add repeatable
  `processing` and `cancelled` statuses, acceptance metadata, and links between
  requests, paid withdrawals, and expenses. Processing requests remain reserved
  in the available-balance calculation.
- `dashboard/marketing-members/marketing-members.js`,
  `dashboard/expenses/expenses.js`, and `dashboard/hadiya/hadiya.js`: let
  Admins accept requests first, then complete after sending money with the
  sender account number and Trx ID. Completed payout details remain editable.
- `dashboard/marketing/marketing.js` and `dashboard/profile/profile.js`: show
  processing, completed, rejected, and cancelled states in requester history.
- `dashboard/expenses/expenses.js`: add চলমান / সম্পন্ন filters to the
  উত্তোলন অনুরোধ tab, including completed marketing and ustaza requests with
  their payout account number, Transaction ID, and completion time.
- `dashboard/expenses/expenses.js`: completed requests now offer a confirmed
  cancel action; it restores the requester's available balance and reverses the
  linked expense, without deleting records.
- `dashboard/expenses/expenses.js` and `sql/expenses.sql`: exclude linked or
  exact tuple-matched Ustaza mirror requests from the combined Admin list and
  count mirrored paid/pending entries only once in the shared balance.
- Request tables continue to hold status/history; the corresponding
  `*_withdrawals` tables hold the actual paid ledger entry. The completion RPC
  creates one payout and one expense entry, then updates any linked mirror row.
- Cancelling a completed request is permitted only with its linked withdrawal
  record; it returns the amount to available balance and reverses a linked
  expense without deleting history. For a legacy Ustaza request with no expense
  link, cancellation proceeds only when no same-amount spend is found within
  24 hours; a possible unlinked spend blocks cancellation for manual
  reconciliation. Admin confirmation warns to cancel only when the money was
  not sent or has been returned.
- `js/main.js` and app shells: bump the asset version so clients load the
  updated shared script and on-demand feature scripts.
- Sender account numbers accept only 6–20 ASCII digits; Trx IDs accept only
  4–100 ASCII English letters/digits. The same rules are enforced in the UI
  and completion/edit RPCs.

### Protect attendance session integrity

- `sql/supabase-schema.sql`: the attendance trigger now checks inserts as well
  as updates, prevents non-admins from changing another user's existing marks
  or a session's batch/date, validates changed reading marks against active
  present students, and derives `present_ids` / `absent_ids` from the session
  marks and active students. Trusted SECURITY DEFINER attendance-link RPCs
  retain their existing write path.

### Restrict first-admin bootstrap

- `sql/supabase-schema.sql`: `setup_institution` now requires an existing
  Admin and no longer promotes the caller or inserts a membership.
- `js/main.js`: the unconfigured-workspace screen directs users to the
  existing Admin or project owner instead of offering public first-admin
  creation. Existing Admins can still promote Staff/Ustaza from the Admin page.
- `README.md` and `docs/architecture.md` document owner-provisioned initial
  Admin setup.

### Restrict direct student creation to Admin and Ustaza

- `sql/students.sql`: `admin_add_student` now checks the caller's membership
  role directly, so adding `staff` to the shared `is_staff()` helper cannot
  grant this RPC to Staff accounts. The RPC signature and grants are unchanged.
- `sql/supabase-schema.sql`: the direct `students` INSERT policy now applies
  the same role boundary, closing the table-write path around that RPC.

### Fail closed when Turnstile secret is missing

- `sql/registration-security.sql`: public submission verification now raises
  an error when the secret is absent, even if enforcement is disabled. Added
  a secret-safe preflight check and isolated Cloudflare test-key setup notes.

### Enable login only after its handler is ready

- `login/index.html` keeps the POST form and renders its submit button disabled;
  `js/auth.js` enables it only after attaching the submit handler.

### Normalize and restrict Facebook contact links

- `js/main.js` now adds HTTPS to protocol-less Facebook URLs and only links
  approved Facebook hosts; other stored values remain visible as plain text.
- `dashboard/students/students.js` now uses the shared safe link helper.

### Fix results-page font preload paths

- `results/index.html` now preloads the existing Hind Siliguri 300 Bengali and
  Latin font files referenced by the shared font-face declarations.

### Point social previews at the supplied image

- `index.html` now references `assets/images/og-image.jpg` for both Open Graph
  and Twitter cards; the supplied image is 1730×909, matching the metadata.

### Add integrity checks to pinned CDN assets

- Added SHA-384 SRI to pinned Bootstrap, Bootstrap Icons, intl-tel-input, and
  Supabase assets, including dynamically loaded intl-tel-input files.
- Added Fetch integrity checks to the pinned district and upazila JSON files.
- The unversioned Cloudflare Turnstile script is not SRI-pinned because its
  response is not versioned.

### Update approved CDN dependencies

- Updated Bootstrap 5.3.3→5.3.9, Bootstrap Icons 1.11.3→1.13.2,
  intl-tel-input 29.2.3→29.5.13, and Supabase JS 2.45.4→2.121.0 with
  recalculated SHA-384 hashes.
- Bumped shared asset cache keys so the updated phone-input loader is fetched.

### Profile: withdrawal request tab no longer duplicates a request; rows open details

- `sql/expenses.sql` (`my_ustaza_income`): the `requests` array came from
  `ustaza_withdrawal_requests UNION ALL marketing_withdrawal_requests`, so a
  request recorded in both tables (or mirrored between them) appeared twice.
  The marketing rows are now added only when no ustaza request with the same
  `(user_id, amount, created_at)` exists (whatever its status — so an approved
  ustaza row also hides the stale pending marketing duplicate); approved paid
  `withdrawals` are deduplicated the same way on `(user_id, amount,
  withdrawn_at)`. `admin_process_ustaza_withdrawal_request` also mirrors
  approve/reject onto a pending `marketing_withdrawal_requests` row with the
  same `(user_id, amount, created_at)` (status, admin note, processed time) so
  the stale duplicate does not keep showing as অপেক্ষমাণ. Re-run
  `sql/expenses.sql` in Supabase.
- `dashboard/profile/profile.js`: the উত্তোলন অনুরোধ tab shows each request
  once (client-side dedupe on `amount|status|created_at` as well); each request
  is now a clickable row showing amount, time and status badge, and clicking
  opens the shared `registration-modal` **উত্তোলনের অনুরোধের বিস্তারিত** with
  amount, status (অপেক্ষমাণ / সম্পন্ন / প্রত্যাখ্যাত), request time, note,
  processed time and admin note.
- `dashboard/profile/profile.css`: `.profile-income-req`, `.profile-income-req-main`,
  `.profile-income-req-side`, `.profile-income-req-more` styles for the
  clickable rows.
- `dashboard/profile/profile.js`: the separate "দেওয়া হয়েছে" list
  (`d.withdrawals`) was removed from the উত্তোলন অনুরোধ tab — an approved
  request already appears once as **সম্পন্ন** in the request list, so the extra
  section showed the same payout a second time; that section duplicated the
  request row and is no longer rendered.

### Withdrawal requests moved to accounts and spending

- Marketing-member and ustaza withdrawal requests are no longer rendered on
  their feature pages. New requests now open from notifications in the
  **হিসাব ও খরচ** page under **উত্তোলন অনুরোধ**.
- The approved withdrawal RPCs now also create an
  `expense_other_spends` entry with the withdrawal type, member name and any
  request/admin note, so the expense remains visible under the **খরচ** tab.
- The **খরচ** tab now shows a dated ledger table with **বিবরণ**, **আয়** and
  **ব্যয়** columns. Received admission hadiya, verified monthly hadiya and
  expense entries appear as individual rows, and approved withdrawal requests
  are also included through the expense ledger.

### Hadiya dashboard modal: month select moved above Admission ID

- `dashboard/hadiya/hadiya.js`: in the নতুন হাদিয়া modal the **মাস** select is
  now the first field of the form and Admission ID comes right after it, matching
  the landing হাদিয়া form. The সম্পাদনা modal already had মাস first, so nothing
  changed there.

### Hadiya form: month select moved above Admission ID

- `index.html`: in the landing হাদিয়া form the **মাস সিলেক্ট করুণ** select field
  is now the first field of the form and the Admission ID field follows it
  (before: Admission ID first). Everything else in the form — payment method,
  account number, Trx ID, amount, opinion — keeps its order. No JS change was
  needed: the fields are looked up by id, not by position.

### Hadiya: “অন্য” option in the month list (no Admission ID needed)

- `index.html` + `js/landing.js`: the হাদিয়া form's month select has a new
  **অন্য** option. When it is selected the Admission ID field is optional (its
  required `*` is hidden and the placeholder says so); for any real month the
  Admission ID is still required and validated. `.is-valid`/`.is-invalid`
  states update when the month changes.
- `dashboard/hadiya/hadiya.js`: the নতুন হাদিয়া and সম্পাদনা modals, the month
  filter and the URL/localStorage month checks accept **অন্য**
  (`HADIYA_OTHER_MONTH`, `hadiyaMonthValid()`); the add modal makes Admission ID
  optional for **অন্য**, and the list + summary counts drop the batch filter for
  **অন্য** entries (they have no batch).
- `sql/hadiya.sql`: `register_hadiya` and `admin_register_hadiya` accept
  `p_month = 'অন্য'` without an Admission ID (rows are stored with
  `admission_id = ''`, no `admission_row_id` and no batch); any other month
  still raises `Admission ID আবশ্যক।`. Re-run `sql/hadiya.sql` in Supabase.

### Ustaza page: spacing in the total-earnings list, summary cards two-per-row on mobile

- `dashboard/ustaza/ustaza.css`: the total-earnings rows are rendered inside
  `.uz-inc-items`, which had no styles, while `.uz-inc-list .member.record-row`
  zeroed their `margin-bottom` — so the rows sat flush against each other. Added
  `.uz-inc-items{display:grid;gap:10px}` to restore spacing between items.
- `dashboard/ustaza/ustaza.css` (`max-width:440px`): `.uz-stat` is now
  `flex:1 1 calc(50% - 5px)` with `align-items:center;text-align:center` and a
  smaller amount size, so the four summary cards show two per row on phones with
  centered text.

### Ustaza page: new "মোট আয়" tab — per-ustaza total income list

- `sql/expenses.sql` (re-run in Supabase SQL Editor): new admin-only RPC
  `admin_ustaza_income_list(p_month, p_search)` — for every ustaza (and admins
  assigned to a batch as primary/assistant ustaza) returns the sum she will get
  from her batches: admission hadiya share (`ustaza_income_rows()`, received
  admissions), monthly hadiya share (`ustaza_hadiya_month_rows()`, verified
  monthly hadiya) and her marketing bonus (`marketing_ledger()`, received
  admissions of the admission-open batch highlighted separately). Returns
  `{ rows: [{ user_id, name, payout_operator, payout_number, admission_earning,
  hadiya_earning, marketing_earning, marketing_active_earning, total }],
  total_amount, total_admission, total_hadiya, total_marketing,
  total_marketing_active, active_batch_name, active_batch_open, month }`.
  `p_month` filters by month (`''` = all months and all admission/marketing);
  when a month is selected, only that month's monthly hadiya is shown, plus —
  only if a batch has admission open — that batch's admission hadiya and
  marketing bonus; with no open batch, no admission/marketing data is shown.
  `p_search` searches by name.
- `dashboard/ustaza/`: the page now has two tabs — **উস্তাজা তালিকা** and
  **মোট আয়**. The new tab shows summary cards (all ustazas total, admission
  hadiya share, monthly hadiya share, marketing bonus), a month filter
  (`সব মাস` + 12 Bengali months) and name search (350 ms debounced), and a list
  per ustaza with payout info, breakdown (admission / monthly / marketing and
  the admission-open batch's marketing part) and combined total. When a month
  is selected and no batch has admission open, the admission hadiya and
  marketing bonus cards/columns are hidden and only the month's monthly hadiya
  is shown. Route params `section=income` / `month` open the tab.
- `dashboard/ustaza/ustaza.css`: tab bar (Hadia-style), `.uz-stats`,
  `.uz-inc-*` styles for the new tab.

### Marketing Member page: new "ব্যাচ আয়" tab (per-batch member earnings)

- `sql/marketing.sql` (re-run in Supabase SQL Editor): new admin-only RPC
  `admin_marketing_batch_earnings_page(p_batch_id, p_search, p_limit,
  p_offset)` — aggregates `marketing_ledger()` (received admissions) per member
  for the selected batch (`''` = all batches), returning `{ total,
  total_amount, rows: [{ user_id, name, referral_code, role_kind, commission,
  entries }] }` sorted by commission desc. Supports name/referral-code search
  and limit/offset paging (max 100 per page).
- `dashboard/marketing-members/`: the page now has three tabs — **মেম্বার**,
  **উত্তোলন** and **ব্যাচ আয়**. The new tab has a searchable ব্যাচ selector
  (`searchSelect`, default = the latest `admission_open` batch; if none is
  open, the newest batch; `সব ব্যাচ` remains selectable manually; the last
  picked batch is remembered in `LS` under `mm.lastEarningBatch`), member
  search, ranked list (name, code, role, entry count, commission) with a total
  amount line and the shared pager; data is fetched per page through the new
  RPC. Notification route params `section=earnings` (optional `batch`,
  `search`/`q`) open this tab.
- `dashboard/marketing-members/marketing-members.css`: tab bar wraps for three
  tabs; `.mm-filters-2`, `.mm-e-total`, `.mm-e-list`, `.mm-e-row`,
  `.mm-e-rank`, `.mm-e-amt` styles for the new tab.

### Withdrawal requests now show the requester's current account balance

- `sql/expenses.sql`: new internal helper `_user_account_balance(uuid)` —
  (admission + hadiya + marketing earnings) − (withdrawn + pending requests),
  floored at 0, using `_ustaza_income_totals()`. For a marketing-only member it
  therefore reduces to their marketing commission minus withdrawals.
  Requires `sql/expenses.sql` to be re-run.
- `sql/hadiya.sql`: `admin_ustaza_withdrawal_requests` now returns `balance` for
  each request; `sql/marketing.sql`: `admin_marketing_withdrawals_page` does the
  same. Re-run both files in Supabase.
- `dashboard/hadiya/hadiya.js` + `hadiya.css`: the উত্তোলন অনুরোধ tab of the
  হাদিয়া page shows “বর্তমান ব্যালেন্স: … টাকা” under the name on every ustaza
  request (`.had-ustreq-balance`).
- `dashboard/marketing-members/marketing-members.js` + `.css`: the উত্তোলন tab
  shows the same line for each marketing member/leader request
  (`.mm-withdraw-balance`).

### Accounts & Expenses: monthly hadiya entries by month, tab totals kept separate

- `sql/expenses.sql` (`admin_expense_report`): new `hadiya_entries` array — every
  verified `hadiya_submissions` row (id, hadiya_id, admission_id, student name,
  batch, month, amount, created_at), filtered by the same batch/month arguments
  as the rest of the report. Re-run `sql/expenses.sql` in Supabase.
- `dashboard/expenses/expenses.js`: the মাসিক হাদিয়া tab now lists those
  entries in a "মাসিক হাদিয়ার এন্ট্রি" card, so each contribution shows the
  month it was paid for, its batch, admission/hadiya id and amount. The tab
  summary cards are now labelled per tab — "ভর্তি হাদিয়ার মোট আয়" /
  "মাসিক হাদিয়ার মোট আয়" — and the pooled card reads
  "অন্যান্য খাতের অবশিষ্ট (সব মিলিয়ে)", so it is clear the admission total never
  includes monthly hadiya (and vice versa).
- `dashboard/expenses/expenses.css`: `.exp-entry-list` / `.exp-entry-row` /
  `.exp-entry-main` styles for the new entry list.

### Accounts & Expenses page (mobile): summary cards in one row, expense row buttons no longer clipped

- `dashboard/expenses/expenses.css`: at `max-width:440px` the tab summary cards
  (মোট আয় / অন্যান্য খাতের অবশিষ্ট — the same block is used in the ভর্তি হাদিয়া
  and মাসিক হাদিয়া tabs) are now `flex:1 1 calc(50% - 5px)` with `padding:10px 12px`
  instead of `flex:1 1 100%`, so both cards sit in one row on phones; the text
  inside them is center-aligned on mobile
  (`align-items:center;text-align:center`).
- `dashboard/expenses/expenses.css`: `.exp-spend-row` now sets `min-width:0`. The
  row is a grid child (`.exp-spend-list{display:grid}`) whose automatic minimum
  width was driven by `.stu-acts{flex:1 0 100%}`, so with a long description the
  row grew wider than the card and the খরচ tab's 👁/✎/🗑 action buttons were
  pushed off the right edge of the screen. With `min-width:0` the row fits the
  card and the buttons stay visible, right-aligned under the row.

### Marketing page (mobile): referral link buttons and batch summary layout

- `dashboard/marketing/marketing.css` (new `max-width:560px` block): the referral
  link field now takes the full first row (`.mkt-link-input{flex:1 1 100%}`) and
  the কপি / খুলুন buttons wrap below it, centered
  (`.mkt-link-row{justify-content:center}`). The selected-batch summary cards
  get centered text (`.mkt-stat{align-items:center;text-align:center}`) and the
  batch summary line (`.mkt-batch-note{text-align:center}`) is centered too.
- `dashboard/marketing/marketing.js`: the batch summary hint line now carries the
  `mkt-batch-note` class; the বর্তমান ব্যালেন্স stat card's color modifier was
  renamed `brand` → `accent` (and `.mkt-stat.accent b` in CSS) because the
  global `.brand` rule in `css/main.css` leaked `align-items:center` into that
  card and centered its text on desktop as well.

### Profile page (mobile): income summary shown two cards per row

- `dashboard/profile/profile.css` (`max-width:639px`): `.profile-income-stat`
  is now `flex:1 1 calc(50% - 5px)` instead of `flex:1 1 100%`, so the four
  income summary cards (মোট আয় / তোলা হয়েছে / তোলার জন্য প্রস্তুত /
  অপেক্ষমাণ অনুরোধ) sit two per row on phones, with slightly tighter padding
  (`10px 12px`) and a smaller amount size (`1.05rem`) to fit. The text inside
  each card is center-aligned on mobile (`align-items:center;text-align:center`),
  like the হাদিয়া summary cards. Desktop is unchanged.

### Profile page (mobile): name and email no longer slide under the সম্পাদনা button

- `dashboard/profile/profile.css`: at `max-width:639px` the hero now gives the
  name/email/badge block the full first row (`.profile-hero-main{flex:1 1 0}`)
  and the **সম্পাদনা** button its own full-width second row
  (`.profile-edit-btn{margin-left:0;flex:1 1 100%;justify-content:center}`),
  so the button can no longer overlap or push the long name and email; the
  email also gets `overflow-wrap:anywhere` so a long address wraps instead of
  overflowing. Desktop layout (button right of the hero) is unchanged.

### Profile page: "তোলার জন্য প্রস্তুত" stat card alignment

- The third income stat card (`তোলার জন্য প্রস্তুত`) was centered instead of
  left-aligned: its modifier class was `brand`, which collided with the global
  `.brand` rule in `css/main.css` (`display:flex;align-items:center;gap:10px`),
  so `align-items:center` leaked onto the card and centered the amount and its
  label (most visible on mobile, where the card is full width).
- `dashboard/profile/profile.js`: the card's modifier class is now `accent`;
  `dashboard/profile/profile.css` colours `.profile-income-stat.accent b` with
  `var(--brand)` instead of `.profile-income-stat.brand b`.

### Notifications page: dates shown as dd/mm/yyyy

- `dashboard/notifications/notifications.js`: `notifTimeBn` (relative time —
  এইমাত্র / মিনিট আগে / ঘণ্টা আগে / গতকাল, then `dd/mm/yyyy`) is replaced by
  `notifDateBn`, which always shows the notification date as `dd/mm/yyyy` in
  Bengali digits via `bnDigits(fmtDate(...))`, matching the date format used
  elsewhere in the app. Invalid or missing `created_at` renders nothing.
- `sql/notifications.sql`: the হাজিরা notification body now formats the session
  date as `dd/mm/yyyy` (`to_char(new.session_date, 'DD/MM/YYYY')`) instead of
  `YYYY-MM-DD`; the route (`attendance?date=...`) still uses `YYYY-MM-DD`
  because the app parses it. Re-run `sql/notifications.sql` in Supabase.
- `dashboard/notifications/notifications.js`: `notifBodyText()` rewrites any
  leftover `YYYY-MM-DD` date inside a stored notification body to `dd/mm/yyyy`
  on display, so already-saved notifications read correctly without a data
  migration. IDs such as `A-2021-0001` are left alone.
- Asset version bumped to `20261230c` in `js/main.js` and the page shells.

### Marketing Member page: tab design aligned with the Hadia page tabs

- `dashboard/marketing-members/marketing-members.css`: the মেম্বার / উত্তোলন tab
  bar now uses the Hadia tab design — centered `--brand-soft` bar
  (`gap:10px`, `padding:6px 6px 0`, `border-radius:14px 14px 0 0`) with
  equal-width (max 220px) transparent brand-colored tabs, active tab on `--bg`
  with `12px` top rounding, and `.mm-panel` on `--bg` with `0 0 16px 16px`
  rounding and `padding:14px`; added the Hadia `@media(max-width:440px)` rule
  and a new `.mm-tabs-card` wrapper style.
- `dashboard/marketing-members/marketing-members.js`: the section holding the
  tabs and both panels changed from `class:"card"` to `class:"mm-tabs-card"`
  (no card border/shadow/padding), so the tab strip and panel sit on the page
  background exactly like `dashboard/hadiya/`. No behavior change — tab
  switching, filters, paging and modals are untouched.

### Marketing page: tab design aligned with the Hadia page tabs

- `dashboard/marketing/marketing.css`: the আয় / উত্তোলন / টিম tab bar now uses
  the same design as `dashboard/hadiya/hadiya.css` — a centered `--brand-soft`
  bar (`gap:10px`, `padding:6px 6px 0`, `border-radius:14px 14px 0 0`) with
  equal-width (max 220px) transparent brand-colored tabs whose active tab takes
  `--bg` with `12px` top rounding, and a `--bg` panel with `0 0 16px 16px`
  rounding. The tab count badge keeps its pill but now sits on `--surface`
  (brand-soft when active), and the 440px mobile rule matches Hadia. The
  `mkt-tabs-card` wrapper no longer draws its own card border/shadow/padding
  (the panel padding is unchanged), so the tab area looks identical to Hadia.
  No markup or behavior change in `dashboard/marketing/marketing.js`.

### Marketing Members page: Members/Withdrawals tabs with server-side filters and paging

- `sql/marketing.sql` (re-run in Supabase SQL Editor): new admin-only RPCs
  `admin_marketing_members_page(p_status, p_leader_id, p_role_kind, p_search,
  p_limit, p_offset)` — returns `{ total, rows }` for one page across
  `marketing_members` registrations plus profile-only memberships, filtering by
  status (`pending`/`approved`), marketing leader (uuid or `none`), marketing
  role (`leader`/`member`/`none`) and search on name/email/phone/upazila/
  district/referral code — `admin_marketing_withdrawals_page(p_status,
  p_search, p_limit, p_offset)` — status defaults to `pending` (`''` = all),
  search by name/email/phone/referral code — and `admin_marketing_leaders()`
  for the leader filter dropdown. `admin_sync_marketing_member_accounts()` now
  returns a status object instead of the whole registration list. Added index
  `marketing_profiles_role_kind_idx`. Fixed a runtime error in both page RPCs
  (`relation "filtered" does not exist`, shown in the UI as
  `টেবিল পাওয়া যায়নি`) where the `WITH ... filtered` CTE was referenced by a
  second SQL statement outside its scope; each RPC now computes the total and
  current page rows in a single `WITH` statement. When a marketing leader is
  selected in `admin_marketing_members_page`, the leader's own row is included
  with their downline and sorted first on the page. Re-run `sql/marketing.sql`.
- `dashboard/marketing-members/`: the page now has two tabs — **মেম্বার**
  (filters: status, marketing leader, marketing role + search) and **উত্তোলন**
  (status filter defaulting to Pending + search by name/email/phone/referral
  code). The marketing leader filter uses the shared searchable select
  (`searchSelect` in `js/main.js`) instead of a native `<select>` so leaders
  can be typed/filtered. Rows, totals and pages are fetched from the new RPCs
  (25 per page) instead of loading all `marketing_members`,
  `marketing_profiles` and withdrawal requests at once; search is debounced
  (350 ms) and pages are cached in memory for 5 minutes and cleared after
  mutations. The throughput/approval/edit/view/delete modals and withdrawal
  approve/reject actions are unchanged in behavior. Notification routes still
  open the right tab (`section=requests` → উত্তোলন; `q` → member search).
- `dashboard/marketing-members/marketing-members.css`: tab bar, filter grid,
  and pager styles.
- Asset version bumped to `20261230b` across dashboard shells/`login` and
  `js/main.js`.

### Landing: running-batch fallback and restored entry announcement popup

- `sql/student-registrations.sql`: `registration_open_batch()` now also
  returns `running_batches` (the names of batches with `status = 'running'`,
  oldest first) and `upcoming_batches` (name + `class_start_date` of batches
  whose start date is in the future, nearest first) in both open and closed
  responses; "future" is compared against today's date in Dhaka time
  (`(now() at time zone 'Asia/Dhaka')::date`). Re-run this file in Supabase
  SQL Editor.
- `js/landing.js`: the free-class pill (`#classStartPill`) and the entry
  announcement popup (`#floatingAnnouncement`) show the nearest future batch
  start date as `"<ব্যাচের নাম> এর ক্লাস শুরু <তারিখ>"`; the date comparison
  uses Dhaka time (`Asia/Dhaka`) regardless of the visitor's device timezone.
  When there is no future
  start date (date passed, empty, or registration closed) they show the
  comma-separated running batch names ("চলমান ব্যাচ: ..."). "এই ব্যাচে ক্লাস
  চলছে" remains only as a fallback when an open batch has a past date but no
  running batch names. Both stay hidden when there is no data. The popup can
  be dismissed and stays closed for the rest of the page view.
- `index.html`: the previously commented-out `.floating-announcement` popup
  (ফ্রি ক্লাস) is restored with a dynamic text node
  (`#floatingAnnouncementText`).
- Running batch names now always stay on one line in the pill and the entry
  popup (nowrap + ellipsis on the names part). When more than 3 batches are
  running, only the first 2 names are shown followed by a `see more` button;
  clicking it opens the full list in a centered `registration-modal` popup on
  `#confirmHost` (scrollable body, fixed `.modal-actions` footer, close
  button, backdrop/Escape close and body scroll lock).
- Asset versions: `js/landing.js?v=20261228v`, `css/landing.css?v=20261228k`.

### Intro animation covers the mobile bottom buttons

- `css/base/intro.css`: `.stage` z-index raised from 400 to 3000 so the
  fullscreen intro appears above the mobile bottom nav (`.mobile-bottom-nav`,
  z-index 1030 — its two buttons হাদিয়া / ফ্রি কোর্স) and any other fixed
  header/floating element. Intro CSS version bumped to `20261222b` in all shells.

### Notification system: event-based recipients and exact-page navigation

- `sql/notifications.sql`: `notifications.user_ids uuid[]` added for targeted
  delivery; RLS read policy and `my_notifications`,
  `my_unread_notification_count`, `mark_notifications_read`,
  `mark_all_notifications_read` now match a role in `audience` **or** the
  caller's id in `user_ids`. Re-run this file in Supabase SQL Editor.
- Recipients per event: ustaza, staff and marketing-member registrations →
  admin only; student registration and admission form submissions → admin,
  ustaza and the marketing member whose referral code was used; hadiya form →
  admin; attendance submitted → admin; ustaza/marketing withdrawal requests →
  admin; approved withdrawal request → only the requester (ustaza opens
  `profile?income=withdraw`, marketing opens `marketing?tab=withdrawals`);
  starting a note → admin.
- `js/main.js`: notification routes now keep query data (`route` like
  `attendance?date=2026-12-28&batch=<id>`); `IIMOpenRoute`, `takeRouteParams`,
  `notificationUrl` added; `go()` accepts the query and clears it on normal
  navigation; boot and popstate restore query params. Feature views read their
  params once: attendance sets date + batch (back-dated attendance opens that
  exact date), admissions/registrations set batch/q/tab, hadiya sets
  batch/q/tab/month, marketing-members sets q/section=requests, marketing sets
  the tab, profile opens the income/withdraw tab.
- `js/notifications.js`: realtime filter accepts rows targeted by `user_ids`.
  Device notifications carry the exact URL with query, so clicking from the
  notification page or from the device opens the same page/data.
- `dashboard/notifications/notifications.js`: row click uses `IIMOpenRoute`;
  icons added for attendance, notes, ustaza/staff/marketing registrations and
  withdrawals; page subtitle updated.
- `js/main.js` `ASSET_VERSION` bumped to `20261228z50` in all 21 shells.

### Real Cloudflare Turnstile site key placed

- Replaced the always-pass test site key `1x00000000000000000000AA` with the
  real site key in all 9 widgets (`index.html` ×3, `ustaza-register/` ×2,
  `staff-register/` ×2, `marketing-register/` ×2). The secret key is still set
  by the admin in Supabase (`private.registration_security`).

### Marketing page: space above the "প্রদত্ত উত্তোলন" heading

- `dashboard/marketing/marketing.js` / `dashboard/marketing/marketing.css`: the
  "প্রদত্ত উত্তোলন" heading in the উত্তোলন tab now has a top margin
  (`.mkt-subtitle-gap`, 16px) so it is separated from the request list above it.
- `js/main.js` `ASSET_VERSION` bumped to `20261228z49` in all 21 shells.

### Assistant ustaza (including Admin) income share

- `sql/expenses.sql`: `_expense_assistants()` now accepts `ustaza` and `admin`
  memberships (same as `_expense_is_ustaza()`), so an Admin assigned as a
  batch's assistant ustaza also gets the admission and monthly hadiya share.
  Previously only `ustaza`-role members were counted, so an assistant whose
  role was changed to admin (or an Admin added as assistant) got no share in
  the profile income or the expense report; that share went to the other fund.
  Re-run `sql/expenses.sql`.
- `dashboard/batches/batches.js`: the assistant ustaza picker now lists both
  `ustaza` and `admin` members, matching the primary (lead) ustaza picker.
- `js/main.js` `ASSET_VERSION` bumped to `20261228z48` in all 21 shells.

### Profile income zero when hadiya.sql ran after expenses.sql

- `sql/hadiya.sql`: removed the old definitions of `ustaza_hadiya_earnings()`,
  `my_ustaza_income()`, `request_ustaza_withdrawal()` and
  `admin_process_ustaza_withdrawal_request()` (and their grants). They are owned
  by `sql/expenses.sql` now. Re-running `sql/hadiya.sql` after `expenses.sql`
  used to overwrite them with the old share-percent versions (default 0%), so
  the profile "আপনার আয়" card showed all zeros even with admission and monthly
  hadiya. Re-run `sql/expenses.sql` to restore the new-rule functions.

### Marketing page: batch-wise income summary

- `dashboard/marketing/marketing.js`: removed the `রেজিস্ট্রেশন` and `ভর্তি`
  tabs and their summary cards. The batch selector ("সব ব্যাচ" plus each batch,
  last choice saved as `mkt.lastBatch`) sits below the page header and above
  the summary cards, with the `ব্যাচ` label above the input. By default the
  admission-open batch (newest one) is selected; when no batch has admission
  open, the last viewed batch is selected. The summary cards show income for the selected batch:
  total earned commission, pending commission, withdrawals and balance. The
  আয় tab lists only the selected batch's earnings and pending commissions.
- `sql/marketing.sql`: `marketing_ledger()` and `marketing_pending_ledger()`
  now return `batch_id`, and `my_marketing_dashboard()` includes `batch_id` in
  `earnings` and `pending_earnings`. Re-run `sql/marketing.sql`.
- `js/main.js` `ASSET_VERSION` bumped to `20261228z47` in all shells; the
  selector moved below the "আপনার মার্কেটিং তথ্য" card and its label now sits
  above the input.
- Admin can be assigned as a batch's primary (lead) ustaza:
  `dashboard/batches/batches.js` now lists `admin` members in the primary
  ustaza select (assistants stay ustaza-only). `sql/expenses.sql`
  `_expense_is_ustaza()` accepts `admin` so the admin's primary share is
  counted in the expense distribution, and `my_ustaza_income()` /
  `request_ustaza_withdrawal()` allow `admin` (with zero totals when the admin
  has no batch duty). `sql/marketing.sql` and `sql/hadiya.sql` treat `admin`
  like `ustaza` for the combined withdrawal balance. The profile "আপনার আয়"
  card now loads real data for admin, and the marketing page sends admin to
  the profile for combined withdrawal (own marketing commission included).
  Re-run `sql/expenses.sql`, `sql/marketing.sql` and `sql/hadiya.sql`.
- Admin profile also shows the "আপনার আয়" section with ৳ ০ values (admin has
  no ustaza income share); marketing roles and staff do not see it.
- Profile "আপনার আয়": `dashboard/profile/profile.js` keeps the income card for
  ustazas even when there is no data; the stat cards then show ৳ ০.
  Payout account rows and the edit form's payout fields are shown for `ustaza`
  and `admin` (hidden for marketing roles and staff, where stored payout values
  stay unchanged on save).
- Profile money account is for ustazas only: `dashboard/profile/profile.js`
  shows the "আপনার আয়" card, the payout account rows and the payout fields in
  the edit form only when the membership role is `ustaza`. Non-ustaza roles
  (marketing members/leaders, admin, staff) edit their other profile fields
  without changing any stored payout values. If `my_ustaza_income` returns
  `is_ustaza: false`, the income card is removed.
- Marketing member registration scope: `sql/marketing.sql`
  `marketing_can_view_referral()` gives team access only when the caller has
  the `marketing-leader` role; a `marketing-member` gets only its own referral
  code. `dashboard/registrations/registrations.js` also limits the list and
  stats queries to the codes returned by `my_registration_scope()`
  (`referral_id` match, case-insensitive). Re-run `sql/marketing.sql`.

### Registrations: two admission tabs per batch

- `dashboard/registrations/registrations.js`: the list now has two tabs,
  `ভর্তি বাকি` (first, default) and `ভর্তি হয়েছে`, like the Admissions page. Each tab queries
  `student_registrations` with `admitted = true/false` inside the selected
  batch (search and pagination stay inside the active tab). The last tab is
  remembered in local storage and counts still cover the whole batch.
- `dashboard/registrations/registrations.css`: added the tab bar and tab panel
  styles (same as the Admissions page).
- `js/main.js` `ASSET_VERSION` bumped to `20261228z36` in all shells.

### Withdrawal requests: pending by default, fetched on demand by status

- `sql/hadiya.sql`: `admin_ustaza_withdrawal_requests(p_status text default
  'pending')` now filters requests by status in the database
  (`pending`/`approved`/`rejected`/`all`; default `pending`) and returns
  `requests` + lightweight `counts` for all four filters. The old zero-argument
  function is dropped and the grant updated; re-run `sql/hadiya.sql`.
- `dashboard/hadiya/hadiya.js`: the উত্তোলন অনুরোধ tab now defaults to the
  অপেক্ষমাণ filter and only fetches pending requests initially; choosing সব,
  সম্পন্ন or প্রত্যাখ্যাত fetches that status on demand (cached in memory per
  status for the view, cleared after approve/reject, count badges updated from
  the server response). Asset version bumped to `20261228z5` in all shells.

### Hadiya page: month-wise view and batch/month-scoped separate queries

- `dashboard/hadiya/hadiya.js`: the হাদিয়া তালিকা tab now has a "মাস অনুযায়ী দেখুন"
  selector ("সব মাস" + the same 12 month names used by the website hadiya form;
  last selection saved as `had.lastMonth`). List rows, count and summary are
  fetched from Supabase for the selected batch only, and filtered by month in
  the database when a month is selected — no all-batch fetch. Summary numbers
  still load separately from the list with their own per-batch+month count/sum
  queries and cache (like the Admissions page), and the requests tab no longer
  triggers a summary fetch.
- `dashboard/hadiya/hadiya.css`: added the month filter/search row styles.
  Asset version bumped to `20261228z4` in all shells.

### Hadiya page tabs moved above the heading with per-tab content

- `dashboard/hadiya/hadiya.js`: the "হাদিয়া তালিকা" / "উত্তোলন অনুরোধ" tab bar
  now sits above the "হাদিয়া তালিকা" heading. The হাদিয়া তালিকা tab contains the
  heading and count, summary cards, search and list; the উত্তোলন অনুরোধ tab
  contains only the withdrawal-request card (`admin_ustaza_withdrawal_requests`)
  with new status filter pills (সব / অপেক্ষমাণ / সম্পন্ন / প্রত্যাখ্যাত with
  counts) and its approve/reject actions. The list count no longer doubles as
  the request count.
- `dashboard/hadiya/hadiya.css`: removed the tab bar top offset now that it is
  the first element and added styles for the status filter pills. Asset version
  bumped to `20261228z3` in all shells.

### Hadiya list search: batch-wise database search

- `dashboard/hadiya/hadiya.js`: the Hadiya list search now runs in the
  database inside the selected batch (like the Registrations page), with a
  350 ms debounce. It matches Hadiya ID, Admission ID, Trx ID, month, payment
  method, account digits and student name/phone (student matches are looked up
  in `student_admissions` for the same batch). Results are cached per batch and
  search text for 5 minutes and cleared after a status change, edit or delete.
- `js/main.js` `ASSET_VERSION` bumped to `20261228z2` in all shells.

### Hadiya page: admissions-style UI with two tabs and separate summary data

- `dashboard/hadiya/hadiya.js`: the Hadiya page now matches the Admissions page.
  The batch selector is in the header and the last batch and tab are saved
  (`had.lastBatch`, `had.lastTab` in localStorage). There are two tabs:
  হাদিয়া তালিকা (search + list) and উত্তোলন অনুরোধ (withdrawal requests, loaded
  on first open).
- Summary numbers (total, pending, verified, rejected, verified amount) are
  loaded with separate server count/sum queries for the selected batch and are
  cached per batch. The list loads its rows separately for the selected batch.
  After a status change, edit or delete, both caches are cleared.
- `dashboard/hadiya/hadiya.css`: summary cards use the Admissions style; on
  large screens there are three cards in the first row and two centered in the
  second row. Added the tab styles.
- `js/main.js` `ASSET_VERSION` bumped to `20261228z` in all shells.

### Landing page radio buttons in dark mode

- `css/landing.css`: the radio buttons inside the outline buttons (institution,
  payment method and hadiya payment method) now have a light border, a dark
  fill and a cyan dot when selected, so they are visible in dark mode.
- `index.html`: `landing.css?v=20261228i`.

### Registration list: batch-wise server pagination (100 per page), DB search and cache

- `dashboard/registrations/registrations.js`: the registration list now loads one
  page of 100 rows at a time from Supabase for the selected batch. If a batch
  has more than 100 registrations, a pager (আগের / page numbers / পরের) appears
  below the list with the total count. The summary and pager counts come from
  server count queries, not from the loaded page.
- Search is sent to the database (name, Registration ID, phone digits or
  referral code) and only within the currently selected batch. The input is
  debounced by 350 ms and the page resets to 1 on a new search. Marketing roles
  keep relying on the server row-level policy for their allowed referral codes.
- The last selected batch is saved per user (`att.reg.batch.<user-id>` in
  localStorage) and restored when the page is opened again.
- List pages and summary counts are cached in memory for 5 minutes per batch,
  search term and page, so revisiting the page or a page does not query the
  database again. Creating, editing, deleting or migrating a registration clears
  the cache. The cache is also cleared when the signed-in user changes.
- `dashboard/registrations/registrations.css`: added the pager styles.
  `js/main.js` `ASSET_VERSION` bumped to `20261228y` in all shells.

### Batch cards show admission and registration open status under the name

- `dashboard/batches/batches.js`: each batch card in the batch management list
  shows only the active status badges under the batch name, on one line in the
  order `রেজিস্ট্রেশন চালু` then `ভর্তি চালু`. If neither is open, no status
  is shown. The remaining batch details stay in the eye details modal.
- `dashboard/batches/batches.css`: both status badges use the existing green
  `ভর্তি চালু` badge style. Asset version bumped to `20261228x` in all shells.

### "ভর্তি সম্পন্ন করুন" modal also edits student information and shows referral commission

- `dashboard/admissions/admissions.js`: the admission processing modal opened by
  the list's "ভর্তি সম্পন্ন করুন" button now pre-fills the registration's
  student information (name, phone, WhatsApp, Facebook, institution answer,
  referral ID) and lets the admin edit it with the same shared `PhoneInput`
  validation and inline errors as the edit modal. Saving passes the edited
  fields to `admin_register_admission` and shows the referrer's commission for
  the entered hadiya amount in the toast (for both pending and received
  admissions). Asset version bumped to `20261228j` in all shells.
- `sql/admissions.sql`: `admin_register_admission()` accepts the optional
  student-info fields, validates them, updates the linked
  `student_registrations` row before creating/completing the admission so the
  edited data flows into the admission record (and linked `students` row when
  completed), and returns the recalculated referral percent/commission based
  on the new hadiya amount. The old 8-argument overload is dropped and the
  grant updated. Referral commissions remain dynamic in `marketing_ledger()` /
  `marketing_pending_ledger()`.

### Admission edit modal edits student information and recalculates referral commission

- `dashboard/admissions/admissions.js`: the admission edit modal now also edits
  the student's personal information (full name, phone, WhatsApp, Facebook,
  institution answer and referral ID) with the same shared `PhoneInput`
  validation and inline field errors as the registration/student modals. The
  save action calls the extended `admin_update_admission` RPC and shows the
  referrer's updated commission in the toast. The admissions view now declares
  `js/phone-input.js` as a dependency in `js/main.js`.
- `sql/admissions.sql`: `admin_update_admission()` accepts the student
  information fields (optional so old calls still work), validates them,
  updates both `student_admissions` and the linked `students` row (including
  clearing emptied optional fields), and returns the recalculated referral
  percent/commission for the new hadiya amount. The old 7-argument overload is
  dropped and the grant updated. Referral commissions themselves remain
  dynamic in `marketing_ledger()` / `marketing_pending_ledger()`, so no stored
  commission row needs syncing. Asset version bumped to `20261228i` in all
  shells.

### Admission list shows only name and Admission ID, with batch-wise view

- `dashboard/admissions/admissions.js`: the header now has a batch selector
  (all batches or a specific batch) that filters the list, statistics and
  search results by batch. Asset version bumped to `20261228b` in all shells.
- `dashboard/admissions/admissions.js`: the admission/student list now shows
  only the student name with the Admission ID underneath (copyable) for
  admission records; phone, status badge and registration ID are no longer
  shown in the row. The eye icon on every row opens the shared
  `registration-modal` details card with all information (for both admission
  records and pending registrations, which also get an eye action). The
  details modal now uses `openCenteredModal` instead of manual host handling.

### Saved ID shows the student name under the input

- `js/landing.js`: after a registration the browser keeps the Registration ID
  and the student name (localStorage). The Admission form now shows the saved
  name under the Registration ID input, in green, when the typed or suggested
  ID matches a saved registration. The Hadiya form does the same for a saved
  Admission ID. `index.html` gets the two hint spans
  (`registrationIdAdmissionName`, `hadiyaAdmissionIdName`), and
  `css/landing.css` styles them. Landing assets bumped to
  `landing.js?v=20261227g` and `landing.css?v=20261222f`.
- `js/landing.js`: the Admission ID assist now builds its suggestion list and
  shows suggestions once even a single saved Registration ID exists (previously
  the list needed two or more saved IDs). The Hadiya Admission ID assist uses
  the same rule for saved Admission IDs. Landing script version bumped to
  `landing.js?v=20261227g`.

### Registration list scope comes from the server

- `sql/marketing.sql`: new RPC `my_registration_scope()` returns who may see
  which registrations: `all` for admin, ustaza and staff; `team` for a
  marketing leader (own code plus the codes of the members under the leader);
  `own` for a marketing member; `none` for anyone else. It also returns the
  allowed referral codes (lowercase, trimmed). The row-level policy on
  `student_registrations` already limits rows to those codes, so the browser
  can no longer show data the server did not allow.
- `dashboard/registrations/registrations.js`: the marketing filter now uses the
  codes that `my_registration_scope()` returns instead of the signed-in
  member's single code. A marketing leader therefore sees the referrals of
  the team members, and the note above the list names the current scope.
  Asset version bumped to `20261227d` in all shells.

### Batch details moved behind an eye button

- Batch Management (`dashboard/batches/batches.js`, `batches.css`): the batch
  list now shows only the batch name and action buttons. Each row has an eye
  icon button (left of the edit button) that opens a shared `registration-modal` card with
  the batch details (student count, lead and assistant ustazas, class start
  date, status, admission/registration toggles, WhatsApp/Messenger group links
  and created time). Asset
  version bumped to `20261227a` in all shells.

### Batch create/edit uses the shared registration-modal design

- Batch Management (`dashboard/batches/batches.js`): the create/edit dialog now
  uses the same centered `registration-modal` card as the Registrations page
  (`openCenteredModal` + `registration-backdrop`, `.modal-close`, scrollable
  `registration-modal-body`, fixed `modal-actions` footer) instead of the old
  centered sheet.

### Every role can add a student from the Registrations page

- `dashboard/registrations/registrations.js`: the "নতুন" button and
  `openNewRegistrationForm()` are no longer restricted to admins, so every
  member who can open the Student Registration page can add a new student.
- `sql/student-registrations.sql`: `admin_register_student` now allows any
  authenticated `is_member()` instead of admin only.

### Marketing members see only their own referral registrations

- `dashboard/registrations/registrations.js`: for marketing roles the page now
  resolves the signed-in member's own `referral_code`
  (`ensure_my_marketing_profile`) and filters the registration list to rows
  whose `referral_id` matches that code (case-insensitive). Admin, ustaza and
  other staff still see all registrations.

### Drawer profile gear and logout placement

- `js/main.js`, `css/main.css`: in the bottom drawer bar the gear icon now sits
  right beside the Profile label (small gap) instead of at the far right, and
  the লগআউট button moved from the scrollable list to the right side of the
  fixed bottom bar.

### Old admitted registration rows are kept

- `sql/admissions.sql`: the one-time `DELETE` of previously admitted
  `student_registrations` rows is removed. Running the SQL files no longer
  deletes old completed registration rows. Old rows that stay are treated as
  completed: `register_student` returns `status: 'exists'` with
  `can_migrate: false` and the office-contact message, `migrate_my_registration`
  and `admin_migrate_registration` refuse a completed registration, and
  `admin_register_student` reports that the admission is already complete. The
  Registrations page hides the migration button for admitted rows.
  Completing a new admission (`complete_admission_record`) still deletes the
  linked registration row of that application.

### Batch migration for registrations and admissions; duplicate registration blocked

- `sql/student-registrations.sql`: `register_student` now checks the same
  name + phone in every batch and in `student_admissions` (the registration row
  of a new completed admission is deleted; old completed rows are kept). A
  duplicate no longer raises an
  error; it returns `status: 'exists'` with the existing Registration ID /
  Admission ID, old batch, open target batch and `can_migrate`. New public
  `migrate_my_registration(reg_id, phone, phone_country)` moves the existing
  registration and its pending admission to the open registration batch after
  the Registration ID + phone match (rate-limited). A completed admission is
  not self-migrated; it asks the student to contact the office.
  `admin_register_student` also checks `student_admissions` and names the old
  batch in its duplicate error.
- Landing page (`index.html`, `js/landing.js`): the registration form shows the
  existing Registration/Admission ID and old batch, with a
  "ব্যাচ মাইগ্রেশন করুন" button when `can_migrate` is true. Migration success
  shows the same ID in the success overlay with the new batch group links.
- `sql/admissions.sql`: new admin-only `admin_migrate_registration` (moves the
  registration and its pending admission) and `admin_migrate_admission` (moves
  the admission, its linked registration, and a completed student to the target
  batch with a new free roll).
- Registrations and Admissions pages (`dashboard/registrations/registrations.js`,
  `dashboard/admissions/admissions.js`) gained a batch-migration action (admin
  only) that opens the shared centered modal with a target batch select.
- Asset versions: `ASSET_VERSION = '20261226b'`, `main.js?v=20261226b` and
  `main.css?v=20261226b` in all 21 shells, `landing.js?v=20261226b` on the
  landing page.

### Admission record owns student data; students link by admission UUID

- `sql/admissions.sql`: `student_admissions` now stores the full student info
  (`full_name`, `phone`, `whatsapp`, `facebook`, `institution`, `referral_id`,
  `reg_id`) copied from the registration. `registration_id` is nullable with
  `ON DELETE SET NULL`. When payment is received (`complete_admission_record`),
  the student row is linked to the admission row through the new
  `students.admission_row_id` UUID foreign key and the `student_registrations`
  row is deleted; the admission record keeps all data. Existing completed
  registrations are copied to the admission record; the migration no longer
  deletes old completed registration rows. A
  registration edit also refreshes its pending admission copy.
- Payment toggle fix (`sql/admissions.sql`): a second `received` after a
  `pending` revert reuses the same student row (found by `admission_row_id`,
  `admission_id`, registration link or `reg_id`) instead of making a duplicate.
  A roll number clash on reactivation now gives the next free roll instead of
  failing with "রোল নাম্বার তৈরি করা যায়নি". `revert_admission_completion`
  keeps `student_created`, so the created student is removed from the batch
  list on every revert.
- `sql/students.sql`: `admin_add_student()` creates the admission record directly
  (no separate registration row) and links the student by `admission_row_id`;
  new `admin_update_student()` edits the admission record and the linked student.
  `students_sync_link_fields` and the new `student_admissions_sync_students_trg`
  keep the `students` columns synced from the admission record.
- `sql/marketing.sql`, `sql/notifications.sql`, `dashboard/admissions/admissions.js`
  and `dashboard/hadiya/hadiya.js` now read the student name, phone, reg id and
  referral from `student_admissions` (registration rows of admitted students no
  longer exist). The Admissions list shows admission records plus remaining
  un-applied registrations, and its details modal shows the stored student info.

### 60-day attendance report retention

- `sql/supabase-schema.sql` adds `purge_old_sessions(p_days default 60)` which
  deletes `sessions` rows whose `session_date` is older than 60 days (the
  existing delete trigger clears the matching `attendance_links` submissions).
  It runs once when the file is applied (removing current reports older than 60
  days), schedules a daily `pg_cron` job `purge-old-sessions` at 04:05 when
  available, and is called from the Reports page on open as a fallback.
- The Reports date chips also gained a `সব ডাটা` option that shows all reports.

### Students page: direct add with auto Registration No. and Admission ID

- `sql/students.sql` (run after `sql/admissions.sql`): adds `facebook`,
  `institution`, `referral_id`, `reg_id` and `admission_id` to `students` (old
  rows backfilled from their linked registration/admission), and the
  `admin_add_student()` RPC (admin/ustaza). The RPC validates the same fields as
  the registration form, creates the `student_registrations` row with the next
  `IIM-REG-#######` number, generates the next `IIM-ADM-#######` Admission ID,
  and inserts the student with the batch's next roll (`next_student_roll()`) if
  no roll is given. A `students_sync_link_fields` trigger also fills these new
  columns for students created by the landing-page admission flow
  (`complete_admission_record`), keeping the Students page data complete.
- Students page is now purely for students: heading renamed to "স্টুডেন্ট", the
  batch-management shortcut button removed, and the new/edit dialog now uses
  the shared registration-modal design. The "নতুন" form collects all
  registration fields (name, roll, phone, WhatsApp, Facebook, institution,
  referral, secret PIN); saving calls `admin_add_student` and shows the
  generated Registration No., Admission ID and roll. The student list shows the
  Registration No. / Admission ID and the search matches them.
- Direct add now also takes the **admission fee** and **payment status**
  (Received/Pending). `admin_add_student` stores a `student_admissions` row with
  those values (payment method `direct`); when the referral ID matches a
  marketing profile, `marketing_ledger()` credits the referrer's percentage
  automatically, and once `received` the fee counts in `admin_expense_report()`
  with the commission deducted and the remainder going to the main expense fund.
- The student add/edit modal's phone and WhatsApp fields now use the shared
  `PhoneInput` (intl-tel-input) widget and validation, the same as the dashboard
  registration modal (country selector, per-country validation, inline field
  errors); `admin_add_student` accepts `p_phone_country` /
  `p_whatsapp_country`, and `js/main.js` loads `js/phone-input.js` as a student
  view dependency.
- WhatsApp number or Facebook profile link is now mandatory (at least one) on
  the dashboard registration modal (new and edit), the Students page add/edit
  modal, and in SQL (`admin_register_student` in `sql/student-registrations.sql`,
  `admin_add_student` in `sql/students.sql`). The landing-page registration form
  and public `register_student` RPC already enforced this.

### Reports page modals use the registration-modal design

- `dashboard/reports/reports.js`: the ustaza picker and the report detail view
  no longer open the bottom sheet. Both now use `openCenteredModal` on
  `confirmHost` with `registration-backdrop`, a `.modal-card.registration-modal`
  card, `.modal-close`, an `<h3>` header, a scrollable
  `.registration-modal-body`, and a fixed `.modal-actions` footer (copy, edit,
  delete and close buttons moved into the footer). Deleting a report closes the
  view modal before the shared confirm dialog opens.
- The report detail modal is wider on desktop (`.report-modal`, max 820px) and
  its footer buttons stay on one row; below 600px the buttons become icon-only
  with equal width and a centered icon. Added an `x` icon to `ICONS` in
  `js/main.js` for the footer close button.
- The ustaza picker modal drops the "সব উস্তাজা (ফিল্টার সরান)" row; the same reset
  is now an icon-only clear-filter button (`filterOff` icon) placed to the right
  of the search field, highlighted when one or more ustazas are selected.
  Marketing leaders/members (`marketing-leader`, `marketing-member`) and `staff`
  members are filtered out of the picker's name list (and from the attendance
  page's উস্তাজার নাম selector), so they never appear in the Ustaza category.
- The report "কপি করুন" button now copies every attendee of that report
  (`present_ids`, with their পড়া marks), not only the students the current user
  ticked. Copy is enabled for: admins (any report), the ustaza who submitted the
  report (`created_by` or her mark entries in `marks`), and the batch head
  (`batches.primary_ustaza_id`) for any report of her batch; other users get a
  disabled button with a hint.

### Single-madrasa schema — madrasa unique ID removed

- One madrasa is managed now, so the `madrasas` table, `invite_code` and every
  `madrasa_id` column are removed from all tables, indexes/constraints, RPCs,
  RLS policies, triggers and the dashboard/registration UI.
- `public.institution` (single row, `id = 1`) stores the institution name;
  `institution_status()` reports it and `setup_institution(p_name)` replaces
  `create_madrasa()` for the first-time setup. The admin panel renames the
  institution directly (admin-only RLS).
- `sql/supabase-schema.sql` converts an existing multi-madrasa database in
  place without data loss: it moves the madrasa name to `institution`, drops
  the old madrasa-scoped functions/policies/columns and the `madrasas` table.
  `sql/single-institution.sql` is removed.
- Registration forms no longer ask for an invite code: `register_ustaza` and
  `register_marketing_member` lose `p_invite_code`; `check_*_invite_code`,
  `join_madrasa_by_code`, `rotate_invite_code`, `institution_id()` and
  `_ustaza_default_madrasa()` are removed. Notifications are global (Realtime
  no longer filters by `madrasa_id`); JS RPC calls and queries drop
  `p_madrasa_id` / `madrasa_id`.
- `expense_settings` becomes a single-row table (`id = 1`); membership,
  profile, marketing and result-sheet unique keys drop the madrasa part.

### Ustaza profile shows marketing income in the total balance

- `sql/expenses.sql`: new internal `_ustaza_income_totals()` combines the
  ustaza's hadiya share (admission + monthly) with her marketing commission
  from `marketing_ledger()`; withdrawals and pending requests from both the
  ustaza and marketing systems are subtracted. `my_ustaza_income()` now returns
  `totals.marketing_earnings` / `totals.marketing_pending`, the combined total
  and available balance, plus `marketing_earnings` /
  `marketing_pending_earnings` lists and combined request/withdrawal histories.
  `request_ustaza_withdrawal()` and `admin_process_ustaza_withdrawal_request()`
  validate against this combined balance.
- `sql/marketing.sql`: `request_marketing_withdrawal()` rejects an `ustaza`
  (she withdraws her combined balance from the profile, so the same money
  cannot be requested twice); `admin_process_marketing_withdrawal_request()`
  also checks the combined ustaza balance when approving an old ustaza request.
- Profile page: for an ustaza, "আপনার আয়" shows a "মার্কেটিং থেকে আপনার আয়"
  section (received and pending commission), combined totals and history, and
  the marketing info card is shown whenever the user has a marketing profile.
  Marketing page: an ustaza sees marketing-only earnings and a note/button to
  open the profile instead of a separate withdrawal form.

### Marketing registration link on the login page

- `login/index.html` now shows a "মার্কেটিং মেম্বার? রেজিস্ট্রেশন" link
  (`marketing-register/`) below the ustaza registration link.

### Security and data-integrity fixes (full-project audit)

- Marketing approval: `admin_sync_marketing_member_accounts()` now creates the
  `marketing-member` membership only for `approved` applications, so pending
  applicants no longer get dashboard access. `sql/marketing.sql` also removes
  the memberships that older sync runs created for unapproved rows, and
  `admin_purge_marketing_member()` refuses to delete non-marketing members
  (Admin/উস্তাজা/Staff) — the `/dashboard/marketing-members/` page hides that
  action for them too.
- Server-side CAPTCHA: new repeatable `sql/registration-security.sql` adds
  `private.registration_security` and `_turnstile_verify()`, which validates the
  Turnstile token against Cloudflare from the six public registration RPCs
  (`register_student`, `register_admission`, `register_hadiya`,
  `register_ustaza`, `register_staff`, `register_marketing_member`). The check
  stays off until a secret is saved (setup steps in README and the SQL header).
  The same file adds `_throttle_limit()`; registration/admission/hadiya are
  rate-limited per phone, registration id and admission id, and the three
  OTP forms per email.
- Notification privacy: `notifications` SELECT now requires the caller's role
  to be in the row's `audience` (Admin-only hadiya/attendance/note rows were
  readable by every member); cleanup runs only after the membership check, and
  `mark_notifications_read()` checks the same audience.
- Over-exposure: `student_admissions` (payment/account details) and
  `result_sheets` / `result_sheet_students` / `result_marks` are now readable
  only by staff (Admin/Ustaza/Staff); marketing roles can no longer read them
  directly through the API.
- Attendance links: link info no longer returns the phone prefix or names of
  unsubmitted students; wrong-PIN limits now count per student roll and per
  link (client-supplied device ids can no longer reset the limit), and
  `link_create()` cleans expired links only after auth/role checks.
- Stored XSS: `/dashboard/attendance/` renders the locking ustaza name with DOM
  nodes instead of `innerHTML`.
- Profile payout: `upay` is accepted by the `ustaza_profiles.payout_operator`
  CHECK and validator, so saving the profile with উপায় payout no longer fails.
- Data integrity: an `admitted` registration flag set without a student row no
  longer blocks a later admission (`create_admission_pending` clears the stale
  flag); deleting an ustaza/staff profile also removes their role membership;
  batch lead/assistant pickers list only `ustaza` members, and the expense
  report/payslips allocate principal/assistant shares only to current ustazas
  (Admin/Staff assignments stay in the other fund instead of being stranded).
- Migrations: `register_ustaza` / `register_marketing_member` accept an
  optional invite code in their own files, matching `single-institution.sql`, so
  re-running marketing/ustaza SQL no longer breaks the public forms. README now
  lists the correct run order (marketing before expenses) and all SQL files.

### Income distribution and expense tracking (admission + monthly hadiya)

- `sql/expenses.sql` (new, repeatable; run after `sql/hadiya.sql`): added
  `expense_settings` (admin-editable distribution percentages; defaults — admission
  hadiya: IT 10%, principal ustaza 15%, assistant ustazas 15% split equally;
  the referrer's marketing commission is taken from the existing marketing
  profile percentage (`marketing_ledger` direct + leader share) and the rest
  goes to the other fund; monthly hadiya: principal ustaza 20%,
  assistant ustazas 40% split equally, IT 25%, rest to other fund) and
  `expense_other_spends` (admin-recorded spending from the other fund), both with
  admin-read RLS and RPC-only writes. Added `_expense_assistants()` and
  `ustaza_income_rows()`; replaced `ustaza_hadiya_earnings()` and
  `my_ustaza_income()` so each ustaza sees only their own share from both received
  admission hadiya and verified monthly hadiya (principal percent or equal share
  of the assistant pool; leftover cents and unassigned shares go to the other
  fund). Replaced `request_ustaza_withdrawal()` and
  `admin_process_ustaza_withdrawal_request()` to use the new calculation (locking
  the membership row). Added admin-only `admin_save_expense_settings()`,
  `admin_expense_report()` (totals, per-head and batch-wise distribution, other
  fund, spends), `admin_add_expense_other_spend()` (capped at the other-fund
  balance) and `admin_delete_expense_other_spend()`. The per-ustaza
  `ustaza_hadiya_shares` percentage from `sql/hadiya.sql` is superseded and no
  longer used (table/RPC kept for compatibility).
- Income distribution update: removed the fixed 50% admission marketing percentage
  from `expense_settings` / `admin_save_expense_settings` (now a 7-argument
  function; old column and 8-argument overload dropped) and from the
  `/dashboard/expenses/` settings form. Admission marketing is now the referrer's
  actual commission from the existing marketing profile system (`marketing_ledger()`
  direct + leader team share), and the remainder goes to the other fund. Bumped
  `ASSET_VERSION` to `20261223h` and `main.js?v=20261223h` in all 21 shells.
- Added `/dashboard/expenses/` (`index.html`, `expenses.js`, `expenses.css`):
  admin income and expense tracking page with summary cards, per-head admission
  and monthly hadiya breakdown, batch-wise table, other-fund spends list, a shared
  `registration-modal` percentage form and a shared `registration-modal` spend
  form (with the shared `dateField`).
- `/dashboard/profile/` (`profile.js`, `profile.css`): the ustaza "আপনার আয়" card
  now shows income from both admission and monthly hadiya with the configured
  principal/assistant rules, batch-wise split (principal or assistant role) and a
  pending-requests stat.
- `/dashboard/ustaza/` (`ustaza.js`): removed the per-ustaza hadiya share percent
  field and view row (percentages are set on the হিসাব ও খরচ page for all ustazas).
- `/dashboard/hadiya/` (`hadiya.js`): withdrawal request hint now mentions both
  admission and monthly hadiya.
- `js/main.js`: added the admin-only `expenses` tab ("হিসাব ও খরচ", `wallet`
  icon) and its view asset; bumped `ASSET_VERSION` to `20261223g` and
  `main.js?v=20261223g` in all 21 shells.

### Ustaza hadiya income and withdrawal requests

- `sql/hadiya.sql` (part 3, reusable): added `ustaza_hadiya_shares` (each ustaza's
  hadiya share percentage, 0–100, admin-set via `admin_set_ustaza_hadiya_share`),
  `ustaza_withdrawals` (paid withdrawals) and `ustaza_withdrawal_requests`
  (`pending`/`approved`/`rejected`, own-or-admin read RLS); plus `ustaza_hadiya_earnings()`
  (verified hadiya of batches where the ustaza is primary or assistant × their share
  percent), `my_ustaza_income()` (own share only — no full batch accounts), 
  `request_ustaza_withdrawal()` (validated against the available balance, pending
  requests included), `admin_ustaza_withdrawal_requests()` and
  `admin_process_ustaza_withdrawal_request()` (approve records the payment and completes
  the request, reject cancels).
- `/dashboard/profile/` (`profile.js`, `profile.css`): ustaza members see an "আপনার আয়"
  card with their own share percent, total income, withdrawn, available amount,
  batch-wise income (their own share only), request history and a shared
  `registration-modal` "টাকা তোলার অনুরোধ" form.
- `/dashboard/ustaza/` (`ustaza.js`): the admin edit modal has a "হাদিয়ায় উস্তাজার অংশ (%)”
  field (saved via `admin_set_ustaza_hadiya_share`); the view modal shows the percent.
- `/dashboard/hadiya/` (`hadiya.js`, `hadiya.css`): added an "উস্তাজার উত্তোলন অনুরোধ" card
  where admin sees requests with payout info and completes them after paying (or rejects).
- Bumped `ASSET_VERSION` to `20261223f` and `main.js?v=20261223f` in all 20 shells.

### Hadiya submission management in the dashboard

- `sql/notifications.sql`: added `notify_new_hadiya()` and the
  `hadiya_submissions_notify_trg` AFTER INSERT trigger on `hadiya_submissions` (guarded
  for installs where the hadiya migration is not applied yet). Each new landing-page
  hadiya submission creates a notification (`event = 'hadiya.created'`, route `hadiya`,
  body with student name, hadiya ID, Admission ID, batch, month, amount and payment
  method) for the `admin` audience only; the bell badge and device notification work
  through the existing notification system. `dashboard/notifications/notifications.js`
  shows the new `gift` icon for `hadiya.created` and mentions হাদিয়া in its subtitle;
  clicking the notification opens `/dashboard/hadiya/`.

- Added the admin-only `/dashboard/hadiya/` feature (`dashboard/hadiya/index.html`,
  `hadiya.js`, `hadiya.css`): lists the landing-page `hadiya_submissions` with the
  student name (resolved via `student_admissions` → `student_registrations`), Admission
  ID, batch, month, payment method, account, Trx ID, amount, status and time; totals
  for total / pending / verified / rejected / verified amount; search; a verified↔pending
  switch (`admin_set_hadiya_status`), a shared `registration-modal` details card, a
  shared `registration-modal` edit dialog (month, payment method, account, Trx ID, amount,
  opinion, status — `admin_update_hadiya` + `admin_set_hadiya_status`) and delete confirm
  (`admin_delete_hadiya`). Includes a batch-wise view: a searchable "ব্যাচ অনুযায়ী দেখুন"
  field (shared `BDGeo.searchSelect` combobox, loaded via the `js/bd-geo.js` view dependency;
  type the batch name to search and pick) lists every batch that has hadiya submissions
  with its count, filters the list and recalculates the totals for the selected batch
  (search works inside the batch). In `hadiya.css` the combobox result list is positioned
  absolutely so opening it on focus does not push the neighbouring search field down.
  Wired into `js/main.js` (`TABS`, admin `visibleTabs`, `VIEW_ASSETS`, new `gift` icon).
- `sql/hadiya.sql`: added `updated_at`, `verified_at` and `verified_by` columns plus the
  shared `set_updated_at()` trigger on `hadiya_submissions`, and the admin-only RPCs
  `admin_update_hadiya`, `admin_set_hadiya_status` (`pending`/`verified`/`rejected`) and
  `admin_delete_hadiya`. The file remains repeatable.
- Bumped `ASSET_VERSION` to `20261223b` and `main.js?v=20261223b` in all dashboard/login
  shells; added the new hadiya shell.

### Ustadha and Staff registration kept separate

- Restored the Ustadha Registration flow as its own system: public
  `ustaza-register/` page (name, education, phone, WhatsApp, Facebook, payout,
  district/upazila, password; invite code now optional for the single
  institution) and admin-only `dashboard/ustaza/` page using `ustaza_profiles`
  / membership role `ustaza` / RPCs `check_ustaza_email`, `register_ustaza`,
  `admin_save_ustaza`, `admin_set_ustaza_approved`, `admin_delete_ustaza`.
- Staff Registration is separate: `staff-register/` page, `dashboard/staff/`
  page, `staff_profiles` table, membership role `staff`, and `check_staff_email`,
  `register_staff`, `admin_save_staff`, `admin_set_staff_approved`,
  `admin_delete_staff`. Both follow the same two-step OTP + admin-approval
  workflow; login/landing link to both; `/register/` redirects to
  `/ustaza-register/`.

### Single-institution refactor + Staff Registration

- Added `sql/single-institution.sql` (run after `sql/profile.sql`):
  consolidates all existing madrasas and their `madrasa_id` data into the
  earliest institution without data loss (merging duplicate memberships,
  `ustaza_profiles` and `marketing_members`/`marketing_profiles` rows, renaming
  conflicting batch names and result slugs), adds `institution_id()` and
  `institution_status()`, makes `create_madrasa()` a one-time bootstrap that
  cannot create rival institutions, makes `_ustaza_default_madrasa()` return the
  single institution, and updates `register_ustaza` / `register_marketing_member`
  / `check_marketing_member_email` so the invite code is optional. All existing
  tables, RLS policies and RPC signatures remain compatible.
- Added `sql/staff-registration.sql` (run after `sql/single-institution.sql`):
  `staff_profiles` table and role `staff`, `_staff_profile_validate`, public
  `check_staff_email` / `register_staff` (email OTP verified, pending approval)
  and admin-only `admin_save_staff` / `admin_set_staff_approved` /
  `admin_delete_staff`. Staff data is separate from `ustaza_profiles` / role
  `ustaza`; Ustadha Registration stays unchanged.
- Added the Staff Registration system following the same two-step workflow as
  the former Ustaza Registration (email OTP -> form -> password set -> admin
  approval -> login):
  - `staff-register/` (`index.html`, `staff-register.js`, `staff-register.css`):
    collects only necessary staff information — full name, designation/role,
    educational qualification, phone, WhatsApp, district/upazila and password.
    Facebook link and payout/bank fields were removed from the public form; no
    invite code; success screen links to login (no auto-login).
  - `dashboard/staff/` (`index.html`, `staff.js`, `staff.css`): admin-only staff
    list/approval/view/edit/delete page with designation display and legacy
    ustaza payout/Facebook details shown only when present.
  - `register/index.html` redirects to `/ustaza-register/`; the existing
    `/ustaza-register/` and `/dashboard/ustaza/` pages remain active and separate
    for ustadhas (own `ustaza_profiles` table, role `ustaza`, invite code optional).
- Single-institution UI: `js/main.js` replaces the create/join-madrasa workspace
  setup with a one-time institution bootstrap / staff access guidance screen,
  adds the `staff` dashboard tab and view assets; `dashboard/admin/admin.js`
  removes the invite-code card and rotate action (institution name and Admins
  list remain); `marketing-register/` no longer asks for an invite code; landing
  footer and login page link to `/staff-register/`.
- Bumped `ASSET_VERSION` to `20261223a` and `main.js?v=20261223a` in all 19
  dashboard/login shells; added staff asset versions and updated docs.

### Marketing member profile shows all registration information

- `sql/profile.sql`: `get_my_profile` now looks up the caller's own
  `marketing_members` row (by `user_id`, or by email while unlinked) and merges
  it into `profile` — full_name, email, phone, whatsapp, facebook_link,
  payout_operator, payout_number, upazila, district and `social_profile` — for
  any field missing/empty in `ustaza_profiles`, and returns the row as
  `marketing_member`. `save_my_profile` accepts `upay` as a mobile payout
  operator alongside bkash/nagad/rocket, mirrors the saved values back to the
  caller's `marketing_members` row (bank payout left untouched there) and
  returns `social_profile` in the response so the page keeps it after saving.
- `dashboard/profile/profile.js`: added the 'সোশ্যাল মিডিয়া প্রোফাইল নাম' row
  and `উপায় (Upay)` to `OP_LABELS`, the payout-operator select and the payout
  field label.
- `dashboard/marketing-members/marketing-members.js`: the admin View details
  modal for registered (non-synthetic) rows now also lists রেফারেল কোড,
  কমিশন শতাংশ and লিডার when a marketing profile exists.
- `ASSET_VERSION = '20261222k'` / `main.js?v=20261222k` in the 19 shells.

### Marketing approve button opens the member settings modal

- `dashboard/marketing-members/marketing-members.js`: the pending row's
  'অনুমোদন' button no longer uses a confirm dialog — it opens the shared
  `registration-modal` (`openCenteredModal` + `registration-backdrop`,
  `registration-modal-form`/`registration-modal-body`/`modal-actions`) titled
  "মার্কেটিং মেম্বার অনুমোদন" with:
  - সদস্যের প্রদর্শন নাম (টপবার/হাজিরায়) — required, defaulted from the
    registration
  - ভূমিকা — marketing member / marketing leader
  - রেফারেল কোড — optional (auto-generated when blank)
  - কমিশন শতাংশ (%) — 0–100, default 0
  - কোন লিডারের অধীনে — optional leader select (hidden for leaders)
  Saving calls `admin_set_marketing_member_approved` (approval + membership +
  auth user link), updates `memberships.full_name` for the top bar/attendance
  and calls `admin_set_marketing_profile` with the chosen role, referral code,
  commission percentage and leader — completing the approval. If no auth
  account exists for the email, approval is still saved and a toast explains
  the role/commission can be set later.
- `ASSET_VERSION = '20261222j'` and `main.js?v=20261222j` in the 19 shells.

### Marketing member registration now follows the ustaza flow

- `marketing-register/index.html`: step 2 gained the required **ইনভাইট কোড**
  (`#mmInviteInput`, hint `#mmInviteHint`) and **পাসওয়ার্ড** / **পাসওয়ার্ড নিশ্চিত করুন**
  (`#mmPassword`, `#mmPasswordConfirm`) fields; the success view now shows
  "আরেকটি আবেদন করুন" as a secondary button and a primary `লগইন` button
  (`#mrGoLogin` → `../login/`) at the bottom.
- `marketing-register.js`: invite code validation + live `check_marketing_invite_code`
  check, password/confirm validation, `setAccountPassword` (`PUT /auth/v1/user`
  with the step-1 token) before `register_marketing_member`, which now receives
  `p_invite_code`; no auto-login (nothing stored in localStorage).
  `marketing-register.css?v=20261222f`, `marketing-register.js?v=20261222f`.
- `sql/marketing.sql`: `marketing_members.approved` (boolean, default false, old
  rows with a membership backfilled to true) and a `marketing members read own`
  policy; new anon RPC `check_marketing_invite_code(p_code)`; `register_marketing_member`
  takes a new last parameter `p_invite_code`, resolves the madrasa from the
  invite code, no longer inserts the membership (12-arg overload dropped, grant
  updated); new admin RPC `admin_set_marketing_member_approved(p_id, p_approved)`
  that creates/removes the `marketing-member` membership (linked by user_id or
  email) on approval/revocation.
- `dashboard/marketing-members`: pending rows show a amber 'অপেক্ষমাণ' badge and
  an 'অনুমোদন' button (`admin_set_marketing_member_approved`); the View details
  modal shows a 'স্ট্যাটাস' row.
- `js/main.js`: the no-membership approval-wait screen
  (`loadPendingApprovalProfile`) now checks `marketing_members` as well as
  `ustaza_profiles`. `ASSET_VERSION = '20261222i'` / `main.js?v=20261222i`
  (19 shells).

### Font weights are now Light (300) and Bold (700) only

- Replaced the substituted Regular-as-100 face with the real **Hind Siliguri
  Light (300)** woff2 files from Google Fonts (`HindSiliguri-300.woff2`,
  `HindSiliguri-300-Latin.woff2`, `HindSiliguri-300-LatinExt.woff2`;
  `usWeightClass = 300`, name "Hind Siliguri Light"); the temporary
  `HindSiliguri-100*.woff2` files are deleted. Bold (700) is unchanged.
- Every `font-weight: 100` (CSS rules, inline JS styles, `--bs-body-font-weight`,
  the `.bi::before` Bootstrap Icons override, `font-weight: 100 !important` font
  utilities) is now `300`; all preload links point at the `-300` files.
- Asset versions: `tokens.css?v=20261222k` (23 pages), `main.css?v=20261222c`
  (19), `landing.css?v=20261222e` (3), `intro.css?v=20261222a` (21),
  `ustaza-register.css?v=20261222h`, `marketing-register.css?v=20261222e`,
  `results.css?v=20261222d`, `ASSET_VERSION = '20261222h'` and
  `main.js?v=20261222h` (19 shells).

### Removed the Regular (400) font face — only 100 and 700 remain

- Root cause of the lingering "Regular": the three woff2 files loaded for
  weight 100 (`HindSiliguri-Regular*.woff2`) were genuine Regular faces —
  OS/2 `usWeightClass = 400`, names "Hind Siliguri Regular" — so the rendered
  face was Regular even though CSS said `font-weight: 100`.
- Rewrote those faces with fontTools to weight 100 (`OS/2.usWeightClass = 100`,
  `fsSelection` regular bit, name IDs 2/4/6/17 → "100" / "Hind Siliguri 100" /
  "HindSiliguri-100") and renamed them to `assets/fonts/HindSiliguri-100.woff2`,
  `HindSiliguri-100-Latin.woff2`, `HindSiliguri-100-LatinExt.woff2` (glyph
  outlines unchanged). Deleted the old `HindSiliguri-Regular*.woff2` files.
- `css/base/tokens.css`: `@font-face` URLs point at the `-100` files;
  added `html .bi::before, html .bi::after { font-weight: 100 !important; }`
  (Bootstrap Icons ships `.bi::before { font-weight: 400 !important }`, which
  left the landing page's icons at 400).
- Removed characters that are missing from Hind Siliguri (✓, ✕ → they fell
  back to system "Segoe UI Symbol Regular") on the ustaza flows: modal close
  buttons use `×` (covered by the Latin subset) and the approve/save/copy
  toasts in `dashboard/ustaza/ustaza.js` / `js/main.js` no longer append ✓.
- All 24 pages with preload links now preload `HindSiliguri-100*.woff2`;
  `tokens.css?v=20261222j`, `ASSET_VERSION = '20261222g'` and
  `main.js?v=20261222g` in the 19 shells.

### Font weights locked to 100/700 only

- `css/base/tokens.css`: added `font-synthesis: none` to `html, body` so the
  browser can never synthesise or substitute any weight other than the declared
  Hind Siliguri 100 and 700 faces; extended the control font rule with
  `optgroup` and `legend` (UA default 400) and an explicit
  `input::placeholder, textarea::placeholder { font-weight: 100 }`.
- `tokens.css?v=20261222i` in all 23 pages.

### Ustaza view modal shows the email

- `dashboard/ustaza/ustaza.js`: added an 'ইমেইল' row (`ustaza_profiles.email`, '—'
  when empty) to the View (👁) modal right after 'পূর্ণ নাম'; the list rows are
  unchanged.
- `ASSET_VERSION = '20261222f'` in `js/main.js` and `main.js?v=20261222f` in the
  19 dashboard shells.

### Ustaza success screen: invite code box removed

- `ustaza-register/index.html`: removed the "মাদরাসার ইনভাইট কোড" box (code,
  কপি button and the "কোড দিয়ে যোগ দিন" note) from the success view; the
  success view now shows only the congratulatory text, “আরেকটি আবেদন করুন”
  and the `লগইন` button.
- `ustaza-register/ustaza-register.js`: removed the `inviteBox` / `inviteCodeEl` /
  `inviteCopyBtn` refs, the copy handler and the success/again reset code.
- `ustaza-register/ustaza-register.css`: removed `.uz-invite` and
  `.uz-invite-code` (the `.uz-invite-input` field style stays).
- Versions: `ustaza-register.css?v=20261222g`, `ustaza-register.js?v=20261222j`.
  `register_ustaza` still returns `invite_code` in its JSON (now unused by the page).

### Ustaza view modal: click the payout number to copy it

- `dashboard/ustaza/ustaza.js`: in `openUstazaView` the payout number row
  (labelled 'পেআউট নাম্বার' or 'ব্যাংক হিসাব নাম্বার' depending on the operator)
  now renders a `copyableNumber()` button (`button.record-copy-btn` with a copy
  icon and `title="কপি করতে ক্লিক করুন"`) whose click calls `copyText(value)`,
  showing the existing 'কপি হয়েছে ✓' toast. Empty numbers still show '—'.
- `css/main.css`: `.record-copy-btn` styling (inline-flex button, hover/focus
  background, 15px brand-coloured copy icon).
- Versions: `main.css?v=20261222b` (19 pages), `ASSET_VERSION = '20261222e'` in
  `js/main.js` and `main.js?v=20261222e` in the 19 dashboard shells.

### Ustaza list/view: account-linkage lines removed

- `dashboard/ustaza/ustaza.js`: removed the list-row note
  'প্রোফাইল লিংকড সদস্য (অ্যাকাউন্ট আছে) · অনুমোদিত' and the View modal's
  'অ্যাকাউন্ট' row ('লিংকড সদস্য (অ্যাকাউন্ট আছে)' / 'অ্যাকাউন্ট নেই (পাবলিক
  রেজিস্ট্রেশন)'). Status badges and the rest of the View details are unchanged.
- `ASSET_VERSION = '20261222d'` in `js/main.js` and `main.js?v=20261222d` in the
  19 dashboard shells.

### Ustaza registration: no auto-login after registering

- `ustaza-register/ustaza-register.js`: removed the post-OTP session persistence
  (`persistSession` / `supabase.auth.setSession`, `sessionSaved` state); the
  Supabase JS UMD bundle is no longer loaded on `ustaza-register/index.html`.
  Password setting still uses the in-memory step-1 token (`PUT /auth/v1/user`).
- `ustaza-register/index.html` success view: the `ড্যাশবোর্ডে যান` link is
  replaced by a `লগইন` button (`#uzGoLogin` → `../login/`) at the bottom, below
  the now-secondary “আরেকটি আবেদন করুন” button. After registering the applicant
  is signed out and logs in at `/login/` with the email + password from the form.
- `ustaza-register.js?v=20261222i`.

### Ustaza list shows details only in the View modal

- `dashboard/ustaza/ustaza.js`: removed the inline detail summary from each
  list row (education / phone / WhatsApp / payout number / upazila, district) and
  the now-unused `ustazaDetails()` helper. Rows keep the name, joined/registered
  time, incomplete/linked notes, status badges and actions; qualifications,
  phone, WhatsApp, payout details and district/upazila are visible only after
  pressing the View (👁) button, which opens the existing read-only profile
  modal (`openUstazaView`).
- `ASSET_VERSION = '20261222c'` in `js/main.js` and `main.js?v=20261222c` in the
  19 dashboard shells.

### OTP login removed — password login only

- `login/index.html`: removed the passwordless OTP form (`#otpForm`,
  `#otpLoginLink` / `#passwordLoginLink`) and the panels added for it
  (`#setPasswordForm`, `#approvalWait`); the page is back to the email + password
  form (`#loginForm`) and the registration link.
- `js/auth.js`: removed the whole OTP-login block from `initLogin`
  (`signInWithOtp` / `verifyOtp`, cooldown, error mapping, post-OTP set-password
  and approval-wait routing); `initLogin` now only does
  `signInWithPassword`. `js/auth.js?v=20261222e` (17 pages).
- Unaffected: the e-mail OTP is still used for e-mail **verification** during
  registration (`ustaza-register/`, `marketing-register/`) and for password
  changes in `dashboard/profile/`; unapproved ustazas who log in with their
  password still land on the "অনুমোদনের অপেক্ষায়" screen (`js/main.js`).
- Docs (`docs/architecture.md`, `README.md`) updated to describe password-only
  login.

### Ustaza registration: invite code field + password field

- `ustaza-register/index.html` step 2 gained:
  - **ইনভাইট কোড** (`#uzInviteInput`, required, uppercased, hint line
    `#uzInviteHint` shows `মাদরাসা: <name>` after a valid code), and
  - **পাসওয়ার্ড** / **পাসওয়ার্ড নিশ্চিত করুন** (`#uzPassword`,
    `#uzPasswordConfirm`, min 8 characters).
- `ustaza-register.js`: `validateInviteCode()` + `checkInviteCodeExists()`
  (calls the new `check_ustaza_invite_code` RPC on blur and before submit),
  `validatePassword()` / `validatePasswordConfirm()`, and `setAccountPassword()`
  which sets the password on the verified session (`PUT /auth/v1/user` with the
  step-1 access token) before `register_ustaza` is called; the payload now
  carries `p_invite_code`. `ustaza-register.css?v=20261222f`,
  `ustaza-register.js?v=20261222h`.
- `sql/ustaza-registration.sql`: new anon RPC
  `check_ustaza_invite_code(p_code)` → `{ ok, madrasa_name, message }`;
  `register_ustaza` takes a new last parameter `p_invite_code text default ''`,
  resolves the madrasa from that code (identity check + 'ইনভাইট কোড দিন।' /
  'ইনভাইট কোড সঠিক নয় — অ্যাডমিনের দেওয়া কোডটি দিন।' errors) instead of
  `_ustaza_default_madrasa()`, drops the 12-arg overload and updates the grant.

### OTP email troubleshooting: template docs + sharper rate-limit messages

- Documented in `README.md` ("Supabase Auth email (OTP) setup") and
  `docs/architecture.md` that **both** the "Magic link or OTP" and the
  "Confirm sign up" templates must include `{{ .Token }}`: Supabase sends
  "Confirm sign up" for new/unconfirmed addresses (default template has only a
  link), which is why the first email said "Follow the link below to confirm
  this email address…" and carried no code. Also noted Email OTP length 6,
  expiry 3600, the built-in 2-emails-per-hour project limit, the 60-second
  per-address cooldown and the custom SMTP recommendation.
- Rate-limit errors now distinguish the two Supabase limits instead of one
  generic message (`ustaza-register.js`, `marketing-register.js`, `js/auth.js`):
  60-second per-email cooldown → "নিরাপত্তার কারণে একই ইমেইলে ৬০ সেকেন্ডে একবারই
  কোড পাঠানো যায়…"; hourly built-in quota → "ইমেইল পাঠানোর ঘণ্টার সীমা শেষ
  (বিল্ট-ইন সার্ভিসে ঘণ্টায় ২টি)…".
- Asset versions: `auth.js?v=20261222d`, `marketing-register.js?v=20261222e`,
  `ustaza-register.js?v=20261222g`.

### Invite code on the ustaza form + OTP-login set-password gate + approval wait

- `sql/ustaza-registration.sql`:
  - `register_ustaza` now also returns `invite_code` (the default madrasa's
    `madrasas.invite_code`).
  - `admin_set_ustaza_approved(p_id, p_approved)` grants access: approving
    links the auth user (by `user_id`, or by `email` from `auth.users` when
    unlinked) and inserts a `memberships` row with role `ustaza` (`on conflict
    do nothing`), so an approved applicant reaches the dashboard; revoking
    deletes that `ustaza` membership (an `admin` role is left untouched) and
    returns `user_id` in the result.
- `ustaza-register/`: the success view shows a "মাদরাসার ইনভাইট কোড" box with
  the code and a কপি button (hidden when the RPC returns none, cleared on
  "আরেকটি আবেদন"); styles in `ustaza-register.css`
  (`ustaza-register.css?v=20261222e`, `ustaza-register.js?v=20261222f`).
- `login/index.html` + `js/auth.js`: after a successful OTP verify the card
  switches to a set-password form (`#setPasswordForm`, `updateUser({ password })`,
  min 8 chars + confirm). On success it checks `memberships` / `ustaza_profiles`:
  - member (admin approved before login) → `startApp()` → dashboard;
  - pending registration (`approved = false`, no membership) → `#approvalWait`
    message: "অ্যাডমিনের অনুমোদনের অপেক্ষা করুন।";
  - otherwise → `startApp()` as before.
  `js/auth.js?v=20261222c` (17 pages).
- `js/main.js`: when a signed-in user has no membership, `startApp()` now looks
  for a pending (`approved = false`) `ustaza_profiles` row for that user and
  renders an "অনুমোদনের অপেক্ষায়" card (again-check button + logout) instead of
  the workspace setup choice; `ASSET_VERSION = '20261222c'` and
  `main.js?v=20261222c` in the 19 dashboard shells.
- `dashboard/ustaza/ustaza.js`: approval toast mentions that the ustaza can now
  log in and enter the dashboard.

### Passwordless OTP login + ustaza registration linked to the auth account

- `login/index.html` / `js/auth.js`: the login page gained a passwordless
  "পাসওয়ার্ড ছাড়া OTP দিয়ে লগইন" mode (`#otpForm`). It copies the email from the
  password form, sends a code with
  `auth.signInWithOtp({ email, options: { shouldCreateUser: false } })` (existing
  accounts only), shows a 60-second resend cooldown, then signs in with
  `auth.verifyOtp({ type: 'email', email, token })`; `#passwordLoginLink`
  switches back. Errors are mapped to Bengali (unknown account, rate limit,
  expired code, wrong code).
- `js/auth.js` is referenced as `?v=20261222a` in all 17 pages that load it.
- `sql/ustaza-registration.sql`: `register_ustaza` now stores
  `user_id = auth.uid()` on the new `ustaza_profiles` row, so the verified auth
  account owns the registration; a `unique_violation` on `(madrasa_id, user_id)`
  raises 'এই ইমেইলে আগেই একটি অ্যাকাউন্ট আছে — লগইন করুন।'.
- `ustaza-register/index.html` loads the Supabase JS UMD bundle;
  `ustaza-register.js` persists the session after the step-1 verify
  (`setSession` with the access/refresh tokens from `/auth/v1/verify`) so the
  applicant stays signed in, and the success view shows a
  `ড্যাশবোর্ডে যান` link (`../dashboard/`) when the session was saved. Asset
  version `ustaza-register.js?v=20261222e`.

### Searchable district/upazila picker on the public registration forms

- `ustaza-register/` and `marketing-register/` now use the reusable
  `BDGeo.searchPair` component from `js/bd-geo.js` (the same searchable
  district/upazila pickers the dashboard profile, ustaza and marketing-member
  forms use) instead of the plain `<select>` dropdowns filled by
  `BDGeo.initPair`.
- `index.html`: the `uzDistrict` / `uzUpazila` and `mmDistrict` / `mmUpazila`
  selects became `#uzDistrictSlot` / `#uzUpazilaSlot` and `#mmDistrictSlot` /
  `#mmUpazilaSlot` containers; labels now point at `…DistrictInput` /
  `…UpazilaInput`, which the script assigns to the component inputs.
- JS: `initGeoSelects()` mounts the pair once and keeps a `geoPair` reference;
  `geoValue('district'|'upazila')` feeds the RPC payload; `validateDistrict()` /
  `validateUpazila()` read the component value and mark its input `is-invalid`;
  `onChange` clears those errors; `resetGeo()` replaces the reset call on
  "আরেকটি আবেদন" (clears both values, empties the upazila list, disables it and
  clears the errors).
- CSS: page-scoped overrides in `marketing-register.css` / `ustaza-register.css`
  theme the injected `.bdgeo-input`, `.bdgeo-caret`, `.bdgeo-list` and
  `.bdgeo-opt` rules to the form fields (`--field`, `--line`, `--tint`,
  `--brand`, invalid/valid borders) in light and dark mode.
- Asset versions: `marketing-register.css/js?v=20261222d`,
  `ustaza-register.css/js?v=20261222d`.

### intl-tel-input country selector: theme + search focus ring

- The country dropdown now follows the browser's light/dark mode on every page
  from one shared rule set in `css/base/tokens.css` (loaded by all pages): the
  v29 variables `--iti-country-selector-bg`, `--iti-border-color`,
  `--iti-icon-color` and `--iti-hover-color` map to the `:root` palette tokens
  (`--surface`, `--line`, `--ink-soft`, `--ink`, `--focus`), and the search
  wrapper/input/placeholder/country text use those tokens too.
- Removed the duplicated, partly stale per-page copies: the old v17 names
  (`--iti-dropdown-bg`, `.iti__dropdown-content`) in
  `marketing-register.css` / `ustaza-register.css` (which left the menu white
  in dark mode), and the dark-only blocks in `css/landing.css` (`html.landing`)
  and `css/main.css`.
- Search-bar focus ring: replaced the 3px outline + 2px offset that was drawn
  outside the field (`.iti .iti__search-input:focus-visible` in `css/main.css`
  and the generic `:focus-visible` rules) with
  `outline: none; box-shadow: inset 0 0 0 2px var(--focus)` on
  `.iti .iti__search-input:focus, :focus-visible`, so the ring hugs the inside
  of the search field instead of looking larger than it.
- Asset versions: `tokens.css?v=20261222h` (23 pages), `landing.css?v=20261222d`,
  `main.css?v=20261222a` (19 dashboard shells),
  `marketing-register.css?v=20261222c`, `ustaza-register.css?v=20261222c`.

### Refined pre-OTP rule: only verified accounts with a membership are blocked

- `check_marketing_member_email` (`sql/marketing.sql`) and
  `check_ustaza_email` (`sql/ustaza-registration.sql`) now read the auth user's
  `email_confirmed_at` and only return the 'এই ইমেইলে আগেই একটি অ্যাকাউন্ট আছে —
  লগইন করুন।' block when that email is **verified** and the user already has a
  `memberships` row.
- An auth user whose email is still unverified gets `available=true`, so an OTP
  is sent and they can finish the verification.
- A verified email with no membership (no account yet) also gets
  `available=true` and continues to step 2 to create the registration/account.
- The role-specific duplicate checks stay first: `marketing_members` /
  `ustaza_profiles` rows are still blocked with their own messages.

### Pre-OTP email check now also blocks existing Supabase Auth accounts

- `check_marketing_member_email` (`sql/marketing.sql`) and
  `check_ustaza_email` (`sql/ustaza-registration.sql`) now also look up
  `auth.users` (`lower(email)`) after their own registration-table check and
  return `available=false` with 'এই ইমেইলে আগেই একটি অ্যাকাউন্ট আছে — লগইন করুন।'
  when an account already exists for that email. The forms show that message on
  the email field and send no OTP.
- Order of the checks: marketing-member registration / ustaza profile first
  (role-specific message), then existing auth account, otherwise OTP is sent.

### Check the email before sending the OTP (marketing + ustaza registration)

- Both registration forms now ask the database whether the email already has a
  registration **before** requesting the OTP, and do not send an OTP when it
  does.
- `sql/ustaza-registration.sql`: new anon-callable `check_ustaza_email(p_email)`
  RPC (`ok` / `available` / `message`), same shape as the existing
  `check_marketing_member_email` in `sql/marketing.sql` — returns
  `available=false` with 'এই ইমেইল দিয়ে আগেই উস্তাজা রেজিস্ট্রেশন করা হয়েছে।'
  when `ustaza_profiles` already has that email for the default madrasa.
- `ustaza-register/ustaza-register.js` calls `check_ustaza_email` and
  `marketing-register/marketing-register.js` calls
  `check_marketing_member_email` right after the step-1 CAPTCHA check; when the
  response is not `available`, the message is shown on the email field, the
  next button is re-enabled and `POST /auth/v1/otp` is never called.
- While the error is shown, email blur re-validation keeps it (new
  `blockedEmail` / `blockedEmailMsg` state) so clicking elsewhere no longer
  wipes the message; changing the email, 'ইমেইল পরিবর্তন', 'পরিবর্তন' and
  'আরেকটি আবেদন' clear it.
- Asset versions: `marketing-register.js?v=20261222c`, `ustaza-register.js?v=20261222c`.

### International phone numbers for ustaza registration, dashboard form and profile

- `js/phone-input.js` gained `INTERNATIONAL_PHONE_REGEX` (E.164),
  `cleanPhoneString()`, `isValidPhone(iti, ready, value)` (any country — BD
  numbers still follow the BD rule, other countries use intl-tel-input/E.164)
  and `storagePhone(iti, input)` (BD → `01XXXXXXXXX` as before, other countries
  → `+<country code><number>`).
- `ustaza-register/ustaza-register.js`: `phoneAccepted()` / `phoneNormalized()`
  now use those shared helpers instead of the Bangladesh-only (`iso2 === 'bd'`)
  check, so মোবাইল ও WhatsApp accept numbers from any country; bKash/Nagad/Rocket
  payout numbers stay Bangladeshi (they are BD mobile wallets).
- `dashboard/ustaza/ustaza.js`: `validPhone()` accepts any country, new
  `validBdPhone()` is used for the wallet payout field, and `phoneOut()` returns
  the storage format (BD local / E.164 international).
- `dashboard/profile/profile.js`: `validPhone()` for phone/WhatsApp (optional
  fields), `validBdPhone()` for wallet payouts, and `save_my_profile` now
  receives `phoneOut()` values instead of the raw input text (which held the
  national digits without the dial code).
- `sql/ustaza-registration.sql`: new `_normalize_phone(text)` helper — existing
  Bangladeshi formats still normalise to `01XXXXXXXXX` (so old rows keep
  matching), other numbers are stored as E.164 (`+...`, 7–15 digits), anything
  else returns null; `_ustaza_profile_validate` uses it for phone and WhatsApp.
  `sql/profile.sql` (`save_my_profile`) uses `_normalize_phone` for phone and
  WhatsApp too. Wallet payout numbers keep `_normalize_bd_mobile`.
- Asset versions: `js/phone-input.js?v=20261222b` (index, marketing-register,
  ustaza-register) and `ASSET_VERSION = '20261222a'` in `js/main.js` plus all
  dashboard shells (`main.js?v=20261222a`).

### Ustaza registration: email OTP verification (two-step wizard)

- `ustaza-register/index.html` is now a two-step wizard like
  `marketing-register/`: new `uz-steps` indicator (১ ইমেইল যাচাই / ২ তথ্য পূরণ),
  `#uzStep1` with `uzEmail` + CAPTCHA beside the smaller "যাচাইকরণ কোড পাঠান"
  button (`uz-send-row` / `uz-send-btn`, 157×37 px, wraps full-width under
  420 px), a code block (`uzCode`, `uzVerifyBtn`, `uzResendBtn`,
  `uzEditEmailBtn`) and `#uzStep2` holding the existing fields behind a
  "যাচাইকৃত ইমেইল" banner (`uzVerifiedEmail`) with a `পরিবর্তন` button; the
  second Turnstile widget (`uz-submit-captcha`) gates the final submit. The
  intro copy and "যা যা হাতের কাছে রাখবেন" list now mention the email address.
- `ustaza-register/ustaza-register.js` gained the step-1 auth flow
  (`POST /auth/v1/otp` → `POST /auth/v1/verify`, 60s resend cooldown, verified
  `emailToken` kept in memory), per-step Turnstile scoping
  (`turnstileWrap(1|2)`, `getTurnstileToken(wrap)`, `setTurnstileError(msg, wrap)`,
  `resetTurnstile(wrap)`), and `submitRegistration()` now sends `p_email` and
  calls `register_ustaza` with the verified session's Bearer token. A rejected
  verification or an already-registered email sends the user back to step 1
  with the message on the email field, mirroring `marketing-register.js`.
- `sql/ustaza-registration.sql` adds a nullable `email` column with a partial
  unique index (`ustaza_profiles_madrasa_email_key`) and rewrites
  `register_ustaza` to take `p_email` first, validate the address, require
  `auth.uid()` with a matching `auth.jwt()->>'email'` claim, block duplicate
  emails per madrasa (old 11-arg overload dropped, grants updated). Existing
  rows keep `email = NULL`.
- `ustaza-register/ustaza-register.css` adds the step indicator, verified
  banner, code-input and small send-button styles (light/dark tokens).
- Asset versions bumped to `ustaza-register.css?v=20261222b` and
  `ustaza-register.js?v=20261222b`.

### Turnstile CAPTCHA follows the browser's light/dark mode

- All six Turnstile widgets (three in `index.html`, two in
  `marketing-register/index.html`, one in `ustaza-register/index.html`) now use
  `data-theme="auto"` instead of the hard-coded `data-theme="light"`, so
  Cloudflare renders the widget in the light or dark variant that matches
  `prefers-color-scheme` — the same signal every page's own palette already
  uses (`html.landing` dark block in `css/landing.css`,
  `data-bs-theme` sync in `ustaza-register/index.html`, `:root` dark tokens in
  `marketing-register/marketing-register.css`). No page has a manual theme
  toggle that would diverge from the system preference.
- Verified the marketing page widget renders dark under a dark browser
  preference; the page palettes and widget area were also checked under
  emulated light and dark `prefers-color-scheme`.

### Marketing registration step 1: CAPTCHA with a smaller send-code button

- `marketing-register/index.html` step 1 now carries the same Cloudflare
  Turnstile widget (`cf-turnstile-wrap mr-send-row`, `id="mrStep1Captcha"`);
  the "যাচাইকরণ কোড পাঠান" button sits to its right in the same row as a small
  pill button (`mr-send-btn`, `.86rem`, `padding: .5rem 1.05rem`, 157×37 px
  instead of the old full-width `btn-lg py-3` block) and drops to a full-width
  row below the widget under 420 px.
- `marketing-register.js` scopes Turnstile to the step that owns it
  (`turnstileWrap(1|2)`, `getTurnstileToken(wrap)`,
  `setTurnstileError(msg, wrap)`, `resetTurnstile(wrap)`), because the form now
  holds two widgets. Sending the code requires the step-1 token (same Bengali
  CAPTCHA message, no request when the token is empty); the step-1 widget hides
  with the send button once the code block shows, and "আবার কোড পাঠান" re-sends
  without a new token. Step 2 keeps its own widget and token gate.
- Widgets are reset on email edit, "পরিবর্তন", "আরেকটি আবেদন" and after the
  final submit, each on the visible step.
- Asset versions bumped to `marketing-register.css?v=20261222b` and
  `marketing-register.js?v=20261222b`.

### Turnstile CAPTCHA on marketing-member and ustaza registration forms

- Added the same Cloudflare Turnstile widget used by the landing registration
  form (same sitekey, callbacks, `cf-turnstile-wrap` markup and script) to
  `marketing-register/index.html` (inside step 2 above the submit button) and
  `ustaza-register/index.html` (above the submit button).
- `marketing-register.js` and `ustaza-register.js` now require a non-empty
  `cf-turnstile-response` token after field validation, show the same Bengali
  CAPTCHA error message, forward `p_turnstile_token` to their Supabase RPC,
  and reset the widget after submit / on "again" / email change.
- `sql/marketing.sql` (`register_marketing_member`) and
  `sql/ustaza-registration.sql` (`register_ustaza`) accept the new optional
  `p_turnstile_token text default ''` parameter, dropping the old overloads
  and updating grants to match the landing RPCs.
- Removed the stale Google Fonts Hind Siliguri link from
  `ustaza-register/index.html` and aligned its token/landing CSS versions and
  Latin font preload with the other pages.

### Single site-wide font: Hind Siliguri only

- Removed the Amiri Arabic face (`assets/fonts/Amiri-Regular.woff2`, its
  `@font-face` and preload) and all fallback font names from `font-family`
  declarations; every page and component now names only `"Hind Siliguri"`.
- Normalized every authored `font-weight` to `100` or `700` across CSS, HTML
  and JS (Bootstrap `fw-*` utilities, headings, buttons and `.lead` are
  overridden in `tokens.css` so Bootstrap cannot emit 300/400/500/600).
- Applied `font-family: "Hind Siliguri"` and `font-weight: 100` to `html` as
  well as `body` in `tokens.css`, so the root element on the results page (and
  every other page) no longer falls back to the browser default font/weight.
- Added the Latin and Latin-ext Hind Siliguri subsets for weights 100 and 700
  (`HindSiliguri-{Regular,Bold}-{Latin,LatinExt}.woff2`) with their
  `unicode-range` faces in `tokens.css`, plus a Latin preload on every page.
  Previously the self-hosted files were Bengali-only, so Latin letters and
  digits (such as the numeral 1) fell back to Times New Roman at a different
  weight. `results/results.css` also now declares explicit 100/700 weights on
  its body, titles, podium, stats and progress labels.

### Landing page browser dark/light mode

- Added a dark-mode block to `css/landing.css` scoped to `html.landing`
  (index.html now carries `class="landing"`): landing palette, Bootstrap 5.3
  theme variables, cards, forms, nav pills, mobile nav, hero wave divider, and
  intl-tel-input country dropdown all follow `prefers-color-scheme` and match
  the app's tokens.css dark palette. Added light/dark `theme-color` metas.

### Project-wide Hind Siliguri font

- Self-hosted Hind Siliguri Regular and Bold woff2 in `assets/fonts/` and
  declared them in `css/base/tokens.css` as `"Hind Siliguri"` with
  `font-weight: 100` (regular) and `font-weight: 700` (bold) only;
  `--font`, `landing.css` display/body stacks and `results/results.css` now use
  it throughout. Removed the unused Kalpurush font
  and the Google Fonts stylesheet from `marketing-register/`, and updated every
  page's font preload to `HindSiliguri-100.woff2`.

### Marketing member deletion now purges the member everywhere

- Added `admin_purge_marketing_member(p_madrasa_id, p_marketing_member_id,
  p_user_id, p_email)` in `sql/marketing.sql`: admin-only, security-definer
  full purge that detaches team members (`leader_id`), deletes the member's
  `marketing_members`, `marketing_profiles`, `marketing_withdrawal_requests`,
  `marketing_withdrawals`, `ustaza_profiles` and `memberships` rows, reassigns
  `created_by`/`entered_by` restrict references (`madrasas`, `result_sheets`,
  `result_marks`) to the acting admin, then deletes the `auth.users` account.
  Blocks self-deletion and deletion when the user also belongs to another
  madrasa; unlinked marketing registrations are deleted by row id.
- `dashboard/marketing-members/`: both the row delete button and the edit-modal
  **সদস্য সরান** action call this purge RPC; delete is now available for every
  listed member (Admin, উস্তাজা and marketing roles) with a confirmation that
  states all profile/membership/withdrawal/account data is removed.

### Google Form/Apps Script removed from the landing page

- Removed all Google Form/Apps Script integration from the public site: deleted
  `IIM_API_URL` / `IIM_API_CONFIG` (per-batch `script.google.com` hadiya URLs),
  `resolveApiUrl()`, the JSONP helper, the Apps Script `lookupReferral`
  fallback and every `entry.*` field name / `custom-gform` class in
  `index.html` and `js/landing.js`.
- Added `sql/hadiya.sql`: `hadiya_submissions` table (`IIM-HAD-#######` ids,
  admin-read RLS) and public `register_hadiya` RPC that validates the
  Admission ID, derives the batch from `student_admissions` and stores the
  monthly hadiya submission in Supabase. The hadiya form now submits to this
  RPC (batch selector removed since the backend derives the batch); referral
  lookup uses `lookup_marketing_referrer` only.
- Landing forms now use the `iim-form` class and semantic field names; updated
  `README.md`, `docs/architecture.md`, `docs/development-guide.md`, and SQL
  comments to reflect the Supabase-only backend.

### All ustazas and admins can do marketing

- `dashboard/marketing-members/`: the marketing member list now includes every
  madrasa member — Admins, উস্তাজা and marketing-role members — even without a
  marketing profile yet, so admins can assign them a referral code, commission %
  and leader from the Edit modal. Badges show the base membership role
  (Admin/উস্তাজা) plus the marketing role or "মার্কেটিং সেট হয়নি"; the delete
  action is hidden when there is no marketing profile to remove, and removing a
  marketing profile no longer claims an Admin/উস্তাজা will be demoted.
- `sql/marketing.sql`: `admin_set_marketing_profile()` now allows Admin
  accounts and keeps Admin/উস্তাজা membership roles unchanged while adding a
  marketing profile (only marketing-role memberships switch between
  `marketing-leader`/`marketing-member`); `ensure_my_marketing_profile()` again
  auto-creates a profile for any madrasa member so Admin and উস্তাজা can open
  the marketing page, get a referral link and request withdrawals.

### Marketing withdrawal-request modal matches registration modal

- Reworked the **উত্তোলনের অনুরোধ** modal in `dashboard/marketing/marketing.js`
  from an `openSheet` sheet to the shared registration-modal design:
  `openCenteredModal` + `registration-backdrop` + `modal-card registration-modal`
  with `.modal-close`, `<h3>` header, `form.registration-modal-form` →
  scrollable `registration-modal-body`, and a fixed `.modal-actions` footer.
- Documented the mandatory project-wide modal format (same design as the
  Register/new-registration modal) in `AGENTS.md`,
  `docs/development-guide.md`, and `docs/architecture.md`.

### Marketing page replaced with self-only dashboard

- Replaced `dashboard/marketing/` with a self-only marketing dashboard for every
  signed-in user (including admins): commission %, referral link
  (`?ref=<code>#registration`), registration/enrollment counts, Total Earnings,
  Pending Amount, withdrawn total, current/available balance, and a
  **উত্তোলনের অনুরোধ** button. The previous admin overview/withdrawal entry UI
  was removed from this page.
- Detailed lists moved into separate tabs on the page: Registrations,
  Enrollments, Earnings, Withdrawals and (for leaders) Team.
- `sql/marketing.sql`: added `marketing_pending_ledger()` (unreceived admission
  commissions → Pending Amount) alongside `marketing_ledger()` (received →
  Total Earnings); `my_marketing_dashboard()` now returns `pending`,
  `pending_withdrawals`, `available`, `enrollments`, `pending_earnings` and
  `withdrawal_requests`.
- Added `marketing_withdrawal_requests` table plus `request_marketing_withdrawal()`
  (rejects amounts above the member's available balance server-side, pending
  requests included), `admin_marketing_withdrawal_requests()` and
  `admin_process_marketing_withdrawal_request()` (approve creates a paid
  withdrawal, reject cancels).
- `ensure_my_marketing_profile()` auto-creates a profile for any madrasa member
  (Admin, উস্তাজা and marketing roles) so everyone can use the marketing page.
- `dashboard/marketing-members/` now shows a withdrawal-request card where
  admins can approve or reject member requests.

### Marketing referral link format

- Marketing referral links now use the format `/?ref=<code>#registration`
  (e.g. `http://127.0.0.1:5500/?ref=iimr33312#registration`) in
  `dashboard/marketing/marketing.js` so shared links open the landing page with
  the registration tab and referral code already selected.

### Admin-only Ustaza page

- Added admin-only `dashboard/ustaza/` direct-path page with a **উস্তাজা**
  drawer/dashboard entry (`TABS`, `VIEW_ASSETS` in `js/main.js`, deps
  `js/phone-input.js` + `js/bd-geo.js`).
- The page lists ustaza members and standalone public ustaza registrations and
  supports **approve** (`admin_set_ustaza_approved`), **edit** (full profile form
  with PhoneInput, reusable `BDGeo.searchPair` district/upazila comboboxes and
  optional Admin designation via `admin_save_ustaza`) and **delete** (profile
  and/or membership), plus a link to the public ustaza registration form.
- `sql/ustaza-registration.sql`: added `ustaza_profiles.approved` boolean
  (default false, additive column) and the admin-only
  `admin_set_ustaza_approved(p_id, p_approved)` RPC; `admin_save_ustaza` now
  also syncs the linked membership's `full_name`.
- Removed all existing Ustaza-related entries from the Admin panel: ustaza
  members, standalone ustaza registrations, the Edit Ustaza dialog/actions and
  the registration-form link now live only on the new Ustaza page; the Admin
  panel card now lists Admins only.
- Ustaza edit form now opens in the same centered `registration-modal` card as
  the dashboard registration/admission modals (`openCenteredModal` +
  `registration-backdrop`, fixed header with close button, scrollable
  `registration-modal-body`, footer `modal-actions`, PhoneInput cleanup on
  close) instead of the bottom sheet.
- Added a read-only **View** button next to **Edit** on the Ustaza list; it
  opens the full ustaza details in the same centered registration-modal style.
- Added a **নতুন Admin** button to the Admin panel's Admin card; it promotes a
  selected existing ustaza member to the admin role (with a helpful message
  when no ustaza member exists yet).
- Changed `fmtTime()` to a 12-hour clock (`h:mm AM/PM`) so all timestamps
  shown through it — attendance updates, registrations, admissions, marketing,
  notifications, profile, admin, ustaza — display in 12-hour format.
- Added shared contact link helpers (`contactTelLink`, `contactWhatsAppLink`,
  `contactFacebookLink`) and used them on the Profile page, Ustaza view modal
  and registration details modal: phone numbers show a phone icon linking to
  `tel:`, WhatsApp numbers show `assets/icons/whatsapp.png` linking to
  `https://wa.me/…` in a new tab, and Facebook links open the profile in a
  separate tab. Student list contact buttons also use the WhatsApp logo.
- Made the buttons on the Ustaza page more compact (smaller height, padding,
  font size and icons for list/header buttons; modals stay standard).
- Reworked the **মার্কেটিং মেম্বার** page to match the **উস্তাজা** page layout:
  one card with header count/registration-form link/search, `member` rows with
  contact/detail summary lines, status badge and right-aligned actions.
- Shared the record-list layout styles (`.record-actions`, `.record-summary`,
  `.record-empty-note`, `.list-page` compact buttons, `.member-main small`) in
  `css/main.css` for both Ustaza and Marketing Member pages.
- Applied the marketing-member **Edit** button format (yellow pencil icon-only
  `stu-action action-edit`) to the Ustaza list.
- Marketing Member page now presents all member data in a horizontally
  scrollable table (নাম, ইমেইল, ফোন, WhatsApp, Facebook/সোশ্যাল, পেআউট, জেলা/উপজেলা,
  সময়, actions) with compact View/Edit/Delete icon buttons.
- Added a read-only **View** modal to Marketing Member (shared registration-modal
  style and `record-view-*` detail list, same as Ustaza), converted its **Edit**
  form to the same centered registration-modal with reusable
  `BDGeo.searchPair` district/upazila pickers, and shared the compact action
  button sizing across both pages.
- Marketing Member list now uses the exact same card-row layout as the Ustaza
  page (`member record-row`, detail summary lines, status badge, compact
  View/Edit/Delete actions) instead of the separate table styling; removed the
  obsolete marketing-members table/page CSS so it relies on shared `main.css`
  styles like Ustaza.
- Marketing Member list rows now show only name/time and actions; email, phone,
  WhatsApp, social/Facebook, payout and district/upazila details are shown in
  the **View** modal instead.
- Slightly enlarged the Ustaza / Marketing Member list buttons (38px header
  buttons, 34px row action buttons/icon buttons) without returning to the old
  oversized look.
- Ustaza and Marketing Member detail buttons are now icon-only blue eye
  buttons (`stu-action action-eye`); the "View" label was removed and the hint
  text updated accordingly.
- Added a **রোল/লিডার** action to each Marketing Member row: opens a
  registration-modal form to change the member between Marketing Member /
  Marketing Leader, edit referral code & commission percent and assign a
  marketing leader (via `admin_set_marketing_profile`). Current role is shown
  as a status badge on the row.
- `sql/marketing.sql`: added `marketing_members.user_id` (linked to the auth
  user on registration and backfilled by email for existing rows) so the page
  can resolve the member's account for role assignment.
- Moved all Marketing Leader & Member management from the Admin panel to the
  **মার্কেটিং মেম্বার** page: a “মার্কেটিং লিডার ও মেম্বার” card now lists
  marketing-role memberships with edit name, marketing settings (role, referral
  code, commission %, leader, remove from marketing) and remove member actions;
  the Admin panel keeps only invite code, madrasa name and Admin management.
- Made role changes and leader assignment easy on the Marketing Member page:
  each Marketing Leader/Member row now has inline **ভূমিকা** and **লিডার**
  selects (save immediately while preserving referral code & commission), and
  the registration rows use a lightweight **ভূমিকা ও লিডার** modal instead of
  the full settings form. The full Marketing settings action remains for
  referral code/commission/removal.
- Consolidated marketing member management into the **Marketing Member List
  Edit** modal: added ভূমিকা, রেফারেল কোড (ঐচ্ছিক), কমিশন শতাংশ (%) and leader
  selection to the Edit form (prefilled from the member's profile, saved via
  `admin_set_marketing_profile` together with the member data) plus a
  “মার্কেটিং থেকে সরান” action when a profile exists. Removed the separate
  role/leader buttons, inline quick controls and standalone settings modal.
- Removed the separate **মার্কেটিং লিডার ও মেম্বার** card from the Marketing
  Member page; all of its management (display name, role, referral code,
  commission %, leader, remove from marketing, remove member) now lives inside
  the **Edit** modal of the marketing member list.
- Fixed `ReferenceError: leaderOptions is not defined` in the Marketing Member
  Edit modal by restoring the shared leader-options select builder.
- Fixed "no account linked to this registration" on the Marketing Member page:
  added `admin_sync_marketing_member_accounts(p_madrasa_id)` which resolves the
  auth account by email, fills `marketing_members.user_id` and creates the
  missing `marketing-member` membership automatically; the page calls it on
  every load so role/commission/leader assignment works directly from the
  Marketing Member Edit modal.
- Marketing Member list now also includes marketing-role memberships
  (`marketing-leader` / `marketing-member`) that have no `marketing_members`
  registration row (e.g. a leader assigned directly). Such rows show
  membership/profile details, support Edit (name/role/referral code/commission/
  leader) and View, and Delete removes the marketing role/profile (reverting to
  ustaza).
- Marketing Member Edit: renamed the leader field to “কোন লিডারের অধীনে”
  and made leader selection optional for Marketing Members while role and
  commission percentage remain required; SQL constraint and
  `admin_set_marketing_profile` now allow member profiles with
  `leader_id = null`.
- Marketing dashboard (leader/member) now shows referral summary stats
  (registration count, enrolled count, total commission earnings, total
  withdrawn, current balance) and a detailed list of people who registered /
  enrolled via the user's referral link (name, reg ID, batch, contact links,
  admission/payment status, hadiya amount, earned commission, timestamps).
- `sql/marketing.sql`: `my_marketing_dashboard()` now returns
  `totals.registered`, `totals.enrolled` and a `referrals` array.
- Marketing page is now available to every role (including ustaza) and shows
  each user's own referral dashboard: added
  `ensure_my_marketing_profile(p_madrasa_id)` which creates a personal
  marketing profile (member, 0% default, auto referral code) on first visit
  without changing a ustaza membership role; `admin_set_marketing_profile`
  keeps the ustaza membership role when assigning member commission.
- Marketing Member admin list also includes any non-admin member with a
  marketing profile so their role/commission can be managed.
- Asset version: `ASSET_VERSION = '20261221zi'` / `js/main.js?v=20261221zi`.

### Full profile editing and OTP-verified password change

- Profile page now loads and displays the signed-in user's complete data
  (name, email, role, madrasa, join time, education, phone, WhatsApp, Facebook
  link, payout operator/number/details, district/upazila, plus read-only
  marketing info when applicable) via `get_my_profile`.
- Added `save_my_profile` RPC in `sql/profile.sql` (run after
  `sql/ustaza-registration.sql`): the user can edit every profile field except
  email — updates `memberships.full_name` and upserts their own
  `ustaza_profiles` row with validation, duplicate-phone protection and
  Auth metadata sync. The older `update_my_profile` name-only RPC remains for
  compatibility.
- Profile edit form uses the shared `PhoneInput` widget and BDGeo district →
  upazila dropdowns (added as profile view deps in `js/main.js`).
- Password change now requires an email OTP verification first:
  `signInWithOtp` → `verifyOtp({ type: 'email' })` → `updateUser({ password })`,
  with resend cooldown and Bengali error messages.
- Profile page now has an **সম্পাদনা** button in the hero card that opens the
  profile edit fields in the same centered `registration-modal` style used by
  the dashboard registration/admission modals (`openCenteredModal` with
  `registration-backdrop`, fixed header/footer and scrolling body).
- Moved the shared `registration-modal` / `registration-backdrop` styles
  (including PhoneInput `.iti` rules) into `css/main.css` so registrations,
  admissions and profile all use one definition.
- Added spacing below the "যাচাই করে পাসওয়ার্ড পরিবর্তন করুন" button and
  replaced the OTP-send button's key icon with a mail/envelope icon.
- Added search-and-select comboboxes for both **জেলা** and **উপজেলা** in the
  Edit Profile Information modal: typing filters the BDGeo list, options can be
  picked with mouse/touch or arrow keys + Enter, and selecting a district loads
  that district's upazilas.
- Extracted the search-and-select controls into reusable `js/bd-geo.js`
  components: `BDGeo.searchSelect(opts)` (single combobox) and
  `BDGeo.searchPair({ district, upazila })` (linked জেলা/উপজেলা pair returning
  `ready`, `getDistrict()`, `getUpazila()`); the component injects its own
  scoped `.bdgeo-*` styles once, so it works on dashboard and public pages
  without depending on page CSS.
- Restored the previous select-arrow style for the combobox caret (CSS-drawn
  chevron matching `.select-wrap`) instead of the text `▾` glyph.
- Fixed the combobox caret dropping to the open options list on focus: the
  input and caret now live in a `.bdgeo-control` wrapper so the caret stays
  vertically centered on the input while the list flows below it.
- Asset versions: `ASSET_VERSION = '20261221l'` / `js/main.js?v=20261221l`,
  `js/bd-geo.js?v=20261221l`, `css/main.css?v=20261221h`.

### Drawer icons

- Added an icon-only gear button to the right of the fixed **Profile** button
  in the drawer bottom bar (admin/admin-access users; opens the Admin panel),
  with higher-specificity flex/width rules so it sits beside Profile without
  overlapping.
- Replaced the generic `users` / `megaphone` icons with the handshake ("holding
  hands") icon for the marketing tab, the "মার্কেটিং সেটিংস" button on the
  marketing page, and the admin panel marketing-settings buttons.
- Used the single `user` icon for the **Marketing Member** section (tab and
  dashboard card, the "মার্কেটিং মেম্বার তালিকা" button, and the admin panel's
  per-member marketing settings buttons).
- Made the drawer gear icon smaller and removed its button/icon background
  (transparent, 19px glyph).
- Moved the gear icon inside the Profile link itself (right-aligned decorative
  icon) instead of a separate link/button to another page; when Profile is
  active the gear glyph shows the active color behind it.
- Improved Profile button contrast: active label uses `--brand-ink` on
  `--brand`, and the user icon uses an inverted `--brand-ink` badge with a
  `--brand` glyph (readable in both light and dark themes).
- Asset versions: `ASSET_VERSION = '20261221f'` / `js/main.js?v=20261221f`,
  `css/main.css?v=20261221f` (all 18 shells).

### Centralized shared data definitions (de-duplication)

- Moved the Supabase project URL and publishable key into a single source,
  `js/config.js` (`window.IIM_SUPABASE_CONFIG`), loaded by all 22 HTML shells
  before the scripts that use it. `js/main.js`, `js/landing.js`,
  `results/results.js`, `marketing-register/marketing-register.js` and
  `ustaza-register/ustaza-register.js` now read that config instead of each
  keeping its own copy.
- Removed the duplicated `localStorage` copy of student rows: Supabase remains
  the single source of truth and `js/main.js` keeps only the in-memory
  per-batch cache (`clearPrivateCaches()` still purges legacy cached rows).
- Consolidated shared SQL definitions: `public.set_updated_at()` is defined once
  in `sql/supabase-schema.sql` and used by all feature tables' `updated_at`
  triggers; duplicate `is_member` / `is_admin` / `is_staff` copies were removed
  from `sql/result-sheets.sql` and `sql/student-registrations.sql`, the
  duplicated `_normalize_bd_mobile` copy was removed from
  `sql/ustaza-registration.sql` (kept once in `sql/marketing.sql`, which runs
  first), and `sql/admissions.sql` / `sql/student-registrations.sql` /
  `sql/marketing.sql` now reference the shared trigger function.
- Added `PhoneInput.normalizeBdPhone(raw)` to `js/phone-input.js` and replaced
  the identical private copies in the marketing and ustaza registration forms.
- Asset versions: `ASSET_VERSION = '20261221a'` / `js/main.js?v=20261221a` (all
  18 shells), `js/config.js?v=20261221a`, `js/phone-input.js?v=20261221a`,
  `js/landing.js?v=20261221a`, and updated versions for `results.js`,
  `marketing-register.js` and `ustaza-register.js`.
- Fixed `sql/supabase-schema.sql` failing with
  `memberships_role_check` when re-run on a database that already has
  `marketing-member` rows (e.g. after `sql/marketing.sql`): the base role
  constraint now allows `admin`, `ustaza`, `marketing-leader`, and
  `marketing-member`.

### Profile page and fixed bottom sidebar item

- New direct-path **Profile** page (`dashboard/profile/`): identity card
  (name, email, role, madrasa, join time), display-name form
  (`update_my_profile` RPC + Auth `updateUser` metadata sync + live topbar
  subline update), and password-change form (`supabase.auth.updateUser`).
  Available to every role.
- Sidebar/drawer restructured: fixed header, scrollable middle
  (`.drawer-scroll` — role tabs, quick access, logout) and a fixed bottom bar
  (`.drawer-bottom`) holding the **Profile** item pinned to the bottom of the
  screen.
- New repeatable `sql/profile.sql` (`update_my_profile(p_madrasa_id,
  p_full_name)`, authenticated only).
- Asset versions: `ASSET_VERSION = '20261219u'` / `js/main.js?v=20261219u`,
  `css/main.css?v=20261218e` (all 18 shells).

### Ustaza registration, profiles, and split membership tables

- New repeatable `sql/ustaza-registration.sql` (run after `sql/marketing.sql`):
  `ustaza_profiles` table (NID/BRC name, educational qualifications, phone,
  WhatsApp, Facebook profile link, bKash/Nagad/Rocket/bank account +
  details, upazila, district), RLS select for admins/self, migration of all
  existing `ustaza` memberships into stub profile rows, trigger to create a
  stub profile when a membership becomes `ustaza`, public `register_ustaza`
  RPC, and admin-only `admin_save_ustaza` (also promotes a linked ustaza to
  `admin` when `p_make_admin` is true) / `admin_delete_ustaza` RPCs.
- New public `/ustaza-register/` page collecting the required ustaza
  information with PhoneInput and BDGeo district/upazila dropdowns; linked
  from the landing footer.
- Admin panel members area split into two grouped tables: Marketing Leaders &
  Marketing Members together, and Admins & Ustazas together (including
  unlinked ustaza registrations). Added the **Edit Ustaza** dialog with all
  profile fields and an Admin-designation checkbox for linked ustazas;
  `dashboard/admin/` now lazy-loads `js/phone-input.js` and `js/bd-geo.js`.
- Asset versions: `ASSET_VERSION = '20261219t'` / `js/main.js?v=20261219t`
  (all shells), `ustaza-register.js/css?v=20261220a`.

### Marketing registration assigns the Marketing Member role

- `sql/marketing.sql`: `register_marketing_member` now inserts the
  email-verified auth user into `memberships` with `role = 'marketing-member'`
  and their full name (after the marketing member row is created); an existing
  membership keeps its current role/name (`on conflict do nothing`). Run the
  updated file in Supabase SQL Editor.

### Email OTP template note + flexible code length

- Supabase's `/auth/v1/otp` uses the project's "Magic Link" email template by
  default (which only contains the sign-in link); the template must include
  `{{ .Token }}` for the 6-digit code to appear in the email (documented in
  `docs/architecture.md`).
- The code input now accepts 6–10 digits (matching Supabase's configurable
  Email OTP length) with updated Bengali labels/messages;
  `marketing-register.js?v=20261220g`.

### Email verification switched to Supabase Auth email OTP

- Removed the Resend/`pg_net` setup (settings table, `request_marketing_email_code`
  / `verify_marketing_email_code` RPCs, dashboard "ইমেইল সেটিংস" dialog): the
  SQL migration now drops those objects if they exist.
- Step 1 now uses Supabase Auth directly: the page calls `POST /auth/v1/otp`
  (`create_user: true`) so Supabase sends the 6-digit code using the project's
  configured email service, verifies it with `POST /auth/v1/verify`
  (`type: email`), and keeps the returned access token in memory. The final
  `register_marketing_member` RPC is called with that Bearer token and the
  server requires `auth.uid()` plus a matching `auth.jwt()->>'email'` claim
  (10-arg signature; `p_email_token` removed, anon execute revoked).
- Supabase Dashboard email template for the code (Magic Link / Confirmation)
  should show `{{ .Token }}` for the code to be readable in the email.
- Asset versions: `marketing-register.js?v=20261220f`,
  `js/main.js?v=20261219s`, `ASSET_VERSION = '20261219s'`.

### District/upazila dropdowns from bd-geo-data CDN

- New shared `js/bd-geo.js` (`window.BDGeo.load()` / `initPair()`): loads
  `districts_bn_complete.json` and `upazila_thana.json` from
  `iredwan/bd-geo-data@v1.0.0` on jsDelivr (cached), fills the district select
  (64 districts, Bengali names) and the dependent upazila select (filtered by
  `districtIdentifier`, disabled until a district is chosen); preserves legacy
  values not present in the list as an extra option.
- `/marketing-register/` step 2: উপজেলা/জেলা text inputs replaced by dependent
  জেলা → উপজেলা dropdowns (reusing `form-select` classes), with Bengali
  validation messages ("জেলা নির্বাচন করুন।" / "উপজেলা নির্বাচন করুন।"),
  errors cleared on change and selects reset on "আরেকটি আবেদন করুন".
- Dashboard "মার্কেটিং মেম্বার" edit dialog uses the same dropdowns
  (`js/bd-geo.js` added to the view's `deps`) and keeps existing stored values.
- Asset versions: `js/bd-geo.js?v=20261220a`,
  `marketing-register.js/css?v=20261220e`, `js/main.js?v=20261219r`,
  `ASSET_VERSION = '20261219r'`.

### Email code (OTP) verification for marketing registration

- Step 1 of `/marketing-register/` now really verifies the email with a
  6-digit code sent to it: `request_marketing_email_code` creates the code
  (10-minute expiry, 60s resend cooldown, old codes cleared) and sends the
  email through Resend via Supabase `pg_net`; `verify_marketing_email_code`
  checks the code (max 5 attempts) and returns a one-time `email_token`
  (30-minute validity). The UI shows a code input, verify button, resend with
  countdown and "ইমেইল পরিবর্তন"; step 2 only opens after successful code
  verification.
- `sql/marketing.sql` (ভাগ ৯): `marketing_email_settings` (Resend API key,
  from email/name, enabled; admin RPCs `admin_get_marketing_email_settings` /
  `admin_set_marketing_email_settings` with masked key hint),
  `marketing_email_verifications`, `request_marketing_email_code` /
  `verify_marketing_email_code` (anon), and `register_marketing_member` now
  requires `p_email_token uuid` from the verified code (token is consumed on
  success; old 10-arg overload dropped and grant updated).
- `/dashboard/marketing-members/` gained an "ইমেইল সেটিংস" dialog (admin) to
  configure the Resend API key and sender address.
- Asset versions: `js/main.js?v=20261219q`, `ASSET_VERSION = '20261219q'`,
  `marketing-register.js/css?v=20261220d`.

### Marketing registration: two-step flow with email verification + reusable fields

- `/marketing-register/` is now a two-step wizard: step 1 verifies the email via
  the new anon RPC `check_marketing_member_email` (server format check +
  duplicate/already-registered check), then step 2 reveals the full form with
  the verified email shown read-only (with a "পরিবর্তন" button). A stepper
  indicator shows progress; submitting re-checks the email server-side and sends
  the user back to step 1 if it was registered meanwhile.
- The page now reuses the project's reusable field styling/widgets instead of
  custom fields: Bootstrap `form-label` / `form-control` / `form-select` /
  `is-invalid` / `is-valid`, `landing.css` classes (`bg-tint`, `rounded-3`,
  `error-msg`, `btn-gradient-primary`, `success-anim`), and `PhoneInput` for
  phone/WhatsApp/payout numbers. The custom `.mr-field` CSS was removed.
- `sql/marketing.sql`: new `check_marketing_member_email(p_email)` RPC granted
  to anon/authenticated. Run the updated file in Supabase SQL Editor.
- Asset versions: `marketing-register.js/css?v=20261220c`.

### Marketing forms use the project's PhoneInput widget + operator validation

- `/marketing-register/` now loads `intl-tel-input` and `js/phone-input.js`:
  the mobile, WhatsApp and payout-number fields use the shared `PhoneInput`
  widget (country flag + dial code, BD +880 default) with the same
  country-aware validation as the admission/registration forms; payloads are
  normalized to `01XXXXXXXXX`. A small country/dial-code CSS block was added.
- The dashboard "মার্কেটিং মেম্বার" edit dialog also uses `PhoneInput`
  (`deps: ['js/phone-input.js']` in `VIEW_ASSETS`) for its phone, WhatsApp and
  operator-number fields, waiting for the intl-tel-input utils before final
  validation, with a regex fallback if the widget is unavailable.
- Payment operators stay restricted to the four project operators
  (bKash/Nagad/Rocket/Upay) validated in the select, server RPC and edit form.
- Asset versions: `marketing-register.js/css?v=20261220b`,
  `js/main.js?v=20261219p`, `ASSET_VERSION = '20261219p'`.

### Marketing member registration form + dashboard "Marketing Members" section

- New public page `/marketing-register/` (`index.html`,
  `marketing-register.js`, `marketing-register.css`) with a comprehensive form:
  full name, email, phone, WhatsApp, social media profile name, Facebook ID
  link, payout operator (bKash/Nagad/Rocket/Upay) + number, upazila and
  district. Client-side validation (BD mobile normalization, email, Facebook
  link) blocks invalid submits; the form posts to the new anon RPC
  `register_marketing_member` and shows a success card on completion. Landing
  page footer links to the form.
- `sql/marketing.sql` (ভাগ ৮) adds the `marketing_members` table (unique email
  per madrasa, updated_at trigger, admin-only select RLS), the shared
  validation helpers (`_normalize_bd_mobile`, `_marketing_member_validate`),
  the public `register_marketing_member` RPC (duplicate-email rejection,
  normalized values) and admin RPCs `admin_update_marketing_member` /
  `admin_delete_marketing_member`. Run the updated file in Supabase SQL Editor.
- New admin dashboard route `/dashboard/marketing-members/`
  ("মার্কেটিং মেম্বার" tab): searchable list of all registered marketing
  members with contact/payout/address details, a link to the public form, an
  edit dialog (all fields, validated, saved via
  `admin_update_marketing_member`) and delete with confirmation. Marketing
  overview page (admin) links to this list.
- Asset versions: `js/main.js?v=20261219o`, `ASSET_VERSION = '20261219o'`.

### Marketing system: roles, commissions, withdrawals and referral URLs

- New `sql/marketing.sql` migration (run after all other migrations):
  - adds the `marketing-member` role to `memberships.role`;
  - creates `marketing_profiles` (referral code per marketer, commission %,
    optional `leader_id` for members under a leader) and `marketing_withdrawals`
    with RLS (admin edits only via RPCs; members/leaders read own/team data);
  - adds `marketing_ledger()` commission calculation on received admission
    amounts: a direct referral earns the profile's %, and for a member's
    referral the leader earns (leader % − member %);
  - RPCs: `my_marketing_dashboard`, `admin_marketing_overview`,
    `admin_set_marketing_profile` (validates member% ≤ leader%, leader with
    members cannot be demoted/removed, auto-generates unique codes),
    `admin_delete_marketing_profile`, `admin_add_marketing_withdrawal`,
    `admin_delete_marketing_withdrawal`, and public `lookup_marketing_referrer`;
  - RLS on `student_registrations` and `students` restricted for marketing
    roles to referrals matching their own code (leaders also see their downline
    members' referrals) — other members' data is not visible.
- New dashboard feature `/dashboard/marketing/` (`index.html`, `marketing.js`,
  `marketing.css`) and `marketing` tab (leader/member/admin): marketers see
  their dedicated referral URL (`?ref=<code>`) with copy/open buttons, total
  earnings, withdrawn amount, balance, commission breakdown, withdrawals and
  (for leaders) team members with percentages and earned amounts; admins see
  all profiles with totals and can add/delete withdrawals.
- Marketing roles now have the registrations tab (read-only, RLS-filtered to
  their referrals), keep the students tab (RLS-filtered), land on the
  marketing page after login, and can no longer copy student PINs.
- Admin panel: new marketing settings dialog per member (leader/member, code,
  percent, leader), shows marketing info on each member row; changing a
  marketing member back to admin/ustaza or removing them cleans up the
  marketing profile (blocked while members remain under a leader).
- Landing referral lookup tries `lookup_marketing_referrer` in Supabase first,
  then falls back to the existing Apps Script lookup.
- Asset versions: `js/main.js?v=20261219n`, `ASSET_VERSION = '20261219n'`,
  `js/landing.js?v=20261219i`.

### Batch: one lead ustaza + multiple assistant ustazas

- `sql/student-registrations.sql` (ভাগ ২ঙ) adds
  `batches.assistant_ustaza_ids uuid[] not null default '{}'` — the lead ustaza
  stays in `batches.primary_ustaza_id` (one), assistants are an array. Run the
  updated file in Supabase SQL Editor.
- The batch create/edit dialog now labels the primary select as
  "প্রধান (লিড) উস্তাজা" and adds a scrollable multi-checkbox list
  "সহকারী উস্তাজা" (marketing-leader excluded; the selected lead is disabled
  and removed from assistants). Assistants save on insert, are patched only
  when the selection changes on edit, and cards display
  "প্রধান (লিড) উস্তাজা: …" plus "সহকারী উস্তাজা: name, name" (also searchable).
- Fix: `primary_ustaza_id` selected in the new-batch dialog was not sent on
  insert; it is now saved together with `assistant_ustaza_ids`.
- Asset versions: `js/main.js?v=20261219m`, `ASSET_VERSION = '20261219m'`
  (lazy `batches.js`/`batches.css`).

### Turnstile widget visibility fix

- The `data-sitekey` attribute on the three Turnstile widgets contained a line
  break inside its value (invalid sitekey), which kept the CAPTCHA from
  rendering; all three are now single-line `data-sitekey="..."` attributes.
- Added tiny inline `window.iimTurnstileOk` / `window.iimTurnstileReset` stubs
  in `<head>` before the Turnstile script so the `data-callback` functions
  always exist even if the async script runs before `js/landing.js`.
- Verified with the Cloudflare test key `1x00000000000000000000AA`: the widget
  renders above each form's submit button and issues the dummy token
  `XXXX.DUMMY.TOKEN.XXXX` (always-pass keys show a green Success badge, not an
  interactive checkbox).

### Cloudflare Turnstile CAPTCHA on the public forms

- `index.html` head now loads
  `https://challenges.cloudflare.com/turnstile/v0/api.js` (`async defer`), and
  each public form (registration, admission, hadiya) has a centered
  `.cf-turnstile-wrap` widget (`data-sitekey="YOUR_SITE_KEY"` placeholder to
  replace with the real site key) right above its submit button, with an inline
  `.cf-turnstile-err` message area. Styling added in `css/landing.css`.
- `js/landing.js`: `getTurnstileToken(form)` reads
  `[name="cf-turnstile-response"]`; after the existing field validation the
  submit handler blocks submission when the token is empty, shows
  "অনুগ্রহ করে CAPTCHA যাচাই সম্পন্ন করুন — এরপর আবার সাবমিট করুন।" and
  releases the in-flight lock (early validation returns now also release it, so
  forms stay retryable). When a token exists it is added to the payload
  (`p_turnstile_token` for `register_student` / `register_admission`, and
  `cf-turnstile-response` for the JSONP hadiya form) and the widget is reset via
  `turnstile.reset(widget)` in `finally`. `data-callback` clears the CAPTCHA
  error once a token is issued.
- `sql/student-registrations.sql` / `sql/admissions.sql`: `register_student`
  and `register_admission` accept the new optional `p_turnstile_token text
  default ''` parameter (old overloads dropped before recreating so PostgREST
  has a single signature; grants updated). Run both files in Supabase SQL
  Editor. Server-side Cloudflare verification is not included (client-side
  presence check + token forwarded).
- Asset versions: `js/landing.js?v=20261219h`, `css/landing.css?v=20261219e`.

### Admission success popup matches registration (animated icon + group links)

- The admission success overlay (`#admissionSuccessOverlay`) now uses the same
  animated check icon as registration (pop-in badge, SVG draw, halo ring,
  sparkles, replayed on every open) with the title "ভর্তির আবেদন সফল হয়েছে".
- `sql/admissions.sql`: `create_admission_pending` (and therefore the public
  `register_admission` response) also returns the admission batch's
  `whatsapp_group_link` and `messenger_group_link`. Run the updated file in
  Supabase SQL Editor.
- The admission overlay has a dynamic `#admissionGroupLinks` container filled by
  `renderAdmissionGroupLinks()` (shared `renderSuccessGroupLinks` helper with
  registration): Messenger/WhatsApp buttons appear only when the admission
  batch has those links; otherwise no buttons and the description omits the
  group line.
- Asset version: `js/landing.js?v=20261219g`.

### Stats band shown only on the course tab

- Moved the `#iimStats` stats band inside the `#course` tab panel (at the
  bottom of the course layout) so it is visible only while the course tab is
  active; switching to registration/admission/hadiya/free-course hides it
  automatically with the tab panel.

### Stats band border matching the cards above

- `.stats-band` now has the same frame as the cards/forms above it:
  `border: 1px solid var(--bs-border-color)`, `border-radius:
  var(--bs-border-radius-xxl)` (32px, like `rounded-5`) and
  `box-shadow: var(--bs-box-shadow-sm)`.
- Asset version: `css/landing.css?v=20261219d`.

### Landing page stats band (running/completed batches, total students)

- `sql/student-registrations.sql` adds `batches.status` (`running` default /
  `completed`, check constraint) and the public `get_public_stats()` RPC
  (anon-callable) returning `running_batches`, `completed_batches` and
  `total_students` (active students) for the madrasa of the open/current batch.
  Run the updated file in Supabase SQL Editor.
- The batch create/edit dialog now has a "ব্যাচের অবস্থা" select
  (চলমান / সম্পন্ন) saved with the batch, and batch cards show a চলমান/সম্পন্ন
  status badge.
- The landing page gained an engaging stats band above the footer
  (`#iimStats`): dark gradient band with floating glow orbs, three glass cards
  (চলমান ব্যাচ / সম্পন্ন ব্যাচ / মোট শিক্ষার্থী) with accent icons, hover lift,
  shine sweep, and Bengali count-up numbers animated when scrolled into view
  (IntersectionObserver + rAF, reduced-motion safe). Data comes from
  `get_public_stats()`; errors fall back silently to ০.
- Asset versions: `js/main.js?v=20261219l`, `ASSET_VERSION = '20261219l'`,
  `js/landing.js?v=20261219f`, `css/landing.css?v=20261219c`.

### classStartPill fully hidden when there is no date

- `#classStartPill` on the landing page had `hidden` set but Bootstrap's
  `d-inline-flex` (`display: inline-flex !important`) kept rendering the
  pill's gradient background and calendar icon with empty text. Added
  `#classStartPill[hidden] { display: none !important; }` in
  `css/landing.css` and cleared `#classStartText` when hiding in
  `applyClassStartDate()`, so with no date (or no open batch) neither icon nor
  background is displayed.
- Asset versions: `css/landing.css?v=20261219b`, `js/landing.js?v=20261219e`.

### Registration name must be in Bengali

- The public registration form's full-name field now accepts only Bengali
  script (Bengali letters U+0980–09E5/U+09F0–09FF plus spaces and `.`/`-`);
  English letters, Bengali/English digits and other characters show the inline
  error "নাম শুধু বাংলা অক্ষরে লিখুন (ইংরেজি অক্ষর বা সংখ্যা নয়)।" and block
  submission.
- `sql/student-registrations.sql`: the public `register_student` RPC enforces
  the same Bengali-only rule server-side. Run the updated file in Supabase SQL
  Editor.
- Asset version: `js/landing.js?v=20261219d`.

### Registration success overlay: animated icon + per-batch group buttons

- The registration success overlay (`#successOverlay`) now replaces the static
  tick with an animated success badge: pop-in gradient circle, SVG circle and
  checkmark stroke-draw, pulsing halo ring, and six colored sparkle dots
  (pure CSS, replayed on every open, disabled under prefers-reduced-motion).
- `sql/student-registrations.sql`: `register_student` (and
  `admin_register_student`) now also return `batch_id`,
  `whatsapp_group_link` and `messenger_group_link` for the registration batch.
- The hardcoded Messenger/WhatsApp buttons in `#successOverlay` were replaced
  by a dynamic `#regGroupLinks` container: after a successful registration,
  buttons are rendered only for the batch links present in the database
  (`https`-validated), and when neither link exists no group buttons are shown
  (the description text also adapts). Run the updated SQL file in Supabase SQL
  Editor.
- Asset versions: `js/landing.js?v=20261219c`, `css/landing.css?v=20261219a`.

### Per-batch WhatsApp and Messenger group links

- `sql/student-registrations.sql` adds the optional `batches.whatsapp_group_link`
  and `batches.messenger_group_link` text columns (additive, repeatable). Run
  the file again in Supabase SQL Editor.
- The batch create/edit dialog in `/dashboard/batches/` now has optional
  WhatsApp and Messenger group link fields with URL validation
  (`https://chat.whatsapp.com/...` / `https://wa.me/...` for WhatsApp,
  `https://m.me/...`, `https://messenger.com/...` or `https://facebook.com/...`
  for Messenger). Values are saved on insert and only patched on edit when
  changed, and batch cards show a WhatsApp/Messenger pill button that opens the
  group link in a new tab.
- Asset versions: `js/main.js?v=20261219k`, `ASSET_VERSION = '20261219k'`
  (lazy `batches.js`/`batches.css`).

### Notifications auto-deleted after 10 days

- `sql/notifications.sql` adds `purge_old_notifications(p_days default 10)`
  (deletes `notifications` older than 10 days; `notification_reads` cascade)
  and schedules it daily at 04:00 with pg_cron when available (cron job
  `purge-old-notifications`, replaced idempotently; skipped with a notice
  when pg_cron is unavailable).
- `my_notifications()` and `my_unread_notification_count()` also delete that
  madrasa's notifications older than 10 days on every call (functions switched
  from stable to volatile), so cleanup happens even without pg_cron. Run the
  updated file in Supabase SQL Editor.

### Admin-only notifications for notes and attendance

- `sql/notifications.sql` gains two more insert/update triggers:
  `user_notes` INSERT creates a `note.created` notification (title + note
  title, author name from memberships, first 200 chars of details, route
  `notes`) and `sessions` INSERT/UPDATE creates `attendance.submitted`
  (batch name, date, present/total count, ustaza name, route `attendance`).
  Both use `audience = array['admin']`, so only admins get the device
  notification, unread count and list entry; unauthenticated link-attendance
  writes (`auth.uid() is null`, student link submissions) are ignored to avoid
  spam. The note trigger is created only when `user_notes` exists, so the file
  stays repeatable. Run the updated file in Supabase SQL Editor.

### Notifications: bell opens a Facebook-style notification page with unread badge

- The topbar bell is no longer an on/off toggle. It is now a link to the new
  hidden dashboard route `/dashboard/notifications/`
  (`dashboard/notifications/index.html`, `notifications.js`, `notifications.css`)
  showing all notifications Facebook-style: circular event icon, title, body,
  relative Bengali time, unread rows highlighted with a dot, and clicking a
  row opens its target view. Opening the page marks all listed notifications
  read, clearing the badge.
- Unread count is shown as a number badge on the bell icon (hidden when zero,
  `৯৯+` above 99), kept live by Realtime and refreshed on load.
- Notifications are now database-backed: `sql/notifications.sql` creates
  `notifications` and `notification_reads` tables with RLS, insert triggers for
  new registrations, new admissions and draft → published result sheets
  (audience arrays: all roles for registrations/admissions, admin + ustaza for
  results), the `my_notifications`, `my_unread_notification_count`,
  `mark_notifications_read` and `mark_all_notifications_read` RPCs, and adds
  `notifications` to the `supabase_realtime` publication. `js/notifications.js`
  subscribes only to the `notifications` table, requests device notification
  permission once automatically (no toggle), dedupes by notification id, and
  exposes `list()`, `markRead()`, `markAllRead()`, `state()`, `onStateChange()`,
  `onNotification()`.
- Asset versions: `js/main.js?v=20261219j`, `ASSET_VERSION = '20261219j'`,
  `js/notifications.js?v=20261219b`, `css/main.css?v=20261218d`.

### Reusable browser notification system

- New `js/notifications.js` (`window.IIMNotify`) delivers notifications from
  the browser straight to the user's device: Web Notifications via a small
  `notifications-sw.js` service worker (`showNotification`) with `new
  Notification` fallback, per-user enable/disable preference in localStorage,
  permission handling, tag dedupe, and a reusable Supabase Realtime
  subscription API (`IIMNotify.registerEvent({ table, events, roles, match,
  build })` + `init({ sb, userId, madrasaId, role, urlFor, iconUrl })`).
- Built-in events: new registration (`student_registrations` INSERT) and new
  admission (`student_admissions` INSERT) notify every dashboard role; result
  publication (`result_sheets` draft → published) notifies admins and
  ustazas only. Clicking a notification focuses/opens the matching dashboard
  view.
- The dashboard topbar gained a bell toggle button (green when on, dimmed when
  browser-blocked) that requests permission and enables/disables
  notifications; state re-syncs on window focus.
- New `sql/notifications.sql` migration adds the three tables to the
  `supabase_realtime` publication and sets `result_sheets` replica identity
  to FULL (run after the other migrations; repeatable).
- Asset versions: `js/main.js?v=20261219i`, `ASSET_VERSION = '20261219i'`,
  `css/main.css?v=20261218c`, `js/notifications.js?v=20261219a` in all page
  shells.

### Admission ID saved in the browser for the hadiya form

- Just like the registration ID, a successful public admission now saves its
  Admission ID (and the student's name when a saved registration matches) in
  `localStorage` under `iim_admissions`. The hadiya form's Admission ID input
  prefills when exactly one admission is saved and shows a selectable
  suggestion list (ID + name) when several are saved, filling the input and
  running `validateHadiyaAdmissionId()` on selection. The assist re-initializes
  right after an admission succeeds, so it works within the same page session.
- Asset version: `js/landing.js?v=20261219b`.

### Student phone numbers without the trailing country code

- `sql/admissions.sql`: when an admission creates or reuses a student, the
  student's `phone` / `whatsapp` no longer keep the registration's canonical
  country suffix - `+8801303208659 BD` is stored as `+8801303208659`. Re-running
  the migration also cleans existing `students.phone` / `students.whatsapp`
  values that end with a two-letter country code. Run the updated file in
  Supabase SQL Editor.

### Admissions: payment switch, edit and delete

- `sql/admissions.sql`: `student_admissions.student_created` tracks whether the
  admission created the student; `set_admission_payment_status` is now a real
  toggle — `received` completes the admission, `pending` reverts it
  (created student deactivated, reused student only unlinked, registration
  `admitted = false`). New admin-only `admin_update_admission()` edits the
  payment fields and `admin_delete_admission()` reverts completion (if needed)
  and deletes the admission record. Run the updated file in Supabase SQL Editor.
- `/dashboard/admissions/` rows with an admission now have a payment switch
  (pending ↔ received, confirm dialog, optimistic revert on cancel), plus
  edit and delete action buttons alongside the details (eye) button. The
  edit modal reuses the admission modal, prefilled with the stored payment
  fields and calling `admin_update_admission`.
- Asset versions: `js/main.js?v=20261219h`, `ASSET_VERSION = '20261219h'`.

### Admission payment status (pending → received)

- `sql/admissions.sql` adds `student_admissions.payment_status`
  (`pending` default / `received`, additive `add column if not exists` +
  check constraint) and backfills already-completed records to `received`.
- Admission is now two-step: `register_admission` / `admin_register_admission`
  create the admission record with an `IIM-ADM-#######` id and
  `payment_status = 'pending'` WITHOUT adding the student to the batch or
  marking the registration admitted. The new admin-only
  `set_admission_payment_status(id, 'received')` (also the
  `p_payment_status = 'received'` option on `admin_register_admission`)
  completes the admission: creates/reuses the student in the admission's batch,
  sets the registration `admitted = true` + batch, and flips the status to
  `received`. Reverting `received` → `pending` is rejected; repeated received
  calls are idempotent. Old `complete_admission()` is dropped.
- Dashboard `/dashboard/admissions/` now shows পেমেন্ট বাকি/ভর্তি সম্পন্ন badges,
  a "পেমেন্ট Received করুন" action behind a confirm dialog for pending
  admissions, and a payment-status select (default Pending) in the admission
  modal. The public admission success overlay explains that payment
  verification completes admission. Run the updated `sql/admissions.sql`
  again in Supabase SQL Editor.
- Asset versions: `js/main.js?v=20261219g`, `ASSET_VERSION = '20261219g'`.

### Admission system (ভর্তি / এডমিশন)

- New `sql/admissions.sql` migration (run after `sql/student-registrations.sql`)
  adds `students.registration_id`, the `student_admissions` table (one
  admission per registration, `IIM-ADM-#######` ids, payment method/name,
  account number, Trx ID, amount, opinion), its RLS and sequence, the public
  `admission_open_batch()` and `register_admission()` RPCs, and the
  admin-only `admin_register_admission()` RPC. Completing an admission marks
  the registration `admitted = true` in the admissions-open batch, adds (or
  reuses) the student in that batch, and records the admission — duplicate
  admissions/students are blocked by a unique `registration_id` on
  `student_admissions`, the unique `students.registration_id` index, the
  registration row lock, and a same-batch name+phone match.
- Deleting a batch now removes its students from the database: the migration
  enforces `students.batch_id` ON DELETE CASCADE, and the batches view deletes
  the batch's student rows before deleting the batch row.
- Public admission form: the batch select is removed. The form shows an
  admission-open batch banner (`admission_open_batch()`), submits to the
  Supabase `register_admission` RPC instead of Apps Script, and the server
  automatically picks the latest-created batch with admissions open.
- Amount input decrement bug fixed: the amount fields are now
  `type="text" inputmode="numeric"` (no native number spinner/wheel stepping
  that changed the value by one) and strip non-digits while typing, for both
  admission and hadiya amounts.
- New admin-only dashboard tab/route `/dashboard/admissions/`
  (`dashboard/admissions/index.html`, `admissions.js`, `admissions.css`):
  registration list with ভর্তি বাকি/ভর্তি সম্পন্ন status, stats, search,
  centered admission-processing modal, and view-only admission details.
- Asset versions: `js/main.js?v=20261219f` and shell script references,
  `ASSET_VERSION = '20261219f'`, and `js/landing.js?v=20261219a`.

### Per-batch admissions toggle ("ভর্তি চালু")

- `sql/student-registrations.sql` adds the additive, re-runnable
  `batches.admission_open boolean not null default false` column (ভাগ ২খ).
  Unlike `registration_open`, it is not exclusive: several batches can have
  admissions open at once, and admins update it directly on the batch row
  (batches update RLS). Run the updated SQL file in Supabase SQL Editor.
  Registration is unaffected: `register_student` and
  `registration_open_batch()` still resolve the `registration_open` batch.
- The batch create and edit dialogs in `/dashboard/batches/` show an
  "এই ব্যাচে ভর্তি চালু রাখুন" checkbox (saved with the batch insert/update)
  above the registration toggle, with the hint that registration does not
  happen directly here - once admitted, the student is added directly to this
  batch (if several batches have admissions open, the latest-created one is
  used). Batch cards show a "ভর্তি চালু" badge when it is on.
- On the registrations edit modal, the batch select marks `(ভর্তি চালু)`
  batches alongside `(রেজিস্ট্রেশন চালু)`. Setting "ভর্তি হয়েছে কিনা" to
  হ্যাঁ auto-selects and locks the batch select to the latest-created
  admissions-open batch (with an inline note), and saving forces that batch
  so the admitted student lands directly in it. With no batch admitting (or
  with ভর্তি = না) the batch stays manually selectable.
- Asset versions: `js/main.js?v=20261219e` and shell script references,
  `ASSET_VERSION = '20261219e'` (lazy `batches.js`/`batches.css`/
  `registrations.js`).

### Registration list action order

- The eye (view details) button now sits immediately to the left of the
  admin edit button; phone and WhatsApp quick-action links come before the
  eye button (`ফোন → WhatsApp → ডিটেলস → সম্পাদনা → মুছে ফেলা`).
- Asset versions: `js/main.js?v=20261219d` and shell script references,
  `ASSET_VERSION = '20261219d'`.

### Registration list quick actions

- The registration list's details (eye) action now has a soft brand
  background (`action-eye`). Beside it, rows with a phone or WhatsApp number
  get a phone dial link (`tel:`) and a WhatsApp inbox/chat link
  (`https://wa.me/...`) using the existing `assets/icons/whatsapp.png` icon.
  Both links correctly extract digits from stored canonical numbers such as
  `+8801712345678 BD` (BD numbers are normalized to `wa.me/880…`).
- Asset versions: `js/main.js?v=20261219c` and shell script references,
  `ASSET_VERSION = '20261219c'` (lazy `registrations.js`/`registrations.css`).

### Modal layout convention documented: all centered modals must keep their
  bottom action buttons fixed in position while only the inner body scrolls
  (non-shrinking header/footer, scrollable `registration-modal-body`-style
  content area). Both the new-registration and edit-registration modals
  already use this structure and are the documented reference.

### Registration edit modal parity

- The registration edit modal now shares the new-registration modal's
  centered card design and behavior: `registration-modal` card with close
  button, scrollable body, sticky action footer, inline per-field errors,
  and the same Bengali-digit-aware phone/WhatsApp/Facebook validation.
  Validation covers both vacant and filled fields: name and phone are
  required, while optional WhatsApp/Facebook values are checked only when
  present; submitting waits for `intl-tel-input` assets/utils before the
  final check. Phone and WhatsApp fields use the shared `PhoneInput` widget;
  stored canonical numbers (`+880… BD`) are split into number + country when
  displayed and saved back in canonical `+E.164 ISO2` form.
- `PhoneInput.attach` accepts an optional `initialCountry` ISO2 override
  (defaults to `bd`) so edited numbers open with the right country flag.
- Asset versions: `js/main.js?v=20261219b` and shell script references,
  `ASSET_VERSION = '20261219b'` (lazy `registrations.js`/`registrations.css`
  and `js/phone-input.js` dependencies), and
  `js/phone-input.js?v=20261219a` on the landing page.
- Fix: both registration modals had `.modal-actions` nested inside
  `.registration-modal-body`, so the buttons scrolled with the fields. The
  action footer is now a sibling after the scrollable body, keeping it fixed
  at the card footer while only the inner body scrolls.

### Date picker format validation

- The reusable `dateField` picker now validates typed dates live and on blur:
  a day above 31, a month above 12, or another invalid complete date shows the
  inline error "সঠিক ফরম্যাটের ডেট দিন" below the input with invalid input
  styling, keeping the typed text for correction. Valid, cleared, or
  calendar-picked dates clear the error.
- Asset versions: `js/main.js?v=20261218i` and `css/main.css?v=20261218b`
  across app and auth shells.

### Shared reusable UI widgets and phone input

- `js/main.js` now exposes shared classic-script widgets used across the
  dashboard: `formField`, `formFeedback`, `fieldError`, `buttonState`,
  `searchInput`, `emptyState`, `countHeading`, and `openCenteredModal`.
  Batches, students, admin, notes, registrations, reports, results,
  add-mark, overview, attendance, workspace setup, and the results
  confirmation dialogs were refactored to use them instead of repeating
  field/feedback/search/empty state/button-busy/modal lifecycle code. Existing
  IDs, classes, Bengali labels, validation messages, and data contracts are
  unchanged.
- Added `js/phone-input.js`, a classic-script shared widget exposing
  `window.PhoneInput` for `intl-tel-input` (attach/ready/placeholder
  controller, digit normalization, country-aware validation including the
  strict Bangladeshi mobile rule, E.164/country extraction, utils waiting,
  lazy CDN asset loading, and the Facebook URL rule). `js/landing.js` now uses
  `PhoneInput` for its phone/WhatsApp fields and digit/Facebook checks, and
  `dashboard/registrations/registrations.js` uses it for its modal fields
  (including fullscreen popup, destroy-on-close, and registration helpers).
  `index.html` loads `js/phone-input.js` before `js/landing.js`, and
  `VIEW_ASSETS.registrations` declares `js/phone-input.js` as a dependency so
  direct navigation and SPA navigation both have `PhoneInput` available.
- Asset versions: `js/main.js?v=20261218h` across all app/auth shells,
  `js/phone-input.js?v=20261218a` on the landing page (dashboard views load it
  as a dependency under `ASSET_VERSION`), `js/landing.js?v=20261218b`, and
  `css/main.css?v=20261218a`. No automated test suite exists in the
  repository; validation is manual in a browser.

### Reusable Bengali date picker

> Later amendment: the picker now opens on input focus and closes on blur
> (interactions inside the popup keep it open; day/nav/clear buttons
> prevent focus steal), and all picker labels/dates are English — `Jan`…`Dec`
> months, `Mo`…`Su` Monday-first weekday grid, ASCII day/year digits, and an
> English `DD/MM/YYYY` input display (Bengali-digit typing still parses).
> Follow-up fix: typed dates now commit on blur even when an outside click
> closed the popup first (the old popup-ownership guard silently dropped
> them), clicking the already-focused input reopens the popup, stale blur
> timers no longer close a freshly reopened popup, `get()` parses in-progress
> input text so submitting without a blur is safe, and the attendance date
> bar's field stays open across the re-render that follows a pick.
> Root cause of the "nothing works" reports: `closeDatePicker()` and
> `dpOutside` read a nonexistent `dpOwner.wrap` property (the api exposes
> `el`), so every close path — day click, blur, Escape, outside click —
> threw a TypeError before committing or hiding the popup. Fixed to
> `dpOwner.el`; verified with a 30-assertion DOM-shim interaction test
> (focus→open, day-click commit, blur commit, focus-out close, outside-click
> close, refocus reopen, select-focus keep-open, mid-edit `get()`, dateBar
> flow). Follow-up: typing a complete valid date now also drives the open
> popup live (navigates to the month, highlights the day — without firing
> `onChange`), and blur reports the last valid value even when the text was
> left partial or invalid (the old code only fired `onChange` when the raw
> text re-parsed, silently dropping soft-committed values). Latest: the live
> sync no longer rewrites the typed text mid-typing (the old normalization
> turned `5/2/27` into `05/02/2027` mid-typing, which felt like
> auto-suggest); the typed text stays exactly as written and canonical
> formatting happens on blur. Asset version `20261218g`.

- `js/main.js` gains a shared, framework-free date picker widget —
  `dateField({ value, min, max, allowClear, ariaLabel, onChange })` returning
  `{ el, get, set, open, close, toggle }`. The input shows the date in Bengali
  `DD/MM/YYYY` (typed entry also parses `DDMMYYYY`, `DDMMYY`, and Bengali
  digits via the new shared `parseDateText`), and a calendar-icon toggle opens
  an NgbDatePicker-style popup: Bengali month/year selects, previous/next
  month arrows (disabled at min/max), a Sun-first Bengali weekday grid, today
  and selected-day highlights, muted disabled outside days, and an optional
  "মুছুন" clear button. One shared popup instance is open at a time;
  outside clicks, Escape, and `go()` close it. Styles live in `css/main.css`
  (`.datefield*`, `.dp-*`); the dead `.range-wrap`/`.sr-date` reports styles
  were removed.
- All native `<input type="date">` usages are replaced by the widget:
  the attendance/overview date bar picker (`dateBar` now toggles the popup
  from the "তারিখ বেছে নিন" button), the reports from/to range fields (the
  local `parseRangeTxt` moved into the shared `parseDateText`), the
  result-sheet create dialog's start/end dates
  (`dashboard/results/results.js`), the sheet edit dialog on the mark-entry
  page (`dashboard/results/add-mark/add-mark.js`), and the batch class start
  date (`dashboard/batches/batches.js`). Value contracts are unchanged —
  every widget still produces `'YYYY-MM-DD'` (or `''` when cleared) and the
  existing validation (`calc.validateSheet`, reports range coupling, RPC
  payloads) is untouched.
- Usage guidance is documented in `docs/development-guide.md` ("Date inputs"
  convention); `docs/architecture.md` lists the widget under `js/main.js`.
- Asset versions: `js/main.js?v=20261218b` and `css/main.css?v=20261218a`
  across all app and auth page shells.

### Batch class start date on the landing page

- Batches gain an optional `class_start_date` column: `sql/student-registrations.sql`
  ভাগ ২ক adds it additively (re-runnable; run the updated file in Supabase SQL
  Editor). The public `registration_open_batch()` RPC now also returns the open
  batch's `class_start_date`.
- `/dashboard/batches/` create and edit dialogs both hold an optional
  "ক্লাস শুরুর তারিখ" date field (saved to `batches.class_start_date`), and
  batch cards show "ক্লাস শুরু: …" when set.
- The landing page's hardcoded free-class date pill (course section) is now
  driven by the open batch through `applyClassStartDate()` in `js/landing.js`:
  future date → "<ব্যাচ> এর ফ্রী ক্লাস শুরু: <বাংলা তারিখ>", passed date →
  "এই ব্যাচে ক্লাস চলছে", and when no batch's registration is open (or no date
  is set) the pill stays hidden. Date comparison uses the visitor's device
  date; Bengali date formatting uses local Bengali month names and digits.
- `js/landing.js` is now cache-busted via `js/landing.js?v=20261218a`, and
  `js/main.js` asset version is `20261217u` across all app and auth page shells.

### Manual student registration from the registrations page

- `/dashboard/registrations/` gained an admin-only "নতুন" button (right of
  the list heading) that opens a centered "নতুন রেজিস্ট্রেশন" modal for
  registering students by hand (offline/phone submissions). The modal
  renders on the shared `confirmHost` as a `modal-card` with a dark
  backdrop, ✕ close button, Escape-to-close, and right-aligned actions —
  the same style as the results mark-entry modal. Its header and action
  footer stay fixed while only the form body scrolls. It shows only the
  input fields — name, batch, phone, WhatsApp, Facebook, institution
  answer, referral id (WhatsApp/Facebook optional, batch defaulting to the
  currently open registration batch) — without the id note, admitted
  select, or phone-format hint; new registrations always start as
  "ভর্তি-বাকি" and the generated id appears in the success toast.
- The registration id is generated on save, not typed: a new admin-only
  `admin_register_student` RPC in `sql/student-registrations.sql` (ভাগ ৯)
  validates the same fields as the public `register_student` RPC, checks
  for same-name+phone duplicates, and issues the `IIM-REG-#######` id from
  the shared `student_registrations_reg_seq` sequence. It differs from the
  public RPC in that the admin picks the target batch (no
  `registration_open` requirement) and the 20-second rate limit does not
  apply. Run the updated `sql/student-registrations.sql` in Supabase SQL
  Editor to install it.
- On success the modal closes, a toast shows the generated id, and the
  list reloads (`loadRows()` extracted from the view's initial loader).
- Phone and WhatsApp inputs in the new-registration modal now use
  `intl-tel-input` (same version and config as the landing form: BD
  initial country, separate dial code, libphonenumber utils, fullscreen
  country popup so the selector is never clipped by the modal) and are
  validated per selected country exactly like the landing page before
  submit — `isValidNumber()` plus the strict Bangladeshi mobile pattern
  (`(880|0)? 1[3-9]` + 8 digits) only when BD is selected, with a length
  fallback while utils load. Numbers from any country are accepted; the
  RPC receives the E.164 number and the selected country's ISO2 code.
   The modal styles the widget like the landing form (full-width `.iti`,
   roomy left padding for the flag). The Facebook field is validated with
   the landing form's exact rule too — empty is allowed, otherwise only a
   facebook.com profile/id link passes (same regex, same Bengali error),
   and both registration RPCs enforce the same check server-side.
- Phone/WhatsApp validation is now also enforced in the database:
  a new `canonical_registration_phone` helper in
  `sql/student-registrations.sql` is used by both the public
  `register_student` (landing form) and the admin-only
  `admin_register_student` RPCs. Numbers from any country are accepted:
  with a country code the E.164 number is stored as
  `+<number> <ISO2>`; only country-less `0`/`880`-prefixed submissions
  are canonicalized through the Bangladeshi mobile pattern to
  `+8801XXXXXXXXX BD`; invalid numbers raise a Bengali error that
  surfaces in both forms. Run the updated
  `sql/student-registrations.sql` in Supabase SQL Editor to install it.
- `dashboard/registrations/index.html` loads the `intl-tel-input` CSS and
  JS from the same jsDelivr URLs as the landing page, and the modal script
  additionally self-loads both assets on demand (checking for the existing
  global/links first), so the flag and country selector work even with a
  stale cached shell; the modal card allows overflow so the desktop
  dropdown is not clipped. In dark mode the country popup (list, country
  names, and search input) follows the app theme by overriding the
  widget's `--iti-*` variables (`prefers-color-scheme:dark`), and the
  search input's focus ring is a tight box-shadow hugging the input
  instead of the global oversized outline (no gap between ring and input).
  Every modal field validates live (blur + while correcting): errors show
  immediately below each field in red with an invalid border, and submit
  validates/reports all fields at once. The batch picker shows only the
  currently open registration batch; when no batch has registration open
  it shows "রেজিস্ট্রেশন বন্ধ আছে" and the submit button is disabled.
- Admins can delete registrations: each list row gains a red delete
  button (trash icon) next to edit that asks for confirmation
  (`confirmBox`, warns the removal is permanent) and permanently deletes
  the row. Deletion is admin-only via RLS — a new
  "student registrations delete" policy and `grant delete` in
  `sql/student-registrations.sql` (ভাগ ৪) mirror the existing update
  policy; run the updated file in Supabase SQL Editor to enable it.
  After deletion the list and totals refresh without a reload. The full
  registration id (`IIM-REG-#######`) shows directly under each student's
  name as a chip — clicking it copies the id to the clipboard (replacing
  the former digits-only side box). The list rows are now minimal — just
  the name and the id chip: the inline contact details, admitted badge,
  and the row's call/WhatsApp/Facebook shortcuts and admitted toggle moved
  into a new "ভিউ" (eye icon) button that opens a read-only details modal
  (shared `confirmHost`, same card style) with every stored field — reg
  id (click to copy), batch, phone, WhatsApp, Facebook link, institution
  answer, referral id, admitted badge, and submission time — plus an
  edit button for admins; the admitted flag is still editable through
  the edit sheet.
- `js/main.js` asset version bumped to `20261217o` across all app and auth
  page shells.

### Dedicated batch management page

- New admin-only dashboard feature `/dashboard/batches/` (shell +
  `batches.js` + `batches.css`, registered in `js/main.js`'s `TABS`,
  `visibleTabs`, and `VIEW_ASSETS` with a new `layers` icon). The page
  creates, renames, and deletes batches, shows each batch's active student
  count and primary ustaza, and holds the per-batch registration toggle
  (`set_batch_registration` RPC) that previously lived on the students page.
- `/dashboard/students/` is now students-only: it keeps the batch selector
  and, for admins, a shortcut button to batch management; its inline batch
  form, rename/delete tools, and registration toggle moved to the new page.
  The `.reg-switch` styles moved from `students.css` to `batches.css` with
  card-scoped colors.
- The per-batch primary-ustaza assignment ("ব্যাচের প্রধান উস্তাজা") moved
  from the Admin প্যানেল to `/dashboard/batches/`; the admin panel no longer
  renders that section. The write path is unchanged
  (`batches.primary_ustaza_id` update, admin-only via RLS).
- Batch create and edit now both use a centered dialog (`openSheet` gained
  an optional `centered` flag; other sheets stay bottom sheets) holding the
  batch name, the primary-ustaza select, and a registration checkbox
  (create inserts the batch first, then calls `set_batch_registration` to
  turn it on), with the small save button right-aligned at the bottom. The
  "নতুন ব্যাচ" create button sits right of the page heading; the band's
  former name-entry input became a live search over batch and
  primary-ustaza names (Bengali/ASCII digits and letter case both match);
  the list count badge shows the visible count ("দেখানো/মোট" while
  filtering) and a finished create clears the search so the new batch is
  visible; cards keep read-only student counts, the primary
  ustaza, and an open-registration badge.
- `js/main.js` asset version bumped to `20261217g` across all app and auth
  page shells.

### Student registrations move to Supabase

- The landing page's `#registration` form (`#regForm`) no longer submits to
  the Google Apps Script web app: `js/landing.js` now sends it to the new
  public `register_student` Supabase RPC (`sql/student-registrations.sql`)
  via `fetch` — a same-to-same port of the Apps Script registration process
  from `iim-website-f/Code.gs`: `IIM-REG-` + 7-digit counter ids, canonical
  `+<dial code><number> <ISO2>` phone/WhatsApp storage, name+phone duplicate
  rejection that returns the previous registration number, a 20-second
  duplicate-submit limit, the WhatsApp-or-Facebook requirement, Facebook link
  validation, and the "ভর্তি হয়েছে কিনা" flag defaulting to No. Admission and
  hadiya forms remain on Apps Script, and the optional referrer-name lookup
  still uses the Apps Script `lookupReferral` action (marketing-member data
  stays in Google Sheets).
- Registration is batch-aware: `batches` gains a `registration_open` toggle
  (`sql/student-registrations.sql`). Admins flip it where batches are created
  (`/dashboard/students/`); turning a batch on turns the madrasa's other open
  batches off via the `set_batch_registration` RPC. `register_student` saves
  each submission into the open batch, and `registration_open_batch()` shows
  a live open/closed banner above the landing form.
- New dashboard feature `/dashboard/registrations/` (shell + `registrations.js`
  + `registrations.css`, registered in `js/main.js`) lists the submitted
  registrations for admins and ustazas with totals and search. Admins can flip
  the admitted flag inline and edit every stored field (name, phone, WhatsApp,
  Facebook, institution answer, referral id, admitted, batch) in an edit
  sheet. Rows are readable by madrasa members and editable by admins only;
  anonymous visitors access the data exclusively through the RPCs.
- `js/main.js` asset version bumped to `20261217a` across all app and auth
  pages.

### Reliable logout

- Logout now force-clears the Supabase session keys (`sb-…-auth-token*`) from
  `localStorage` (`purgeAuthTokens` in `js/main.js`) right after
  `auth.signOut()`. The pinned supabase-js 2.45.4 only removes the local
  session when its `/logout` network call succeeds (or 401/404s) — offline or
  flaky-network sign-outs kept the stored session, so the login page's
  `getSession()` and the landing page's signed-in redirect bounced the user
  straight back into the dashboard and logout appeared broken. `main.js`
  asset version bumped to `20261210f` across all app and auth pages.

### App-open logo intro

- Each browser session opens once with a cinematic premium logo intro
  (`css/base/intro.css` + `js/intro.js`): particles drift and burst on a
  canvas, the logo circle is drawn in, shockwaves ring the logo, a gradient
  ring spins with the logo floating in a pointer-driven 3D tilt, a shine
  sweeps across it, a progress bar   fills (~3.4s entrance), and the tagline
  "অনলাইনে কুরআন শেখার বিশ্বস্ত প্ল্যাটফর্ম" rises in large type below the
  logo. Dashboard and auth pages keep the intro's ambient
  loop until content is ready and then fade the stage out over the rendered
  content; the landing and public results pages dismiss it automatically
  after the entrance. A `sessionStorage` marker (`iim.intro`) — written by
  the intro engine the moment the premium intro starts (and by the app/auth
  shells' inline head scripts at parse time), read by the inline head script
  before first paint, so a stale cached `main.js` cannot replay it — makes
  every later load in the same
  tab show the plain light loading splash instead — logo pulse plus spinner,
  as before — and the landing/public-results pages skip the overlay
  entirely. The landing redirect itself never touches the marker, so the
  intro plays exactly once per session, on whichever page the session first
  renders it. `prefers-reduced-motion` users get a near-instant
  reveal. Splash styles live in the new shared `css/base/intro.css`
  (removed from `css/main.css`), and the results print stylesheet hides
  both overlays.

### Direct entry for signed-in users

- Signed-in visits no longer flash the login page: `/login/` and
  `/register/` keep their form hidden behind the splash until the session
  check completes, then go straight to `/dashboard/`; logged-out visits
  reveal the form (an inline shell timeout reveals it as a safety net).
- The public landing root now sends signed-in visitors straight to
  `/dashboard/` via an inline `localStorage` session peek — no Supabase
  bundle on the landing page, and share/referral links (`?link=`, `#link=`,
  `?ref=`) are excluded.
- Cache versions for `js/main.js` and `css/base/reset.css` bumped across all
  route shells.

### Default pull-to-refresh

- Removed the custom pull-to-refresh system: `js/main.js` no longer reloads
  the page on a top-third pull-down, the root `overscroll-behavior:none`
  ban is gone so the browser's native pull-to-refresh works as the default,
  and the results mark-entry modal no longer intercepts touches to block
  the gesture. The mark-entry modal keeps its scrollable backdrop layout.

### Batch-based result sheets

- Result sheets are now created by picking batches only; the individual
  student picker is gone and every active student of the picked batches is
  added automatically. The picked batch ids are stored in the new
  `result_sheets.batch_ids` column, and a new `sync_result_sheet_students`
  RPC (run by `sql/result-sheets.sql`, callable by admins and ustazas)
  re-adds newly enrolled active students of those batches every time a
  sheet opens, so mid-exam additions join draft sheets on their own.
  Old sheets backfill their batch ids from their existing students.
- Students already in a sheet keep their rows and marks even if they leave
  the batch. A student added after publishing does not appear in the
  published result — the stored snapshot is untouched; unpublish the sheet,
  enter the student's marks, and publish again to include them. The editor
  still shows such students as pending on published sheets.

### Reading-mark save safeguards

- Stopped silently dropping পড়া (reading) marks at attendance save: marks
  entered for a student without a presence tick are now reported by name in a
  warning toast instead of vanishing, and entries belonging to students outside
  the active list (inactive/removed) are preserved when a session is re-saved
  so historical reading marks are not erased. This prevents classes from
  silently losing their reading marks and then under-counting in result sheets.

### Result mark scheme (total 100)

- Rebased the result mark scheme on a fixed 100 total: attendance full marks
  stay at one mark per held class, reading (পড়া আদায়) full marks now equal
  the number of classes in which reading numbers were actually given (instead
  of all held classes), and a student's reading score is the plain sum of the
  numbers they received (the previous one-mark-per-class cap is gone).
- The oral (মৌখিক) full marks remain the remainder:
  100 − attendance full − reading full − behavior full; negative remainders
  are still rejected. Updated `js/result-calc.js` and the database-side
  `upsert_result_mark` RPC plus the `result_marks_limits_trg` trigger in
  `sql/result-sheets.sql` to use the same formula; run the updated SQL file in
  Supabase to apply it. Already-published sheets keep their stored snapshot.

### Mark entry sub-page and shell behavior

- Moved oral/behavior mark entry out of the results view into a dedicated
  sub-page at `/dashboard/results/add-mark/?sheet=<id>` with its own shell,
  `add-mark.js`, and `add-mark.css`; `/dashboard/results/` remains the sheet
  list and creation page, and legacy `?sheet=` links there redirect to the
  sub-page.
- Routed the sub-page as a child of the results tab: the drawer keeps the
  ফলাফল tab highlighted, `VIEW_ASSETS` registers it with `js/result-calc.js`
  as a dependency, and its back button returns through browser history when
  the sheet was opened from the list (tracked via `history.state`), while
  direct links and reloads replace the route back to the list.
- On the mark-entry page ustazas see a single small "পিছনে" back button at
  the bottom; admins keep the full back/edit/recalculate/publish/delete
  action row.
- Added the role-limited external quick links (Haraf Slider, recording-class
  admin) to the sidebar drawer under "কুইক অ্যাকসেস", sourced from the same
  shared `externalLinksList()` helper the dashboard cards use.
- Replaced pull-to-refresh with fixed rules: a touch starting in the top
  third of the screen and pulling at least one inch straight down refreshes
  the page; pulls started anywhere else, sideways drags, or gestures inside
  the drawer, sheet, or modal overlays never refresh, and native browser
  pull-to-refresh is disabled via `overscroll-behavior:none` on the root
  element.
- Fixed sidebar drawer scrolling: explicit `100dvh` height,
  `overscroll-behavior:contain`, momentum scrolling, a sticky menu header,
  and safe-area top padding that removes the dead space above the menu row.
- Removed the leftover 84px body bottom padding from the retired bottom tab
  bar and gave auth screens `100dvh` height so login/register fit the
  viewport without a trailing scroll gap.
- Raised the sheet overlay z-index above the results editor page so the
  sheet edit form opens in front of it instead of behind.

### Exam result system

- Added `/dashboard/results/` for admin sheet creation/edit/delete,
  recalculation, publishing, and live oral/behavior mark entry by admins and
  ustazas across all madrasa batches.
- Added `/results/` as a no-login published-result page with exam selection,
  podium, search, detail modal, print styles, and Bengali number formatting.
- Added `sql/result-sheets.sql` for the `result_sheets`,
  `result_sheet_students`, and `result_marks` tables, RLS policies, constraints,
  and public snapshot RPC helpers.
- Added shared `js/result-calc.js` helpers and preserved pending students
  without ranks on both draft and public views.
- Established `sql/<feature>.sql` as the convention for standalone, repeatable
  Supabase migrations, including separate files for result sheets and notes.
- Defined that database changes made while editing an existing feature must be
  kept in that feature's own SQL migration, not in the base schema file.
- Updated result mark entry to support partial row saves: editing only oral or
  only behavior preserves the other saved value and can also clear a value.
- Added oral-exam absent marking in `/dashboard/results/`: an absent student
  has no oral mark (their total shows attendance + reading + behavior), gets
  no rank — the rank cell shows "অনুপস্থিত" in the editor and on `/results/` —
  is excluded from ranking, and no longer blocks publishing while absent.
- Added mark-limit validation in both frontend and database: oral/behavior
  inputs flag out-of-range values live and clamp to পূর্ণমান on blur, the
  `upsert_result_mark` RPC rejects marks above the oral/behavior maximums, and
  the new `result_marks_limits_trg` trigger plus `oral_absent` column/check in
  `sql/result-sheets.sql` enforce the same limits on direct table writes
  (rerun the migration to apply).

### Code organization

- Established the feature-naming rule in `AGENTS.md`: folders and their files
  are named after the feature (`dashboard/<feature>/<feature>.js|.css|index.html`
  and top-level route folders like `results/`), with all shell references kept
  in sync on create or rename.
- Renamed each feature's `feature.js`/`feature.css` to match its folder name
  (e.g. `dashboard/results/results.js`, `dashboard/notes/notes.js`, and
  `results/results.js` for the public page) and updated every shell reference
  and documentation mention.
- Split feature-specific dashboard JavaScript and CSS from the former shared
  `js/main.js` and `css/main.css` files into each direct route folder.
- Kept `js/main.js` as the shared app core and shell/navigation implementation,
  while feature scripts register their view handlers before shared startup.

### Documentation and governance

- Added shared project rules in `AGENTS.md` for GitHub Copilot and Kilo Code.
- Added minimal tool-specific instruction entry points that reference the
  shared rules.
- Replaced generic scaffold documentation with guidance based on the existing
  attendance app, its actual Supabase integration, and available validation
  workflow.
- Added separate `login.html` and `register.html` pages, with their form
  handlers in `js/auth.js`.
- Added `/login` and `/register` directory-index aliases for static hosting.
- Moved the login and registration pages into their feature route folders.
- Restored the course landing page directly in the root `index.html` for the
  public home route.
- Added `/dashboard/` and direct feature routes under `/dashboard/`; app view
  navigation and new attendance-share links no longer use hashes.
- Retained support for existing hash-based attendance-share links while
  generating direct-path links for new shares.
- Added the Students shortcut and batch-filtered list for ustazas. Phone and
  WhatsApp icons open the corresponding contact action; admins can edit or
  remove students, while members can add them.
- Restricted student updates to admins in the Supabase RLS schema.
- Added the `marketing-leader` role with read-only access to the student list;
  admins can assign or remove this role from the member panel.
- Applied the local BDCleanBN font only to Bengali characters across the
  public landing page, authentication pages, and dashboard routes, preserving
  Latin font stacks for English text.
- Restyled dashboard quick links with vertically stacked icon, title, and
  description; use two columns on mobile and three on larger screens.
- Updated quick links to one column on mobile and two on larger screens, with
  incomplete final rows centered.
- Updated quick links to three columns on larger screens and two on mobile,
  retaining centered incomplete rows.
- Added role-limited external quick links for the Haraf Slider and recording
  class admin site, with icon-only copy-link buttons inside each card.
- Enabled Overview and Reports routes for ustazas and fixed reading-mark
  totals to accept Bengali or English decimal values, including `.3`/`.৩`
  notation.
- Added a personal Notes dashboard feature with title/details, create/edit/delete
  actions, details-only copying, and user-scoped Supabase RLS.
- Added `sql/user-notes.sql` as a standalone, repeatable Supabase migration for
  the Notes feature.
- Updated Notes with a modal editor and `Only me` / `Everyone` visibility.
  Admins can read all madrasa notes; users can only edit or delete their own.
- Standardized all edit controls with warning-theme styling and all delete
  controls with danger-theme styling across the dashboard.
- Changed saved note rows to show only title, privacy, creator, and
  dd/mm/yyyy with h:mm AM/PM; actions remain aligned to the right on all screens.
- Made icon-enabled action buttons icon-only on mobile viewports.
- Removed the mobile icon-only button collapse so every button that combines
  an icon with a label renders identically (icon + Bengali text) on all screen
  sizes, including sidebar logout and note action rows; buttons designed
  icon-only (topbar, mini actions) stay unchanged.
- Hardened direct-path loads: feature scripts and stylesheets now load on
  demand from a `VIEW_ASSETS` registry in `main.js` (keyed by a single
  `ASSET_VERSION` constant) instead of per-page `<script>`/`<link>` tags, so
  stale cached HTML that references pre-rename `feature.js`/`feature.css`
  files can no longer break a reload. A missing or failed view script shows a
  visible error with a refresh action instead of a silent blank view, shell
  and link-page render failures surface visible error screens, and the drawer
  helpers moved back into `main.js` so the shell no longer depends on a
  feature script being preloaded.
- Added note sharing with WhatsApp chat selection and the native app/chat
  chooser for Messenger and other apps. Shared content contains only note details.
- Added a view button (eye icon) on other members' notes in the saved notes
  list, opening the full note read-only in a sheet; owners keep inline
  edit/delete, and the shared `eye` icon joined the shared icon set.
