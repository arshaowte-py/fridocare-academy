#!/usr/bin/env bash
# Deploy a new version: rebuild the image from apps.json (pulls latest frido_care_academy main
# and the latest lms/frappe version-16 fixes), restart, migrate. Backup first.
set -euo pipefail
cd "$(dirname "$0")"; source ./config.env
HOME_DIR=$(pwd)
bash backup.sh
cd frappe_docker && git pull -q
DOCKER_BUILDKIT=1 docker build \
  --build-arg=FRAPPE_PATH=https://github.com/frappe/frappe --build-arg=FRAPPE_BRANCH=version-16 \
  --secret=id=apps_json,src="$HOME_DIR/apps.json" --build-arg=CACHE_BUST=$(date +%s) \
  --tag=frido-care-academy:latest --file=images/layered/Containerfile .
C="docker compose -p academy -f $HOME_DIR/academy-compose.yaml"
$C up -d --force-recreate
sleep 20
$C exec -T backend bench --site "$SITE_DOMAIN" migrate
echo "Updated."
