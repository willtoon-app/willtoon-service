#!/bin/bash
# SPDX-License-Identifier: AGPL-3.0-only
# Put the shipped fonts' web copies (fonts/web/<name>.woff2, deploy/tools/web_fonts.py: the same fonts in a fifth of the
# bytes) into the site's bucket, then read every one back and compare its size and bytes with the repo's. The page's
# @font-face loads them from /fonts/<file> (deploy/worker/src/index.js streams them from the bucket; /api/info's faces
# name them, deploy/worker/build_info.py); the GPU image has the .ttf files (deploy/modal_app.py), so a bucket without
# them breaks only the page — silently. This is the one step that writes them, and it must be run again whenever fonts/
# changes (deploy/RUNBOOK.md §A2), after `python deploy/tools/web_fonts.py` (it checks the copies first: each one made
# from the fonts/ file there now). A font's bytes never change under its name: browsers and the Worker's cache keep each
# answer a year, so a changed font gets a new file name (and info_data.js's faces name it).
#
# Usage:  bash deploy/tools/put_fonts.sh <bucket> [--dry-run]
#   <bucket>    the R2 bucket the site's Worker reads (R2_BUCKET_NAME in its secrets; RUNBOOK: willtoon)
#   --dry-run   print the commands, upload and read nothing
#
# It runs only when called: no test, no release and no deploy invokes it. Every value it needs comes from
# deploy/tools/willtoon_env.sh (the secrets folder path, the tools' PATH); it reads no key itself and prints none.
set -euo pipefail

usage() { echo "usage: bash deploy/tools/put_fonts.sh <bucket> [--dry-run]"; }

[ "$#" -ge 1 ] && [ "$#" -le 2 ] || { usage; exit 2; }
BUCKET="$1"
DRY=0
if [ "$#" -eq 2 ]; then
  [ "$2" = "--dry-run" ] || { usage; exit 2; }
  DRY=1
fi
# an R2 bucket name: 3-63 characters, lowercase letters, digits and hyphens, starting and ending with a letter or digit
if ! printf '%s' "$BUCKET" | grep -Eq '^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$'; then
  echo "refused: '$BUCKET' is not a bucket name (3-63: a-z, 0-9, -, no hyphen at either end)"; exit 2
fi

T="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")" && pwd)"
# the deploy tools' PATH (wrangler), REPO, and the secrets folder's path; prints nothing, sets no key
. "$T/willtoon_env.sh"

INFO="deploy/worker/src/info_data.js"   # what GET /api/info answers: the "faces" the page's @font-face loads
[ -f "$INFO" ] || { echo "refused: no $INFO under $REPO"; exit 1; }
W="fonts/web"   # the web copies (deploy/tools/web_fonts.py)
mapfile -t NAMES < <(grep -o '"[A-Za-z0-9._-]*\.woff2"' "$INFO" | tr -d '"' | sort -u)
[ "${#NAMES[@]}" -gt 0 ] || { echo "refused: $INFO names no .woff2 font (deploy/worker/build_info.py names the web copies)"; exit 1; }

# every copy current: made from the fonts/ file there now (the standard library only; it prints what is not)
if ! "$PY" deploy/tools/web_fonts.py --check; then
  echo "FAILED: the web copies are not current: python deploy/tools/web_fonts.py makes them — nothing uploaded"; exit 1
fi
# every file it names must be in the repo, and no web copy may be left out of it (a font the page cannot ask for)
missing=0
for n in "${NAMES[@]}"; do
  [ -f "$W/$n" ] || { echo "FAILED: $INFO names $n, the repo has no $W/$n"; missing=1; }
done
[ "$missing" -eq 0 ] || exit 1
extra=()
while IFS= read -r f; do
  name="$(basename "$f")"
  printf '%s\n' "${NAMES[@]}" | grep -qxF "$name" || extra+=("$name")
done < <(find "$W" -maxdepth 1 -name '*.woff2' | sort)
if [ "${#extra[@]}" -gt 0 ]; then
  echo "note: not named by $INFO, so not uploaded: ${extra[*]}"
fi

WRANGLER="${WRANGLER:-wrangler}"
if [ "$DRY" -eq 0 ] && ! command -v "$WRANGLER" >/dev/null 2>&1; then
  echo "FAILED: no wrangler on PATH (deploy/tools/node/bin, node_modules/.bin; RUNBOOK §0) — nothing uploaded"; exit 1
fi

if [ "$DRY" -eq 1 ]; then echo "dry run: ${#NAMES[@]} fonts for $BUCKET/fonts/"; else echo "putting ${#NAMES[@]} fonts into $BUCKET/fonts/"; fi
TMP=""
cleanup() { if [ -n "$TMP" ] && [ -d "$TMP" ]; then rm -rf "$TMP"; fi; }   # (an if: a dry run has no TMP, and a
# false test as the trap's last command would make the script's exit status 1)
trap cleanup EXIT INT TERM
[ "$DRY" -eq 1 ] || TMP="$(mktemp -d "${TMPDIR:-/tmp}/willtoon-fonts.XXXXXX")"

put=0
for n in "${NAMES[@]}"; do
  local_size="$(stat -c%s "$W/$n")"
  if [ "$DRY" -eq 1 ]; then
    echo "wrangler r2 object put $BUCKET/fonts/$n --file $W/$n --content-type font/woff2 --remote"
    echo "wrangler r2 object get $BUCKET/fonts/$n --remote --file <scratch>/$n   # then size + bytes against $W/$n"
    put=$((put + 1))
    continue
  fi
  if ! "$WRANGLER" r2 object put "$BUCKET/fonts/$n" --file "$W/$n" --content-type font/woff2 --remote >/dev/null; then
    echo "FAILED: the put of $n"; exit 1
  fi
  # read it back: a put that reports success but stored nothing (or another object) is what this catches
  if ! "$WRANGLER" r2 object get "$BUCKET/fonts/$n" --remote --file "$TMP/$n" >/dev/null 2>&1; then
    echo "FAILED: $n uploaded but cannot be read back from $BUCKET/fonts/"; exit 1
  fi
  got_size="$(stat -c%s "$TMP/$n")"
  if [ "$got_size" != "$local_size" ]; then
    echo "FAILED: $n is $got_size bytes in $BUCKET, $local_size in $W/"; exit 1
  fi
  if ! cmp -s "$W/$n" "$TMP/$n"; then
    echo "FAILED: $n differs from $W/$n byte for byte"; exit 1
  fi
  echo "ok   $W/$n  $local_size bytes, read back and identical"
  put=$((put + 1))
done

if [ "$DRY" -eq 1 ]; then
  echo "dry run: ${put} put(s) and ${put} read-back(s), nothing uploaded"
else
  echo "done: ${put} fonts in $BUCKET/fonts/, every one read back identical to $W/"
fi
