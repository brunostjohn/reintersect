#!/usr/bin/env bash
set -euo pipefail

platform="${SANDBOX_PLATFORM:-linux/amd64}"

exec docker run --privileged --rm -it --volume /var/lib/docker --platform "$platform" \
  reintersect-sandbox:local bash
