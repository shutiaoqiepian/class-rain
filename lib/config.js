"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.defaultConfig = exports.MODE_THRESHOLDS = exports.DEFAULTS = void 0;
const fileConfig = require("../plugin.config.json");
exports.DEFAULTS = {
    school: "海口市第四中学高中部",
    latitude: 20.0293,
    longitude: 110.3711,
    timezone: "Asia/Shanghai",
    forecast_mode: "conservative",
    watch_threshold: 40,
    alert_threshold: 70,
    thunder_cape: 800,
    short_heavy_mmh: 20.0,
    school_hours: [[7.167, 11.917], [14.5, 17.833], [19, 22]],
    refresh_minutes: 30,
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
    /* 多模式融合（用户 2026-12-10 拍板开启，12-11 去掉 ICON）：≥2 个模型时单请求同取多套并聚合；
       置空字符串即退回只走 forecast_model 的单模型链路 */
    forecast_models: "ecmwf_ifs025,gfs_seamless",
    alarm_enabled: true,
    alarm_province: "海南",
    alarm_city: "海口",
    alarm_district: "美兰",
    alarm_detail: true,
    alarm_cache_minutes: 180,
};
/** 阈值档：conservative / standard / sensitive 对应「关注线 / 警戒线」 */
exports.MODE_THRESHOLDS = {
    conservative: [40, 70],
    standard: [30, 60],
    sensitive: [25, 50],
};
/**
 * 取一份生效配置：以 DEFAULTS 为底，用 plugin.config.json 的键覆盖。
 * JSON 通过模块导入（不是 fs 读取），键名必须是 DEFAULTS 里已有的，
 * 且类型必须一致——写错键/写错类型会被忽略，不会让插件带着半套配置跑。
 */
function defaultConfig() {
    const cfg = JSON.parse(JSON.stringify(exports.DEFAULTS));
    const overrides = fileConfig;
    for (const key of Object.keys(exports.DEFAULTS)) {
        const v = overrides[key];
        if (v !== undefined && typeof v === typeof exports.DEFAULTS[key]) {
            cfg[key] = v;
        }
    }
    const mode = String(cfg.forecast_mode || "conservative");
    const th = exports.MODE_THRESHOLDS[mode];
    if (th) {
        cfg.watch_threshold = th[0];
        cfg.alert_threshold = th[1];
    }
    return cfg;
}
exports.defaultConfig = defaultConfig;
