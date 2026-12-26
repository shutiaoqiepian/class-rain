# 班级降水预报 · 算法准确率提升 Agent 文档

> 版本：2026-12-06 ｜ 适用对象：接手工「班级降水预报」算法优化的 AI Agent / 开发者
> 交付包：`班级降水预报-完整交付包-2026-12-06.zip`
> 主程序：`01-主程序-班级降水预报/rain_forecast.py`（约 5000 行）＋ `config.json`
> 公告栏插件：`03-插件源码库/class-rain/lib/core.js`（算法，与 Python 逐条对拍）
> 方法论母本：工作区项目 `18n-mspa` 的气象预测知识库（`research/README.md`、`docs/ALGORITHM-COLLAB.md`）
>
> ⚠️ **2026-12-26 提醒：本文是「主程序」的文档，搬进插件仓库后大部分引用已失效。**
> 下面引用的 `rain_forecast.py`、`check_conv.py`、`verify_all.py`、`tools/accuracy_report.py`、
> `docs/02-数据链路.md`、`docs/03-预测逻辑.md`、`docs/05-迭代记录.md`、`docs/07-错题本.md`、
> `docs/ALGORITHM-COLLAB.md`、`research/README.md` **在本仓库里全都不存在**，
> §6 的「7 步流程」和 §7 的「验证矩阵」因此**无法照做**——不要因为照它做而卡住，也不要凭空造这些文件。
> **插件侧仍然有效的只有 §3 的口径纪律**（宁可漏报不可误报、空数据≠无雨、经验值不得说成准确率、
> 不破坏留证），且它们是**提醒而非红线**：`AGENTS.md` 第 12 节只把「公告栏验收」与「语法」当硬红线。
> 要改气象口径：告诉产品负责人一声，然后改 `lib/core.ts` / `lib/wording.ts` 即可。
>
> **本文档只干一件事：告诉你怎样改算法，才能把「预报准确率」真正提上去，而不是把界面改好看、把数值换个说法。**

---

## 0. 一分钟导读

1. 这个项目**不生产预报**，它把 Open-Meteo（固定 ECMWF IFS 0.25°）的公开预报翻译成「几点到几点可能下雨、要不要带伞」。所以「提升准确率」的杠杆**只有两个**：
   - **校准**：把原始概率/雨量/天气码翻译得更接近真实（现在的 `reconcile_prob` 是硬编码的封顶/下限）。
   - **评估闭环**：用**真观测**回填历史预测，量化到底准不准（12-06 写本文时是缺口；R0 已于 2026-12-10 落地为 `lib/history.js` + `lib/obs.js` + `tools/accuracy_report.js`，见 `docs/06` P1-3）。
2. 项目已有成熟的方法论资产：**错题本 52 条**、`check_conv.py` 11 组一致性断言、`verify_all.py` PASS 16 / FAIL 0、插件 `selfcheck.js` **72 项**（本文写于 2026-12-06 时为 51 项；12-10 因 R0 / R5 新增 [8][9] 两组扩到 72 项）。**任何算法改动都必须让这些继续通过，并且 Python 与 JS 两端逐条对拍 0 差异。**
3. 最高优先级（R0）是补上**观测真值闭环**：目前 `~/.class_rain_forecast_history.json` 里回填的 `actual_prcp` 来自「下一次取数的过去小时预报」，不是观测——用它算命中率会污染结论（错题本 #36）。没有真观测，后面所有「标定」都是空谈。
4. 本文的改进路线按**性价比排序**（R0→R7）。每条都标注了证据等级（A/B/C/D）与验收门槛，沿用 `18n-mspa` 知识库的纪律：**改动必须版本化、有证据、可回滚；宁可漏报，不可误报；经验值不得冒充准确率。**

---

## 1. 目标与成功标准

### 1.1 目标

在**不破坏现有功能、不破坏 Python/JS 双端一致性、不增加误报**的前提下，提高「在校时段是否下雨、下多大、要不要带伞」的预报准确率。

### 1.2 成功标准（硬指标，改动前后都要算）

| 指标 | 定义 | 门槛 |
|---|---|---|
| 命中率 POD | 预报有雨（≥0.1 mm/h）且实况确有雨 / 实况有雨总小时 | 新版 **≥** 旧版 |
| 误报率 FAR | 预报有雨但实况无雨 / 预报有雨总小时 | 新版 **≤** 旧版 |
| TS/CSI | 正确有雨 /（正确有雨＋漏报＋误报） | 新版 **≥** 旧版 |
| Brier Score | 校准后概率 vs 0/1 实况的均方误差 | 新版 **≤** 旧版（越小越好） |
| 等级翻转 | 新旧算法在样本集上的逐小时判定变化 | 每条必须能解释 |

