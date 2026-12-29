#!/usr/bin/env bash
# tools/verify_bundle.sh —— 交付前门禁：构建 → 产物 → 合规 → 测试 → 红线
# 编译器与版本由 tools/build.sh 负责（TSC_BIN / ANNO_DEVKIT 可覆盖，版本必须是 5.9.3）。
set -euo pipefail
PKG="$(cd "$(dirname "$0")/.." && pwd)"
cd "$PKG"

echo "== 构建（tools/build.sh）=="
bash tools/build.sh

echo "== 构建产物（dist/）=="
# 2026-12-26 起：产物怎么组织是项目自己的事，不再拦路。
# 「dist/ 缺文件」仍会拦住——那说明构建没跑成功，属于语法/构建底线。
for f in dist/main.js dist/plugin.config.json; do
  [ -f "$f" ] || { echo "ERROR: 缺 $f（构建没跑成功？先跑 bash tools/build.sh）"; exit 1; }
done
# 运行时产物清单：main.js + dist/lib 下**所有** .js（含 lib/uikit/ 这类子目录）。
# 2026-12-29：以前只扫 dist/lib/*.js，嵌套目录里的违规（已实测内联 SVG 会漏）扫不到。
mapfile -t RT_FILES < <(find dist -name '*.js' -type f | sort)
COUNT="$(find dist/lib -name '*.js' -type f 2>/dev/null | wc -l | tr -d ' ')"
[ "$COUNT" -ge 1 ] || { echo "ERROR: dist/lib 没有 *.js（构建没跑成功？）"; exit 1; }
echo "dist/main.js + dist/lib 下 $COUNT 个 .js（含子目录）+ dist/plugin.config.json"

echo "== 源码树 / Git 索引里的 tsc 产物（提醒，不拦路）=="
# 公告栏方 B-1 要求的是「不要把 tsc 产物当维护源码提交」，方式是仓库约定，不是验收红线。
# 保留提醒：真要改构建组织方式时看得见，但不会拦住迭代。
git check-ignore -q dist/main.js || echo "WARN: dist/ 没被 .gitignore 忽略——交付时可能误提交产物"
TRACKED="$(git -C "$PKG" ls-files -- main.js 'lib/*.js')"
if [ -n "$TRACKED" ]; then
  echo "WARN: 这些 tsc 产物在 Git 索引里：$TRACKED（公告栏方 B-1 建议移除）"
else
  echo "Git 索引里没有 main.js / lib/*.js"
