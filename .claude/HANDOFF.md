# SullyOS 二改项目 · 日常交接入口（HANDOFF）

久（陆沫久）个人维护的 SullyOS 二改版（React + TS + Vite，local-first / IndexedDB），部署于 Vercel。包管理器统一使用 **pnpm**（`pnpm-lock.yaml`）。

- **个人仓（origin）**：`lucenjiu-sketch/SullyOS`（默认分支 `master`）
- **上游仓（upstream）**：`qegj567-cloud/SullyOS`（原作者，只同步不提 PR）
- **线上地址**：`https://sully-os-psi-virid.vercel.app`
- **安卓独立外壳「糯米机」**：`lucenjiu-sketch/SullyOS-Pet-App`

---

## ⛔ 任何任务开始前必守红线

久不懂代码。以下原则优先于技术判断（完整教训与工程细则见 [RULES.md](./RULES.md)）：

1. **方案先点头**：说完「打算怎么做」就停住等她确认。「来弄吧 / 补一行吧」是指这件事该做，**不等于批准你的方案**。
2. **脆点与代价先讲**：会悄悄失效、或增加上游同步维护点的，动手前必须明说，绝不写进文档充当「安全取舍」。
3. **不对立刻停**：写到一半发现方案不对立刻停下告知，已消耗的 token 不是继续的理由。
4. **讲按钮、结论前置**：不说 ref / HEAD / 声明合并等术语，直接说「好了没」「点哪里」。
5. **不代拍板，单次授权不延续**：合并 `master`、推送生产、改 Vercel 设置、删分支、装新依赖都必须当次明确获准。历史上某次同意「直接合入」**仅当次有效**，不延续为默认授权。
6. **报「没反应」先排缓存**：本项目带静态资源缓存（Service Worker），她反馈未生效时先问**「页面彻底关掉重开过吗（关标签页，不是切后台）」**，未确认前不查不改代码。
7. **规则边界**：严禁修改原作者的 `CLAUDE.md`、`AGENTS.md` 等上游规则文件，自定义文档全部收在 `.claude/`。
8. **实事求是 & 先验再记**：严格区分「已实际运行验证」「用户真机验收」「历史记录」与「待核实」；未跑的测试不断言结果，未经检查的分支不断言现状。按久要求，**真机验收通过后再更新文档**。

---

## 🧭 按任务触发的文档读取规则

不要每次全量读取所有文档，按当前任务触发读取对应章节即可：

- **修改业务代码前** → 读取 [RULES.md](./RULES.md) 第二章（工程与验证规范：编辑审 diff、冲突处理、公共函数改签名全仓查调用方、推送前必跑构建）。
- **同步上游更新时** → 读取 [UPSTREAM.md](./UPSTREAM.md)（标准 merge 流程、22 组定制权威定位表、隐蔽接线点与回归清单）。
- **构建、测试、部署或环境排错时** → 读取 [ENVIRONMENT.md](./ENVIRONMENT.md) 对应环境章节（Windows PowerShell / Git Bash / 历史 Termux 区分、OOM、worktree 三方对照、Vercel 流程）。
- **修改具体自定义功能前** → 仅读取下表对应的模块文档或目标二级标题章节。
- **默认不读取**：全部模块文档、[READING_ROOM.md](./READING_ROOM.md)（共读室 1～4 期历史专项详录，保持原样不动）；原单文件历史记录已完整留存在 Git 历史中（拆分前快照 `10da6d43`），无需在仓库内重复保存。

---

## 📍 当前状态与关键目录

