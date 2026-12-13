#!/usr/bin/env bash
set -euo pipefail
PKG="$(cd "$(dirname "$0")/.." && pwd)"
K="/media/iflytek/用户盘/anno-plugin-devkit"
cd "$PKG"
echo "== 编译（main.ts + lib/*.ts → main.js + lib/*.js）=="
node "$K/tools/typescript/bin/tsc" -p tsconfig.json
cmp -s dist/main.js main.js && echo "dist/main.js == main.js" || { echo "ERROR: dist/main.js != main.js"; exit 1; }
for f in dist/lib/*.js; do
  n="$(basename "$f")"
  cmp -s "$f" "lib/$n" || { echo "ERROR: lib/$n 与编译产物不一致（忘了拷？）"; exit 1; }
done
echo "lib/*.js 与编译产物一致"
echo "== 配置文件（JSON 模块导入）=="
cmp -s dist/plugin.config.json plugin.config.json && echo "dist/plugin.config.json == plugin.config.json" || { echo "ERROR: tsc 没有输出配置文件"; exit 1; }
if grep -q 'require("../plugin.config.json")' lib/config.js; then echo "lib/config.js 通过模块导入读配置"; else echo "ERROR: 配置不是模块导入"; exit 1; fi
echo "== 自检 =="
node selfcheck.js | tail -3
node tools/selfcheck-regressions.js | tail -3
echo "== 版本与身份 =="
grep -n 'version: "2.2.0"' main.ts main.js dist/main.js
grep -n '插件身份' main.ts main.js dist/main.js
echo "== md5 =="
md5sum main.ts main.js dist/main.js selfcheck.js plugin.config.json \
  lib/*.ts lib/core.js lib/wording.js lib/net.js lib/ui.js lib/alarm.js lib/config.js lib/svgs.js \
  tools/selfcheck-regressions.js
echo "== 合规（禁 fs / dns / 子进程）=="
if grep -nE 'require\("(fs|os|path|dns|child_process)"\)' main.ts lib/*.ts; then
  echo "ERROR: 插件代码里还有原生 IO"; exit 1
else
  echo "运行时只用 https"
fi
echo "== 语言（lib/ 不留纯 JS 模块）=="
for f in lib/*.js; do
  [ -f "${f%.js}.ts" ] || { echo "ERROR: $f 没有 TypeScript 源"; exit 1; }
done
echo "lib/ 全部由 .ts 编译而来"
echo "== 密钥扫描（仓库公开，必须为空）=="
if git -C "$PKG" rev-parse --git-dir >/dev/null 2>&1 && \
   git -C "$PKG" grep -nE "ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----" -- . \
     ":!package-lock.json" 2>/dev/null; then
  echo "ERROR: 疑似密钥/私钥，禁止推送"; exit 1
else
  echo "未发现疑似密钥"
fi
echo "== 页面红线 =="
if grep -n 'id="crp-x"' lib/ui.ts; then echo "ERROR: 顶部 ✕ 未删干净"; exit 1; else echo "顶部 ✕ 已删"; fi
if grep -n 'panelScale\|applyScale' main.ts; then echo "ERROR: 死代码仍在"; exit 1; else echo "panelScale/applyScale 已清"; fi
echo "VERIFY OK"
