# Development Guide

## Before changing code

1. Read the common rules in `AGENTS.md`.
2. Inspect the relevant UI, event handlers, data access, styles, and existing
   uncommitted changes.
3. Check `docs/architecture.md` and the existing SQL contract where relevant.
4. Make the smallest change that preserves current behavior. Do not add a
   framework, dependency, build step, or new directory without a concrete need.

## Existing implementation conventions

- **Feature naming:** Folders and their files are named after the feature —
  `dashboard/<feature>/index.html`, `<feature>.js`, and `<feature>.css`
  (for example `dashboard/results/results.js`); top-level route folders
  follow the same rule (`results/results.js`). Update every shell reference
  whenever a feature is created or renamed. A nested sub-page follows the
  same rule inside its parent feature (for example
  `dashboard/results/add-mark/`) and must be registered in the
  `VIEW_ASSETS` registry and routed in `js/main.js` (`canAccessView`,
  `viewPath`, `viewFromPath`) so direct paths work and the drawer keeps the
  parent tab highlighted.
- **JavaScript:** `js/main.js` and `js/auth.js` are classic scripts wrapped in
  IIFEs. Login and registration markup belongs in `login/index.html` and
  `register/index.html`; their validation/submit handlers belong in
  `js/auth.js`.
  Attendance app state, shared helpers, and lifecycle remain in `js/main.js`.
  Keep `auth.js` loaded before `main.js` in all attendance/auth HTML pages.
  The public landing page uses Bootstrap and `js/landing.js`; preserve its form
  integration when editing it.
- **DOM and security:** Use semantic, accessible controls and preserve existing
  IDs/classes that the script depends on. Prefer text nodes/`textContent` for
  untrusted text; carefully review any HTML-string generation and input
  validation.
- **CSS:** Reuse tokens from `css/base/tokens.css`; keep the current order of
  token, reset, and app stylesheets. Maintain responsive behavior, visible
  keyboard focus, and existing light/dark color-scheme support.
  Feature-only styles belong in `dashboard/<feature>/<feature>.css`;
  load them from that feature's shell and keep shared styles in
  `css/main.css`.
- **HTML and paths:** Keep the existing single-page shell. Verify root-relative
  app asset paths and stylesheet-relative font paths when changing references.
- **Supabase:** Preserve authentication, roles, data shape, policies, and RPC
  contracts. Never place service-role credentials or other secrets in frontend
  code. Schema changes must be reviewed with their frontend call sites and must
  not be applied to production without explicit authorization.
- **Feature SQL:** Put feature-only tables, indexes, policies, triggers, and RPC
  functions in `sql/<feature>.sql`, separate from the base schema. Make the
  migration repeatable and document prerequisite migrations in its header.
- **Existing feature edits:** When database changes are required for an existing
  feature, update that feature's own SQL file rather than
  `sql/supabase-schema.sql`. Keep the existing migration re-runnable and
  additive unless a separate, explicitly authorized destructive migration is
  required.
- **Language:** Preserve Bengali user-facing text unless localization is part
  of the requested change.

## Run locally

There is no package manifest or project-specific run command. Serve the
repository root over HTTP using VS Code Live Server or, if Python is available:

```sh
python -m http.server 8000
```

Open <http://localhost:8000>. The app depends on a reachable Supabase project
and external CDN/font hosts; a static server alone does not provide the backend.
The public landing page is `/` (or `/index.html`), the app dashboard is
`/dashboard/`, and its features use direct paths such as
`/dashboard/attendance/`, `/dashboard/reports/`, and `/dashboard/students/`.
Authentication pages are served directly from `/login/` and `/register/`.

## Validation

No automated test runner, build, or lint configuration is present. For UI or
behavior changes, exercise the affected path in a browser and check:

- The browser console and network panel for errors or failed required assets.
- Login/setup, relevant roles, and the changed attendance/report/student flow.
- For auth/landing changes, verify that a signed-in visit to `/login/`,
  `/register/`, or the landing root lands directly on `/dashboard/` with no
  login-page flash, and that a signed-out visit still reveals the login form
  (and keeps share/referral links working).
- For student-list changes, verify batch filtering and contact links, ustaza
  add access, admin-only batch editing/student edit-remove, and marketing-leader
  read-only access to the Students route.
- For role-navigation changes, verify ustaza access to Overview and Reports,
  while marketing leaders remain restricted to the Students route.
- For shell/touch changes, verify sidebar drawer scrolling and that page
  refresh uses the browser's default pull-to-refresh with no custom reload
  gesture anywhere in the app.
- Data loading and saves against a permitted non-production Supabase
  environment when backend behavior changed.
- Small/mobile and wider viewport layouts, keyboard operation, and focus states.
- CSS, JavaScript, and image/font URLs after reference changes.

For SQL changes, review the complete script and its RLS/RPC effects. Validate
against a disposable or explicitly authorized Supabase environment. Do not
report a test, deployment, or database execution that was not actually run.
For a feature migration, identify its prerequisite base or feature migrations,
back up the database, and review the complete standalone SQL file before
running it in Supabase SQL Editor. Run `sql/supabase-schema.sql` first for
result sheets, then run `sql/result-sheets.sql`; run `sql/user-notes.sql`
as the separate notes migration.

## Documentation and handoff

Update `docs/architecture.md` when the implementation architecture changes,
`README.md` when setup or operations change, and this guide when development
workflow changes. Add significant delivered changes to `docs/changelog.md`.
Report modified files and exact validation performed, including limitations.
