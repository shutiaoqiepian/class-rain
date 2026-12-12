# class-rain 交付包清单

版本：2.1.1

当前配置：

- forecast_models = ecmwf_ifs025,gfs_seamless
- 不再使用 icon_seamless / DWD ICON

本包包含 2026-12-11 全部修复：

- 删除展开页/错误页顶部 ✕，保留底部关闭与遮罩关闭
- 折叠区双文案：保留 title 悬停行，新增可见“本次请求”短行
- 选段统一：未结束雨段按 start 取最早
- 横幅统一：跟按钮/摘要/卡片胶囊使用同一段
- 错误面板增加底部“关闭”按钮
- 数据说明刷新频率改为“约每半小时刷新”
- 刷新去重、destroy 后异步 DOM 重查
- 空预警不覆盖旧预警、nmc 公共 DNS 回退
- 清理 panelScale/applyScale 死代码
- 版本身份日志改为 warn
- 两模型融合：ECMWF IFS + NOAA GFS
- 新增 selfcheck-regressions.js 与 verify_bundle.sh

md5（打包内容；MANIFEST.md 自身不列）：

51b81f3d0152f9e9fa46ef47ec3e30bb  main.js
8279eec13ca86cd5a489562c0bf36752  main.ts
bee80ac6194fafe9b10ca570da8d205c  tsconfig.json
85ff95383a7f5c988c9b82932df81906  plugin.config.json
7db84a06abbfe85829ce61dd1244ce7f  selfcheck.js
5aa99ada1f598ac1bb8d4d278ac11773  README.md
2a33da483540c9a5c303f8675a2b9e31  HANDOFF.md
e22288796284f1f0084e36f4597def2b  lib/alarm.js
578e74011e366420979f1402acad9460  lib/core.js
5ca948023ddbc179a35eec7b28e9247e  lib/history.js
4db55dba5f8a08d4df9d769ea18d7cc2  lib/net.js
c449a54b06d6578b4828ba374d49797a  lib/obs.js
5a23c3fa04c1c6a131d839722bbdb2a8  lib/ui.js
6b08107a1035897e185a3591611f1f52  lib/wording.js
0ba0a5c5481c545d7e6f144cff2143af  tools/accuracy_report.js
11d5651e56a40865fdd4ae851853e293  tools/selfcheck-regressions.js
877d77f9f8290d4a32c8b27abf8b2f66  tools/verify_bundle.sh
1606efa0f156aa9caa88279aceba8114  docs/01-架构与数据流.md
f046570aab4974c9baaeeb0abcb9f7c9  docs/02-界面规格.md
017bda068edcb3150f3c22c530ff3a94  docs/03-开发史与决策.md
fd59bf6d986e62c16dfffeb93e3b063c  docs/04-SDK约束与踩坑.md
fdcf83e1fb85b4b1fbece95473e41342  docs/05-验证与部署.md
fd02ff5a5b9439a8d2b1c0f250deb57e  docs/06-已知问题与待办.md
7ee75b1862d007664c32c615af2795bb  docs/07-数据说明技术事实.md
cf80f57081a466520980729b32054f64  docs/班级降水预报-算法准确率提升Agent文档.md
