"use strict";
/**
 * types.ts —— 插件内部共用类型
 *
 * 只放「跨模块都要认的形状」：逐小时数据、雨段、面板数据、预警条目。
 * 各模块自己的实现细节类型留在各自文件里。
 */
import type { PluginConfig } from "./config";
export type { PluginConfig };

/** 逐小时时槽；null = 这一小时接口没给数据 */
export interface Slot {
  hour: number;
  prob: number;
  prob_raw: number | null;
  prcp: number;
  code: number | null;
  temp: number | null;
  feels: number | null;
  rh: number | null;
  cape: number | null;
  conv: number;
  conv_idx: number;
}

/** 一场连续的雨（core.makeSegment 产出） */
export interface Segment {
  start: number;
  end: number;
  hours: number;
  peak: number;
  avg: number;
  total: number;
  max_rate: number;
  /** 雨强分级的中文名（「小雨」「中雨」…），由 rateLevel 给出 */
  level: string;
  desc: string;
  alert: boolean;
  thunder: boolean;
  school: boolean;
  period_type: string;
  conv_level: number;
  conv_word: string;
  conv_index: number;
  p_any: number;
  short_heavy: boolean;
  /** 最猛的一段 [起始小时, 结束小时, 该段雨强]，没有则 null */
  burst: [number, number, number] | null;
  wet_start: number;
  wet_end: number;
  wet_mm: number;
  wet_narrow: boolean;
}

export interface Drizzle {
  count: number;
  total: number;
  hours: number[];
  max_prob?: number;
}

/** Open-Meteo /v1/forecast 的原始响应：外部数据，字段很多且可能缺，只约束到用得上的层级 */
export interface RawForecast {
  hourly?: Record<string, unknown[]>;
  daily?: Record<string, unknown[]>;
  utc_offset_seconds?: number;
  latitude?: number;
  longitude?: number;
  timezone?: string;
  [key: string]: unknown;
}

/** 一天的成品数据（core.buildDays 产出） */
export interface Day {
  date_key: string;
  label: string;
  slots: (Slot | null)[];
  segments: Segment[];
  valid: boolean;
  /** 有「雨量或概率」至少一个有效值的小时数（valid 的真正依据；只有时间行不算） */
  valid_hours: number;
  drizzle: Drizzle;
  total_mm: number;
  max_prob: number;
  tmax: number | null;
  tmin: number | null;
  feels_max: number | null;
  sunrise: string | null;
  sunset: string | null;
}

/** 横幅数据（wording.bannerTexts 产出） */
export interface Banner {
  title: string;
  sub: string;
  accent: string;
  bg: string | null;
  /** 横幅胶囊用的表情与短词（wording 层给，ui 只兜底） */
  icon?: string;
  [key: string]: unknown;
}

/** 天气判定结果（wording.weatherOf 产出） */
export interface WxInfo {
  family?: string;
  code?: number | null;
  found?: boolean;
  wet?: boolean;
  wetAny?: boolean;
  [key: string]: unknown;
}

/** 「没数据」横幅：wording 层直接从数组解出来用，因此保留数组形态 */
export type BannerNoData = [string, string, string, string];

/** 一天的简略结论（wording.dayBrief 产出） */
export interface DayBrief {
  head: string;
  stats: string[][];
  note: string;
  tip: string;
  color: string;
  tag: string;
}

/** 下一场高概率降雨（core.nextAlert 产出） */
export interface NextAlert {
  day: Day;
  seg: Segment;
  start: number;
  end: number;
  offset: number;
}

/** 数据状态胶囊：label 给 title 悬停看全文，short 是顶栏短词，tone 决定失败态样式 */
export interface Health {
  label: string;
  short: string;
  color: string;
  tone: string;
}

