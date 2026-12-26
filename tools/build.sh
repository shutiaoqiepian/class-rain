#!/usr/bin/env bash
# tools/build.sh —— 独立编译单元的唯一构建入口：main.ts + lib/*.ts → dist/
#
# 找编译器（按顺序，谁先找到用谁）：
#   TSC_BIN=...          直接指定 tsc
#   ANNO_DEVKIT=...      套件根目录（其下 tools/typescript/bin/tsc）
#   <仓库>/../../tools/typescript/bin/tsc   （工作区里的默认套件布局）
#   PATH 里的 tsc
# 版本必须是 5.9.3：换版本可能改变输出（5.4.5 的 exports 提升位置就不同）。
set -euo pipefail

PKG="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PKG"

EXPECTED_TSC="5.9.3"

if [ -n "${TSC_BIN:-}" ]; then
  TSC="$TSC_BIN"
elif [ -n "${ANNO_DEVKIT:-}" ]; then
  TSC="$ANNO_DEVKIT/tools/typescript/bin/tsc"
elif [ -f "$PKG/../../tools/typescript/bin/tsc" ]; then
  TSC="$PKG/../../tools/typescript/bin/tsc"
elif command -v tsc >/dev/null 2>&1; then
  TSC="$(command -v tsc)"
else
  echo "ERROR: 找不到 tsc。请用 TSC_BIN 或 ANNO_DEVKIT 指定（套件自带 5.9.3）。" >&2
  exit 1
fi

if [ ! -f "$TSC" ]; then
  echo "ERROR: tsc 不存在：$TSC" >&2
  exit 1
fi

VER="$(node "$TSC" --version 2>/dev/null || true)"
# 2026-12-26 起：版本不再硬拦。产物字节形态会随编译器版本变（docs/04 坑 18：5.4.5 与 5.9.3
# 只差 exports 提升位置，语义相同），但那是「交付留证」问题，不该拦住迭代。
# 换成别的版本会提醒一句，编译照常进行。
case "$VER" in
  *"$EXPECTED_TSC"*) ;;
  *) echo "WARN: tsc 版本不是 $EXPECTED_TSC（实际：$VER）——产物字节形态可能与 MANIFEST 记录不同；语义相同，可继续" >&2 ;;
esac

rm -rf "$PKG/dist"
node "$TSC" -p tsconfig.json

[ -f dist/main.js ] || { echo "ERROR: 构建没有产出 dist/main.js" >&2; exit 1; }
[ -f dist/plugin.config.json ] || { echo "ERROR: 构建没有产出 dist/plugin.config.json" >&2; exit 1; }
ls dist/lib/*.js >/dev/null 2>&1 || { echo "ERROR: 构建没有产出 dist/lib/*.js" >&2; exit 1; }

echo "BUILD OK · $VER · $(ls dist/lib/*.js | wc -l) 个 lib 模块 → dist/"
