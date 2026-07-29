#!/bin/sh

set -eu

active_child=""
services=""

compose() {
  docker compose --project-name reintersect-e2e-test --file ../../compose.test.yml "$@"
}

start_compose() {
  docker compose --project-name reintersect-e2e-test --file ../../compose.test.yml "$@" &
  service_pid="$!"
  services="$services $service_pid"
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
  "$@" &
  service_pid="$!"
  services="$services $service_pid"
}

start_in() {
  directory="$1"
  shift
  (
    cd "$directory"
    exec "$@"
  ) &
  service_pid="$!"
  services="$services $service_pid"
}

cleanup() {
  status="$?"
  trap - EXIT INT TERM
  if [ -n "$active_child" ]; then
    kill -TERM "$active_child" 2>/dev/null || true
  fi
  for service_pid in $services; do
    kill -TERM "$service_pid" 2>/dev/null || true
  done
  if [ -n "$active_child" ]; then
    wait "$active_child" 2>/dev/null || true
  fi
  for service_pid in $services; do
    wait "$service_pid" 2>/dev/null || true
  done
  compose down --volumes --remove-orphans --timeout 120 || true
  exit "$status"
}

trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

compose down --volumes --remove-orphans --timeout 120
start_compose up redis postgres meilisearch
run pnpm exec wait-on tcp:localhost:5437 tcp:localhost:6377 tcp:localhost:7707

run_in ../../packages/database pnpm prisma db push --accept-data-loss --force-reset
run_in ../../packages/database pnpm prisma db seed
run_in ../../packages/database bun ../../apps/backend/scripts/meiliSetupE2e.ts

start_compose up --no-deps zero-cache
run pnpm exec wait-on http-get://localhost:4747/keepalive

run env VITE_PLAYWRIGHT=true pnpm vite build
start_in ../backend bun run src/index.ts
start_in ../background-jobs env REINTERSECT_WORKER=1 bun run src/index.ts
run pnpm exec wait-on http-get://localhost:3007/healthz http-get://localhost:3008/healthz

start env VITE_PLAYWRIGHT=true pnpm vite preview --port 5177

while true; do
  for service_pid in $services; do
    if ! kill -0 "$service_pid" 2>/dev/null; then
      exit 1
    fi
  done
  sleep 1
done