> 以上指标**只在有真观测回填后才有意义**（见 R0）。在此之前，任何改动都只能算「口径变化」，不能宣称「提升了准确率」。
>
> **红线（沿用知识库）**：C/D 级经验参数在界面上只能说「当前取值」，不许写成「准确率」「概率提升 X%」「实测验证过」。

### 1.3 优先目标场景

- 在校时段三段：**7:10–11:55 / 14:30–17:50 / 19:00–22:00**（`config.json → school_schedule.in_school`）。
- 时段类型 `period_type`（海口本地特征，见 `docs/03-预测逻辑.md`）：
  - `afternoon_seabreeze` 13–17 时＋对流（午后海风辐合，重点）
  - `night_conv` 20–02 时＋对流（海口夜间对流活跃）
  - `morning_conv` 06–09 时＋对流
  - `frontal` 层状＋≥6 小时
  - `stratiform` 其他层状
- 结论口径（现有，保持）：**雨量优先**。横幅大字按最急一小时雨强分级；概率退到明细行。雷 > 雨 > 雪 > 雾 > 阴 > 多云 > 晴；有雨需 mm ≥ 0.1 或 WMO code ≥ 80。

---

## 2. 现状基线（改前必读）

### 2.1 数据链路（摘要，权威见 `docs/02-数据链路.md`）

```
启动 → 读缓存先显 → 后台取数（重试风暴）：
  ① HTTPS ② HTTPS不验证 ③ 公共DNS直连 ④ HTTP直连（四条并发竞速）
  → 预算耗尽 → ⑤ CMA 中央气象台备源（逐日→逐时推算，标「近似估算」）
  → ⑥ 离线缓存（标「离线缓存」）
```

- 主源变量（`HOURLY_VARS`）：`precipitation_probability, precipitation, weather_code, temperature_2m, apparent_temperature, relative_humidity_2m, wind_speed_10m, cape`。
  - ⚠️ `apparent_temperature` **没有** `_2m` 后缀；风速只有 `wind_speed_10m`，单位 **km/h**（AT 公式要 m/s，已 `/3.6`）。写错一个变量名整条请求 400（错题本 #37/#38）。
- 主模型：`MODEL = "ecmwf_ifs025"`（ECMWF IFS 0.25°，约 25 km 网格），兜底 `best_match`（自动择优）。页脚与留证字段 `LAST_MODEL / LAST_URL` 不得丢。
- **两套口径打架（错题本 #18）**：`precipitation_probability` 来自**集合预报**；`precipitation` 来自**确定性预报**。它们不是同一套数，会出现「概率 71% + 雨量 0.0」。
- CMA 备源：无 CAPE → `conv_index` 恒 0；`9999` 是哨兵不是数值（错题本 #21）。
- 缓存：`CACHE_VERSION = 3`，`CACHE_STALE_HOURS = 6`。**过期缓存的空小时是「没数据」，不是「无雨」**（错题本 #51）。

### 2.2 核心算法函数地图（`rain_forecast.py` 行号）

| 函数 | 行号 | 职责 | 可调点 |
|---|---|---|---|
| `rate_level(mmh)` | 1454 | 小时雨强分级（近似 CMA 口径，单列毛毛雨） | 分级阈值 0.1/0.5/2.5/8/16 |
| `total_level(mm)` | 1473 | 24h 累计分级 | 1/10/25/50/100 |
| `conv_index(cape, rh)` | 1507 | 大气不稳定度 0–10（只看 CAPE+湿度） | CAPE 档 400/800/1500/2400/3200，湿度 ≥80% +1 |
| `conv_level(code, cape, prcp, rh)` | 1526 | 逐小时对流等级 0–3 | 判定顺序与阈值 |
| `seg_any_prob(probs, conv)` | 1554 | 时段「至少下一次」概率 | `CONV_CORR_HOURS=3` / `STRAT_CORR_HOURS=6` |
| `burst_core(items)` | 1577 | 雨最猛核心段（≤3h） | `edge = max(0.5, mx*0.4)` |
| `is_drizzle(s)` | 1613 | 毛毛雨漏报补偿 | DRIZZLE_CODES、mm∈[0.05,0.5) 且 RH≥85% |
| `reconcile_prob(...)` | 1636 | **概率↔雨量一致性校准（核心）** | 封顶 20/45/60、下限 40/55/70、50/65/80 |
| `make_segment(...)` | 1918 | 聚合成「一场雨」摘要 | thunder 判定、period_type、p_any |
| `build_segments(slots, cfg)` | 1992 | 入段：`prob≥watch 或 mm≥0.5` | `watch_threshold` |
| `build_days(raw, cfg)` | 2022 | 切今日/次日，`prob=reconcile_prob(...)`，保留 `prob_raw` | — |
| `banner_no_data` | 2135 | 无数据接管横幅（≠无雨） | — |
| `should_downgrade_alert(cfg)` | 1423 | 红警连续 3 次误报→降级 | 3 次、`actual_prcp<0.1` |
| `save_forecast_history` | 1034 | 写 24h 预测记录＋回填过去小时 | 回填**只信非 CMA 源** |

