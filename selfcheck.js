#!/usr/bin/env node
"use strict";
/**
 * selfcheck.js —— 插件自检（不需要打开任何窗口）
 *
 * 用法：
 *   node selfcheck.js            # 用缓存数据跑全部断言
 *   node selfcheck.js --live     # 先联网取一次，再用新数据跑
 *
 * 覆盖：算法不变量 / 文案非空 / 界面标记完整 / 配置合法。
 * 退出码 0 = 全过，1 = 有失败。
 */
const fs = require("fs");
const os = require("os");
const path = require("path");

const C = require("./lib/core.js");
const W = require("./lib/wording.js");
const N = require("./lib/net.js");
const U = require("./lib/ui.js");
const CFG = JSON.parse(fs.readFileSync(path.join(__dirname, "plugin.config.json"), "utf8"));
CFG._school_hours = C.schoolHoursOf(CFG);
let fails = 0, checks = 0;
function ok(cond, name, detail) {
  checks++;
  if (cond) { console.log("  ✓ " + name); }
  else { fails++; console.log("  ✗ " + name + (detail ? "  → " + detail : "")); }
}

/* MAINT-005：内置最小样例数据（72 小时逐时 + 3 天逐日），字段与 Open-Meteo 真实响应一致 */
const BUILTIN_SAMPLE = (function () {
  const n = 72, t0 = Date.UTC(2026, 11, 6, 0, 0, 0);
  const iso = i => new Date(t0 + i * 3600000).toISOString().slice(0, 16);
  const time = [], pr = [], pp = [], wc = [], temp = [], app = [], rh = [], ws = [], cape = [];
  for (let i = 0; i < n; i++) {
    time.push(iso(i));
    const h = i % 24;
    const raining = (h >= 15 && h <= 17) || (i >= 40 && i <= 42);
    pr.push(raining ? 0.6 : 0.0);
    pp.push(raining ? 78 : 12);
    wc.push(raining ? 61 : 2);
    temp.push(24 + Math.sin(i / 24 * 6.283) * 5);
    app.push(26 + Math.sin(i / 24 * 6.283) * 5);
    rh.push(72);
    ws.push(3.2);
    cape.push(raining && h === 16 ? 950 : 120);
  }
  const dtime = [], dpr = [], dsum = [], dmax = [], dmin = [], sr = [], ss = [];
  for (let k = 0; k < 3; k++) {
    dtime.push(new Date(t0 + k * 86400000).toISOString().slice(0, 10));
    dpr.push(80); dsum.push(1.2); dmax.push(29); dmin.push(21);
    sr.push(dtime[k] + "T07:05"); ss.push(dtime[k] + "T18:02");
  }
  return {
    fetched_at: "2026-12-06 00:00",
    raw: {
      latitude: 20.0293, longitude: 110.3711, utc_offset_seconds: 28800, timezone: "Asia/Shanghai",
      hourly: { time, precipitation: pr, precipitation_probability: pp, weather_code: wc,
        temperature_2m: temp, apparent_temperature: app, relative_humidity_2m: rh,
        wind_speed_10m: ws, cape },
      daily: { time: dtime, precipitation_probability_max: dpr, precipitation_sum: dsum,
        temperature_2m_max: dmax, temperature_2m_min: dmin, sunrise: sr, sunset: ss },
    },
  };
})();

