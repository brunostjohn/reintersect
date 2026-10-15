#!/usr/bin/env bash
set -uo pipefail

failed=0
shopt -s nullglob
for log in "$RUNNER_TEMP"/typecheck-logs/{apps,packages}/*/*.log; do
  package="${log#"$RUNNER_TEMP/typecheck-logs/"}"
  package="${package%/*}"
  if [ -f "$package/svelte.config.js" ] && [[ "$log" != */typecheck-e2e.log ]]; then
    continue
  fi
  (
    cd "$package" || exit 1
    reviewdog -f=tsc -name="TypeScript typechecks ($package)" \
      -reporter=github-pr-review -filter-mode=added -level=error -fail-level=error -tee < "$log"
  ) || failed=1
done
exit "$failed"
