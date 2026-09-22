#!/usr/bin/env bash
set -u

directory=$1
depth=$2
limit=$3
respect_git_ignore=$4
shift 4
[ -e "$directory" ] || exit 2
[ -d "$directory" ] || exit 3
[ -r "$directory" ] && [ -x "$directory" ] || exit 4

ignored=(-false)
if [ "$respect_git_ignore" = true ] && git -C "$directory" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  ignored=(-exec git -C "$directory" check-ignore --quiet -- {} ";")
fi

prune_count=$1
shift
pruned=(-false)
for ((i = 0; i < prune_count; i++)); do pruned+=(-o -name "$1"); shift; done

include_count=$1
shift
included=()
if [ "$include_count" -gt 0 ]; then
  included=("(" -false)
  for ((i = 0; i < include_count; i++)); do included+=(-o -path "$directory/$1"); shift; done
  included+=(")")
fi

exclude_count=$1
shift
excluded=(-false)
for ((i = 0; i < exclude_count; i++)); do excluded+=(-o -path "$directory/$1"); shift; done

find -H "$directory" -mindepth 1 -maxdepth "$depth" "(" "${ignored[@]}" ")" -prune -o "(" "${pruned[@]}" ")" -prune -printf "%y\t%m\t%s\t%P\0" -o "(" "${excluded[@]}" ")" -prune -o ${included[@]+"${included[@]}"} -printf "%y\t%m\t%s\t%P\0" | head -z -n "$limit"
exit "${PIPESTATUS[0]}"
