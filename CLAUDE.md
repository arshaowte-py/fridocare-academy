# CLAUDE.md — Frido Care Academy

Read this before changing anything. It is the source of truth for this repo.

## What this is
**Frido Care Academy**: an internal LMS for Frido Care field partners (Frido's GT field people who enable Frido Care). Built on **Frappe Framework 16 + Frappe LMS 16** (`frappe/lms`, branch `version-16`). This repo is a **custom Frappe app** (`frido_care_academy`) installed on top of `lms`.

Frido = Arcatron Mobility Pvt. Ltd. Always spell it "Frido". Hosted for now on a **personal Google Cloud project**; it moves to the Frido org later (see docs/DEPLOY_GCP.md → "Migrating to the org").

## Golden rules
1. **Never fork or edit `apps/lms` or `apps/frappe`.** Everything Frido goes in this app: hooks, doc events, custom fields (created in `setup/install.py`), www pages, CSS injected by `theme.py`.
2. **Everything reproducible from code.** Settings, roles and custom fields are applied in `setup/install.py` (`after_install` + `after_migrate`). Nothing is clicked by hand in production.
3. **Permissions are enforced server-side.** Every whitelisted method starts with `require_admin()` (or its own check). The `User` `validate` hook blocks non–System Managers from granting roles outside `HO_GRANTABLE_ROLES`.
4. **Every admin action writes `audit()`** → Academy Audit Log.
5. Before touching LMS behaviour, read the LMS source in `apps/lms` (it changes between versions; don't assume names). `apps/lms/AGENTS.md` explains its layout.

## Roles (constants.py)
- Learner → `LMS Student`
- Trainer → `LMS Student`, `Course Creator`, `Batch Evaluator`
- HO Admin → `LMS Student`, `Academy HO Admin`, `Moderator`
- Super Admin → HO Admin + `System Manager` (created by Administrator only)

## Login model
- `username = employee_code` (upper case); System Settings `allow_login_using_user_name = 1`.
- No real email → synthetic `<code>@academy.frido.local`; welcome mails off.
- `must_change_password = 1` on create/reset → `auth.after_request` redirects pages to `/academy-change-password`, `auth.before_request` refuses API calls.
- Landing page after login: set via Frappe's `redirect_after_login` cache in `auth.on_session_creation` (Frappe overwrites `home_page` after that hook, so don't use `home_page`).

## Design rules
- **Learner side**: Frido brand: Outfit font, yellow `#FFD100` primary with black `#101820` text, UI black `#131313`, blue `#307FE2` progress/links, red `#F22B20`, green `#159616`, 12px card radius, mobile-first (402px).
  The LMS SPA is themed by overriding frappe-ui CSS variables + a few classes in `public/css/academy-theme.css`. Primary solid buttons in frappe-ui are `bg-surface-gray-10`; progress fill is `[role=progressbar] > div`.
- **HO Control Room** (`/academy-admin`): Shopify-admin style. 13px base, left nav by category, ⌘K search, day/night toggle, **date-range picker** with a Quick select panel (Today, Yesterday, Last ›, Period to date ›, Quarters ›), start → end inputs, two-month calendar, Cancel / Apply; every table sortable on every column, clickable rows, CSV export at the top; KPI text as short as possible. Vanilla JS (`public/js/academy-admin.js`), no build step.
- Real Frido logo: upload it in **Website Settings → Banner Image** (used on login, Control Room and LMS). Never redraw it.

## Dev
```
bench start                                      # http://academy.localhost:8000
bench --site academy.localhost migrate           # re-applies setup/install.py
bench --site academy.localhost run-tests --app frido_care_academy
bench build --app frido_care_academy             # after adding public/ files
```
Demo data (dev only): `bench --site academy.localhost execute frido_care_academy.setup.demo.create_demo`.

## Definition of done
1. `bench migrate` clean, tests pass (add a test for every new permission rule).
2. Learner pages checked at 402px; Control Room at 1440px, light and dark.
3. No new edits inside `apps/lms` or `apps/frappe`.

## Backlog (next phases)
- WhatsApp reminders for overdue courses (Perisclaw / KwikEngage) from `reports.overdue_rows()`.
- Frido certificate print format (logo, employee code, `FCA-YYYY-#####`) set as LMS certification template.
- Manager view: ASMs see their own team's progress.
- Hindi UI strings (Frappe translations).
- Leaderboard by region; streaks are already in LMS.
- GitHub Actions deploy on tag (see docs/DEPLOY_GCP.md).