插件侧同口径：`03-插件源码库/class-rain/lib/core.js`（`reconcileProb`、`convLevel`、`makeSegment` 等，与 Python 逐条对齐）。**改 Python 必改 JS，改完必须对拍。**

### 2.3 关键常数与阈值（当前值）

| 常数 | 值 | 位置 | 证据等级 | 备注 |
|---|---|---|---|---|
| `watch_threshold` / `alert_threshold` | conservative 模式 **40 / 70**（config 里 30/60 会被 MODE_THRESHOLDS 覆盖） | `MODE_THRESHOLDS` | D（约定值） | 入段线 / 高概率预警线 |
| `thunder_cape` | 800 J/kg | config / make_segment | D（海口经验，错题本 #5） | 原 1000 对海口偏低 |
| `SHORT_HEAVY_MMH` | 20 mm/h（≥50 极端） | 1500 | A（CMA 行业口径） | 保留 |
| `PROB_CAP_DRY / TRACE / TRACE_CONV` | 20 / 45 / 60 | 1604–1605 | D | 概率封顶，V1.9 对流放宽 |
| `MM_TRACE / MM_RAIN` | 0.05 / 0.5 mm | 1606–1607 | D | 可测雨量线 / 确有雨线 |
| 概率下限（非对流/对流） | 40/55/70 与 50/65/80 | `reconcile_prob` | D | 按 mm<2 / <5 / ≥5 |
| `CONV_CORR_HOURS / STRAT_CORR_HOURS` | 3 / 6 | 1502–1503 | D | seg_any_prob 相关窗口 |
| `CACHE_STALE_HOURS` | 6 h | 961 | D | 缓存新鲜度 |
| `DRIZZLE_CODES` | 51/53/55/56/57 | 1610 | A（WMO 码） | 毛毛雨 |

### 2.4 现有的「准确率资产」与缺口

**已有：**
- `~/.class_rain_forecast_history.json`：30 天滚动记录，字段 `target_hour / predicted_prob / predicted_prcp / predicted_code / source / period_type / actual_prcp`。
- 红警误报降级：近 3 次 `predicted_prob≥alert_threshold` 且 `actual_prcp<0.1` → 降级（防「狼来了」）。
- `prob_raw` 原值留存，命中率统计可回溯。

**缺口（这就是本 agent 的主战场）：**
1. **回填的 `actual_prcp` 不是观测**——它来自「下一次取数的过去小时 `precipitation`」，仍是模式值（错题本 #36 已点破污染风险）。→ R0。
2. **没有评分/报告工具**：`track_accuracy: True` 只是「预留」，没有任何脚本统计 POD/FAR/CSI/Brier。→ R0。
3. **所有校准阈值都是硬编码 D 级**：封顶/下限/相关窗口/CAPE 档都没有本地观测标定。→ R1–R4。
4. **单点格点**：只取学校坐标一个格点，对流单体几公里尺度会漏（项目自己也承认「格距 9–25 km」）。→ R5。
5. **CMA 备源几乎无对流信息**：无 CAPE、逐时是推算的，只能天气码判对流。→ R5 可选优化。

---

## 3. 红线与口径纪律（不可违反）

1. **双端一致**：算法口径的权威是 `docs/03-预测逻辑.md` + `docs/02-数据链路.md`。改 `rain_forecast.py` 必须同步 `lib/core.js`（及文案 `lib/wording.js`），并做到「逐条对拍 0 差异」。
2. **改阈值/判定口径/雷雨规则/分段逻辑前先问用户**（项目 AGENTS.md 第 6 节的口径）。本文 R 系列已经用户方向授权，但**具体数值改动仍需走 §6 流程并记录**。
3. **宁可漏报，不可误报**：任何让「有雨结论」系统性增多的改动，必须证明误报率不升、命中率升，且每条翻转能解释。这是验收标准。
4. **版本化 + 可复算**：新算法作为显式版本（如 `reconcile_prob` 的 `formula: v2`），旧口径仍可调用；`prob_raw` 永远保留。不把旧口径原地覆盖掉。
5. **观测与模式不可混用**：只有真观测（Archive API / 站点实况）能回填 `actual_prcp`。CMA 合成值、Open-Meteo 预报值不得当观测（错题本 #36）。
6. **空数据 ≠ 无雨**：缺测/过期/解析失败不得落到「不用带伞」这类安全结论上（错题本 #51）。所有出口都要过 `valid` 闸。
7. **经验值不得说成准确率**：C/D 级依据在界面/文档只能写「当前取值」「已计入口径」，不得写「准确率」「实测验证」（知识库红线 5）。
8. **不破坏留证**：`LAST_MODEL / LAST_URL / source / fetched_at` 必须照实写，兜底数据必须让用户一眼看出是兜底（错题本 #36）。
9. **app.asar 只读**（插件侧）；`window.innerWidth` 不要用回（用 `plugin.config.json` 的 `viewportWidth`，见交接总览 §7）。
10. **旧口径可复算**：新增 `formula` 版本时，`formula:'v1'` 必须与改前逐位一致。

