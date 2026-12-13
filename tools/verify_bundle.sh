#!/usr/bin/env bash
set -euo pipefail
PKG="$(cd "$(dirname "$0")/.." && pwd)"
# 套件根目录（只用来找自带 tsc）。换机器时用环境变量覆盖，不必改本文件：
#   ANNO_DEVKIT=/path/to/anno-plugin-devkit bash tools/verify_bundle.sh
#   或直接指定编译器：TSC_BIN=/path/to/typescript/bin/tsc bash tools/verify_bundle.sh
K="${ANNO_DEVKIT:-/media/iflytek/用户盘/anno-plugin-devkit}"
TSC="${TSC_BIN:-$K/tools/typescript/bin/tsc}"
cd "$PKG"
echo "== 编译器 =="
[ -f "$TSC" ] || { echo "ERROR: 找不到套件自带 tsc：$TSC"; echo "       用 ANNO_DEVKIT 或 TSC_BIN 指定；本项检查不能跳过"; exit 1; }
node "$TSC" --version
echo "== 编译（main.ts + lib/*.ts → main.js + lib/*.js）=="
# tsc 非零退出 = 类型检查没过，直接失败。产物「虽然还是输出了」不算通过。
node "$TSC" -p tsconfig.json
cmp -s dist/main.js main.js && echo "dist/main.js == main.js" || { echo "ERROR: dist/main.js != main.js"; exit 1; }
for f in dist/lib/*.js; do
  n="$(basename "$f")"
  cmp -s "$f" "lib/$n" || { echo "ERROR: lib/$n 与编译产物不一致（忘了拷？）"; exit 1; }
done
echo "lib/*.js 与编译产物一致"
echo "== 配置文件（JSON 模块导入）=="
# 这里比的是**内容**不是字节：tsc 会按自己的缩进/换行重新输出 JSON，
# 拿手写（2 空格 + CRLF）和 tsc 产物（4 空格 + LF）做 cmp 永远不等，之前这条断言一直挡住交付。
if node -e '
const fs = require("fs");
const a = JSON.parse(fs.readFileSync("plugin.config.json", "utf8"));
const b = JSON.parse(fs.readFileSync("dist/plugin.config.json", "utf8"));
const ka = Object.keys(a).sort(), kb = Object.keys(b).sort();
if (JSON.stringify(ka) !== JSON.stringify(kb)) { console.error("键不一致：" + ka + " vs " + kb); process.exit(1); }
for (const k of ka) { if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) { console.error("值不一致：" + k); process.exit(1); } }
'; then
  echo "dist/plugin.config.json 与 plugin.config.json 内容一致（tsc 未改写配置值）"
else
  echo "ERROR: tsc 没有输出配置文件，或产物与源不一致"; exit 1
fi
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
# 扫的是**运行时**（main.js + lib/*.js）：宿主 require 进去的是编译产物，不是 .ts 源。
# selfcheck.js [8] 里有同一套更细的断言（含 node: 前缀、动态 require、process/eval），
# 这里只做交付前的快速复核，两者结论必须一致。
BANNED='fs|os|path|dns|child_process|net|tls|worker_threads|http|http2|crypto|zlib|vm|cluster|readline|stream'
if grep -nE "require\(\s*[\"'](node:)?($BANNED)[\"']\s*\)" main.js lib/*.js; then
  echo "ERROR: 插件运行时里还有原生 IO"; exit 1
else
  echo "运行时只用 https（无 fs/os/path/dns/child_process/net/tls，含 node: 前缀写法）"
fi
# 动态 require 能绕过上面那条固定字符串匹配：require(x) / require(a+b) / require(`x`)
if grep -nE 'require\(\s*[^"'"'"')]' main.js lib/*.js; then
  echo "ERROR: 运行时出现动态 require（只允许字面量）"; exit 1
else
  echo "运行时没有动态 require"
fi
# 拿不到也不该用的绕行入口
if grep -nE '\bprocess\b|__dirname|__filename|\beval\(|new Function' main.js lib/*.js; then
  echo "ERROR: 运行时出现 process / __dirname / eval 等绕行入口"; exit 1
else
  echo "运行时没有 process / __dirname / eval"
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
# HANDOFF「下一步: 删除内联svg」：天气图标走公告页自带的 bootstrap-icons 字体，
# 插件里不许再有 <svg> / <path d=...>。有人把图标改回内联时这里立刻红。
if grep -nE '<svg|<path[ ]+d=|BI_SVG' main.js lib/*.js; then
  echo "ERROR: 运行时出现内联 SVG（HANDOFF 要求用 <i class=\"bi bi-…\">）"; exit 1
else
  echo "无内联 SVG（图标由公告页 bootstrap-icons 字体渲染）"
fi
# 图标必须真的写成 <i class="bi bi-…">，不能改完又退回别的写法
if grep -q 'class="bi bi-' lib/svgs.js; then echo "图标使用 <i class=\"bi bi-…\">"; else echo "ERROR: lib/svgs.js 没有产出 bi 图标"; exit 1; fi
echo "VERIFY OK"
