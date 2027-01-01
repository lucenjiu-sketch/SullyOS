# 记忆宫殿与底色认知增强模块（Memory Palace Enhancements）

本模块记录记忆宫殿与角色「底色认知（房间门牌）」相关的自定义增强功能。

---

## 一、底色认知（房间门牌）分模块发送开关

### 当前有效行为与用户已确认的要求
- **入口唯一（久拍板选 B）**：开关只放在 **神经链接 → 角色 →「门牌」页**，不在私聊聊天设置重复放。
- **4 块门牌各自独立开关**：对应「关于{用户名}（`user_room`）」「我是谁（`bedroom`）」「我们之间（`living_room`）」「我的领域（`studio`）」，按角色分别记住，默认全开以兼容旧数据与旧备份。
- **语义边界**：关闭某块仅在组装模型输入时隐藏不发，**不删除任何已有条目，也不影响封盒与后台消化整理**；门牌全空时顶部也展示 4 项开关以便预先配置。
- **全入口同步受控（久拍板选 A）**：
  - 覆盖所有经 `injectMemoryPalace` 的对话与功能（私聊、见面、通话、群聊、3D 家园、共读室、协同工作、主动消息 2.0 等）及「角色统计」；
  - 特殊入口同步受控：**彼方 SAR 异界推演**（读 `bedroom`）与 **3D 小屋非语言陪伴倾向**（读 `user_room` + `bedroom`）。

### 数据结构与备份 / 分享兼容
- **字段位置**：存于 `CharacterProfile.roomPlateInjectionVisibility`（无新增 `localStorage` 键）。
- **备份与分享**：整机 / 文字备份自动保留；角色卡分享时在 `utils/characterCard.ts` 的 `CARD_STRIPPED_FIELDS` 中自动剥离。
- **缓存与云端联动**：修改开关经 `updateCharacter` 自动标脏主动消息 2.0 云端快照；已纳入 `palaceRecallInputKey`，避免复用开关改动前的旧召回结果。

### 关键文件与定位关键词
- **关键词**：`roomPlateInjectionVisibility`、`resolveRoomPlateVisibility`、`roomPlateVisibility`
- **新建文件（上游零冲突）**：`utils/memoryPalace/roomPlateVisibility.ts`、`utils/memoryPalace/roomPlateVisibility.test.ts`
- **既有上游接线点**：
  - `types.ts`、`utils/characterCard.ts`、`utils/sullyHelpSettings.ts`
  - `utils/memoryPalace/roomPlates.ts`、`utils/memoryPalace/pipeline.ts`、`utils/memoryPalace/smartContext.ts`、`utils/memoryPalace/index.ts`
  - `utils/vrWorld/sarSimulation.ts`、`utils/homeCompanionPolicy.ts`、`utils/homeCompanionPolicy.test.ts`
  - `components/character/RoomPlatePanel.tsx`、`components/character/CharacterStatsPanel.tsx`、`apps/Character.tsx`

### 验证方法
```bash
pnpm vitest run utils/memoryPalace/roomPlateVisibility.test.ts utils/homeCompanionPolicy.test.ts utils/promptToggleBackupCompat.test.ts
```

---

## 二、私人藏书室

### 当前版本与验收范围

- **已上线**。2026-12-30 随 `165595cf` 合入个人仓库 `master` 并推送上线；同日完成开书/切房间/事件盒展信流畅度优化与视觉精修（`978691f7`），均经久真机预览验收后合入 `master`。
- **验证覆盖**：类型检查（藏书室模块零报错）、正式 `vite build`（含静态缓存清单生成），以及覆盖装订逻辑、导航、日期编辑与快捷入口的 4 组 18 项定向单测通过；上线初期另验证了 3,000/6,000 条模拟记忆开书、备份恢复与独立用户迁入。

### 入口、返回与共用数据