---

## 4. 证据分级 A/B/C/D

照搬知识库 `research/README.md` 的分级，**每个算法改动都要先标级**：

| 等级 | 含义 | 例子（本项目） |
|---|---|---|
| **A** | 同行评议期刊 / 权威机构标准（WMO、CMA 行业口径、经典教材） | WMO 天气码、短时强降水 20 mm/h、雨强分级、ECMWF 概率验证方法（Brier/可靠性图） |
| **B** | 权威机构官方文档（NOAA、ECMWF、Open-Meteo、中央气象台） | Open-Meteo 变量定义、ECMWF IFS 格距、Archive API |
| **C** | 民间实践总结 / 二手经验 | 海口本地「午后海风辐合」经验、错题本里单次实测个例 |
| **D** | 本站实测反推 / 约定值（未标定） | 封顶 20/45/60、下限 40/55/70、CAPE 档位、CONV_CORR_HOURS=3 等 |

**纪律**：
- 改 D 级值 → 必须跑影响面测量 + 记录依据（见 §6、§9）。
- 把 D 级升成 B/A 级的唯一途径是 **R0 的观测闭环**——攒够样本后用数据说话。

---

## 5. 改进路线图（按性价比排序）

> 每条给：目标 / 做法 / 涉及文件 / 证据等级 / 验收。**先做 R0，再做 R1–R4，R5–R7 视网络与人力。**

### R0 —— 观测真值闭环（最高优先级，一切标定的前提）

**目标**：把 `actual_prcp` 从「模式回填」换成「真观测」，并新增一套命中率/可靠性报告脚本。

**做法**：
1. 观测源选型（按接入成本排序）：
   - **Open-Meteo Archive API**（`archive-api.open-meteo.com/v1/archive`）：历史小时 `precipitation`（基于 ERA5 再分析/观测融合），免费免 Key，字段与现有取数几乎同构，**首选**。
   - 中央气象台/海口美兰站逐小时实况（`nmc.cn` 或站号接口）：真站点观测，但接口稳定性和字段要实测。
   - 机场 METAR（美兰机场）：真观测，但机场离学校有一段距离，只做交叉校验。
2. 回填策略（改 `save_forecast_history` 与新增 `backfill_obs.py`）：
   - 每 N 小时（如 6h）拉一次「过去 24h 观测」，回填 `actual_prcp`；**只回填观测源，CMA/预报值一律不写**。
   - 记录里加 `actual_source`（`archive` / `station` / `metar`）与 `obs_valid`。
   - 保留现有「模式回填」作为 `model_actual_prcp` 另存，用于对照（模式 vs 观测的系统差本身很有价值）。
3. 新增评分脚本 `tools/accuracy_report.py`（或 `tools/accuracy_report.mjs`），输出：
   - 全时段 + **在校时段** + **分 period_type** 的 POD / FAR / CSI（阈值 0.1 与 0.5 mm/h 各一套，毛毛雨单列）。
   - 概率可靠性表：把 `prob_raw` 分 10 档（0–10%…90–100%），对照每档实况有雨频率，画可靠性曲线 + 算 Brier Score / Brier Skill Score（以「气候频率」为基准）。
   - 雨量偏差：预报 mm vs 观测 mm 的 MAE/偏置，分对流/层状。
4. 基线存档：把当前算法跑出的报告存为 `baseline`，之后每次改动都对比（见 §6 第 4 步）。

**涉及文件**：`rain_forecast.py`（history 部分）、新增 `tools/backfill_obs.py`、新增 `tools/accuracy_report.py`、`docs/02-数据链路.md`（同步维护）。
**证据等级**：观测源 B 级；统计方法（Brier/可靠性图）A 级。
**验收**：能在 30 天回填样本上产出报告；报告能区分「模式回填」与「观测回填」；不影响 `verify_all.py` / `check_conv.py` / `selfcheck.js`。

---

### R1 —— 概率校准数据化（替代硬编码封顶/下限）

**目标**：把 `reconcile_prob` 从「拍脑袋封顶」升级为「可靠性校准」，让界面概率 ≈ 实况频率。

