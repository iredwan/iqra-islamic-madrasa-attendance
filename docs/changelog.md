# Changelog

Significant project changes are recorded here. This log does not replace Git
history.

## [Unreleased]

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