- **定制全貌**：共 **23 组现存自定义功能**（详单见 [UPSTREAM.md](./UPSTREAM.md#二自定义改动权威定位表2026-12-28-源码校准)）；最近一次上游同步至 `1b4c2504f`（2027-01-01，随 `24610181b` 合入 `master` 并已真机验收）。
- **[私聊自主查阅记忆宫殿与气泡下修正确认卡片](./modules/memory-palace-enhancements.md#三私聊自主查阅记忆宫殿与气泡下修正确认卡片)**：2027-01-01 随 `7e65cac5f` 真机验收合入 `master`；按角色在神经链接「记忆设置」提供双开关（默认关闭，需开启记忆宫殿），支持语义+关键词双轨降级查阅与上限拦截、气泡下原版/修改版对照与手动编辑、打勾确认后安全写回并重算向量。
- **[私聊输入框小字与预判](./modules/chat-enhancements.md#九私聊输入框小字与预判角色留小字--预判下一句--白框占位覆盖)**：2027-01-01 随 `fb2a495f9` 合入 `master` 并完成真机验收；按角色 4 档开关（关闭 / 角色留小字 / 预判下一句 / 两者都要），支持「预判一键填入」与渲染期白框占位文字自动让位。
- **[私人藏书室](./modules/memory-palace-enhancements.md#二私人藏书室)**：2026-12-30 随 `165595cf` 合入 `master` 并完成流畅度与界面精修（`978691f7`，已真机验收合入 `master`），原版记忆宫殿入口保留。
- **[决策模型按服务器筛选 MCP 工具](./modules/music-and-diagnostics.md#四决策模型按服务器筛选-mcp-工具按需发送)**：2026-12-30 随 `ca924d10` 真机验收合入 `master`；在决策模型设置新增「MCP 工具按需发送」开关（默认开），覆盖私聊、群聊与协同工作，按服务器预筛、失败/超时回退全量，云端即时对话暂不动。
- **关键目录**：`apps/`（各 App 入口）、`apps/memoryLibrary/`（私人藏书室书架、场景、手札与相框）、`components/chat/`（私聊气泡/输入/弹窗/官方搜索发送方筛选/翻找原文查看弹窗/彩色字/触感/生图/小红书/SVG 卡片）、`components/character/`（门牌分模块开关）、`features/readingRoom/`（共读室核心与视觉资源）、`features/characterCover/`（翻唱室核心、指引与唱腔配置）、`features/collaboration/`（协同工作与 SVG 预览/导出）、`utils/`（提示词开关/外部翻译/彩色字/SVG/翻找历史原文/生图/桌宠/记忆宫殿/共读室统一备份等逻辑）、`context/`（`OSContext`、`MusicContext`）、`api/` 与 `netlify/functions/`（服务端代理）、`worker/haimian-cover-worker.js`（翻唱室独立转发脚本）、`.claude/`（自定义交接文档；原上游 `.claude/launch.json` 已随上游取消跟踪）。
- **平台额度状态（核实于 2027-01-01）**：`api/` 下实查共有 **10 个 `.ts` 文件**（上游移除了旧 MiniMax 上传与克隆接口），较 Vercel Hobby 免费版 12 函数上限余留 **2 个空位**；新增接口前仍须先核实当前套餐与文件数，优先复用现有端点。

---

## ⚠️ 待核实与已知状态

- **历史分支**：原文档记录 20+ 个历史功能与同步分支均未删除，实际存留需以当前 `git branch -a` / 远端查询为准；未经久明确同意不得擅自清理。
- **SVG 渲染与 HTML 双套提示词（`10da6d43`，2026-12-21）**：已获久确认推上 `master`（17 个测试文件 268 条通过、完整 `vite build` 通过），待久真机抽验私聊 / 协同渲染、全屏放大、PNG/SVG 保存及 HTML 双套切换。
- **实时信息使用指引范围**：`rpWorldUsageEnabled` 当前在私聊与本地离开主动消息生效，云端 Worker 定时消息侧未同步改动（已告知久）。
- **`rpPromptToggles` 旧账与注释**：源码实查 `utils/rpPromptToggles.ts` 首行注释与 `utils/rpPromptToggles.test.ts` 标题仍写「六开关」，且第 20 行保留 `[[RECALL:` 断言（历史多次失败并约定不修）；当前实际测试结果须以实际运行为准。
- **共读室归档人称反转**：2026-11-24 单条归档修复在原记录中标为「线上还没验」；2026-12-12 多条记忆卡片链路已继承真名与人称约束并通过当次验收，但尚未做人称反转专项确认（若仍偶发反转可升级为 `[我]`/`[对方]` 硬前缀）。
- **安卓外壳「糯米机」**：正式签名密钥由 GitHub Secrets 管理，本地原件需确认已在工作区外妥善冷备；WebView 不支持 Web Push，第三方锁屏推送（WxPusher/MeoW/Bark）暂未启用。
- **上游已知不动项**：MCP 空 `content` 兜底（`useChatAI.ts`）、协同记忆总结通用词人称、ElevenLabs 语音同步字幕条——均按久决定保持不动，勿重复排查。
- **历史安全提醒**：2026-10-08 曾提醒久吊销截图暴露过的 GitHub Token，如已完成可忽略。

---

## 📚 文档索引

| 文档 / 章节 | 用途与读取时机 |
|---|---|
| [RULES.md](./RULES.md) | 永久铁律、代码修改与验证工程规范、条件性排错提醒、历史环境限制 |
| [UPSTREAM.md](./UPSTREAM.md) | 上游同步流程、22 组定制源码定位关键词表、隐蔽接线点、兼容性与回归清单 |
| [ENVIRONMENT.md](./ENVIRONMENT.md) | Windows PowerShell / Git Bash / 历史 Termux 差异、构建与 OOM、三方对照、Vercel 流程 |
| [modules/rp-prompts-and-date.md](./modules/rp-prompts-and-date.md) | 角色扮演规范 7 开关与 6 项一键开关；见面模式「无」文风与陪伴空间开关 |
| [modules/chat-enhancements.md](./modules/chat-enhancements.md) | 按 `##` 分节读取：`#一` 外部 API 三样式翻译、`#二` 行内彩色字、`#三` 顶栏聊天搜索快捷入口与发送方筛选、`#四` 颜文字专区、`#五` 触感空间、`#六` 小红书卡片读图、`#七` 聊天与协同 SVG 矢量图渲染 + HTML 双套提示词、`#八` 角色主动翻找历史原文（私聊+见面+共读、次数上限、气泡查看）、`#九` 私聊输入框小字与预判（角色留小字、预判下一句、白框占位覆盖） |
| [modules/memory-palace-enhancements.md](./modules/memory-palace-enhancements.md) | 按节读取：一、底色认知（房间门牌）4 块分模块发送开关及全入口/SAR/3D 小屋约束；二、[私人藏书室](./modules/memory-palace-enhancements.md#二私人藏书室)（切换与返回、书页编辑、照片保存、流畅度优化与外观定版）；三、[私聊自主查阅记忆宫殿与气泡下修正确认卡片](./modules/memory-palace-enhancements.md#三私聊自主查阅记忆宫殿与气泡下修正确认卡片)（双轨降级查阅、原版/修改版对照编辑、打勾写回与并发保护） |
| [modules/image-generation.md](./modules/image-generation.md) | AI 生图（OpenAI 兼容 + NovelAI 原生、代理防 SSRF、预设词边界、5 天清理） |
| [modules/reading-room.md](./modules/reading-room.md) | 共读室当前全貌（独立库/备份、上下文与心象、多条记忆与增量游标、私聊纪念卡、午夜墨蓝×象牙素纸古典书卷外观偏好） |
| [modules/floating-pet-android.md](./modules/floating-pet-android.md) | 悬浮桌宠快捷聊天（网页接线、趴底/自主溜达/抓点摇摆）、安卓独立外壳「糯米机」与安卓现实桥第一档（电量网络感知 + 手电筒/音量/闹钟倒计时） |
| [modules/music-and-diagnostics.md](./modules/music-and-diagnostics.md) | 按 `##` 分节读取：`#一` 音乐发现与评论转发、`#二` 响应原文抓包与 MCP 定论、`#三` Workers 构建水印、`#四` 决策模型按服务器筛选 MCP 工具 |
| [modules/character-cover.md](./modules/character-cover.md) | 翻唱室（独立桌面 App、独立海绵转发 Worker + 内置指引、角色唱腔一键克隆、翻唱/原创演唱、独立曲库与倍速播放条） |
| [READING_ROOM.md](./READING_ROOM.md) | 共读室 1～4 期历史专项详录（原样保留，默认不读） |

---

## 🔄 永久维护规则

**日常任务**：
- 先读本文件，按任务触发规则与索引按需读取详细文档或具体章节。
- 不默认读取全部模块文档、历史备份及全量源码；修改特定功能时优先定位相关文件。

**完成开发（经久验收后）**：
- 在原有章节中**覆盖更新**当前实现与状态，不再按日期新增完整开发日志章节。
- 新实现替换旧实现，但保留仍然有效的设计原因、用户偏好与避坑约束；新增经验按类别并入对应文档。
- 详细说明只保留一个权威来源，其他文档使用相对路径引用，避免大段重复；仅在新增独立模块或新关键约束时扩充结构。
- 未影响文档内容的改动无需强行写入；Git 可追溯的普通提交流水账无需重复记载。
- 严禁在任何文档中写入凭据、密钥或绑定特定电脑的绝对路径。
- 上游 `.gitignore` 忽略 `.claude/`；若在 `.claude/` 下**新建**需共享的模块文档，提交时使用 `git add -f` 纳入版本控制（切勿把含本机绝对路径或隐私的 `.claude/archive/` 推入仓库；已有已追踪文档修改直接 `git add` 即可）。
