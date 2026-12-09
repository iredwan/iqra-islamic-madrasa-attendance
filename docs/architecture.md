# Architecture

## Overview

The project has a public Bengali Quran-course landing page and a separate
Bengali attendance app. The landing page uses Bootstrap 5 and its own browser
script; the attendance app is a static single-page interface using classic
JavaScript and Supabase. There is no package manager/build configuration or
ES-module setup.

The existing implementation—not an idealized folder layout—is the
architectural source of truth. Keep changes local to existing files unless a
specific requirement justifies a new file or a migration.

## Current structure

| Path | Responsibility |
|---|---|
| `index.html` | Public course landing page, navigation, course information, and registration/admission/hadiya forms; also the static-hosting root entry point. |
| `dashboard/index.html` | Dashboard landing route at `/dashboard/`. |
| `dashboard/{overview,attendance,reports,students,results,notes,admin}/index.html` | Static shells for direct feature routes. Each loads the shared app script and sets a base URL for root-level assets. |
| `dashboard/results/add-mark/` | Mark-entry sub-page of the results feature: static shell plus `add-mark.js` and `add-mark.css`, served at `/dashboard/results/add-mark/?sheet=<id>`. |
| `login/index.html` | Login page and its login form markup at `/login/`. |
| `register/index.html` | Ustaza registration page and its form markup at `/register/`. |
| `js/landing.js` | Landing-page tab navigation, reveal effects, and Google Apps Script form integrations. |
| `css/landing.css` | Visual styles for the public landing page. |
| `js/auth.js` | Supabase sign-in/sign-up handlers and form validation for the separate auth pages. Exposes a small `AttendanceAuth` factory for `main.js` to supply app dependencies. |
| `js/main.js` | Shared application configuration, state, DOM helpers, data access, shell/navigation, workspace setup, and startup in a classic script. It initializes the auth handlers and registers the dashboard shell. |
| `dashboard/<feature>/<feature>.js` | Feature-specific classic JavaScript beside that direct route's HTML, named after the feature folder (e.g. `dashboard/results/results.js`). |
| `dashboard/<feature>/<feature>.css` | Feature-specific styles beside that direct route's HTML, named after the feature folder. |
| `css/base/tokens.css` | CSS custom properties, color-scheme values, and local font-face definitions. |
| `css/base/reset.css` | Small global reset, default elements, focus styles, and page wrapper. |
| `css/main.css` | App layout and component styles, responsive rules, and the rest of the UI styling. |
| `assets/logo/` | Logo and bKash images used by the public landing page. |
| `assets/images/` | App logo and other images. |
| `assets/icons/` | Icon assets. |
| `assets/fonts/` | Local Bengali font files. |
| `sql/supabase-schema.sql` | Supabase schema setup and migration SQL for the main application tables. |
| `sql/user-notes.sql` | Standalone, repeatable Supabase SQL Editor migration for the personal notes table, policies, and grants. |
| `sql/result-sheets.sql` | Standalone, repeatable Supabase migration for result sheets, marks, RLS, and public snapshot RPCs. |
| `js/result-calc.js` | Shared attendance, reading, oral, behavior, ranking, mark-limit clamping, and oral-absent-aware validation calculations. |
| `results/index.html`, `results/results.js`, `results/results.css` | Public, no-login result page that reads published snapshots only. |
| `docs/` | Project architecture, development guidance, and changelog. |
| `AGENTS.md` | Shared project-wide development governance for coding agents. |
| `.github/copilot-instructions.md` | Minimal GitHub Copilot entry point referencing shared governance. |
| `.kilocode/rules/project-rules.md` | Minimal Kilo Code rule entry point referencing shared governance. |

There are no `pages/`, `components/`, or JavaScript module directories in the
current app. Do not create them simply to match a generic scaffold.

## Runtime and data flow

1. `index.html` loads Bootstrap assets and `js/landing.js` for the public
   course landing page. Legacy attendance-share hashes are converted to
   `/dashboard/attendance/?link=...`. An inline head script peeks the
   Supabase session marker in `localStorage` (without loading Supabase) and
   sends signed-in visitors straight to `/dashboard/`; share and referral
   links (`?link=`, `#link=`, `?ref=`) are excluded from that redirect.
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
   `js/result-calc.js` as a results dependency), loads a view's assets on
   demand the first time that view renders, and registers them into the shared
   view registry before the view renders. Nested sub-pages such as
   `dashboard/results/add-mark/` are registered the same way (with
   `js/result-calc.js` as a dependency) and route as sub-tabs of their parent
   feature. A missing view script shows a
   visible error with a refresh action instead of a silent blank view.
3. `login/index.html` and `register/index.html` contain their own form markup.
   `js/auth.js` validates and submits those forms; `js/main.js` manages app
   state, session setup, and navigation. App views use direct paths under
   `/dashboard/`; navigation updates browser history without hash routes.
   Unauthenticated visits redirect to `/login/`; successful login opens
   `/dashboard/`; `/login/` and `/register/` resolve directly to their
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
4. The app uses Supabase authentication and accesses madrasa, membership,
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
   admin-only.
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
shell — loads only the core stylesheets. The BDCleanBN faces are limited to Bengali Unicode characters so English
continues to use the page's Latin font stack.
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
- Avoid adding dependencies, build tooling, or new layers without a demonstrated
  need. Do not reorganize the repository for theoretical scalability.