**做法**：
1. 先用 R0 攒 30–60 天样本（覆盖晴/小雨/对流天）。样本不足时**不要动**。
2. 新校准函数 `calibrate_prob(prob_raw, mm, code, cape, rh)`：
   - **第一步（保持现有口径不变）**：保留现有物理一致性约束（雨量≈0 且无雨码 → 封顶；雨量明确 → 下限），作为 `formula:'v1'`。
   - **第二步（v2 候选）**：在 v1 结果上做**可靠性映射**：对 v1 输出的概率分档，学习「v1 概率 p → 观测有雨频率 q」的单调映射（保序回归 / 小逻辑斯蒂曲线），输出校准概率。映射表随样本滚动更新，写进配置文件/独立 JSON，不写死在代码里。
   - 对流/层状分开建表（至少两张：`conv_level≥2` 与 `<2`）；条件允许再按 `period_type` 分。
3. 上线方式：先做「影子分数」——新概率只算不显示，写进报告对比 Brier；优于 v1 且误报不升后，才切 `formula:'v2'` 并让界面显式切换。
4. 保留 `prob_raw` 与 `prob_v1`，三值并存可回溯。

**涉及文件**：`rain_forecast.py`（`reconcile_prob` 旁新增，不改 v1 分支）、`lib/core.js` 同步、校准表数据文件。
**证据等级**：方法 A（ECMWF 概率校准、Brier/可靠性图）；映射表本身升为 B（观测标定）。
**验收**：Brier Score 下降；可靠性曲线更贴对角线；FAR 不升、POD 不降；`formula:'v1'` 逐位不变（跑 `check_conv.py` 确认）。

---

### R2 —— 分段与关注阈值按场景标定

**目标**：`watch_threshold`（入段线）与 `alert_threshold`（高概率预警线）不再是全局常数，而是按「时段类型 / 是否在校时段」优化。

**做法**：
1. 用 R0 的样本，对每个 `period_type` 扫 `watch ∈ {25,30,35,40,45,50}` 与 `alert ∈ {50,55,60,65,70,75}`，画 **CSI-阈值曲线**。
2. 重点保护**在校时段**：统计在校三段的 CSI/FAR，而不是全天平均。
3. 结论以「漏报代价 vs 误报代价」拍板：沿用「宁可漏报不可误报」，优先保证 FAR 不升。
4. 实现上做成配置表（如 `thresholds_by_period_type`），默认值＝现口径；切换需走 §6 流程。
5. `forecast_mode`（conservative/standard/sensitive）三层语义保留，作为「整体松紧」开关；场景阈值在其上做微调。

**涉及文件**：`config.json`、`DEFAULTS`、`build_segments`、`make_segment`（alert 判定）、`lib/core.js`、`docs/03`。
**证据等级**：扫描方法 A（阈值敏感性分析）；最终取值 B（观测标定）。
**验收**：在校时段 CSI ≥ 基线；FAR ≤ 基线；阈值变化逐条可解释；`check_conv.py` 相关断言同步更新（并记录）。

---

### R3 —— 对流模块标定（海口本地化）

**目标**：把对流的 D 级经验值用海口观测标定。

**做法**（按风险从低到高）：
1. **`thunder_cape=800` 分月化**：海口 CAPE 气候态夏高冬低（错题本 #5：夏季常年 2000–3000，11 月阴雨天 500–770）。固定 800 会造成夏季过度敏感、秋冬偏保守。用 R0 样本统计「CAPE 值 vs 实际雷电/短时强降水」的阈值，或按月份给 `thunder_cape` 档（如 5–10 月 1000–1200，其余 800）。
2. **`conv_index` 档位标定**：现在 400/800/1500/2400/3200 → 1/2/4/6/8 是 D 级。若接入雷电观测（如 CMA 闪电定位公开产品，或退而用「观测短时强降水 ≥20mm/h」作为对流代理），重定档位。
3. **`burst_core` 的 `edge = max(0.5, mx*0.4)`**：用观测的逐小时雨量，统计「峰值雨强 vs 核心持续时长」，验证 0.4 与 3h 上限是否合适。
4. **`conv_level` 判定顺序**（冰雹/短强为硬条件先判）保持不动——这是有气象依据的正确设计，只标定其中的 CAPE 门槛。
5. 任何改动必须守住「雷 > 雨 > 雪 > 雾…」的天气口径与 `conv_word` 文案对应。

**涉及文件**：`conv_index` / `conv_level` / `make_segment`、`config.json`、`lib/core.js`、`docs/03`。
**证据等级**：最终取值 B（观测标定）；过程方法 A/C。
**验收**：雷电/短强的 POD 升、FAR 不升；`check_conv.py` 强对流相关断言通过或同步更新；无雷电观测时不得宣称「雷电准确率」。

---

### R4 —— `seg_any_prob`（时段概率）参数标定

**目标**：标定 `CONV_CORR_HOURS=3` / `STRAT_CORR_HOURS=6`。

