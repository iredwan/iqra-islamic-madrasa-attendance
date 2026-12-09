# Changelog

Significant project changes are recorded here. This log does not replace Git
history.

## [Unreleased]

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