/** 一条气象预警；scope=unverified 表示没拿到正文、影响范围未核实 */
export interface AlarmItem {
  id?: string;
  level?: string;
  signal?: string;
  title?: string;
  issuer?: string;
  time?: string;
  body?: string;
  /** 影响范围是否拿正文核实过：没拿到正文只能是 unverified（界面上要标出来） */
  scope?: "verified" | "unverified";
}

/** 面板 / 浮动按钮渲染所需的全部数据（main.ts 的 panelData() 产出） */
export interface PanelData {
  banner: Banner;
  days: Day[];
  viewDay?: number;
  alarm?: AlarmItem[] | null;
  alarmNote?: string;
  health: Health;
  model?: string;
  sourceUrl?: string;
  fetchedAt?: string;
  source?: string;
  /** 7 天逐日展望与空气质量（独立失败域，取不到就为空 / null） */
  outlook?: DayOutlook[];
  airQuality?: AirQuality | null;
  airNote?: string;
}

/** 逐日展望（lib/weekly.ts 产出） */
export interface DayOutlook {
  date_key: string;
  label: string;
  code: number | null;
  tmin: number | null;
  tmax: number | null;
  max_prob: number | null;
  total_mm: number | null;
  gust_max: number | null;
  uv_max: number | null;
  trend: string;
  valid: boolean;
}

/** 空气质量（lib/weekly.ts 产出） */
export interface AirQuality {
  fetchedAt: string;
  aqi: number | null;
  level: string;
  tip: string;
  pm25: number | null;
  pm10: number | null;
  daily: Record<string, number>;
  sourceUrl: string;
}

/** ui.ts 用到的 core.js 接口（只为拿类型，不重复实现） */
export interface BarBrief {
  word: string;
  time: string;
  wx?: WxInfo | null;
  icon?: string;
  [key: string]: unknown;
}

export interface CoreApi {
  DEFAULT_SCHOOL_HOURS: [number, number][];
  schoolHoursOf(cfg: PluginConfig): [number, number][];
  chartAxisMax(slots: (Slot | null)[]): number;
  axisLabel(v: number): string;
  rainColor(mm: number): string;
  /** 小时雨强分级名（"无明显降水" / "毛毛雨" / "小雨" / "中雨" / "大雨" / "暴雨"） */
  rateLevel(mmh: number): string;
  /** 24 小时累计雨量分级名（"无降水" / "毛毛雨" / … / "大暴雨"） */
  totalLevel(mm: number): string;
  rainTone(seg: Segment): [string, string];
  levelFeel(level: string): string;
  fmtMm(v: number): string;
  pyRound(v: number): number;
  segFocus(seg: Segment): [number, number];
  segTimeText(seg: { start: number; end: number }): string;
}

/** ui.ts 用到的 wording.js 接口 */
export interface WordingApi {
  weatherOf(day: Day | null | undefined, cfg?: PluginConfig | null): WxInfo;
  barBrief(day: Day | null, cfg: PluginConfig | null, nowHour: number): BarBrief;
  pickUpcomingSeg(day: Day, nowHour: number): Segment | null;
  dayBrief(day: Day, cfg: PluginConfig | null, nowHour: number): DayBrief;
}

/** ui.ts 用到的 alarm.js 接口 */
export interface AlarmApi {
  alarmStyle(level?: string): [string, string];
  alarmTimeText(t?: string): string;
}

/** 内存缓存条目：结构等同一份「上次取数结果」 */
export interface CacheEntry {
  raw: RawForecast;
  fetched_at: string;
  source: string;
  cache_version: number;
  meta?: {
    model?: string;
    url?: string;
    transport?: string;
    fetched_at?: string;
    saved_at?: string;
    app?: string;
  };
}

/** net.fetchWeather 的结果；raw 为 null 时 error 有效，fallback 表示是否已回落 */
export interface FetchResult {
  raw: RawForecast | null;
  source: string;
  fetchedAt: string;
  error: string;
  model: string;
  url: string;
  fallback: boolean;
  rounds: number;
  multi?: boolean;
}
