# NOCTURNE V3.1 · AGENDA 交付说明

交付日期：2026-11-29（北京时间）。基线 main：714c24b27b83b1378d11760510eac2d4274ba04e。发布标记：v3.1.0。

## 已交付范围

| 任务 | 实际实现 |
| --- | --- |
| AG-001 | 独立 Task Model、Repository、Engine、统计与联动模块；IndexedDB tasks / agendaSettings 表 |
| AG-002 | 名称即创建、编辑、完成和撤销、取消、归档、回收站恢复；保留稳定 ID |
| AG-003 | Inbox / Today / Upcoming / Overdue / Completed / Archive，另有待处理和回收站；默认未完成跨天保留 |
| AG-004 | Dashboard 可直接输入名称按 Enter 创建及完成；独立 Agenda 页面和移动导航 |
| AG-005 | 优先级、标签、搜索、状态与计划日筛选、四种排序、鼠标拖拽和键盘按钮排序、子任务 |
| AG-006 | 日历分别标记计划/截止，目标可拆分任务、任务型目标由完成记录计算；领域归属 |
| AG-007 | 待办直接开始专注，专注页绑定任务；暂停/刷新恢复沿用现有 Timer；实际耗时来源唯一 |
| AG-008 | Ctrl/⌘ K 新建、搜索和完成待办，Alt+N 新建；输入框 Enter 快速记录 |
| AG-009 | 自愿分类的艾森豪威尔四象限，保留未分类区，支持拖入象限 |
| AG-010 | Analytics 和日/周/月/季/年 Reviews 汇总；可选 Chronicle 完成事件；MEMORIA 关联卡组 |
| AG-011 | 自定义提醒或截止前提醒，应用可见时补查；跨标签页原子认领；系统/应用内通知 |
| AG-012 | 数据库 V4、备份 V4、旧备份兼容、加密及 ZIP、迁移/并发/离线/原功能回归 |

## 数据迁移与可靠性

1. **IndexedDB V3 → V4**：保留 V1/V2/V3 的 Schema 定义，仅新增 tasks 和 agendaSettings；没有清空、搬运或重写旧知识/复习表。实测从真实 V3 IndexedDB 结构打开 V4 后，journal、cards、reviewLogs 内容一致。初次升级默认没有待办、跨天方式为「保留在待处理」。
2. **每条事务独立写入**：日常修改不会重写完整成长数据。只有生成/撤销成长事件或开启专注时，才在同一数据库事务内更新相关成长快照。任务 revision 在写入前检查；过期编辑明确报错，不静默覆盖另一个窗口。
3. **时间独立**：scheduledDate 是计划日，dueAt 是带时区换算的截止时刻；首次计划/首次截止另外保留。跨天「继续显示在今日」仅扩大列表范围；手动改期追加 reschedules，截止不跟着滚动。DST 不存在的本地时刻会拒绝保存。
4. **删除可恢复**：回收站使用 deletedAt 墓碑；恢复保留原 ID。完成后重新打开可退出归档，子步骤取消完成会重新打开主任务。任务链接的领域/目标被删除时会在事务内解除引用。
5. **完整备份版本 4**：普通 JSON、加密 JSON、ZIP 均包含 tasks 和 agendaSettings。V1/V2/V3 仍可读取；旧备份合并保留现有待办，明确选择「完全替换」才替换全部集合。任务稳定 ID 相同时比较 updatedAt，再比较 revision，相同则保留本地。恢复前验证重复 ID、引用与生命周期，失败回滚。
6. **联动一致性**：恢复/合并后核对自动成长事件。较新未完成任务不会被较旧的已完成备份重新生成事件。任务耗时只取关联的已完成 focus/stopwatch 会话，并按 session ID 去重。

## 统计口径与使用边界

- 计划完成率：按所选周期内计划日形成事务集合，无计划日时按创建日；取消事项单列且移出分母。周期内完成总数另外按 completedAt 统计。
- 到期违约率：在上述集合中，只看截至统计期末且当前已经到期的任务；晚于截止完成或已到期仍未完成算违约。无到期任务显示「—」。
- 重新安排包括手动变更计划日；延期仅计算日期向后移动。跨天滚动展示不会虚构延期。报告依据当前记录回算，不宣称还原已被修改的全部历史状态。
- 预计/实际展示同一任务集合的累计分钟，不与其他模块的相同专注时长再次相加。只有 tasks 类型目标由关联任务数推进；原有习惯/专注等目标口径保留。
- 四象限自愿分类，不按截止日期擅自给任务判定重要性。按任务拆分步骤，未引入团队协作或甘特图。
- 提醒在应用打开且可见时检查，重新打开会补查；浏览器权限及全局提醒开关仍适用。完全关闭应用后无法保证定时通知。
- 沿用 Local-first：核心功能无需账户、服务器后端或 AI API。不同浏览器/设备的本地数据需用备份迁移。

## 实测结果

