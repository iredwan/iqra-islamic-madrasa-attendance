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
| `dashboard/{overview,attendance,reports,students,admin}/index.html` | Static shells for direct feature routes. Each loads the shared app script and sets a base URL for root-level assets. |
| `login/index.html` | Login page and its login form markup at `/login/`. |
| `register/index.html` | Ustaza registration page and its form markup at `/register/`. |
| `js/landing.js` | Landing-page tab navigation, reveal effects, and Google Apps Script form integrations. |
| `css/landing.css` | Visual styles for the public landing page. |
| `js/auth.js` | Supabase sign-in/sign-up handlers and form validation for the separate auth pages. Exposes a small `AttendanceAuth` factory for `main.js` to supply app dependencies. |
| `js/main.js` | Application configuration and state, DOM helpers, Supabase data access, setup flows, attendance, reports, student/batch management, admin UI, and startup. It is an IIFE in a classic script and initializes the auth handlers. |
| `css/base/tokens.css` | CSS custom properties, color-scheme values, and local font-face definitions. |
| `css/base/reset.css` | Small global reset, default elements, focus styles, and page wrapper. |
| `css/main.css` | App layout and component styles, responsive rules, and the rest of the UI styling. |
| `assets/logo/` | Logo and bKash images used by the public landing page. |
| `assets/images/` | App logo and other images. |
| `assets/icons/` | Icon assets. |
| `assets/fonts/` | Local Bengali font files. |
| `sql/supabase-schema.sql` | Supabase schema setup and migration SQL for the application. |
| `docs/` | Project architecture, development guidance, and changelog. |
| `AGENTS.md` | Shared project-wide development governance for coding agents. |
| `.github/copilot-instructions.md` | Minimal GitHub Copilot entry point referencing shared governance. |
| `.kilocode/rules/project-rules.md` | Minimal Kilo Code rule entry point referencing shared governance. |

There are no `pages/`, `components/`, or JavaScript module directories in the
current app. Do not create them simply to match a generic scaffold.

## Runtime and data flow

1. `index.html` loads Bootstrap assets and `js/landing.js` for the public
   course landing page. Legacy attendance-share hashes are converted to
   `/dashboard/attendance/?link=...`.
2. The dashboard and feature route shells and the auth route pages load the
   Supabase JavaScript UMD bundle from jsDelivr, then `js/auth.js`, then
   `js/main.js`. The auth script defines its factory before `main.js` creates
   it with app dependencies.
3. `login/index.html` and `register/index.html` contain their own form markup.
   `js/auth.js` validates and submits those forms; `js/main.js` manages app
   state, session setup, and navigation. App views use direct paths under
   `/dashboard/`; navigation updates browser history without hash routes.
   Unauthenticated visits redirect to `/login/`; successful login opens
   `/dashboard/`; `/login/` and `/register/` resolve directly to their
   directory-index pages on static hosting. The app shells provide the shared
   overlay, confirmation, and toast containers.
4. The app uses Supabase authentication and accesses madrasa, membership,
   batch, student, attendance-session, and attendance-link data. Some
   operations use Supabase RPC functions defined in the schema.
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

`sql/supabase-schema.sql` is part of the frontend's data contract. It includes
schema setup/upgrades, row-level security, and RPC behavior. Review it together
with its call sites before changing either side. Database changes require
appropriate backup, authorization, and validation; do not make a production
database change as part of routine local work.

## Styling and assets

The app shells and auth route pages load `tokens.css`, then `reset.css`, then
`main.css`. The public landing page also loads `tokens.css` for the shared
locally hosted Bengali-only font faces, followed by its separate `landing.css`.
The BDCleanBN faces are limited to Bengali Unicode characters so English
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

- Preserve the single-page shell, existing view navigation, IDs, classes,
  Supabase contracts, role restrictions, and attendance behavior.
- Continue using plain browser JavaScript and existing script patterns. The
  app is not currently written as native ES modules; converting it is an
  architectural migration, not a prerequisite for ordinary changes.
- Keep secrets out of browser code. A publishable key is public; database
  authorization must be enforced by Supabase policies and RPCs.
- Avoid adding dependencies, build tooling, or new layers without a demonstrated
  need. Do not reorganize the repository for theoretical scalability.
