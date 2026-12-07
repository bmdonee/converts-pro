#!/usr/bin/env bash
set -euo pipefail

TIMESTAMP=$(date -u +"%Y-%m-%dT%H-%M-%SZ")
BACKUP_DIR="/tmp/fc-db-backups"
mkdir -p "${BACKUP_DIR}"

RAW_DUMP="${BACKUP_DIR}/fileconvert-${TIMESTAMP}.sql.gz"
ENCRYPTED_DUMP="${RAW_DUMP}.gpg"

: "${BACKUP_PASSPHRASE:?BACKUP_PASSPHRASE env variable is required}"
: "${R2_BACKUP_BUCKET:?R2_BACKUP_BUCKET env variable is required}"
: "${R2_ENDPOINT:?R2_ENDPOINT env variable is required}"

echo "[1/3] Dumping PostgreSQL database..."
docker exec fileconvert-db-prod pg_dump -U "${POSTGRES_USER:-fileconvert}" "${POSTGRES_DB:-fileconvert}" | gzip > "${RAW_DUMP}"

echo "[2/3] Encrypting backup with AES256..."
gpg --batch --yes --passphrase "${BACKUP_PASSPHRASE}" --cipher-algo AES256 -c "${RAW_DUMP}"
rm -f "${RAW_DUMP}"

echo "[3/3] Uploading encrypted backup to private Cloudflare R2 backup bucket..."
aws s3 cp "${ENCRYPTED_DUMP}" "s3://${R2_BACKUP_BUCKET}/daily/fileconvert-${TIMESTAMP}.sql.gz.gpg" \
  --endpoint-url "${R2_ENDPOINT}"

rm -f "${ENCRYPTED_DUMP}"
echo "Backup completed successfully: fileconvert-${TIMESTAMP}.sql.gz.gpg"