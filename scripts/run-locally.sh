#!/usr/bin/env bash
# Starts the whole stack on the local database `app`, seeded with seed 42, then checks it end to end:
# v1 through the proxy, v2, a demo session, the app, and demo-sync's promise.
#
#   scripts/run-locally.sh           start, check, then keep it running until Ctrl-C
#   scripts/run-locally.sh --check   start, check, stop; exits 1 if any check fails
#
# It replaces every node, ticket, member and API key of `app`.
#
# Add a check only for a new wiring between processes, such as a proxy, an origin or a build; behaviour
# belongs to the tests.
#
# SC2015: `pass` never fails, so `check && pass || fail` runs one of them. SC2016: the single quotes
# hold JavaScript for deno eval.
# shellcheck disable=SC2015,SC2016
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SEED=42
ORGANISATION_TOKEN=local-token
V1_PORT=8001
ENTRY_POINT=http://localhost:8000
APP=http://localhost:5173
LOGS="$(mktemp -d)"

export DATABASE_URL=postgres://atelio:atelio@localhost:5433/app

mode=${1:-}
if [[ -n $mode && $mode != --check ]]; then
  echo "Usage: scripts/run-locally.sh [--check]" >&2
  exit 2
fi

failures=0
pass() { printf '  \033[32m✓\033[0m %s\n' "$1"; }
fail() { printf '  \033[31m✗\033[0m %s\n' "$1"; failures=$((failures + 1)); }
step() { printf '\n\033[1m%s\033[0m\n' "$1"; }

for tool in docker uv deno pnpm curl; do
  command -v "$tool" >/dev/null || { echo "$tool is missing: see the README's Local development." >&2; exit 2; }
done
for port in 8000 "$V1_PORT" 5173; do
  if lsof -nP -iTCP:"$port" -sTCP:LISTEN >/dev/null 2>&1; then
    echo "Port $port is taken: stop what listens on it first." >&2
    exit 2
  fi
done

pids=()
stop() {
  for pid in "${pids[@]}"; do kill "$pid" 2>/dev/null || true; done
  wait 2>/dev/null || true
}
trap stop EXIT

waitFor() { # url name: any HTTP answer will do
  for _ in $(seq 1 120); do
    [[ $(curl -s -o /dev/null -w '%{http_code}' "$1") != 000 ]] && return 0
    sleep 1
  done
  echo "$2 did not start: see $LOGS" >&2
  exit 1
}

step "The database, migrated and seeded"
docker compose -f "$ROOT/docker-compose.yml" up -d --wait >/dev/null 2>&1
(cd "$ROOT/legacy" && uv run --locked python manage.py migrate -v 0)
(cd "$ROOT/generator" && deno task -q load "$SEED" 2>&1 | tail -1)
(cd "$ROOT/web" && pnpm install --frozen-lockfile --silent)

step "v1, the entry point and the app"
(cd "$ROOT/legacy" && DJANGO_DEBUG=1 DJANGO_SECRET_KEY=local ORGANISATION_TOKENS="1=$ORGANISATION_TOKEN" \
  exec uv run python manage.py runserver "$V1_PORT" --noreload >"$LOGS/v1.log" 2>&1) &
pids+=($!)
(cd "$ROOT/api" && APP_ORIGIN="$APP" exec deno run --allow-net --allow-env src/main.ts >"$LOGS/entry-point.log" 2>&1) &
pids+=($!)
(cd "$ROOT/web" && VITE_ENTRY_POINT_URL="$ENTRY_POINT" pnpm -s build >"$LOGS/app-build.log" 2>&1 \
  && exec pnpm -s preview --port 5173 --strictPort >"$LOGS/app.log" 2>&1) &
pids+=($!)
waitFor "http://127.0.0.1:$V1_PORT/" "v1"
waitFor "$ENTRY_POINT/v2/openapi.json" "The entry point"
waitFor "$APP" "The app"
echo "  logs in $LOGS"

step "Checks"
json() { deno eval --quiet "const body = JSON.parse(await new Response(Deno.stdin.readable).text()); console.log($1)"; }

status=$(curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Token $ORGANISATION_TOKEN" "$ENTRY_POINT/v1/tickets?offset=0&limit=1")
[[ $status == 200 ]] && pass "v1 answers through the entry point" || fail "v1 through the entry point answered $status"

[[ $(curl -s -o /dev/null -w '%{http_code}' "$ENTRY_POINT/v2/reference") == 200 ]] \
  && pass "the reference of v2 is served" || fail "the reference of v2 is not served"

members=$(curl -s "$ENTRY_POINT/v2/members")
member_id=$(json 'body.data[0]?.id ?? ""' <<<"$members")
[[ -n $member_id ]] && pass "v2 lists $(json 'body.data.length' <<<"$members") members to pick from" || fail "v2 lists no member"

token=$(curl -s -X POST -H 'Content-Type: application/json' -d "{\"member_id\": ${member_id:-0}}" "$ENTRY_POINT/v2/demo-sessions" | json 'body.token ?? ""')
me=$(curl -s -H "Authorization: Member $token" "$ENTRY_POINT/v2/me" | json 'body.name ? `${body.name}, ${body.role} of ${body.branch.name}` : ""')
[[ -n $me ]] && pass "a demo session acts as $me" || fail "a demo session could not be opened"

[[ $(curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Member $token" "$ENTRY_POINT/v2/tickets?limit=1") == 200 ]] \
  && pass "the member reads the tickets of their branch" || fail "the member cannot read tickets"

curl -s -o /dev/null -D - -H "Origin: $APP" "$ENTRY_POINT/v2/members" | grep -qi "access-control-allow-origin: $APP" \
  && pass "v2 allows the app's origin" || fail "v2 does not allow the app's origin"

curl -s "$APP" | grep -q 'id="app"' && pass "the app is served at $APP" || fail "the app is not served"

# Last: it replaces the rows, then loads the seeded history again.
if ORGANISATION_TOKEN="$ORGANISATION_TOKEN" deno task -q --cwd "$ROOT/demo" demo-sync "$ENTRY_POINT" "$SEED" >"$LOGS/demo-sync.log" 2>&1; then
  pass "demo-sync: v2 loses, duplicates and keeps no ticket"
  grep -E '^ +pages|^v[12],' "$LOGS/demo-sync.log" | sed 's/^/      /'
else
  fail "demo-sync: v2 broke its promise, see $LOGS/demo-sync.log"
fi

echo
if [[ $failures -gt 0 ]]; then
  echo "$failures check(s) failed. Logs: $LOGS"
  exit 1
fi
if [[ $mode == --check ]]; then
  echo "Every check passed."
  exit 0
fi
echo "Every check passed. The app: $APP · the reference: $ENTRY_POINT/v2/reference · Ctrl-C to stop."
wait
