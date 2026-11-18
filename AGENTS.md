# Project Governance

These are the shared development rules for this repository. GitHub Copilot and
Kilo Code must follow them; tool-specific instruction files only point here.
The running implementation is authoritative when it differs from documentation.
Inspect the relevant code and document real discrepancies rather than changing
working behavior to match stale guidance.

## Project and architecture

- This repository contains the Iqra Islamic Madrasa course landing page and a
  separate attendance web app. The landing uses Bootstrap 5 and browser
  JavaScript; the attendance app uses HTML, CSS, classic JavaScript, and
  Supabase.
- Preserve the current structure and behavior. Do not introduce frameworks,
  build systems, modules, dependencies, pages, or folders without a concrete
  requirement. Do not add a JavaScript application framework.
- `index.html` is the public course landing page and required static-hosting
  root entry point. `dashboard/` contains the app dashboard and direct-path
  shells for its features.
  `login/index.html` and `register/index.html` are the separate authentication
  pages. `js/landing.js` powers the landing page, `js/main.js` contains app
  state, startup, and path navigation, and `js/auth.js` handles the
  authentication forms.
  `css/base/` contains foundational styles; `css/main.css` contains the app
  styles; `assets/` contains images, icons, and fonts; and `sql/` contains the
  Supabase schema. See `docs/architecture.md` for the actual responsibilities.
- The JavaScript uses classic scripts and IIFEs, not native ES modules. Keep
  `js/auth.js` loaded before `js/main.js`; follow existing patterns unless a
  separately justified change is requested.

## Change rules

- Inspect the relevant implementation, references, and existing user changes
  before editing. Make the smallest change that satisfies the request.
- Preserve current UI, routes, DOM IDs/classes, data contracts, attendance
  records, role behavior, and Supabase integration unless the user explicitly
  requests a change.
- App views use direct `/dashboard/<feature>/` paths; do not reintroduce
  hash-based view navigation. Preserve support for existing attendance-share
  links while generating new links without route hashes.
- Do not restructure files or extract modules just to match a theoretical
  architecture. Keep functionality in its existing files unless there is a
  demonstrated need to move it.
- Treat `sql/supabase-schema.sql` and the database as production data contracts.
  Do not make destructive schema/data changes or alter access policies without
  explicit authorization and careful review.
- Never expose secrets. A browser-side Supabase publishable key is not a
  substitute for database row-level security; never add service-role keys,
  passwords, or other private credentials to frontend files or documentation.
- Avoid unsafe HTML injection and validate untrusted input at the appropriate
  trust boundary. Keep accessibility, responsive behavior, and Bengali-language
  content intact.
- Update only directly related documentation when behavior, architecture,
  setup, or development guidance changes. Record significant project changes in
  `docs/changelog.md`.

## Validation and reporting

- This repository has no package manifest or configured build, lint, or
  automated test suite. Do not invent commands or claim automated tests ran.
- For app changes, validate the affected behavior in a browser where possible;
  check changed HTML references, script/style paths, asset paths, console
  errors, and responsive behavior. Validate SQL changes against an appropriate
  Supabase environment only when authorized and available.
- State exactly which checks were run and disclose checks that could not be
  performed.
- Do not overwrite or revert unrelated or uncommitted user changes.

## Documentation guide

- `README.md`: actual app overview, setup, and local run instructions.
- `docs/architecture.md`: current files, runtime, and data flow.
- `docs/development-guide.md`: safe development and validation workflow.
- `docs/changelog.md`: significant project changes.
