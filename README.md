# Iqra Islamic Madrasa Attendance

The public home page is the Iqra Islamic Madrasa course landing page. The
separate attendance app supports account and madrasa setup, batches and
students, attendance entry, reports, result sheets, and member administration.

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
├── register/index.html
├── js/
│   ├── auth.js
│   ├── landing.js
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
├── sql/result-sheets.sql
├── sql/user-notes.sql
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
`/dashboard/reports/`, `/dashboard/students/`, and `/dashboard/results/`.
Mark entry opens as a sub-page at
`/dashboard/results/add-mark/?sheet=<id>`.
The public result page is at `/results/`; use `?exam=<slug>` to open a specific
published exam. View navigation does not use hashes. Login and registration
pages live at `/login/` and `/register/`. Successful login opens the dashboard.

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
Feature-specific SQL is kept in separate repeatable migrations:

- Run `sql/result-sheets.sql` for the exam result feature after the base
  schema is available.
- Run `sql/user-notes.sql` for the personal notes feature.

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
