#!/usr/bin/env bash
# Daily backup of FabriCS: PostgreSQL dump + uploaded files, encrypted with restic and sent to a
# repository OUTSIDE the server (object storage in the EU, another machine over SFTP…).
#
# Installed on the server by `bash scripts/deploy.sh backup` as /usr/local/bin/fabrics-backup.sh,
# run every night by /etc/cron.d/fabrics-backup. Settings: /etc/fabrics-backup.env (root, 600):
#
#   RESTIC_REPOSITORY=s3:https://s3.fr-par.scw.cloud/my-bucket/fabrics   (or sftp:user@host:/path)
#   RESTIC_PASSWORD_FILE=/etc/fabrics-backup.key    # encryption key: keep a copy OUTSIDE the server
#   AWS_ACCESS_KEY_ID=...                           # only for s3: repositories
#   AWS_SECRET_ACCESS_KEY=...
#   DB_CONTAINER=supabase-db                        # optional
#   STORAGE_DIR=/opt/supabase/docker/volumes/storage  # optional
#
#   fabrics-backup.sh            # back up now, then apply the retention policy
#   fabrics-backup.sh check      # verify the repository integrity
#   fabrics-backup.sh snapshots  # list the backups
#   fabrics-backup.sh restore-db SNAPSHOT_ID   # print the SQL dump of a snapshot (pipe it to pg_restore)
set -euo pipefail

CONFIG="${FABRICS_BACKUP_CONFIG:-/etc/fabrics-backup.env}"
[ -r "$CONFIG" ] || { echo "Missing $CONFIG (see the header of this script)" >&2; exit 1; }
set -a
# shellcheck disable=SC1090
. "$CONFIG"
set +a
: "${RESTIC_REPOSITORY:?RESTIC_REPOSITORY is not set in $CONFIG}"
: "${RESTIC_PASSWORD_FILE:?RESTIC_PASSWORD_FILE is not set in $CONFIG}"
DB_CONTAINER="${DB_CONTAINER:-supabase-db}"
STORAGE_DIR="${STORAGE_DIR:-/opt/supabase/docker/volumes/storage}"
export RESTIC_REPOSITORY RESTIC_PASSWORD_FILE

log() { printf '%s [fabrics-backup] %s\n' "$(date -Is)" "$*"; }

case "${1:-backup}" in
  check)
    restic check
    exit 0
    ;;
  snapshots)
    restic snapshots
    exit 0
    ;;
  restore-db)
    restic dump "${2:?snapshot id}" /fabrics/db.dump
    exit 0
    ;;
  backup) ;;
  *)
    sed -n '2,20p' "$0"
    exit 1
    ;;
esac

# First run: create the (encrypted) repository.
restic cat config >/dev/null 2>&1 || { log "initialising $RESTIC_REPOSITORY"; restic init; }

log "database dump"
# The dump streams straight into restic: it is never written unencrypted on the disk.
docker exec "$DB_CONTAINER" sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" pg_dump -h localhost -U postgres -Fc postgres' |
  restic backup --stdin --stdin-filename /fabrics/db.dump --tag fabrics --tag db --host fabrics

if [ -d "$STORAGE_DIR" ]; then
  log "uploaded files"
  restic backup "$STORAGE_DIR" --tag fabrics --tag storage --host fabrics
fi

# Retention: 14 daily snapshots, as stated in the privacy policy. Personal data deleted in the app
# disappears from the backups 14 days later.
log "retention policy"
restic forget --tag fabrics --host fabrics --keep-daily 14 --prune

log "done"
