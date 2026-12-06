#!/bin/sh
set -eu
export LC_ALL=C
export PGHOST=postgres
export PGPASSWORD="$AUCTION_DB_OWNER_PASSWORD"
for database in auctions deals; do
  for migration in "/migration-sql/$database/"*.sql; do
    digest=$(sha256sum "$migration")
    PGDATABASE="$database" PGUSER="${database}_owner" psql --no-psqlrc \
      --set=migration="$migration" \
      --set=name="${migration##*/}" \
      --set=sha256="${digest%% *}" \
      --file=/migrations/apply.sql
  done
done
