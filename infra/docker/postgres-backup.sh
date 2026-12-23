#!/bin/sh
set -eu
umask 077

backup_dir=${BACKUP_DIR:-/backups}
mkdir -p "$backup_dir"

backup() {
  destination="$backup_dir/lokua-$(date -u +%Y-%m-%d).dump"
  temporary=$(mktemp "$backup_dir/.lokua-XXXXXX")
  if pg_dump --format=custom --file="$temporary" && pg_restore --list "$temporary" >/dev/null; then
    mv -f "$temporary" "$destination"
    find "$backup_dir" -maxdepth 1 -type f -name 'lokua-????-??-??.dump' -mtime +6 -exec rm -f {} \;
    echo "PostgreSQL backup completed: $(basename "$destination")"
  else
    rm -f "$temporary"
    echo 'PostgreSQL backup failed' >&2
    return 1
  fi
}

if [ "${1:-}" = '--once' ]; then
  backup
  exit
fi

if [ "${1:-}" = '--verify' ]; then
  archive="$backup_dir/lokua-$(date -u +%Y-%m-%d).dump"
  scratch="lokua_restore_$(date -u +%s)_$$"
  createdb --template=template0 "$scratch"
  trap 'dropdb "$scratch"' EXIT
  pg_restore --exit-on-error --dbname="$scratch" "$archive"
  psql --dbname="$scratch" --set=ON_ERROR_STOP=1 -c 'SELECT count(*) AS restored_users FROM users; SELECT count(*) AS restored_events FROM events;'
  echo 'PostgreSQL restore verified'
  exit
fi

# Retry transient failures every five minutes. Keep one verified archive per UTC day.
while true; do
  if [ ! -f "$backup_dir/lokua-$(date -u +%Y-%m-%d).dump" ]; then
    backup || true
  fi
  sleep 300
done