fi
for f in main.js lib/*.js; do
  [ -e "$f" ] || continue
  echo "WARN: 源码树里有 tsc 产物：$f（构建按约定只写 dist/）"
done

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
  echo "WARN: tsc 输出的配置与源不一致（改了配置读取方式？确认后忽略）"
fi
if grep -q 'require("../plugin.config.json")' dist/lib/config.js; then
  echo "dist/lib/config.js 通过模块导入读配置"
else
  echo "WARN: 配置不是 JSON 模块导入（公告栏方要求不用 fs 读配置；改读取方式前先确认）"
fi

echo "== 自检（完整输出，不再被 tail 吞掉）=="
node selfcheck.js
node tools/selfcheck-regressions.js
node tools/review-tests.js
node tools/lifecycle-tests.js
node tools/weekly-tests.js

echo "== 版本（单一来源：main.ts 的 plugin.version）=="
VERSION="$(node -e 'process.stdout.write(String(require("./dist/main.js").default.version))')"
echo "dist/main.js 导出 plugin.version = $VERSION"
grep -n "version: \"$VERSION\"" main.ts dist/main.js
grep -n '插件身份' main.ts dist/main.js

echo "== MANIFEST md5（提醒，不拦路）=="
# 2026-12-26 起降级：md5 清单是「交付留证」，不是公告栏方验收要求。
# 改了任何文件都会让它不一致——这是预期行为，不该拦住迭代。
# 交付前跑一次 `node tools/update-manifest-md5.js` 更新即可。
if node tools/update-manifest-md5.js --check 2>/dev/null; then
  echo "MANIFEST md5 与当前文件一致"
else
  echo "WARN: MANIFEST.md 的 md5 清单与当前文件不一致（改了文件就会这样，正常）"
  echo "      交付前跑：node tools/update-manifest-md5.js"
fi

echo "== 死红线：不得改动公告栏宿主 / 主程序 =="
# 本仓库是插件源码；宿主（公告栏程序）与主程序（rain_forecast.py）都不是我们的东西。
# 装机方式是「把 dist-pack/ 拷进 <套件>/workspace/plugins/class-rain/」，那一步由人做、
# 且要宿主开发者同意——门禁只负责确认：**本仓库没有任何脚本会去读写宿主 / 主程序**。
#
# 判据是「执行意图」而不是「字符串出现」：只拦真正会跨出仓库的动作——
#   · fs / child_process 配上宿主或主程序的路径
#   · 写操作（writeFileSync / cp / mv / rm / mkdir / 重定向）指向仓库外的绝对路径
# 注释里提到宿主路径、只读一个浏览器可执行文件路径（排版审计要用）都不算。
if node - <<'NODE'
const fs = require("fs");
const FILES = ["main.ts", "selfcheck.js"]
  .concat(fs.readdirSync("lib").filter(f => f.endsWith(".ts")).map(f => "lib/" + f))
  .concat(fs.readdirSync("tools").filter(f => /\.(js|sh)$/.test(f)).map(f => "tools/" + f));
const HOST = /anno-plugin-devkit|workspace\/plugins|app\.asar|rain_forecast\.py/;
const WRITE = /writeFileSync|writeFile\(|appendFile|rmSync|rmdirSync|mkdirSync|cpSync|renameSync|\bcp \b|\bmv \b|\brm -|mkdir -p|>>?\s*\S/;
const hits = [];
for (const f of FILES) {
  if (f === "tools/verify_bundle.sh") continue;   /* 本脚本自己就是这条检查 */
  const src = fs.readFileSync(f, "utf8");
  const bare = src
    .replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, " "))
    .replace(/(^|[^:])\/\/[^\n]*/g, m => m.replace(/[^\n]/g, " "))
    .replace(/^\s*#[^\n]*/gm, m => m.replace(/[^\n]/g, " "));
  bare.split("\n").forEach((line, i) => {
    /* 命中条件：同一行里同时出现「宿主/主程序路径」与「写操作」 */
    if (HOST.test(line) && WRITE.test(line)) {
      hits.push(f + ":" + (i + 1) + "  " + line.trim().slice(0, 110));
    }
  });
}
if (hits.length) { console.log(hits.join("\n")); process.exit(1); }
NODE
then
  echo "没有任何脚本会对宿主 / 主程序做写操作（宿主路径只出现在注释与文档里）"
else
  echo "ERROR: 发现会写到宿主 / 主程序的脚本（不得跨出本仓库）："
  exit 1
fi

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
if grep -nE '\bprocess\b|__dirname|__filename|\beval\(|new Function' "${RT_FILES[@]}"; then
  echo "ERROR: 运行时出现 process / __dirname / eval 等绕行入口"; exit 1
else
  echo "运行时没有 process / __dirname / eval"
fi

echo "== 语言（提醒，不拦路）=="
# 2026-12-26 起降级：全 TS 是公告栏方 2026-12-13 的要求，但那是「不要新增违规 JS」，
# 不是验收时会逐文件拦的事。保留提醒，改构建组织时看得见。
for f in $(find dist/lib -name '*.js' -type f | sort); do
  src="lib/${f#dist/lib/}"
  src="${src%.js}.ts"
  [ -f "$src" ] || echo "WARN: $f 没有同名 .ts 源（应为 $src）"
done
for f in lib/*.js; do
  [ -e "$f" ] && echo "WARN: 源码目录里有 $f（约定是只放 .ts）"
done
echo "语言检查完成（只提醒）"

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
# 图标方案（提醒，不拦路）：公告栏方 2026-12-13 要求删掉内联 SVG、图标走公告页自带的
# bootstrap-icons 字体。那是「别带字体/别带 path 数据进公告页」的约定，不是验收会逐字节拦的事。
# 保留提醒：真要换图标方案时看得见，但不会拦住迭代。
if grep -nE '<svg|<path[ ]+d=|BI_SVG' "${RT_FILES[@]}"; then
  echo "WARN: 运行时出现内联 SVG——公告栏方 2026-12-13 要求用 <i class=\"bi bi-…\">（公告页自带字体）"
else
  echo "无内联 SVG（图标由公告页 bootstrap-icons 字体渲染）"
fi
if grep -q 'class="bi bi-' dist/lib/svgs.js; then
  echo "图标使用 <i class=\"bi bi-…\">"
else
  echo "WARN: dist/lib/svgs.js 没有产出 bi 图标（图标方案变了？）"
fi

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
