#!/usr/bin/env node
"use strict";
/**
 * lifecycle-tests.js —— 生命周期竞态的假宿主测试（L-2）。
 *
 * 用一个注入延迟的假 DOM：appendChild 还在等 IPC 返回时调用 destroy / webview:reloaded，
 * 然后放行 appendChild，确认 #cr-mask / #cr-panel / #cr-info 一个都不残留。
 * 每个场景单独起子进程，互不共享 main.js 的模块状态。
 *
 * 用法：node tools/lifecycle-tests.js
 */
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const SCENARIOS = ["mount-append-destroy", "panel-append-destroy", "info-append-destroy", "reload-append-destroy"];

class FakeEl {
  constructor(tag) {
    this.tagName = tag;
    this.id = "";
    this.children = [];
    this.parent = null;
    this.attrs = new Map();
    this.listeners = [];
    this.innerHTML = "";
    this.textContent = "";
    this.style = {};
  }
  async setAttribute(name, value) { this.attrs.set(name, String(value)); if (name === "id") this.id = String(value); }
  async getAttribute(name) { return this.attrs.has(name) ? this.attrs.get(name) : null; }
  async setStyle(k, v) { this.style[k] = v; }
  async setTextContent(v) { this.textContent = String(v); }
  async getTextContent() { return this.textContent; }
  async setInnerHTML(v) { this.innerHTML = String(v); }
  async getInnerHTML() { return this.innerHTML; }
  async addEventListener(ev, cb) { this.listeners.push({ ev, cb }); return async function () {}; }
  async querySelector() { return null; }
  async querySelectorAll() { return []; }
  async appendChild(child) { this.children.push(child); child.parent = this; }
  async remove() {
    if (this.parent) {
      const i = this.parent.children.indexOf(this);
      if (i >= 0) this.parent.children.splice(i, 1);
      this.parent = null;
    }
  }
}

function makeDom() {
  const root = new FakeEl("root");
  let appendHook = null;
  const dom = {
    async getRoot() { return root; },
    async createElement(tag) { return new FakeEl(tag); },
    async querySelector() { return null; },
    async querySelectorAll() { return []; },
    setAppendHook(fn) { appendHook = fn; },
  };
  for (const el of [root]) {
    el.appendChild = async function (child) {
      if (appendHook) await appendHook(child);
      this.children.push(child);
      child.parent = this;
    };
  }
  return { dom, root, setAppendHook: dom.setAppendHook };
}

function delayNext(dom, tag) {
  let hitResolve;
  const hit = new Promise(function (r) { hitResolve = r; });
  let releaseResolve;
  const gate = new Promise(function (r) { releaseResolve = r; });
  let used = false;
  dom.setAppendHook(async function (el) {
    if (!used && el.tagName === tag) { used = true; hitResolve(el); await gate; }
  });
  return { hit, release: function () { releaseResolve(); } };
}

function makeAnno(dom) {
  const handlers = {};
  const readyState = { pageGeneration: 1, navigationId: null, sessionId: "s1",
    domSessionReady: true, businessReady: true, mountAllowed: true, reason: "ok", businessReadyAt: null };
  return {
    pluginId: "class-rain",
    logger: { debug() {}, info() {}, warn() {}, error() {} },
    storage: { get: async function () { return undefined; }, set: async function () {}, delete: async function () {},
      clear: async function () {}, keys: async function () { return []; } },
    events: { on: function (name, cb) { (handlers[name] = handlers[name] || []).push(cb); return function () {}; },
      off: function () {}, listenerCount: function () { return 0; } },
    mainwindow: {
      show: async function () {}, hide: async function () {}, isVisible: async function () { return true; },
      webview: { reload: async function () {}, url: "", readyState: readyState, dom: dom },
    },
    app: { version: "test", buildTime: "", platform: "linux", isPluginDev: true, channel: "dev", packaged: false },
    __handlers: handlers,
  };
}

function patchHttps() {
  const https = require("node:https");
  https.request = function () {
    const handlers = {};
    return {
      setTimeout() {},
      on(ev, cb) { handlers[ev] = cb; },
      end() { setImmediate(function () { handlers.error && handlers.error(new Error("HTTP 400 测试离线")); }); },
      destroy() {},
    };
  };
}

const sleep = ms => new Promise(function (r) { setTimeout(r, ms); });

async function scenario(name) {
  patchHttps();
  const mod = require(path.join(__dirname, "../dist/main.js"));
  const plugin = mod.default, I = mod.__internals;
  const { dom, root, setAppendHook } = makeDom();
  const anno = makeAnno(dom);

  if (name === "mount-append-destroy") {
    const d = delayNext(dom, "div");
    const init = plugin.initialize(anno);
    await d.hit;
    await plugin.destroy();
    d.release();
    await init;
  } else {
    await plugin.initialize(anno);
    await sleep(10);
    if (name === "panel-append-destroy") {
      const d = delayNext(dom, "div");
      const p = I.openPanel();
      await d.hit;
      await plugin.destroy();
      d.release();
      await p;
    } else if (name === "info-append-destroy") {
      const d = delayNext(dom, "div");
      const p = I.openInfo();
      await d.hit;
      await plugin.destroy();
      d.release();
      await p;
    } else if (name === "reload-append-destroy") {
      const d = delayNext(dom, "div");
      const hs = anno.__handlers["webview:reloaded"] || [];
      hs[0]();
      await d.hit;
      await plugin.destroy();
      d.release();
    }
  }
  await sleep(30);
  if (root.children.length !== 0) {
    console.log("  ✗ " + name + "：残留 " + root.children.map(c => c.tagName + "#" + c.id).join(", "));
    process.exit(1);
  }
  console.log("  ✓ " + name + "：appendChild 期间中断后无残留");
}

if (process.argv[2] === "--scenario") {
  scenario(process.argv[3]).catch(function (e) { console.error(e && e.stack || e); process.exit(1); });
} else {
  let bad = 0;
  for (const s of SCENARIOS) {
    const r = spawnSync(process.execPath, [__filename, "--scenario", s], { stdio: "inherit", timeout: 30000 });
    if (r.status !== 0) bad++;
  }
  console.log(bad ? "lifecycle-tests 失败 " + bad + " 项" : "lifecycle-tests 全部通过：" + SCENARIOS.length + " 项");
  process.exit(bad ? 1 : 0);
}
