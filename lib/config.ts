"use strict";
import fileConfig = require("../plugin.config.json");

/**
 * config.ts —— 插件配置
 *
 * 生效顺序：DEFAULTS（本文件）打底，plugin.config.json 通过**模块导入**覆盖
 * （resolveJsonModule + `import =`，不是 fs 读取；插件不允许自己读写文件，
 * 见 docs/08-SDK接口缺失报告-2026-12-13.md）。
 * JSON 里键名不存在、或类型与 DEFAULTS 不一致的值会被忽略——selfcheck 有两条断言
 * 专查这两种情况，防止「改了 JSON 却没生效」。
 */

export type SchoolWindow = [number, number];

export interface PluginConfig {
  school: string;
  latitude: number;
  longitude: number;
  timezone: string;
  forecast_mode: string;
  watch_threshold: number;
  alert_threshold: number;
  thunder_cape: number;
  short_heavy_mmh: number;
  school_hours: SchoolWindow[];
  refresh_minutes: number;
  /** 预报天数（Open-Meteo 上限 16）；7 天逐日展望用，今明两天的降水口径不受影响 */
  forecast_days: number;
  /** 空气质量独立取数；取不到就整块不显示，不影响降水播报 */
  air_quality_enabled: boolean;
  fetch_timeout_seconds: number;
  fetch_retry_seconds: number;
  staleHours: number;
  barWidth: number;
  barHeight: number;
  viewportWidth: number;
  forecast_model: string;
  forecast_model_fallback: string;
  model_fallback_after_seconds: number;
  forecast_models: string;
  alarm_enabled: boolean;
  alarm_province: string;
  alarm_city: string;
  alarm_district: string;
  alarm_detail: boolean;
  alarm_cache_minutes: number;
  /** core.schoolHoursOf() 注入的在校时段，供柱状图底带与「在校时段」判定用 */
  _school_hours?: SchoolWindow[];
  [key: string]: unknown;
}

/** 阈值档：conservative / standard / sensitive 对应「关注线 / 警戒线」 */
export const MODE_THRESHOLDS: Record<string, SchoolWindow> = {
  conservative: [40, 70],
  standard: [30, 60],
  sensitive: [25, 50],
};

export const DEFAULTS: PluginConfig = {
  school: "海口市第四中学高中部",
  latitude: 20.0293,
  longitude: 110.3711,
  timezone: "Asia/Shanghai",
  forecast_mode: "conservative",
  /* 阈值不是独立配置项：由 forecast_mode 查 MODE_THRESHOLDS 得出 */
  watch_threshold: MODE_THRESHOLDS.conservative[0],
  alert_threshold: MODE_THRESHOLDS.conservative[1],
  thunder_cape: 800,
  short_heavy_mmh: 20.0,
  school_hours: [[7.167, 11.917], [14.5, 17.833], [19, 22]],
  refresh_minutes: 30,
  forecast_days: 7,
  air_quality_enabled: true,
  fetch_timeout_seconds: 6,
  fetch_retry_seconds: 120,
  staleHours: 6,
  barWidth: 240,
  barHeight: 68,
  viewportWidth: 768,
  /* 固定主模型：页脚写得出的名字必须与实际数字对得上。取不到才回落自动择优 */
  forecast_model: "ecmwf_ifs025",
  forecast_model_fallback: "best_match",
  model_fallback_after_seconds: 15,
  /* 多模式融合：≥2 个模型时单请求同取多套并聚合；
     置空字符串即退回只走 forecast_model 的单模型链路 */
  forecast_models: "ecmwf_ifs025,gfs_seamless",
  alarm_enabled: true,
  alarm_province: "海南",
  alarm_city: "海口",
  alarm_district: "美兰",
  alarm_detail: true,
  alarm_cache_minutes: 180,
};

/**
 * 取一份生效配置：以 DEFAULTS 为底，用 plugin.config.json 的键覆盖。
 * JSON 通过模块导入（不是 fs 读取），键名必须是 DEFAULTS 里已有的，
 * 且类型必须一致——写错键/写错类型会被忽略，不会让插件带着半套配置跑。
 */
export function defaultConfig(): PluginConfig {
  const cfg = JSON.parse(JSON.stringify(DEFAULTS)) as PluginConfig;
  const overrides = fileConfig as Record<string, unknown>;
  /* watch_threshold / alert_threshold 由 forecast_mode 独占决定；
     JSON 里即使写了这两个键也不生效（plugin.config.json 已把它们删掉） */
  const MODE_DERIVED = new Set(["watch_threshold", "alert_threshold"]);
  for (const key of Object.keys(DEFAULTS) as (keyof PluginConfig)[]) {
    if (MODE_DERIVED.has(String(key))) continue;
    const v = overrides[key as string];
    if (v !== undefined && typeof v === typeof DEFAULTS[key]) {
      (cfg as Record<string, unknown>)[key as string] = v;
    }
  }
  const mode = String(cfg.forecast_mode || "conservative");
  const th = MODE_THRESHOLDS[mode] || MODE_THRESHOLDS.conservative;
  cfg.watch_threshold = th[0];
  cfg.alert_threshold = th[1];
  return cfg;
}
