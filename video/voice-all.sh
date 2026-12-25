#!/usr/bin/env bash
# 四集輪流配，沒過 0.95 的句子最多重配 10 次，留最清楚的一次
cd "$(dirname "$0")"; for r in 1 2 3; do for n in 1 2 3 4; do node voice.mjs $n > build/voice-$n.log 2>&1; done; done
for n in 1 2 3 4; do echo "第 $n 集"; grep "^缺\|稿 " build/voice-$n.log; done
