#!/usr/bin/env bash
set -euo pipefail

if [ $# -lt 1 ]; then
  echo "Usage: ./scripts/restore-db.sh <encrypted-backup-file.sql.gz.gpg>"
  exit 1
fi

ENCRYPTED_FILE="$1"
: "${BACKUP_PASSPHRASE:?BACKUP_PASSPHRASE env variable is required}"

echo "Decrypting and restoring ${ENCRYPTED_FILE} into PostgreSQL..."
gpg --batch --yes --passphrase "${BACKUP_PASSPHRASE}" -d "${ENCRYPTED_FILE}" \
  | gunzip \
  | docker exec -i fileconvert-db-prod psql -U "${POSTGRES_USER:-fileconvert}" -d "${POSTGRES_DB:-fileconvert}"

echo "Database restore complete."