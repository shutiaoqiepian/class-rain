# preview-assets —— 预览专用资源

这里的文件**只给 `tools/preview-panel.js` 生成预览图用，不是插件的依赖，不参与打包**。

## bootstrap-icons.woff2

| 项 | 值 |
|---|---|
| 来源 | 公告页 `assets/bootstrap-icons-mSm7cUeB.woff2`（2026-12-13 实下） |
| 公告页地址 | `https://static-ir4-in6.yt437700.top/upload-append/U-440901742/anno/assets/bootstrap-icons-mSm7cUeB.woff2` |
| 大小 | 134,044 字节 |
| SHA-256 | `6C75710364A1CA5604267716F6D28997B26319FDB078CF11E0B42AB66FF2EA61` |
| 码位数 | 2078（与 bootstrap-icons 官方一致） |

**为什么预览要带字体**：插件的天气图标是 `<i class="bi bi-xxx">`，由公告页自带的
bootstrap-icons 字体渲染——插件不携带任何字体或 SVG（`HANDOFF.md` 要求删掉内联 SVG）。
预览 HTML 是脱离公告页的独立文件，没有那份 CSS，图标位会空出来；
所以预览工具照抄了公告页的 `@font-face` + `.bi::before` 两条规则，并带上同一份字体。

**真机上不需要它**：公告页自己会加载这份字体，插件只写 `<i class="bi bi-xxx">`。

## 公告页多久换一次文件名

公告页是 Vite 构建，字体文件名带内容哈希（`mSm7cUeB`），**公告页改版后哈希会变**。
本目录这份是按当前公告页取的快照；公告页升级后若预览图标异常，重新下载同名规则指向的新字体覆盖即可。
