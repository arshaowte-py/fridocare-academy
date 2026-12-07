#!/usr/bin/env bash
# Runs ON the VM. Installs Docker, builds an image with frappe + lms + frido_care_academy
# (using the official frappe_docker), starts it with HTTPS, and creates the site.
set -euo pipefail
cd "$(dirname "$0")"; source ./config.env
HOME_DIR=$(pwd)

# 4 GB RAM is tight for building the frontend: add 4 GB swap once
if ! swapon --show | grep -q swapfile; then
  fallocate -l 4G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  grep -q '/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

if ! command -v docker >/dev/null; then
  curl -fsSL https://get.docker.com | sh
fi

[ -d frappe_docker ] || git clone --depth 1 https://github.com/frappe/frappe_docker
cd frappe_docker

echo "== Build image (10-20 min the first time)"
DOCKER_BUILDKIT=1 docker build \
  --build-arg=FRAPPE_PATH=https://github.com/frappe/frappe \
  --build-arg=FRAPPE_BRANCH=version-16 \
  --secret=id=apps_json,src="$HOME_DIR/apps.json" \
  --tag=frido-care-academy:latest \
  --file=images/layered/Containerfile .

echo "== Secrets (generated once, kept in ~/academy-secrets.env, chmod 600)"
SECRETS="$HOME_DIR/academy-secrets.env"
if [ ! -f "$SECRETS" ]; then
  echo "DB_PASSWORD=$(openssl rand -hex 16)" > "$SECRETS"
  echo "ADMIN_PASSWORD=$(openssl rand -base64 18)" >> "$SECRETS"
  chmod 600 "$SECRETS"
fi
source "$SECRETS"

cat > academy.env <<ENV
CUSTOM_IMAGE=frido-care-academy
CUSTOM_TAG=latest
PULL_POLICY=never
DB_PASSWORD=$DB_PASSWORD
LETSENCRYPT_EMAIL=$LETSENCRYPT_EMAIL
SITES_RULE=Host(\`$SITE_DOMAIN\`)
FRAPPE_SITE_NAME_HEADER=$SITE_DOMAIN
ENV

docker compose --env-file academy.env \
  -f compose.yaml -f overrides/compose.mariadb.yaml -f overrides/compose.redis.yaml -f overrides/compose.https.yaml \
  config > "$HOME_DIR/academy-compose.yaml"
docker compose -p academy -f "$HOME_DIR/academy-compose.yaml" up -d
sleep 30

echo "== Create site"
if ! docker compose -p academy -f "$HOME_DIR/academy-compose.yaml" exec backend ls "sites/$SITE_DOMAIN" >/dev/null 2>&1; then
  docker compose -p academy -f "$HOME_DIR/academy-compose.yaml" exec backend \
    bench new-site "$SITE_DOMAIN" --mariadb-user-host-login-scope=% \
    --db-root-username root --db-root-password "$DB_PASSWORD" --admin-password "$ADMIN_PASSWORD" \
    --install-app payments --install-app lms --install-app frido_care_academy
  docker compose -p academy -f "$HOME_DIR/academy-compose.yaml" exec backend bench --site "$SITE_DOMAIN" enable-scheduler
fi

echo "== Nightly backup to Cloud Storage (02:00 IST)"
( crontab -l 2>/dev/null | grep -v academy-backup; echo "30 20 * * * bash $HOME_DIR/backup.sh >> $HOME_DIR/backup.log 2>&1 # academy-backup" ) | crontab -

cat <<MSG

Frido Care Academy is live at https://$SITE_DOMAIN  (HTTPS certificate can take a minute)
Administrator password is in $SECRETS (keep it safe).
Next: log in at https://$SITE_DOMAIN/app as Administrator and create the Super Admin users
(see docs/GO_LIVE.md), then delete nothing else: Administrator stays as break-glass.
MSG
