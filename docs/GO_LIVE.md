# Go-live checklist: Frido Care Academy

## 1. Server (once): see DEPLOY_GCP.md
- [ ] Personal GCP project with billing on
- [ ] `deploy/gcp/01-create-vm.sh` then `02-bootstrap-vm.sh`
- [ ] DNS A record for the academy domain points at the VM IP; `https://<domain>/login` loads

## 2. Super Admins (Administrator does this once)
Log in at `https://<domain>/app` as **Administrator** (password in `~/academy-secrets.env` on the VM), open **User → New**:
- Email: your real email (or leave blank and set Employee Code: the email is generated)
- Employee Code: e.g. `SA001` · Academy User Type: `HO Admin`
- Roles: `System Manager`, `Academy HO Admin`, `Moderator`, `LMS Student`
- Set a password under *Change Password*
Make 2 super admins (you + one backup). After that, use `/academy-admin` for everything.

## 3. Brand
- [ ] Website Settings → **Banner Image**: upload the real Frido logo (SVG/PNG). It appears on login, Control Room and LMS.
- [ ] Website Settings → **Favicon**: Frido favicon.

## 4. Set up in the Control Room (`/academy-admin`)
- [ ] **Regions**: add every region exactly as it appears in the field list
- [ ] **Users → Add user**: HO Admins (Super Admin only), Trainers
- [ ] **Bulk import**: upload the field list (`docs/users_template.csv` format) → check → import → download the credentials CSV
- [ ] Share credentials per region **privately** (not in group chats). Everyone sets their own password at first login.

## 5. Content (Trainers, in `/lms/courses`)
- [ ] Categories: Frido Care Basics, Frido Care Services, Selling Frido Care, Product Knowledge
- [ ] First 3 courses: short video lessons (YouTube unlisted) + PDF + a 5-question quiz per module; turn on *Certificate of completion*
- [ ] Publish

## 6. Assign
- [ ] Control Room → **Assignments → New**: course, who (everyone / region / designation), due date, mandatory
- [ ] Check **Reports → Overdue** after the due date and chase

## 7. Pilot → rollout
- [ ] 10–15 field partners in one region for one week
- [ ] Fix what comes up, then import everyone else

## Before go-live, on the production site
- [ ] Do **not** run `setup.demo.create_demo` in production
- [ ] `developer_mode` off (default)
- [ ] Scheduler enabled (`bench --site <domain> enable-scheduler`), needed for nightly assignment sync
- [ ] Check a backup landed in the GCS bucket the next morning
