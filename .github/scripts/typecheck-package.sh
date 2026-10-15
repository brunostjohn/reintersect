#!/usr/bin/env bash
set -euo pipefail

package="$1"
task="$2"
log_dir="$RUNNER_TEMP/typecheck-logs/$package"
mkdir -p "$log_dir"
set +e
if [ "$task" = "typecheck:ci" ] && [ -f "$package/svelte.config.js" ]; then
  pnpm exec turbo run "$task" --filter="./$package" --concurrency=1 --output-logs=full --log-prefix=none 2>&1 | tee "$log_dir/${task//:/-}.log"
else
  pnpm --dir "$package" run "$task" 2>&1 | tee "$log_dir/${task//:/-}.log"
fi
status=$?
printf '%s\n' "$status" > "$log_dir/${task//:/-}.status"
exit "$status"
