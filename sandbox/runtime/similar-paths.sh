#!/usr/bin/env bash
cd "$1" || exit 0
matches=$(find . \( -name .git -o -name node_modules \) -prune -o -name "$2" -print 2>/dev/null | head -n 5)
if [ -n "$matches" ]; then printf "%s\n" "$matches"; exit 0; fi
dir="$3"
while [ "$dir" != "." ] && [ ! -d "$dir" ]; do dir=$(dirname "$dir"); done
ls -1A -- "$dir" 2>/dev/null | head -n 10 | while IFS= read -r entry; do printf "%s/%s\n" "$dir" "$entry"; done