**做法**：
1. 用 R0 样本，对每场雨段统计「段内至少一小时观测有雨」的真实频率。
2. 对比三套算法：完全独立连乘（上界偏高）、取峰值（下界偏低）、当前 `λ=1/corr` 插值。
3. 反解每类 `period_type` 的最优 `corr`（如对流 2–4h、层状 4–8h 扫描），取使 Brier 最小的值。
4. 标定后把 `p_any` 从「内部字段不进界面」升级为可选展示（先影子，再问用户是否上界面）。

**涉及文件**：`seg_any_prob`、`make_segment`、`lib/core.js`。
**证据等级**：最终取值 B（观测标定）。
**验收**：`p_any` 与实测「段内至少下一次」频率的 MAE 下降；对拍通过。

---

### R5 —— 邻域概率 + 多模式融合（治「格点摊薄」）

**背景**：现在只取学校单点格点；雷暴单体几公里，单点概率/雨量波动大。文献（QPF–PoP Neighborhood Relationship、邻域验证）支持用「邻域内任一点有雨」的概率替代单点概率，更贴合「学校这里会不会下」。

**做法**：
1. **邻域概率（首选，改动小）**：取学校周边 3×3 格点（约 0.05° 步长），对每个格点并行请求同样的 `HOURLY_VARS`。用 `precipitation_probability` 与 `weather_code` 的**邻域最大值**作为「学校邻域 PoP」，雨量用邻域**中位数/第 75 分位**（避免单点极值）。必须遵守取数预算（有缓存 120s / 冷启动 45s），并保留单点口径作为 v1。
2. **多模式融合**：Open-Meteo `models=` 可同时请求 `ecmwf_ifs025, gfs_seamless, icon_seamless` 等。概率取**多模式平均**（相当于扩展集合成员），雨量取中位。代价是响应体变大，校园网弱时要降级回单模型——做成「能拉则拉、拉不到退回 ECMWF」。
3. **CMA 备源对流增强**：备源无 CAPE，可给「午后海风 + 阵性天气码」的对流概率一个保守上浮（当前 `_cma_prob_cap` 思路的延伸），但必须在 UI 标「近似估算」。
4. 所有新数据源同样走 `source` 标注与留证。

**涉及文件**：`build_url` / `fetch_weather` / `race_json`、`build_days`（邻域聚合）、`lib/net.js`、`lib/core.js`、`docs/02`。
**证据等级**：邻域法 A（文献）；多模式平均 B（ECMWF/Open-Meteo 文档）。
**验收**：在校时段 CSI 升、雨量 MAE 降；弱网下自动降级不白屏；`source` 标注正确。

---

### R6 —— 误报降级机制扩展

**目标**：把「只对红色预警做 3 次降级」扩展为「分场景偏差修正」。

**做法**：
1. 保持现有红警降级不动。
2. 新增**场景级偏差修正**：若某 `period_type`（如 `afternoon_seabreeze`）连续多日 FAR 显著偏高（样本足够时），对该场景的概率乘一个保守折减系数（如 0.85，下限保护），写进配置并留痕。
3. 加**上限保护**：任何修正不得把「确有雨量（mm≥0.5）」的小时压到下限以下，也不得把「天气码无雨」的小时抬过封顶——物理一致性优先于统计修正。

**涉及文件**：`should_downgrade_alert` 扩展、`build_days`、`config.json`。
**证据等级**：机制 C（工程经验），系数需 B（观测标定）。
**验收**：长期 FAR 下降；无「修正过度」个案（逐条抽查）。

---

### R7 —— 短临补充（雷达/外推，远期）

**背景**：数值模式对 0–2h 对流起止时刻误差 1–2 小时。雷达回波外推/短临产品能补这个短板，但接入成本高。

**做法（探索，不阻塞主路线）**：
- 探测中央气象台雷达拼图/短临产品、海口美兰机场雷达可及性。
- 若接入：只用于「未来 0–2 小时」的修正（如把即将到来的回波提前反映到 `burst_core`/倒计时），不改 3–24h 口径。
- 无稳定源就**不接**，避免增加脆弱依赖（项目一贯原则：宁可没数据，不可装实时）。

**涉及文件**：新模块，不动核心链路。
**证据等级**：外推方法 A（短临文献）；可行性 C。
**验收**：离线用历史个例验证「有雷达 vs 无雷达」的 0–2h CSI 提升，再谈上线。

---

## 6. 标准改动流程（7 步，缺一步就别提交）

> 直接移植知识库 `docs/ALGORITHM-COLLAB.md` 的流程，落到本项目。

```
1. 查依据    → 本文 §4 定级：这个参数是 A/B/C/D 哪一级？找不到依据先写进 D 级。
2. 查台账    → 读 docs/07-错题本.md 主题索引 + docs/05-迭代记录.md + AGENTS.md；
               确认这条是不是「故意等/用户已拍板」的。改阈值前先问用户。
3. 认领      → 在同一时间只改一处；在提交信息里写 id（如 R1-v2）。
4. 存基线    → 跑 python3 tools/accuracy_report.py --save=/tmp/base.json（R0 就绪后）
               或至少跑 python3 verify_all.py + check_conv.py 留 PASS 基线。
5. 改代码    → 只改算法文件；新算法做成显式版本（formula/参数表），旧路径不动。
6. 跑矩阵    → 见 §7。
7. 记录      → 见 §9 模板；同步 docs/03、docs/02、docs/05-迭代记录.md 与错题本（如新增坑）。
```

