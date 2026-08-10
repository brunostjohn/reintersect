#!/bin/sh

set -eu

active_child=""
services=""
shutdown_reason=""

log_supervisor() {
  printf '%s\n' "$*" >&2
}

compose() {
  docker compose --project-name reintersect-e2e-test --file ../../compose.test.yml "$@"
}

start_compose() {
  service_name="$1"
  shift
  docker compose --project-name reintersect-e2e-test --file ../../compose.test.yml "$@" &
  service_pid="$!"
  services="$services $service_pid:$service_name"
}

run() {
  "$@" &
  active_child="$!"
  wait "$active_child"
  active_child=""
}

run_in() {
  directory="$1"
  shift
  (
    cd "$directory"
    exec "$@"
  ) &
  active_child="$!"
  wait "$active_child"
  active_child=""
}

start() {
  service_name="$1"
  shift
  "$@" &
  service_pid="$!"
  services="$services $service_pid:$service_name"
}

start_in() {
  service_name="$1"
  shift
  directory="$1"
  shift
  (
    cd "$directory"
    exec "$@"
  ) &
  service_pid="$!"
  services="$services $service_pid:$service_name"
}

cleanup() {
  status="$?"
  trap - EXIT INT TERM
  if [ -n "$active_child" ]; then
    kill -TERM "$active_child" 2>/dev/null || true
  fi
  for service in $services; do
    service_pid="${service%%:*}"
    kill -TERM "$service_pid" 2>/dev/null || true
  done
  if [ -n "$active_child" ]; then
    wait "$active_child" 2>/dev/null || true
  fi
  for service in $services; do
    service_pid="${service%%:*}"
    wait "$service_pid" 2>/dev/null || true
  done
  if [ -n "$shutdown_reason" ]; then
    log_supervisor "$shutdown_reason"
  fi
  compose down --volumes --remove-orphans --timeout 120 || true
  exit "$status"
}

trap cleanup EXIT
trap 'exit 130' INT
trap 'shutdown_reason="received SIGTERM"; exit 143' TERM

compose down --volumes --remove-orphans --timeout 120
start_compose core-compose up redis postgres meilisearch
run pnpm exec wait-on tcp:localhost:5437 tcp:localhost:6377 tcp:localhost:7707

run_in ../../packages/database pnpm prisma db push --accept-data-loss --force-reset
run_in ../../packages/database pnpm prisma db seed

if [ "${E2E_LOADTEST_SEED:-1}" = "1" ]; then
  run_in ../../packages/database bun scripts/loadtest-heavy-posts.ts
  run_in ../../packages/database bun scripts/loadtest-replies.ts
  run_in ../../packages/database bun scripts/loadtest-dms.ts
  run_in ../../packages/database bun scripts/loadtest-notifications.ts
else
  log_supervisor "skipping load-test seed (E2E_LOADTEST_SEED=1 to force)"
fi

start_compose zero-cache-compose up --no-deps zero-cache
run_in ../../packages/database bun ../../apps/backend/scripts/meiliSetupE2e.ts
run pnpm exec wait-on http-get://localhost:4747/keepalive

run env VITE_PLAYWRIGHT=true pnpm vite build
start_in backend ../backend bun run src/index.ts
start_in background-jobs ../background-jobs env REINTERSECT_WORKER=1 bun run src/index.ts
run pnpm exec wait-on http-get://localhost:3007/healthz http-get://localhost:3008/healthz

start dashboard-preview env VITE_PLAYWRIGHT=true pnpm vite preview --port 5177

while true; do
  for service in $services; do
    service_pid="${service%%:*}"
    service_name="${service#*:}"
    if ! kill -0 "$service_pid" 2>/dev/null; then
      if wait "$service_pid"; then
        service_status=0
      else
        service_status="$?"
      fi
      log_supervisor "managed service $service_name (pid $service_pid) exited with status $service_status; shutting down remaining services"
      if [ "$service_status" -eq 0 ]; then
        exit 1
      fi
      exit "$service_status"
    fi
  done
  sleep 1
done
