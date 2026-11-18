# Iqra Islamic Madrasa Attendance

The public home page is the Iqra Islamic Madrasa course landing page. The
separate attendance app supports account and madrasa setup, batches and
students, attendance entry, reports, and member administration.

## Technology

- HTML, CSS, and browser JavaScript. The landing page uses Bootstrap 5; the
  attendance app uses vanilla JavaScript.
- The attendance app uses Supabase for authentication and application data.
- Dashboard route shells load the Supabase JavaScript UMD client from jsDelivr;
  the landing page loads Bootstrap and Google Fonts remotely.
- The landing-page registration/admission forms retain their Google Apps Script
  integration.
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
│   └── admin/index.html
├── login/index.html
├── register/index.html
├── js/
│   ├── auth.js
│   ├── landing.js
│   └── main.js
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
uses external CDN/font hosts and Google Apps Script. The dashboard is at
`/dashboard/`; features have direct paths such as `/dashboard/attendance/`,
`/dashboard/reports/`, and `/dashboard/students/`. View navigation does not use
hashes. Login and registration pages live at `/login/` and `/register/`.
Successful login opens the dashboard.

## Supabase setup

For the attendance app, review `sql/supabase-schema.sql` and run the
complete script in the Supabase Dashboard's SQL Editor. The script documents
its supported schema upgrades and is designed to be re-runnable. Back up
important data and review database changes before applying them in production.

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
