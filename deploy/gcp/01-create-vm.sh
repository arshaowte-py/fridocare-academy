#!/usr/bin/env bash
# Creates the Google Cloud resources for Frido Care Academy. Run from your laptop
# (or Cloud Shell) after `gcloud auth login`. Safe to re-run: existing resources are skipped.
set -euo pipefail
cd "$(dirname "$0")"; source ./config.env

gcloud config set project "$GCP_PROJECT_ID"
gcloud services enable compute.googleapis.com storage.googleapis.com iap.googleapis.com

echo "== Static IP"
gcloud compute addresses describe "$VM_NAME-ip" --region "$GCP_REGION" >/dev/null 2>&1 || \
  gcloud compute addresses create "$VM_NAME-ip" --region "$GCP_REGION"
IP=$(gcloud compute addresses describe "$VM_NAME-ip" --region "$GCP_REGION" --format='value(address)')

echo "== Firewall: web from anywhere, SSH only through Google IAP"
gcloud compute firewall-rules describe academy-web >/dev/null 2>&1 || \
  gcloud compute firewall-rules create academy-web --allow tcp:80,tcp:443 --target-tags academy-web
gcloud compute firewall-rules describe academy-iap-ssh >/dev/null 2>&1 || \
  gcloud compute firewall-rules create academy-iap-ssh --allow tcp:22 --source-ranges 35.235.240.0/20 --target-tags academy-web

echo "== VM"
gcloud compute instances describe "$VM_NAME" --zone "$GCP_ZONE" >/dev/null 2>&1 || \
  gcloud compute instances create "$VM_NAME" \
    --zone "$GCP_ZONE" --machine-type "$VM_TYPE" \
    --image-family ubuntu-2404-lts-amd64 --image-project ubuntu-os-cloud \
    --boot-disk-size "${DISK_GB}GB" --boot-disk-type pd-balanced \
    --address "$IP" --tags academy-web \
    --scopes storage-rw,logging-write,monitoring-write

echo "== Daily disk snapshots, kept 7 days"
gcloud compute resource-policies describe academy-daily --region "$GCP_REGION" >/dev/null 2>&1 || \
  gcloud compute resource-policies create snapshot-schedule academy-daily --region "$GCP_REGION" \
    --daily-schedule --start-time 20:30 --max-retention-days 7   # 20:30 UTC = 02:00 IST
gcloud compute disks add-resource-policies "$VM_NAME" --zone "$GCP_ZONE" --resource-policies academy-daily 2>/dev/null || true

echo "== Backup bucket (30-day retention)"
gcloud storage buckets describe "gs://$BACKUP_BUCKET" >/dev/null 2>&1 || {
  gcloud storage buckets create "gs://$BACKUP_BUCKET" --location "$GCP_REGION" --uniform-bucket-level-access
  echo '{"rule":[{"action":{"type":"Delete"},"condition":{"age":30}}]}' > /tmp/lifecycle.json
  gcloud storage buckets update "gs://$BACKUP_BUCKET" --lifecycle-file /tmp/lifecycle.json
}

cat <<MSG

Done. VM IP: $IP
Next:
  1. Point DNS:  A record  $SITE_DOMAIN  ->  $IP
  2. Copy files: gcloud compute scp --tunnel-through-iap --zone $GCP_ZONE ../apps.json config.env 02-bootstrap-vm.sh backup.sh update.sh $VM_NAME:~
  3. SSH in:     gcloud compute ssh --tunnel-through-iap --zone $GCP_ZONE $VM_NAME
  4. On the VM:  sudo bash 02-bootstrap-vm.sh
MSG
