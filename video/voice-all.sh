#!/usr/bin/env bash
# 用法：voice-all.sh [集數…]。輪流配，一頁最多換 12 種斷句，留聽寫最準的一次
cd "$(dirname "$0")"; for r in 1 2 3 4 5 6; do for n in ${@:-1 2 3 4 5 6 7 8}; do node voice.mjs $n 12 > build/voice-$n.log 2>&1; done; done
for n in ${@:-1 2 3 4 5 6 7 8}; do echo "第 $n 集"; grep "^缺\|稿 " build/voice-$n.log; done