以下均来自当前交付源码和生产构建，测试数据为独立浏览器/数据库中的模拟记录。

| 检查 | 最终结果 |
| --- | --- |
| npm run lint | 通过 |
| npm run typecheck | 通过 |
| npm test | 5 个文件、72 项通过；新增 Agenda 22 项 |
| npm run build | 通过，Agenda 路由独立分包 |
| npm run test:e2e | Chromium 26 项通过，0 跳过、0 失败、0 不稳定重试；其中 Agenda 9 项 |
| 浏览器总耗时 | 49.2 秒（测试机器单次结果） |
| 旧功能回归 | 原有习惯/领域/目标/专注/备份/提醒/日历与 MEMORIA 17 项通过 |
| 大数据回归 | 10,000 卡片 + 100,000 日志：浏览器打开 1033ms，搜索 329ms，分析 1727ms；仅代表本机 Chromium |
| git diff --check | 通过 |

关键证据：

- 真正关闭独立生产预览服务器，再离线首次打开 Agenda、创建、完成、刷新并确认记录仍在；没有只使用网络模拟替代关服。
- 两个同源浏览器标签页并发操作：旧编辑器保存被拒绝，完成/撤销实时同步，单个到时任务只认领一次提醒。
- V3 数据库升级、普通/加密/ZIP 往返、旧备份合并、不合法备份回滚、延期/跨天/时区边界均有测试。
- 完整场景名称与状态见 [browser-results.json](docs/agenda/browser-results.json)，机器可读摘要见 [release-verification.json](release-verification.json)。

## 实际界面截图

截图使用模拟课程/项目事务，示例完成率由真实任务状态计算，不写入用户浏览器数据。

- [桌面待办清单](docs/agenda/agenda-desktop.png)
- [手机待办清单](docs/agenda/agenda-mobile.png)
- [四象限](docs/agenda/agenda-matrix.png)
- [计划日与截止时间详情](docs/agenda/agenda-editor.png)
- [子任务详情](docs/agenda/agenda-subtasks.png)
- [Dashboard 待办工作区](docs/agenda/agenda-dashboard.png)

## 本地使用与升级

已生成 dist，当前预览入口：http://127.0.0.1:5173/#/agenda 。也可执行：

~~~powershell
npm ci
npm run build
npm run preview -- --host 127.0.0.1 --port 5173 --strictPort
~~~

为继续读取旧数据，沿用原来的协议、主机、端口与浏览器配置文件。已安装的旧 PWA 可关闭该站点全部窗口后重新打开，以激活新版离线缓存；数据库由应用自动升级。升级前可在 Settings 导出完整备份。勿直接双击 dist/index.html。

## Git 与发布包

沿用原 main，不重建项目。提交与 v3.1.0 标签包含以下文件；完整源代码、生产 dist、本文和 RELEASE-COMMIT.txt 一起放入 NOCTURNE-V3.1-Agenda.zip。包内不包含 node_modules、环境变量、私人数据库或浏览器个人记录。最终提交 SHA 见 Git 标签及包内 RELEASE-COMMIT.txt。

## 实际变更文件

- .gitignore
- README.md
- RELEASE_AGENDA.md
- docs/agenda/agenda-dashboard.png
- docs/agenda/agenda-desktop.png
- docs/agenda/agenda-editor.png
- docs/agenda/agenda-matrix.png
- docs/agenda/agenda-mobile.png
- docs/agenda/agenda-subtasks.png
- docs/agenda/browser-results.json
- e2e/agenda.spec.ts
- package-lock.json
- package.json
- public/manifest.webmanifest
- release-verification.json
- src/app/agenda.ts
- src/app/app.tsx
- src/app/journal.tsx
- src/core/agenda/agenda.test.ts
- src/core/agenda/integrations.ts
- src/core/agenda/model.ts
- src/core/agenda/repository.ts
- src/core/agenda/task-engine.ts
- src/core/agenda/task-stats.ts
- src/core/database.ts
- src/core/focus.ts
- src/core/memoria/exchange.ts
- src/core/memoria/memoria.test.ts
- src/core/model.ts
- src/core/repository.ts
- src/core/stats.ts
- src/pages/agenda.tsx
- src/pages/analytics.tsx
- src/pages/calendar.tsx
- src/pages/dashboard.tsx
- src/pages/domains.tsx
- src/pages/focus.tsx
- src/pages/goals.tsx
- src/pages/memoria/exchange.tsx
- src/pages/memoria/index.tsx
- src/pages/reviews.tsx
- src/pages/settings.tsx
- src/ui/agenda/agenda.css
- src/ui/agenda/eisenhower.tsx
- src/ui/agenda/integrations.tsx
- src/ui/agenda/quick-capture.tsx
- src/ui/agenda/task-editor.tsx
- src/ui/agenda/task-filters.tsx
- src/ui/agenda/task-item.tsx
- src/ui/agenda/task-list.tsx
- src/ui/command.tsx
