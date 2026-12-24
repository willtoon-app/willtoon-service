#!/bin/bash
# SPDX-License-Identifier: AGPL-3.0-only
# schema.sql on a real Postgres (16): the stand-in for what Supabase provides (test/schema_pg_prelude.sql), schema.sql
# twice (it must be safe to repeat), then the SQL test (test/schema_pg.sql: the refund line's cases, one hold / settle,
# the deletion, the purge, the grants) against the real functions, then test/schema_pg_race.sh (two sessions at once).
# Not part of `node --test`.
#   PGTEST_URL=postgresql://postgres:<password>@<host>:<port>/<an EMPTY database to throw away> bash test/schema_pg.sh
# Without PGTEST_URL it does nothing (exit 0). Needs psql. Never point it at a real project: it creates roles, an
# `auth` schema, users and rows. One way without installing Postgres (README.md "Tests"): a throwaway Docker container.
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"
SCHEMA="${PGTEST_SCHEMA:-$HERE/../schema.sql}"
if [ -z "${PGTEST_URL:-}" ]; then
  echo "schema_pg: skipped (set PGTEST_URL to an empty throwaway Postgres database)"
  exit 0
fi
run() {
  echo "== $1"
  psql "$PGTEST_URL" -v ON_ERROR_STOP=1 -q -f "$1" || { echo "schema_pg: FAILED in $1"; exit 1; }
}
run "$HERE/schema_pg_prelude.sql"
run "$SCHEMA"
run "$SCHEMA"
run "$HERE/schema_pg.sql"
# a deleted account's dispute events, and the refunds of one order, at the same moment (sessions at once)
echo "== $HERE/schema_pg_race.sh"
PGTEST_URL="$PGTEST_URL" bash "$HERE/schema_pg_race.sh" || { echo "schema_pg: FAILED in schema_pg_race.sh"; exit 1; }
echo "schema_pg: ok"
