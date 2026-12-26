# 预览产物（展开页渲染快照）

不装机、不开公告栏也能看到「展开页」长什么样。这里的 HTML 与 PNG **不是手画的**：
它们由 `tools/preview-panel.js` 直接调用插件自身的渲染函数生成，和公告栏里跑的是同一份代码。

| 文件 | 内容 |
|---|---|
| `展开页-今日.html` / `.png` | 今日聚焦（`viewDay=0`，点开按钮的默认状态） |
| `展开页-次日.html` / `.png` | 次日聚焦（`viewDay=1`，等于点了摘要条上的「看明天」） |

## 生成本次快照时的条件

- 生成时间：2026-12-13 15:59（北京时间）
- 数据：`lib/net.js` 真实取数，`HTTPS直连` · 多模式融合 `ecmwf_ifs025,gfs_seamless`（页脚显示「ECMWF IFS + NOAA GFS」）
- 气象预警：中国气象局公开接口本次返回 0 条，按真实内容渲染
- 视口：768×1014 CSS 像素（真机实测，见 `docs/02`）；面板 85vw×85vh = 653×862
- 截图：无头 Chrome，`--force-device-scale-factor=2` → PNG 1536×2028（2 倍图，便于看清字号）
- 生成时间：2026-12-26 视觉大迭代后（天气 App 风格 Hero + 十颗雨点 + 折叠式更多天气 / 7 天）
- 图标：`<i class="bi bi-xxx">`，由公告页自带的 bootstrap-icons 字体渲染；
  预览 HTML 脱离公告页，所以由 `tools/preview-panel.js` 用 `tools/preview-assets/` 里的同款字体补上
  （**仅为让预览图完整，不是插件的依赖**）

## 怎么重新生成

```bash
node tools/preview-panel.js            # 写 HTML 到 预览产物/（会真取一次数）
```

```bash
# 只重出图片（HTML 已生成）：--force-prefers-reduced-motion 关掉入场动画，截图才稳定
google-chrome --headless=new --disable-gpu --no-sandbox --hide-scrollbars --force-prefers-reduced-motion \
       --window-size=768,1014 --force-device-scale-factor=2 --virtual-time-budget=4000 \
       --screenshot="预览产物/展开页-今日.png" "file:///<仓库绝对路径>/预览产物/展开页-今日.html"
```

## 排版审计（客观检查，不靠肉眼）

`tools/audit-panel.js` 用无头 Chrome（`--browser=/usr/bin/google-chrome`）把这两份 HTML 量一遍，报出溢出、裁切、元素重叠、
对比度、行数与字号阶梯。每轮改版后都跑，退出码 1 = 有 FAIL：

```bash
node tools/audit-panel.js            # 缺省审计上面两份
node tools/audit-panel.js 某个.html   # 也可以审计任意一份
```

> 它只抓矩形关系：伪元素、字形超出自身行盒、圆角边缘裁切抓不到；
> 字体按截图机的 Microsoft YaHei 量，一体机换成 Noto Sans SC 字宽会略有差别。

## 看图时要知道的三件事

1. **内容随取数时间变化**：图里的雨量、预警都是当时接口的真实返回，重跑会不一样。
2. **右上角那块偏暗的卡片是浮动按钮**：面板打开时遮罩在它上面（真实层级 `#cr-bar` 9000 < `#cr-mask` 9400），
   所以它会变暗并被面板压住——这是线上真实层级，不是排版错误。
3. **字体不是真机字体**：这里用截图机的 Microsoft YaHei；一体机上可能落到 Noto Sans SC / Source Han Sans，
   字宽会略有差别。触摸手感、2~3 米可读性仍然只能真机验（`docs/05` 第三节清单）。

> **定位（2026-12-26）**：本版是**过渡版**，后续将大范围推倒迭代。
> 设计参考与下一步方向见 `docs/12-无限发散-项目全景思考.md`。
>
> 这些文件由脚本生成，**不要手改**：改版式请改 `lib/ui.ts`，改算法请改 `lib/core.ts`，然后重新生成。