**Python/JS 对拍**：`rain_forecast.py` 改完 → 同步 `lib/core.js` → 跑对拍（项目已有 `crosscheck_tk_vs_qt.py`、插件 selfcheck；算法对拍方式沿用交付包现有做法），确保 0 差异。

---

## 7. 验证矩阵（改什么，跑什么，通过标准）

| 改动类型 | 必跑 | 通过标准 |
|---|---|---|
| **任何**算法/口径改动 | `python3 verify_all.py`（主程序）<br>`node selfcheck.js`（插件，**72 项**） | PASS 16 / FAIL 0；**72 项全过** |
| 阈值/封顶/下限/雷雨/分段 | `python3 check_conv.py`（11 组一致性） | 最后一行 FAILCOUNT 0；**新增断言覆盖新阈值** |
| 概率校准 v2 | `check_conv.py` + `tools/accuracy_report.py` | v1 逐位不变；Brier 降；FAR 不升 |
| 数据源/取数链路 | 真实网络端到端（Open-Meteo 正常/降级/缓存三态） | `source` 标注正确；预算内出数；400 变量名白名单守住 |
| 文案/结论出口 | `check_conv.py` + 固定时刻文案断言 | 「空数据≠无雨」「已下完≠带伞」类断言全过 |
| UI（若波及） | 桌面 1440 / 一体机 768 视口量尺寸 | 0 重叠 0 越界、无横向溢出 |
| 算法改动（额外必做） | `tools/accuracy_report.py` 基线对比 | 指标门槛见 §1.2；翻转逐条解释 |

> 没有 R0 之前，算法改动至少要做到：**`check_conv.py` 与对拍全过 + 手工构造样本证明「新口径在已知案例上不劣于旧口径」**，并在记录里诚实写「未经观测标定」。

---

## 8. 度量指标定义（统一口径，别各写各的）

- **有雨事件（在校时段主口径）**：观测小时 `precipitation ≥ 0.1 mm`。
- **需要带伞事件**：观测小时 `≥ 0.5 mm`（对应 `MM_RAIN`）。
- **毛毛雨**：`0.05 ≤ mm < 0.5` 单列统计，不算入「有雨」主指标（与 `is_drizzle` 口径一致）。
- **预报有雨判定**：校准后 `prob ≥ watch_threshold` 或 `prcp ≥ 0.5 mm`（与 `rainy()` 一致）。
- **时段概率**：`seg_any_prob` 对「段内至少一小时 ≥0.1mm」验证。
- **在校时段权重**：报告同时给「全天」与「在校三段」两套数；决策以在校三段为准。
- **样本门槛**：任何标定至少 30 天、且覆盖 ≥3 次有雨事件；不满足时只做影子分析，不上线。

---

## 9. 改动记录模板（每次改算法必须留）

```
改了什么：<文件:函数/常数> 从 X → Y（新增 formula:'v2' / 参数表项）
依据：<A/B/C/D 等级 + 文献/观测报告链接或编号>
影响面：POD/FAR/CSI/Brier 前后对比；等级翻转 N 条（逐条列出）
验证：<verify_all.py / check_conv.py / selfcheck.js / accuracy_report.py 结果>
回滚：git revert <commit>；无数据迁移 / 校准表文件可整体替换
不确定的地方：<诚实写>
```

同步更新：`docs/03-预测逻辑.md`、`docs/05-迭代记录.md`；如踩新坑，按错题本四段格式（现象→原因→解法→教训）追加并登记主题索引。

---

## 10. 5 分钟接手自检

```bash
# 主程序
cd 01-主程序-班级降水预报
python3 verify_all.py        # 必须 PASS 16 / FAIL 0
python3 check_conv.py        # FAILCOUNT 0

# 插件
cd 03-插件源码库/class-rain
node selfcheck.js            # 全部通过：72 项（12-06 时为 51 项）

# 知识背景
读 docs/03-预测逻辑.md + docs/02-数据链路.md（口径权威）
读 docs/07-错题本.md 主题索引（52 条，算法相关 C 组）
读本文件 §2.3 常数表与 §3 红线
```

四项全过、三份文档读完，再开始改算法。

---

## 附录 A：关键文件地图

