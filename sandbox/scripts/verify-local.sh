#!/usr/bin/env bash
set -euo pipefail

script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
sandbox_dir="$(dirname -- "$script_dir")"

platform="${SANDBOX_PLATFORM:-linux/amd64}"
staged="$(mktemp)"
trap 'rm -f "$staged"' EXIT

docker run --privileged --rm --volume /var/lib/docker --platform "$platform" \
  reintersect-sandbox:local /opt/reintersect/verify.sh --json >"$staged"

mv "$staged" "$sandbox_dir/manifest.json"
trap - EXIT

pnpm exec biome format --write "$sandbox_dir/manifest.json" >/dev/null

printf 'wrote %s\n' "$sandbox_dir/manifest.json"
