#!/usr/bin/env bash
set -u

scope=$1
query=$2
git_root=$3
include_ignored=$4
line_limit=$5
byte_limit=$6
glob=$7
prune_count=$8
shift 8
[ -e "$scope" ] || exit 3
[ -d "$scope" ] || [ -f "$scope" ] || exit 5
[ -r "$scope" ] || exit 4

filters=()
if [ -n "$glob" ]; then filters+=(--glob "$glob"); fi
if [ "$include_ignored" = true ]; then
  filters+=(--no-ignore)
else
  for ((i = 0; i < prune_count; i++)); do filters+=(--glob "!**/$1/**"); shift; done
fi

match_files='
pattern=$1
shift
rg --with-filename --line-number --no-heading --color never --max-columns 500 --max-columns-preview -- "$pattern" "$@"
code=$?
case "$code" in 0|1|141) exit 0 ;; *) exit "$code" ;; esac
'

filter_ignored() {
  if [ "$include_ignored" = true ]; then
    cat
    return
  fi
  root=$git_root
  [ -d "$root" ] || root=$(dirname "$root")
  git -C "$root" rev-parse --is-inside-work-tree >/dev/null 2>&1 || { cat; exit 0; }
  git -C "$root" check-ignore --stdin -z --verbose --non-matching |
    while IFS= read -r -d '' source && IFS= read -r -d '' line && IFS= read -r -d '' pattern && IFS= read -r -d '' file; do
      [[ -z "$pattern" || "$pattern" == !* ]] && printf '%s\0' "$file"
    done
  exit "${PIPESTATUS[0]}"
}

rg --files --hidden -0 ${filters[@]+"${filters[@]}"} -- "$scope" |
  filter_ignored |
  xargs -0 -r bash -c "$match_files" search-files "$query" |
  head -n "$line_limit" |
  head -c "$byte_limit"
statuses=("${PIPESTATUS[@]}")
for index in 0 1 2; do
  code=${statuses[$index]}
  case "$code" in 0|1|141) ;; *) exit "$code" ;; esac
done
