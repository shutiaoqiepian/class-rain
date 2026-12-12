#!/usr/bin/env bash
set -euo pipefail
PKG="$(cd "$(dirname "$0")/.." && pwd)"
K="/media/iflytek/用户盘/anno-plugin-devkit"
cd "$PKG"
echo "== 编译一致性 =="
node "$K/tools/typescript/bin/tsc" -p tsconfig.json
cmp -s dist/main.js main.js && echo "dist/main.js == main.js" || { echo "ERROR: dist/main.js != main.js"; exit 1; }
echo "== 自检 =="
node selfcheck.js | tail -3
node tools/selfcheck-regressions.js | tail -3
echo "== 版本与身份 =="
grep -n 'version: "2.1.1"' main.ts main.js dist/main.js
grep -n '插件身份' main.ts main.js dist/main.js
echo "== md5 =="
md5sum main.ts main.js dist/main.js lib/core.js lib/wording.js lib/ui.js lib/net.js lib/alarm.js lib/history.js lib/obs.js selfcheck.js tools/selfcheck-regressions.js
echo "== 页面红线 =="
if grep -n 'id="crp-x"' lib/ui.js; then echo "ERROR: 顶部 ✕ 未删干净"; exit 1; else echo "顶部 ✕ 已删"; fi
if grep -n 'panelScale\|applyScale' main.ts; then echo "ERROR: 死代码仍在"; exit 1; else echo "panelScale/applyScale 已清"; fi
echo "== duplicate-id 说明 =="
grep -n 'duplicate-id' README.md docs/06-已知问题与待办.md | head -10
echo "VERIFY OK"