- 首次打开仍是原版。在选角页或已启用角色的宫殿右上角点书本，经过转场进入书架。没有角色分组时隐藏「全部」。点「已就绪」左边的书签就地打开「书册管理」，书架右上角是全局设置，开书后右上角是角色设置。
- 书页逐层返回书架。**书架左上角和系统返回都回 SullyOS 桌面**。书架成功初始化后，本机当前用户下次普通启动直达书架。要恢复原版，从书架右上角进入全局设置，点「切回原版记忆宫殿」。指定角色或页面的快捷方式、新手引导优先。图形不支持、场景或数据加载失败时退回原版并取消自动进入。
- 两套界面共用原有记忆、事件盒和期盼。信封打开全部记忆，放大镜搜索，首饰盒查看事件盒，房子挂件进入像素家园。书顶可查阅或取消便利贴置顶，窗台可修改或删除期盼。信件标题的「已封盒」红印取自 `box.sealed`，普通装饰火漆不表示封盒。
- 手札内直接编辑内容、房间、情绪、日期、重要性和标签。日期按年、月、日分别留空保留，失败保留草稿。保存沿用原版 `saveMemory`，正文变化仍需 Embedding 配置。批量选择、管理关联、完整详情和删除保留原版流程。

### 流畅度优化与外观定版偏好（久已真机定版）

- **流畅度优化（保持原画质）**：
  - `scene/cameos.js`：预制复用 `goldPlate` 与 `256×256` 平铺皮纹噪点图（使用 `soft-light` 柔光叠加避免深色封面泛白），消除点书瞬间的 960×768 `getImageData` 逐像素循环。
  - `scene/flight.js` & `Library.tsx`：飞书坐标在 `enter()`/`leave()` 测量缓存一次，消除飞书途中每帧强制重排；`<Portraits>` 延后至 `arrived` 开书落地后再挂载，避免与开书动画争抢主线程与纹理上传。
  - `scene/stage.js` & `scene/deskLight.js`：书架空闲时分批上传全场景纹理并调用 `renderBook.warm()` 并行预编译封面/纸页/房间着色器；3D 动画与手势期间跳过每帧重写 13 个点击热区 DOM 坐标（仅在房间切换时更新 `#mark`，动画停稳后一次性对齐）；室内与桌面外阴影贴图均改为按需更新（跳过静止房间与轻微视角倾斜时的每帧阴影重算）。
  - `Pages.tsx` & `library.css`（事件盒展信）：`Letter` 动画先读 `getBoundingClientRect().top` 再写入有变化的样式变量与高度，避免每帧强制重排；动画期间挂 `.animating` 启用 `will-change: transform` 与 `.letterBody` 的 `contain: layout style`；信封盖与火漆印使用静态 `drop-shadow`，避免每帧重算模糊半径。
- **外观定版偏好**：
  - **书册封面与签条色**：保留原版浓郁书封配色与深酒红/深灰蓝/深灰签条色，但去掉旧版假丝绸条纹、歪斜和亮白反光高光。
  - **顶栏与状态标**：顶栏「私人藏书室」两侧用极细淡香槟金细线 + 小菱点；书底「已就绪 / 未启用 / 同步中」采用极简哑光小圆点 + 无厚白外发光的干净细字；封面书名用中等字重（`500`）。
  - **书页纸面与指示签**：去掉目录与记忆底纸四个角的粉红玫瑰花与金藤，外框精简为 2 条细淡金线；目录左侧 `#mark` 为柔和哑光酒红细签。

### 维护位置与回归重点

