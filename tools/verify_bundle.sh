#!/usr/bin/env bash
# tools/verify_bundle.sh —— 交付前门禁：构建 → 产物 → 合规 → 测试 → 红线
# 编译器与版本由 tools/build.sh 负责（TSC_BIN / ANNO_DEVKIT 可覆盖，版本必须是 5.9.3）。
set -euo pipefail
PKG="$(cd "$(dirname "$0")/.." && pwd)"
cd "$PKG"

echo "== 构建（tools/build.sh）=="
bash tools/build.sh

echo "== 构建产物（dist/）=="
for f in dist/main.js dist/plugin.config.json; do
  [ -f "$f" ] || { echo "ERROR: 缺 $f"; exit 1; }
done
COUNT="$(ls dist/lib/*.js 2>/dev/null | wc -l | tr -d ' ')"
[ "$COUNT" -ge 1 ] || { echo "ERROR: dist/lib 没有 *.js"; exit 1; }
echo "dist/main.js + dist/lib/*.js（$COUNT 个）+ dist/plugin.config.json"
git check-ignore -q dist/main.js || { echo "ERROR: dist/ 没被 .gitignore 忽略"; exit 1; }

echo "== 源码树不留 tsc 产物（B-1）=="
TRACKED="$(git -C "$PKG" ls-files -- main.js 'lib/*.js')"
if [ -n "$TRACKED" ]; then
  echo "ERROR: 这些 tsc 产物还在 Git 索引里：$TRACKED"
  exit 1
fi
for f in main.js lib/*.js; do
  [ -e "$f" ] || continue
  echo "ERROR: 源码树里还有 tsc 产物：$f（构建只该写 dist/）"
  exit 1
done
echo "Git 索引和源码树都没有 main.js / lib/*.js"

echo "== 配置文件（JSON 模块导入）=="
if node - <<'NODE'
const fs = require("fs");
const a = JSON.parse(fs.readFileSync("plugin.config.json", "utf8"));
const b = JSON.parse(fs.readFileSync("dist/plugin.config.json", "utf8"));
const ka = Object.keys(a).sort(), kb = Object.keys(b).sort();
if (JSON.stringify(ka) !== JSON.stringify(kb)) { console.error("键不一致：" + ka + " vs " + kb); process.exit(1); }
for (const k of ka) { if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) { console.error("值不一致：" + k); process.exit(1); } }
NODE
then
  echo "dist/plugin.config.json 与 plugin.config.json 内容一致（tsc 未改写配置值）"
else
  echo "ERROR: tsc 没有输出配置文件，或产物与源不一致"; exit 1
fi
if grep -q 'require("../plugin.config.json")' dist/lib/config.js; then
  echo "dist/lib/config.js 通过模块导入读配置"
else
  echo "ERROR: 配置不是模块导入"; exit 1
fi

echo "== 自检（完整输出，不再被 tail 吞掉）=="
node selfcheck.js
node tools/selfcheck-regressions.js
node tools/review-tests.js
node tools/lifecycle-tests.js

echo "== 版本（单一来源：main.ts 的 plugin.version）=="
VERSION="$(node -e 'process.stdout.write(String(require("./dist/main.js").default.version))')"
echo "dist/main.js 导出 plugin.version = $VERSION"
grep -n "version: \"$VERSION\"" main.ts dist/main.js
grep -n '插件身份' main.ts dist/main.js

echo "== MANIFEST md5 校验 =="
node tools/update-manifest-md5.js --check

echo "== 合规（禁 fs / dns / 子进程；扫 dist 运行时）=="
BANNED='fs|os|path|dns|child_process|net|tls|worker_threads|http|http2|crypto|zlib|vm|cluster|readline|stream'
if grep -nE "require\(\s*[\"'](node:)?($BANNED)[\"']\s*\)" dist/main.js dist/lib/*.js; then
  echo "ERROR: 插件运行时里还有原生 IO"; exit 1
else
  echo "运行时只用 https（无 fs/os/path/dns/child_process/net/tls，含 node: 前缀写法）"
fi
if grep -nE 'require\(\s*[^"'"'"')]' dist/main.js dist/lib/*.js; then
  echo "ERROR: 运行时出现动态 require（只允许字面量）"; exit 1
else
  echo "运行时没有动态 require"
fi
if grep -nE '\bprocess\b|__dirname|__filename|\beval\(|new Function' dist/main.js dist/lib/*.js; then
  echo "ERROR: 运行时出现 process / __dirname / eval 等绕行入口"; exit 1
else
  echo "运行时没有 process / __dirname / eval"
fi

echo "== 语言（源码 lib/*.ts；dist/lib/*.js 都有源）=="
for f in dist/lib/*.js; do
  base="$(basename "$f" .js)"
  [ -f "lib/$base.ts" ] || { echo "ERROR: $f 没有 TypeScript 源"; exit 1; }
done
for f in lib/*.js; do
  [ -e "$f" ] && { echo "ERROR: 源码目录残留 $f"; exit 1; }
done
echo "lib/ 只有 .ts，dist/lib/*.js 都有同名 .ts 源"

echo "== 密钥扫描（仓库公开，含未跟踪文件）=="
PAT='ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----'
FOUND=0
if git -C "$PKG" grep -nE "$PAT" -- . ':!package-lock.json' 2>/dev/null; then FOUND=1; fi
while IFS= read -r -d '' f; do
  if grep -nE -H "$PAT" -- "$f"; then FOUND=1; fi
done < <(git -C "$PKG" ls-files -z --others --exclude-standard)
if [ "$FOUND" = 1 ]; then
  echo "ERROR: 疑似密钥/私钥，禁止推送"; exit 1
else
  echo "未发现疑似密钥（已覆盖未跟踪文件）"
fi

echo "== 页面红线 =="
# 硬红线（公告栏方验收要求，违反即打回）：运行时不得有内联 SVG，图标必须走公告页自带的 bootstrap-icons 字体。
if grep -nE '<svg|<path[ ]+d=|BI_SVG' dist/main.js dist/lib/*.js; then
  echo "ERROR: 运行时出现内联 SVG（HANDOFF 要求用 <i class=\"bi bi-…\">）"; exit 1
else
  echo "无内联 SVG（图标由公告页 bootstrap-icons 字体渲染）"
fi
if grep -q 'class="bi bi-' dist/lib/svgs.js; then echo "图标使用 <i class=\"bi bi-…\">"; else echo "ERROR: dist/lib/svgs.js 没有产出 bi 图标"; exit 1; fi

# 设计快照（2026-12-26 起降级为提醒，不拦路）：
# 这两条是产品负责人 2026-12-05 的版式决定，不是公告栏方的验收要求。
# 改了会提示漂移，但不会让交付门禁失败——改版式是正常需求。
if grep -n 'id="crp-x"' dist/lib/ui.js; then
  echo "WARN: 面板顶部又出现 ✕（id=\"crp-x\"）——2026-12-05 产品决定已删除，关闭只用页脚「关闭」；确认要改请同步更新 docs/02"
else
  echo "顶部 ✕ 已删（设计快照）"
fi
if grep -n 'panelScale\|applyScale' dist/main.js; then
  echo "WARN: main.js 里又出现 panelScale/applyScale——2026-12-13 已作为死代码删除；确认要改请同步更新 docs/06"
else
  echo "panelScale/applyScale 已清（设计快照）"
fi
echo "VERIFY OK"
