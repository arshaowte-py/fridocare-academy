# Deploy on Google Cloud (personal project first)

Firebase Hosting can't run Frappe (it needs Python, MariaDB, Redis and background workers running all the time), so the academy runs on **one Compute Engine VM** in the same Google Cloud account, using the official `frappe_docker` images.

**Cost (estimate, check current GCP pricing):** e2-medium VM + 40 GB disk + static IP + small backup bucket ≈ ₹3–4.5k/month.

## Once
1. **Push this app to GitHub** (your personal account) as `frido_care_academy`. If the repo is private, put a fine-grained read-only token in the URL in `deploy/apps.json` (`https://<token>@github.com/<you>/frido_care_academy`), or make it public: there are no secrets in it.
2. Edit `deploy/apps.json` → your repo URL.
3. Install the gcloud CLI, `gcloud auth login`, create a project with billing.
4. `cd deploy/gcp && cp config.env.example config.env` and fill it in.
5. `bash 01-create-vm.sh` → creates static IP, firewall (80/443 open; SSH only via Google IAP), VM in Mumbai, daily disk snapshots (7 days), backup bucket (30 days).
6. Point DNS: `A  <your domain>  →  <VM IP>`.
7. Copy files and SSH in (commands are printed by step 5), then on the VM: `sudo bash 02-bootstrap-vm.sh`
   - Builds a Docker image with frappe + payments + lms + frido_care_academy
   - Starts MariaDB, Redis, workers, scheduler, nginx + Traefik with a free Let's Encrypt HTTPS certificate
   - Creates the site and installs the apps (Frido settings are applied automatically)
   - Generates DB/Administrator passwords into `~/academy-secrets.env` (chmod 600)
   - Adds a nightly backup (02:00 IST) to Cloud Storage
8. Follow `GO_LIVE.md`.

## Deploying changes
Push to `main`, then on the VM: `sudo bash update.sh` (backup → rebuild image → restart → migrate).

## Restore drill (do it once)
`gcloud storage ls gs://<bucket>/` → copy the latest `*-database.sql.gz` and files tars to the VM →
`docker compose -p academy -f academy-compose.yaml exec backend bench --site <domain> restore <sql.gz> --with-public-files <tar> --with-private-files <tar>`

## Migrating to the org later
1. Create the org GCP project and run `01-create-vm.sh` there.
2. Take a fresh backup on the personal VM (`bash backup.sh`), copy it to the new VM, create the site with the same domain and `bench restore`.
3. Move DNS to the new IP; keep the old VM for a week, then delete it.
4. Transfer the GitHub repo to the Frido org and update `apps.json`.
