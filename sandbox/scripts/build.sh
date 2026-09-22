#!/usr/bin/env bash
set -euo pipefail

script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
sandbox_dir="$(dirname -- "$script_dir")"

platform="${SANDBOX_PLATFORM:-linux/amd64}"
manifest_hash="${MANIFEST_HASH:-$(bash "$script_dir/manifest-hash.sh")}"
image_tag="${IMAGE_TAG:-local-$manifest_hash}"

base_image="${SANDBOX_BASE_IMAGE:-universal}"

docker buildx build \
  --platform "$platform" \
  --load \
  --build-arg "SANDBOX_BASE_IMAGE=$base_image" \
  --build-arg "MANIFEST_HASH=$manifest_hash" \
  --build-arg "IMAGE_TAG=$image_tag" \
  --tag reintersect-sandbox:local \
  --tag "reintersect-sandbox:local-$manifest_hash" \
  "$sandbox_dir"

printf 'built reintersect-sandbox:local tag=%s hash=%s platform=%s\n' \
  "$image_tag" "$manifest_hash" "$platform"
