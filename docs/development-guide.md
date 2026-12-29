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
  `login/index.html`; their validation/submit handlers belong in
  `js/auth.js`. Staff registration lives in the standalone `staff-register/`
  page (`staff-register.js` / `staff-register.css`); `register/index.html` and
  `ustaza-register/index.html` redirect there.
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
- **Shared UI widgets:** Reuse the framework-free widgets instead of
  rebuilding the same markup/behaviour in each feature. `js/main.js` provides
  `formField(label, control, opts)` (label, optional select wrapper/optional
  marker/inline error), `formFeedback()` (form-level `.form-error` with
  `clear()`/`show(msg, focusEl)`), `fieldError(input)` (inline `.field-error`
  plus `input-invalid`), `buttonState(btn, idleText, renderLabel)` (disabled +
  label busy/idle state), `searchInput(opts)` (`.text-input` search field with
  input listener), `emptyState(children, opts)` (`.empty`, or `{ muted:true }`
  for `.muted-box`), `countHeading(title, countEl, extra)` (`.h2` with count),
  and `openCenteredModal(card, opts)` (centered dialog on `confirmHost` with
  backdrop class, scroll lock, Escape close, and `close()` controller).
  Feature scripts should call these globals rather than duplicate the DOM
  structure or event lifecycle. `openSheet`/`openCenteredModal` remain
  distinct: sheets render in `sheetHost`, centered modals in `confirmHost`.
- **Modal design (mandatory everywhere):** Every modal in every feature must
  use the same design as the new-registration modal in
  `dashboard/registrations/registrations.js` (opened from the **নতুন** /
  Register button on the registration page). Build it on the shared
  `confirmHost` with `openCenteredModal(card, { backdropClass:
  'registration-backdrop', lockScroll:true })`; the card must be
  `div.modal-card.registration-modal[role="dialog"][aria-modal="true"]` with a
  `.modal-close` ✕ button, an `<h3>` title header, a
  `form.registration-modal-form` wrapping a scrollable
  `div.registration-modal-body`, and a non-shrinking `div.modal-actions` footer
  placed outside the scrolling body. The `.registration-modal`,
  `.registration-backdrop` and `.registration-modal-body` styles live in
  `css/main.css` (shared by all features). Never use `openSheet`/custom cards
  for a modal, never put action buttons inside scrollable content, and never
  rely on scrolling the whole card or backdrop to reach the buttons. Every new
  or edited modal must keep the header and bottom action bar fixed while only
  the inner body scrolls.
- **Supabase configuration:** The project URL and publishable key live only in
  `js/config.js` (`window.IIM_SUPABASE_CONFIG`). Never copy them into another
  script or page; load `js/config.js` before any script that reads it.
- **District/Upazila fields:** For a searchable জেলা/উপজেলা picker reuse
  `js/bd-geo.js`: `BDGeo.searchPair({ district, upazila, onChange })` returns
  `{ district, upazila, ready, getDistrict(), getUpazila() }` (controls expose
  `.el`, `getValue()`, `setValue()`, `setOptions()`, `setDisabled()`), and
  `BDGeo.searchSelect(opts)` builds a single searchable combobox. Component
  styles are injected once by the script (`.bdgeo-*`), and the existing native
  `<select>` forms can stay on `BDGeo.initPair`.
- **Phone/Facebook input:** Use `js/phone-input.js` (`window.PhoneInput`) for
  every `intl-tel-input` field instead of hand-rolling country placeholder,
  validation, E.164/country or dropdown logic. `PhoneInput.attach(input, opts)`
  accepts optional `initialCountry` (ISO2, default `bd`; the registration edit
  modal passes the stored number's country) and
  returns a controller `{ input, iti, ready, refreshPlaceholder, destroy }`
  (the registrations modals use `fullscreenPopup:true` and call
  `destroy()` on close); callers validate with
  `PhoneInput.isValidNumber(iti, ctrl.ready, value)`, normalize digits with
  `PhoneInput.normalizeDigits(value)`, and read payloads with
  `PhoneInput.number(iti)`/`PhoneInput.countryIso(iti)`. The shared
  `BD_PHONE_REGEX` and `FACEBOOK_URL_REGEX` rules live there. The landing page
  loads `js/phone-input.js` before `js/landing.js`; dashboard views that use it
  declare `js/phone-input.js` in `VIEW_ASSETS` `deps` in `js/main.js`.
- **Date inputs:** Always use the reusable date picker — `dateField({...})`
  from `js/main.js` — wherever a date is entered. Do not add native
  `<input type="date">` elements. The widget renders a text field (English
  `DD/MM/YYYY` display; typed `DD/MM/YYYY`, `DDMMYYYY`, `DDMMYY`, or Bengali
  digits are accepted) with a calendar-icon toggle. Focusing the input opens
  the NgbDatePicker-style popup and leaving it (blur) closes it — clicking
  inside the popup (days, navigation, clear) never steals focus, and focus
  moved into the month/year selects keeps it open. While typing, a complete
  valid date is parsed live: the open popup navigates to that month and
  highlights the day immediately (without firing `onChange`), and on blur
  the last valid value is reported once. The typed text itself is never
  rewritten or auto-completed mid-typing — whatever the user writes stays in
  the input; canonical `DD/MM/YYYY` formatting happens only on blur. A day
  above 31, a month above 12, or another invalid complete date shows the
  inline error "সঠিক ফরম্যাটের ডেট দিন" below the input until corrected. The
  popup shows English
  labels (`Jan`…`Dec`, `Mo`…`Su`, Monday-first grid, ASCII day/year digits)
  with today and selected-day highlights, disabled outside/min/max days, and
  an optional "মুছুন" clear button. The commit runs even when an outside
  click closed the popup first, clicking the already-focused input reopens
  it, and stale blur timers can never close a freshly reopened popup.
  Options: `value` (`'YYYY-MM-DD'` or `''`), `min`/`max` (inclusive
  `'YYYY-MM-DD'` bounds), `allowClear` (default `true`; set `false` for
  required dates), `ariaLabel`, and `onChange(value)` which fires with a
  valid in-range `'YYYY-MM-DD'` or `''`. The call returns
  `{ el, get, set, open, close, focusInput, toggle }` — read the committed
  value with `get()` at submit time (`get()` also parses the in-progress text
  while the field is focused, so submitting without a blur is safe) and use
  `set()` when the value changes elsewhere. The popup is a single shared
  instance (opening one closes the other, Escape/outside click closes it,
  `go()` cleans it up), so no extra per-feature wiring is needed. Existing
  usages to copy: attendance/overview
  date bar (`dateBar` in `js/main.js` — its field stays open across the
  re-render that follows a pick), reports range fields
  (`dashboard/reports/reports.js`), result-sheet create/edit dates
  (`dashboard/results/results.js`,
  `dashboard/results/add-mark/add-mark.js`), and the batch class start date
  (`dashboard/batches/batches.js`).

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
Authentication pages are served directly from `/login/`; registration is at
`/staff-register/` (`/register/` and `/ustaza-register/` redirect there).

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
as the separate notes migration. Landing-page forms use only Supabase RPCs:
`sql/student-registrations.sql` (registration), `sql/admissions.sql`
(admission) and `sql/hadiya.sql` (hadiya); do not add Google Form/Apps Script
integrations.

## Documentation and handoff

Update `docs/architecture.md` when the implementation architecture changes,
`README.md` when setup or operations change, and this guide when development
workflow changes. Add significant delivered changes to `docs/changelog.md`.
Report modified files and exact validation performed, including limitations.
