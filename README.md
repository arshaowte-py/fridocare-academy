# Frido Care Academy

Learning platform for **Frido Care field partners** (the GT field team enabling Frido Care), built on **Frappe LMS 16** with a Frido-branded login, HO user control and reports.

> Status (07 Dec 2026): v1 built and tested on a local Frappe 16.63 + LMS 16.6 site. 6/6 automated tests pass. Not deployed yet.

## What's in v1

| Area | What it does |
|---|---|
| **Login** (`/login`) | Employee Code + password, Frido style, mobile-first. No signup, no email login. |
| **First login** (`/academy-change-password`) | New / reset users must set their own password before anything else opens. |
| **Learner app** (`/lms`) | Frappe LMS, restyled to Frido (Outfit, yellow CTAs, blue progress) at response time. Courses, lessons, quizzes, certificates, mobile bottom tabs. |
| **Course builder** (`/lms/courses`) | Frappe LMS's own builder, for Trainers. |
| **HO Control Room** (`/academy-admin`) | Shopify-admin style: Overview KPIs, Users (add / edit / deactivate / reset password / bulk actions), CSV bulk import with dry run + credentials file, Regions, Courses, Assignments (by everyone / region / designation / user with due dates), Reports (by learner / course / region, overdue, quiz item analysis), Activity log. ⌘K search, day/night, date-range picker, sortable tables, CSV export. |
| **Rules (server-side)** | HO Admins can create Learners and Trainers only; only a Super Admin (System Manager) can create admins. Every admin action is in the Activity log. |
| **Automation** | Assignments enrol matching learners now and every night at 01:30 IST (new joiners included). |

**The `lms` app is not forked.** All Frido changes live in this app (`frido_care_academy`): the theme is injected into `/lms` at response time, so upgrading Frappe LMS is just `bench update`.

## Roles

| Academy type | Frappe roles | Lands on |
|---|---|---|
| Learner | LMS Student | `/lms` |
| Trainer | LMS Student, Course Creator, Batch Evaluator | `/lms` |
| HO Admin | LMS Student, Academy HO Admin, Moderator | `/academy-admin` |
| Super Admin | HO Admin + System Manager | `/academy-admin` |

## Logins

- `username = EMPLOYEE_CODE` (case-insensitive at login).
- Users without a real email get `<code>@academy.frido.local` (never emailed).
- Temp passwords: 10 characters, no look-alike characters (0/O, 1/l/I).

## Run it locally (dev)

```bash
# Frappe 16 needs Python 3.14 + Node 24, MariaDB 10.6+, Redis
bench init --frappe-branch version-16 frappe-bench && cd frappe-bench
bench get-app --branch version-16 payments
bench get-app --branch version-16 lms
bench get-app https://github.com/arshaowte-py/fridocare-academy
bench new-site academy.localhost --admin-password admin
bench --site academy.localhost install-app payments lms frido_care_academy
bench --site academy.localhost set-config developer_mode 1
bench --site academy.localhost execute frido_care_academy.setup.demo.create_demo   # demo users + course
bench start   # http://academy.localhost:8000/login
```

Demo logins (dev only): `SA001` super admin, `HO001` HO admin, `TR001` trainer, `GT001` learner, password `Frido@2026`.

Tests: `bench --site academy.localhost run-tests --app frido_care_academy`

## Code map

```
frido_care_academy/
  hooks.py                 settings hooks, doc events, auth hooks, theme injection, nightly sync
  constants.py             roles, user types, synthetic email domain
  auth.py                  landing page per role, temp-password guard
  theme.py                 injects public/css/academy-theme.css into /lms
  overrides/user.py        employee code -> username, synthetic email, role-grant rules
  setup/install.py         idempotent site set-up (roles, custom fields, System/Website/LMS settings)
  setup/demo.py            demo data (dev only)
  api/users.py             create / update / deactivate / reset / list / detail
  api/imports.py           CSV validate (dry run) -> import -> credentials CSV
  api/assignments.py       course assignments + enrolment sync
  api/reports.py           overview + reports
  api/meta.py              lookups, regions, ⌘K search
  api/account.py           change password
  frido_care_academy/doctype/  Academy Region, Academy Course Assignment, Academy User Import (+ Row), Academy Audit Log
  www/login.*              Frido login
  www/academy-change-password.*
  www/academy-admin.*      HO Control Room shell (JS in public/js/academy-admin.js)
deploy/                    Google Cloud scripts (see docs/DEPLOY_GCP.md)
```

## Next

See `docs/GO_LIVE.md` for the launch checklist and `CLAUDE.md` for how to keep building with Claude Code.