```
交付包/
├── 00-先读我-交接总览.md        ★ 总览、关键决策、已知坑
├── 01-主程序-班级降水预报/
│   ├── rain_forecast.py          ★ 算法主体（约 5000 行）
│   ├── config.json               ★ 阈值/作息/取数参数
│   ├── check_conv.py             ★ 11 组一致性断言
│   ├── verify_all.py             ★ 验收 PASS 16 / FAIL 0
│   ├── summary.json              ★ 输出样例（demo）
│   └── docs/
│       ├── 02-数据链路.md        ★ 数据源/缓存/预警口径
│       ├── 03-预测逻辑.md        ★ 算法口径权威
│       ├── 05-迭代记录.md        ★ 版本演进
│       ├── 07-错题本.md          ★ 52 条踩坑
│       └── 09-硬约束.md
├── 03-插件源码库/class-rain/
│   ├── lib/core.js               ★ 算法（与 Python 对拍）
│   ├── lib/net.js                ★ 取数（四层兜底）
│   ├── lib/alarm.js              ★ 预警三道关
│   ├── lib/wording.js            ★ 文案
│   ├── lib/ui.js                 ★ 界面
│   ├── main.js                   ★ 生命周期
│   └── selfcheck.js              ★ 自检（现 72 项）
├── 05-文档/                      ★ 完善方案、开发报告、验收清单
└── 04-预览与截图/                ★ 静态预览页
```

工作区知识库（方法论母本，只读参考）：

```
C:\dsh椰青\18n-mspa\
├── docs\ALGORITHM-COLLAB.md      ★ 算法协作协议/验证矩阵/流程
└── research\
    ├── README.md                 ★ 证据分级 A/B/C/D + 文献
    └── scoring-thresholds.md     ★ 每个系数为什么取这个值
```

## 附录 B：关键常数速查

| 常数 | 值 | 等级 | 可否改 |
|---|---|---|---|
| watch / alert（conservative） | 40 / 70 | D | 可，R2 标定后改，先问用户 |
| thunder_cape | 800 | D | 可，R3 分月化 |
| SHORT_HEAVY_MMH / EXTREME | 20 / 50 mm/h | A | 一般不动 |
| MM_TRACE / MM_RAIN | 0.05 / 0.5 | D | 谨慎（影响「有没有雨」观感，先问用户） |
| PROB_CAP_DRY / TRACE / TRACE_CONV | 20 / 45 / 60 | D | R1 用观测标定替代 |
| 概率下限（非对流/对流） | 40/55/70 与 50/65/80 | D | R1 标定 |
| CONV_CORR / STRAT_CORR | 3 / 6 h | D | R4 标定 |
| DRIZZLE_CODES | 51/53/55/56/57 | A（WMO） | 不动 |
| CACHE_STALE_HOURS | 6 h | D | 可，数据链路层面 |
| 在校时段 | 7:10–11:55 / 14:30–17:50 / 19–22 | 事实值 | 随 config 改 |
| 天气口径优先级 | 雷>雨>雪>雾>阴>多云>晴；有雨需 mm≥0.1 或 code≥80 | 用户拍板 | 不动（先问用户） |

## 附录 C：外部依据来源（本 agent 检索补充）

| 依据 | 用在哪 | 等级 |
|---|---|---|
| ECMWF《Calibration in ECMWF》(2018)；《Probabilistic verification of ECMWF precipitation forecasts》(2004) | R1 概率校准、Brier/可靠性图方法 | A |
| Brier (1950)；Murphy 分解（可靠性/分辨度） | R0/R1 评分定义 | A |
| Wea. Forecasting (2024)《RainForests: ML 校准 NWP 降水预报》 | R1 机器学习校准可行性 | A |
| Wea. Forecasting (2017)《QPF–PoP Neighborhood Relationship》 | R5 邻域概率替代单点概率 | A |
| SRNWP 2009《Summer QPF skill comparisons: 2.5km vs 15km upscaling》 | R5 格点摊薄/邻域验证原理 | A |
| 中央气象台「短时强降水 20 mm/h、极端 50 mm/h」行业口径 | 现有 `SHORT_HEAVY_MMH` | A |
| WMO 天气码（51/53/55/56/57、80–82、95+） | `DRIZZLE_CODES`、`conv_level` | A |
| Open-Meteo Weather Forecast API / Archive API 文档 | R0 观测源、R5 多模式 | B |
| 海口本地对流经验（午后海风辐合、夜间对流、11 月 CAPE 500–770） | `period_type`、`thunder_cape`、`conv_index` | C（错题本 #5/#6 实测个例） |
| 项目现有全部 D 级参数（封顶/下限/相关窗口/CAPE 档位） | 本文 §2.3 表 | D（待 R0–R4 标定） |

---

> **一句话总结**：先补观测闭环（R0），再谈标定（R1–R4），最后用邻域/多模式治格点摊薄（R5）。每一步都版本化、留证据、可回滚，守住「宁可漏报，不可误报」和「经验值不冒充准确率」两条底线。
