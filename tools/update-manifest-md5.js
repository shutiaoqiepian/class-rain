#!/usr/bin/env node
"use strict";
/**
 * 生成或校验 MANIFEST.md 里的 md5 清单（M-4）。
 *   node tools/update-manifest-md5.js          # 重新生成并写回
 *   node tools/update-manifest-md5.js --check  # 只校验，不一致退出 1
 * 包含：源码、配置、工具脚本、以及（存在时）dist/ 构建产物；MANIFEST.md 自身与 docs/ 不列。
 */
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const ROOT = path.resolve(__dirname, "..");
const MANIFEST = path.join(ROOT, "MANIFEST.md");

function listFiles() {
  const out = ["main.ts", "tsconfig.json", "plugin.config.json", "selfcheck.js"];
  for (const f of fs.readdirSync(path.join(ROOT, "lib")).filter(f => f.endsWith(".ts")).sort()) out.push("lib/" + f);
  for (const f of fs.readdirSync(path.join(ROOT, "tools")).filter(f => /\.(js|sh)$/.test(f)).sort()) out.push("tools/" + f);
  if (fs.existsSync(path.join(ROOT, "dist/main.js"))) {
    out.push("dist/main.js");
    for (const f of fs.readdirSync(path.join(ROOT, "dist/lib")).filter(f => f.endsWith(".js")).sort()) out.push("dist/lib/" + f);
    out.push("dist/plugin.config.json");
  }
  return out;
}

function block() {
  const lines = ["```"];
  for (const rel of listFiles()) {
    const h = crypto.createHash("md5").update(fs.readFileSync(path.join(ROOT, rel))).digest("hex");
    lines.push(h + "  " + rel);
  }
  lines.push("```");
  return lines.join("\n");
}

const text = fs.readFileSync(MANIFEST, "utf8");
const re = /<!-- MD5:BEGIN -->[\s\S]*?<!-- MD5:END -->/;
if (!re.test(text)) {
  console.error("MANIFEST.md 缺少 <!-- MD5:BEGIN --> / <!-- MD5:END --> 标记");
  process.exit(2);
}
const next = text.replace(re, "<!-- MD5:BEGIN -->\n" + block() + "\n<!-- MD5:END -->");

if (process.argv.includes("--check")) {
  if (next !== text) {
    console.error("MANIFEST.md 的 md5 清单与当前文件不一致；运行 node tools/update-manifest-md5.js 更新");
    process.exit(1);
  }
  console.log("MANIFEST md5 校验通过（" + listFiles().length + " 个文件）");
} else {
  fs.writeFileSync(MANIFEST, next);
  console.log("已更新 MANIFEST md5（" + listFiles().length + " 个文件）");
}
