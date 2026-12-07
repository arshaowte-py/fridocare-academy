#!/usr/bin/env bash
# Nightly: database + files backup copied to Cloud Storage. Bucket lifecycle deletes after 30 days.
set -euo pipefail
cd "$(dirname "$0")"; source ./config.env
C="docker compose -p academy -f $(pwd)/academy-compose.yaml"
$C exec -T backend bench --site "$SITE_DOMAIN" backup --with-files
$C exec -T backend bash -c "cd sites/$SITE_DOMAIN/private/backups && ls -t | head -4" | while read -r f; do
  $C cp "backend:/home/frappe/frappe-bench/sites/$SITE_DOMAIN/private/backups/$f" "/tmp/$f"
  gcloud storage cp "/tmp/$f" "gs://$BACKUP_BUCKET/$(date +%F)/$f" && rm -f "/tmp/$f"
done
echo "$(date) backup ok"