- [记忆宫殿入口](../../apps/MemoryPalaceApp.tsx) 管切换、书册管理和原版共用操作。[首页偏好](../../utils/memoryPalace/libraryStart.ts) 的 `sully_memory_library_start_v1` 按用户空间隔离，不进备份或独立迁入。同步时保留 `utils/appShortcutLaunch.ts` 的指定目标判断，以及 `utils/userSpaceBackup.ts`、`utils/independentUserRemap.ts` 的排除规则。
- [藏书室源码](../../apps/memoryLibrary/) 中，`Library.tsx` 管书架和返回，`Pages.tsx` 管列表和信件，`Leaves.tsx` 与 `EditMemory.tsx` 管手札，日期和情绪控件复用 `components/MemoryEditFields.tsx`。正式实现和素材在此目录，原型仅供参考。
- **大量记忆开书**要保留 `scene/flight.js` 的 `arrived` 时机。动画结束后再由 `book.ts` 读取和排序、由 `Portraits.tsx` 读取肖像，等待时显示省略号。`scene/finishes.js` 与 `scene/stage.js` 复用纸纹，只重印目录。真机回归要测首次开书、合书后换角色、左右切房间与事件盒展信。
- **相框与镜面**见 `Portraits.tsx`、`crop.ts` 和 `DB.saveLibraryPortrait`。自我房间钢琴左框跟随角色头像，右框和用户房间镜面跟随该角色对应的用户头像。长按约半秒可换图、拖动和缩放。保存后按用户、角色和位置保留，恢复默认后重新跟随头像。回归时检查重开、切角色、备份还原和独立迁入，详见[照片存储边界](../../docs/user-spaces.md#私人藏书室的相框与镜面)。

定向回归可从以下命令开始。涉及照片或备份时再跑第二行。

```bash
pnpm vitest run utils/memoryPalace/libraryBook.test.ts utils/memoryPalace/memoryPalaceNavigation.test.ts utils/memoryPalace/memoryDateEdit.test.ts utils/appShortcutLaunch.test.ts
pnpm vitest run utils/backupMediaComplete.test.ts utils/independentUserImport.test.ts
```

---

## 三、私聊自主查阅记忆宫殿与气泡下修正确认卡片

### 当前有效行为与用户已确认的要求（2027-01-01 真机验收通过）
- **按角色双开关（默认关闭）**：位于 **神经链接 → 角色详情 → 记忆 → 记忆设置**（紧邻「允许角色主动搜原文」），仅在角色已开启记忆宫殿且为本机主私聊时生效：
  - **允许自主查阅记忆宫殿（`memoryPalaceAgentSearchEnabled`）**：开启后可设置每轮最多查阅次数（`1 次` / `2 次` 默认 / `3 次`，字段 `memoryPalaceAgentSearchMaxCalls`），到上限由前端硬拦截；
  - **允许对话中提议修正记忆（`memoryPalaceAgentReviseEnabled`）**：开启后模型仅输出待确认建议，绝不静默改写或静默删除记忆。
- **自主查阅（双轨检索 + 故障降级 + 可点击胶囊）**：
  - 模型可输出 `[[SEARCH_MEMORY: 关键词]]` 或 `[[SEARCH_MEMORY: 房间 | 关键词]]` 触发本机回连；
  - 检索采用「语义向量（复用 `hybridSearch`）+ 本地模糊关键词（复用 `filterEditableMemoryNodes`）」双轨融合，所有候选均回本地主库核对角色归属与房间筛选（含活跃记忆、事件盒摘要、盒内片段与已归档旧记忆）；未配置 Embedding 或接口异常时自动降级为纯本地关键词搜索；
  - 查阅轨迹挂在本轮最后一条助手气泡的 `metadata.memorySearchTrace` 上，气泡下方展示可点击胶囊，点击打开挂在 `.sully-chat-root` 外的 `MemoryPalaceSearchModal` 查看每次查询与带回的记忆原文。
- **气泡下修正确认卡片（原版对照 + 可编辑修改版 + 打勾才落库）**：
  - 模型只能引用本轮真实召回的短编号（`R1..`，由 `chatRequestPayload.ts` 在开启修正开关时从本轮回执构建）或当轮 `SEARCH_MEMORY` 查到的短编号（`M1..`），经 `[[REVISE_MEMORY: 编号 | 完整新正文 | 简短理由]]` 提出建议，编造编号或无实质变化会被前端拦截；
  - 卡片挂在本轮最后一条助手气泡的 `metadata.memoryRevisionProposals` 上，在气泡下方展示 **「原版记忆」** 与 **「模型修改版」**（带房间、日期、节点类型与修改理由），支持直接点击「编辑」修改模型稿或恢复模型版，二选一选择「保留原版」或「采用修改版」并点击 **✓ 确认** 后才正式执行；
  - 点「确认修改」前会复核目标记忆是否仍存在及期间是否被手动改动（若冲突则先亮出记忆库最新版本让用户决定是否覆盖），写入统一走 `updateStoredMemoryNode`（同步重算向量、远端 Supabase 与神经链接关联；Embedding 未配或失败时不覆盖原记忆并保留草稿）；
  - 未打勾前删除该轮回复或重新生成时，卡片随消息一起消失且记忆宫殿零改动；确认后的状态持久化在消息 `metadata` 中，已处理卡片自动折叠为可展开回看的对照条；
  - 查阅轨迹与修正卡片本身均不拼入后续聊天历史上下文（省 token 且不污染对话），确认落库后的新版记忆在后续正常召回或再次查阅时自动生效。

### 数据结构与备份 / 分享兼容
- **字段位置**：角色配置存 `CharacterProfile.memoryPalaceAgentSearchEnabled` / `memoryPalaceAgentSearchMaxCalls` / `memoryPalaceAgentReviseEnabled`；气泡轨迹与卡片存 `Message.metadata.memorySearchTrace` / `memoryRevisionProposals`（纯文本 JSON，无新增数据库表与 `localStorage` 键）。
- **备份与分享**：随个人整机与纯文字备份自动保留；角色卡分享时在 `utils/characterCard.ts`（`CARD_STRIPPED_FIELDS`）与 `tools/card-inspector.html`（`LANGUAGE`）同步剥离。
- **范围边界**：仅本机主私聊生效（云端主动消息 2.0 / 云端即时对话 / 群聊 / 见面不注入）；流式预览已在 `utils/streamPreview.ts` 的 `BLOCK_RULES` 屏蔽跨行 `[[REVISE_MEMORY` 防止半截标签闪屏。

### 关键文件与定位关键词
- **关键词**：`memoryPalaceAgentSearchEnabled`、`memoryPalaceAgentSearchMaxCalls`、`memoryPalaceAgentReviseEnabled`、`memorySearchTrace`、`memoryRevisionProposals`、`MemoryPalaceSearchModal`、`MemoryRevisionCard`、`runMemoryPalaceAgentSearch`、`SEARCH_MEMORY`、`REVISE_MEMORY`
- **新建文件（上游零冲突）**：`utils/memoryPalace/memoryAgentTools.ts`、`utils/memoryPalace/memoryAgentTools.test.ts`、`components/chat/MemoryPalaceSearchModal.tsx`、`components/chat/MemoryRevisionCard.tsx`
- **既有上游接线点**：`types.ts`、`apps/Character.tsx`、`apps/Chat.tsx`、`hooks/useChatAI.ts`、`components/chat/MessageItem.tsx`（含 `React.memo` 比对）、`components/chat/ChatMessageRows.tsx`、`utils/chatPrompts.ts`、`utils/chatRequestPayload.ts`、`utils/applyAssistantPostProcessing.ts`、`utils/sanitize.ts`、`utils/streamPreview.ts`、`utils/characterCard.ts`、`tools/card-inspector.html`、`utils/sullyHelpSettings.ts`

### 验证方法
```bash
pnpm vitest run utils/memoryPalace/memoryAgentTools.test.ts utils/applyAssistantPostProcessing.toolRounds.test.ts utils/applyAssistantPostProcessing.test.ts utils/chatRequestPayload.test.ts utils/sanitize.test.ts utils/streamPreview.test.ts utils/characterCard.test.ts
```
