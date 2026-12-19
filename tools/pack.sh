#!/usr/bin/env bash
# tools/pack.sh —— 交付阶段：把 dist/ 平铺成插件安装目录
#   main.js + lib/*.js + plugin.config.json → dist-pack/（可用 $1 指定输出目录）
# 仓库里不跟踪这些产物；外部安装如果必须平铺，就在这里生成。
set -euo pipefail

PKG="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT="${1:-$PKG/dist-pack}"

bash "$PKG/tools/build.sh"
rm -rf "$OUT"
mkdir -p "$OUT/lib"
cp "$PKG/dist/main.js" "$OUT/main.js"
cp "$PKG"/dist/lib/*.js "$OUT/lib/"
cp "$PKG/dist/plugin.config.json" "$OUT/plugin.config.json"

echo "PACK OK · $OUT"