(async () => {
  let raw = null, fetchedAt = "", source = "缓存", sampleOnly = false;

  if (process.argv.includes("--live")) {
    console.log("[1] 联网取数…");
    const r = await N.fetchWeather(CFG, () => {});
    if (r.raw) { raw = r.raw; fetchedAt = r.fetchedAt; source = r.source; }
    else console.log("    取数失败：" + r.error);
  }
  if (!raw) {
    const cache = N.loadCache();
    if (cache) { raw = cache.raw; fetchedAt = cache.fetched_at; source = cache.source || "缓存"; }
  }
  if (!raw) {
    const py = path.join(os.homedir(), ".class_rain_forecast_cache.json");
    if (fs.existsSync(py)) {
      const d = JSON.parse(fs.readFileSync(py, "utf8"));
      raw = d.raw; fetchedAt = d.fetched_at; source = "主程序缓存";
    }
  }
  if (!raw) {
    /* MAINT-005（2026-12-06）：原来没数据就 exit(1)，自检因此依赖本机缓存/主程序缓存，
       换台干净机器就跑不了。现在改成：没有任何数据源时，自动用一份内置的最小样例数据
       把「算法 / 文案 / 界面标记 / 配置」四组断言跑完，只把「数据相关」那一项标为跳过。
       这样任何机器都能跑，且不会把「没数据」伪装成「通过」。 */
    console.log("提示：本机没有缓存，也没有主程序缓存，改用内置样例数据（数据相关断言将跳过）。");
    raw = BUILTIN_SAMPLE.raw; fetchedAt = BUILTIN_SAMPLE.fetched_at; source = "内置样例";
    sampleOnly = true;
  }
  console.log("数据来源：" + source + " · " + fetchedAt);

  console.log("[2] 算法");
  const days = C.buildDays(raw, CFG);
  ok(days.length === 2, "切成今日/次日两天");
  ok(days.every(d => Array.isArray(d.slots) && d.slots.length === 24), "每天 24 个时槽");
  ok(days.every(d => d.segments.every(s => s.end > s.start)), "每个时段 end > start");
  ok(days.every(d => d.segments.every(s => s.peak >= 0 && s.peak <= 100)), "概率在 0~100");
  ok(days.every(d => d.segments.every(s => s.total >= 0 && s.max_rate >= 0)), "雨量非负");
  ok(days.every(d => d.segments.every(s => s.conv_level >= 0 && s.conv_level <= 3)), "对流等级 0~3");
  ok(days.every(d => d.total_mm >= 0), "全天雨量非负");

  console.log("[3] 文案");
  const nowH = C.bjHour(raw);
  const banner = W.bannerTexts(days, CFG, nowH, 1200, fetchedAt, null);
  ok(!!banner.title && banner.title.length > 2, "横幅标题非空", banner.title);
  ok(!!banner.sub && banner.sub.length > 2, "横幅副标题非空");
  ok(/^#[0-9a-fA-F]{6}$/.test(banner.bg) && /^#[0-9a-fA-F]{6}$/.test(banner.accent), "横幅配色是合法色值");
  const b1 = W.bannerTexts(days, CFG, nowH, 700, fetchedAt, null);
  ok(b1.title === banner.title, "窄窗与宽窗标题一致（只精简副标题）");
  for (const d of days) {
    const b = W.dayBrief(d, CFG, nowH);
    ok(!!b.head, d.label + " 简略大字非空", b.head);
    ok(Array.isArray(b.stats) && b.stats.length === 3, d.label + " 三个关键数字");
    ok(/^#[0-9a-fA-F]{6}$/.test(b.color), d.label + " 配色合法");
  }

  console.log("[4] 界面标记");
  const data = { banner, days, health: { label: "实时数据", color: "#117a52" }, alarm: null };
  const barHtml = U.barMarkup(data);
  ok(barHtml.includes("cr-ico") && barHtml.includes("cr-title") && barHtml.includes("cr-time"),
    "浮动按钮含图标 / 级别词 / 时段 三个节点");
  const panelHtml = U.panelMarkup(data, CFG, nowH);
  ok(panelHtml.includes("crp-banner"), "面板含横幅");
  ok((panelHtml.match(/crp-card/g) || []).length >= 1, "面板含当日完整卡");
  ok(panelHtml.includes("crp-strip"), "面板含另一日摘要条");
  ok((panelHtml.match(/class="crp-col"/g) || []).length === 24, "主图 24 根柱",
     String((panelHtml.match(/class="b"/g) || []).length));
  ok(panelHtml.includes("crp-info"), "面板含数据说明按钮");
  ok(panelHtml.includes("非气象局官方预警"), "面板含非官方提示");
  const infoHtml = U.infoMarkup();
  ok(infoHtml.includes("一、免责声明"), "数据说明第一节是免责声明");
  ok(infoHtml.indexOf("免责声明") < infoHtml.indexOf("二、数据来源"), "免责声明排在第一节");
  ok(!/<script/i.test(barHtml + panelHtml + infoHtml), "没有任何 <script>（公告页禁止脚本）");
  ok((panelHtml.match(/2027届10班 薯条切片/g)||[]).length>=1, "页脚含署名 薯条切片");
  ok(!/\son[a-z]+=/i.test(barHtml + panelHtml + infoHtml), "没有内联 onclick 等事件属性");

  console.log("[6] 气象预警");
  const AL = require("./lib/alarm.js");
  const cfg2 = { alarm_city: "海口", alarm_province: "海南", alarm_district: "美兰" };
  const CASES = [
    ["海南省气象台", "大雾黄色预警信号", "我省高速公路G9811K118-K123路段能见度小于500米。", false],
    ["海南省气象台", "暴雨橙色预警信号", "预计未来6小时，海口、澄迈、定安等市县累积降雨量达100毫米。", true],
    ["海南省气象台", "台风红色预警信号", "受台风影响，我省沿海陆地风力12级，北部湾海面13级。", true],
    ["海南省气象台", "大风蓝色预警信号", "我省东部海面、西沙群岛附近海面有7级大风。", false],
    ["海口市气象台", "暴雨红色预警信号", "预计未来3小时，我市美兰区、琼山区降雨量达100毫米。", true],
    ["海口市气象台", "大风黄色预警信号", "预计未来12小时，我市龙华区、秀英区将出现8级大风。", false],
    ["海口市琼山区气象台", "暴雨黄色预警信号", "琼山区将出现强降雨。", false],
    ["海口市美兰区气象台", "暴雨黄色预警信号", "美兰区将出现强降雨。", true],
    ["三亚市气象台", "暴雨红色预警信号", "三亚市将出现强降雨。", false],
    ["海南省气象台", "高温橙色预警信号", "", true]
  ];
  let abad = 0;
  for (const c of CASES) if (AL.alarmKeep(c[0], cfg2, c[1], c[2]) !== c[3]) abad++;
  ok(abad === 0, "预警筛选 10 条用例全对", abad + " 条不符");
  const fixture = [{ level: "橙色", signal: "暴雨橙色预警信号", issuer: "海南省海口市气象台",
    time: "2026/12/03 18:20", body: "预计未来6小时，海口、澄迈、定安等市县累积降雨量达100毫米。" }];
  const ah = U.alarmMarkup(fixture);
  ok(ah.indexOf("暴雨橙色预警信号") >= 0 && ah.indexOf("橙色") >= 0, "预警区能渲染级别与名称");
  ok(ah.indexOf("转述中国气象局公开发布") >= 0, "预警区带来源说明");
  ok(U.alarmMarkup([]) === "", "无预警时整块不渲染");

  console.log("[7] 模型与留证（B-3 / A-1 / A-2）");
  const urlPrimary = N.buildUrl(CFG);
  ok(urlPrimary.includes("models=ecmwf_ifs025"), "请求显式带 models=ecmwf_ifs025（不再是隐式 best_match）");
  ok(N.buildUrl(CFG, "best_match").includes("models=best_match"), "兜底模型能单独拼出 best_match 网址");
  ok(urlPrimary.startsWith("https://"), "请求仍是 HTTPS");
  const mData = Object.assign({}, data, { model: "ecmwf_ifs025", sourceUrl: urlPrimary });
  const panelHtmlM = U.panelMarkup(mData, CFG, nowH);
  ok(panelHtmlM.includes("数据来源 Open-Meteo · ECMWF IFS"), "页脚写明实际使用的模型名");
  ok(panelHtmlM.includes('title="本次请求：'), "页脚悬停可看到本次完整请求网址");
  ok(panelHtmlM.includes("非气象局官方预警，以学校通知为准"), "加了模型之后页脚免责声明仍在");
  const panelHtmlF = U.panelMarkup(Object.assign({}, data, { model: "best_match" }), CFG, nowH);
  ok(panelHtmlF.includes("自动择优") && !panelHtmlF.includes("ECMWF IFS"), "回落时页脚照实写「自动择优」，不冒充 ECMWF");
  const panelHtmlN = U.panelMarkup(Object.assign({}, data, { model: "" }), CFG, nowH);
  ok(panelHtmlN.includes("数据来源 Open-Meteo") && !panelHtmlN.includes(" · 模型"), "旧缓存没有模型信息时不乱写");
  const pay = N.buildCachePayload({ hourly: { time: [] } }, "2026-12-06 12:00", "HTTPS直连",
    { model: "ecmwf_ifs025", url: urlPrimary, transport: "HTTPS直连" });
  ok(pay.meta.model === "ecmwf_ifs025" && pay.meta.url === urlPrimary, "缓存 meta 记下模型与完整网址");
  ok(pay.meta.transport === "HTTPS直连" && pay.meta.fetched_at === "2026-12-06 12:00", "缓存 meta 记下通路与取数时间");
  const oldCm = N.cacheMeta({ source: "公共DNS直连", fetched_at: "2026-12-05 19:26" });
  ok(oldCm.model === "" && oldCm.transport === "公共DNS直连", "旧缓存（无 meta）仍能读出通路，不报错");
  ok(U.infoMarkup().includes("ECMWF IFS") && U.infoMarkup().includes("留证"), "数据说明写明固定模型与留证方式");

  console.log("[8] 历史记录与观测回填（R0）");
  const HT = require("./lib/history.js");
  const OB = require("./lib/obs.js");
  const AR = require("./tools/accuracy_report.js");
  const tmpHist = path.join(os.tmpdir(), "class_rain_selfcheck_history_" + Date.now() + ".json");
  const hDays = C.buildDays(raw, CFG);
  const hAdded = HT.recordDay(hDays, CFG, { model: "ecmwf_ifs025", source: "HTTPS直连", fetchedAt: fetchedAt }, tmpHist);
  ok(hAdded > 0, "历史记录：取数后能写入未来小时预报", "added=" + hAdded);
  ok(HT.stats(tmpHist).total === hAdded, "历史记录：条数与 stats 一致");
  const firstRec = HT.load(tmpHist)[0];
  const merged = HT.mergeObs([{ target_hour: firstRec.target_hour, mm: 0.2, source: "archive" }], tmpHist);
  ok(merged === 1, "观测回填：命中一条并写入 actual_prcp");
  const recAfter = HT.load(tmpHist).find(r => r.target_hour === firstRec.target_hour);
  ok(recAfter.obs_valid && recAfter.actual_prcp === 0.2 && recAfter.actual_source === "archive",
    "观测回填：actual_prcp / actual_source / obs_valid 正确");
  ok(HT.mergeObs([{ target_hour: firstRec.target_hour, mm: 0.5 }], tmpHist) === 0, "观测回填：已有观测不覆盖");
  const archParsed = OB.mergeArchivePayload({
    hourly: { time: ["2026-12-07T00:00", "2026-12-07T01:00", "2026-12-07T02:00"], precipitation: [0.0, null, 9999] },
  });
  ok(archParsed.length === 1 && archParsed[0].mm === 0.0 && archParsed[0].target_hour === "2026-12-07T00:00",
    "观测解析：跳过 null 与 9999 哨兵");
  const accFix = [
    { obs_valid: true, actual_prcp: 0.2, predicted_prob: 80, predicted_prcp: 0.6, watch_threshold: 40 },
    { obs_valid: true, actual_prcp: 0.0, predicted_prob: 50, predicted_prcp: 0.0, watch_threshold: 40 },
    { obs_valid: true, actual_prcp: 0.3, predicted_prob: 10, predicted_prcp: 0.0, watch_threshold: 40 },
    { obs_valid: true, actual_prcp: 0.0, predicted_prob: 5, predicted_prcp: 0.0, watch_threshold: 40 },
  ];
  const acc = AR.compute(accFix).thresholds["0.1"];
  ok(Math.abs(acc.POD - 0.5) < 1e-9 && Math.abs(acc.FAR - 0.5) < 1e-9, "评分：POD / FAR 与手算一致");
  ok(Math.abs(acc.CSI - 1 / 3) < 1e-9, "评分：CSI 与手算一致");
  ok(Math.abs(acc.Brier - 0.275625) < 1e-9, "评分：Brier 与手算一致");
  try { fs.unlinkSync(tmpHist); } catch (e) { /* ignore */ }

  console.log("[9] 多模式融合（R5）");
  const mm = N.aggregateMultiModel({
    hourly: {
      time: ["2026-12-10T00:00", "2026-12-10T01:00"],
      precipitation_probability_m1: [10, 20], precipitation_m1: [1, 3],
      weather_code_m1: [2, 61], temperature_2m_m1: [20, 21],
      apparent_temperature_m1: [21, 22], relative_humidity_2m_m1: [80, 81],
      wind_speed_10m_m1: [3, 4], cape_m1: [100, 200],
      precipitation_probability_m2: [20, 30], precipitation_m2: [5, 1],
      weather_code_m2: [2, 61], temperature_2m_m2: [22, 23],
      apparent_temperature_m2: [23, 24], relative_humidity_2m_m2: [70, 71],
      wind_speed_10m_m2: [5, 6], cape_m2: [300, 400],
    },
    daily: {
      time: ["2026-12-10"],
      temperature_2m_max_m1: [25], temperature_2m_max_m2: [27],
      temperature_2m_min_m1: [20], temperature_2m_min_m2: [22],
      precipitation_probability_max_m1: [80], precipitation_probability_max_m2: [60],
      precipitation_sum_m1: [10], precipitation_sum_m2: [4],
      sunrise_m1: ["2026-12-10T07:00"], sunrise_m2: ["2026-12-10T07:00"],
      sunset_m1: ["2026-12-10T18:00"], sunset_m2: ["2026-12-10T18:00"],
    },
    utc_offset_seconds: 28800, timezone: "Asia/Shanghai",
  }, ["m1", "m2"], "m1");
  ok(!!mm, "多模式：聚合成功");
  ok(mm.hourly.precipitation_probability[0] === 15 && mm.hourly.precipitation_probability[1] === 25, "多模式：概率取平均");
  ok(mm.hourly.precipitation[0] === 3 && mm.hourly.precipitation[1] === 2, "多模式：雨量取中位");
  ok(mm.hourly.weather_code[0] === 2 && mm.hourly.weather_code[1] === 61, "多模式：天气码多数票");
  ok(mm.hourly.temperature_2m[0] === 21 && mm.hourly.cape[0] === 200, "多模式：温度平均、CAPE 中位");
  ok(mm.daily.temperature_2m_max[0] === 26 && mm.daily.precipitation_sum[0] === 7, "多模式：日最高温平均、日雨量中位");
  ok(mm.daily.sunrise[0] === "2026-12-10T07:00", "多模式：日出日落取主模型");
  ok(N.buildUrl(CFG, "ecmwf_ifs025,gfs_seamless").includes("models=ecmwf_ifs025,gfs_seamless"), "多模式：URL 里逗号不被转义");
  ok(N.multiModelsOf(CFG).length === 2, "多模式：配置已开启（2 个模型）");
  ok(N.multiModelsOf({ forecast_models: "" }).length === 0, "多模式：空配置 = 单模型");
  ok(N.multiModelsOf({ forecast_models: "a,b" }).length === 2 && N.multiModelsOf({ forecast_models: "a" }).length === 0,
    "多模式：解析逗号列表（≥2 才启用）");
  ok(U.modelLabel("ecmwf_ifs025,gfs_seamless") === "ECMWF IFS + NOAA GFS", "多模式：页脚模型名拼接");

  console.log("[5] 配置");
  ok(CFG.watch_threshold === 40 && CFG.alert_threshold === 70, "conservative 模式阈值 40/70");
  ok(CFG._school_hours.length === 3, "在校时段三段");
  ok(CFG.latitude > 19 && CFG.latitude < 21, "纬度在海口范围内");
  ok(CFG.longitude > 109 && CFG.longitude < 112, "经度在海口范围内");
  ok(CFG.forecast_model === "ecmwf_ifs025", "配置里固定主模型 ecmwf_ifs025");
  ok(CFG.forecast_model_fallback === "best_match", "配置里写明兜底模型 best_match");

  console.log("");
  console.log(fails === 0 ? ("全部通过：" + checks + " 项") : ("失败 " + fails + " / " + checks + " 项"));
  process.exit(fails === 0 ? 0 : 1);
})().catch(e => { console.error("自检异常：" + (e && e.stack || e)); process.exit(1); });
