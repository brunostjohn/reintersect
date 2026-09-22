#!/usr/bin/env bash
set -euo pipefail

script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
repo_root="$(git -C "$script_dir" rev-parse --show-toplevel)"

sha256() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$@" | cut -d ' ' -f 1
    return
  fi
  shasum -a 256 "$@" | cut -d ' ' -f 1
}

files="$(
  git -C "$repo_root" ls-files -z --cached --others --exclude-standard -- sandbox |
    tr '\0' '\n' |
    grep -vxF -e 'sandbox/manifest.json' -e 'sandbox/README.md' |
    LC_ALL=C sort
)"

if [ -z "$files" ]; then
  echo "manifest-hash: no sandbox sources found" >&2
  exit 1
fi

digest="$(
  printf '%s\n' "$files" |
    while IFS= read -r file; do
      printf '%s %s\n' "$(sha256 "$repo_root/$file" </dev/null)" "$file"
    done |
    sha256 -
)"

printf '%s\n' "${digest:0:12}"
