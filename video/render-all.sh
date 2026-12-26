#!/usr/bin/env bash
# 一格一格算，一次兩集；算完各自驗收
cd "$(dirname "$0")"
one() { python3 timeline.py "$1" > /dev/null || return 1
  for t in 1 2 3 4 5; do timeout -k 5 1200 node render.mjs "build/$1/out-new.mp4" "$1" && { python3 check.py "$1" "build/$1/out-new.mp4"; return; }; done; return 1; }
export -f one; printf '%s\n' "${@:-1 2 3 4 5 6 7 8}" | tr ' ' '\n' | xargs -P 2 -I{} bash -c 'one {} > build/render-{}.log 2>&1 || echo "第 {} 集失敗" >> build/render-{}.log'
cat build/render-*.log
