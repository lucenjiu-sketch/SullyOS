# 共读室模块（ReadingRoom）

本文件记录共读室**当前有效的功能全貌、设计约束与外观偏好**。共读室早期第一至第四期的历史逐期详录保留在 [READING_ROOM.md](../READING_ROOM.md)（保持原样不动，**日常默认不读取**，仅追溯早期架构决策时查阅）。

---

## 一、核心架构与上下文边界

- **独立存储与备份**：数据存储在独立 IndexedDB（`SullyOS_ReadingRoom`），通过 `context/OSContext.tsx` 在全量/纯文字备份时调用 `ReadingRoomStore.exportAll()` / `buildReadingRoomBackup()` 与恢复侧 `parseReadingRoomBackup()` / `importAll()` 读写（旧备份缺该字段时不覆盖现有共读室数据）。
- **人设统一、对话隔离**（`features/readingRoom/requestContext.ts`）：
  - 复用 `ContextBuilder.buildCharacterRequest` 继承角色完整人设、世界书、用户资料与长期记忆，但**绝不改用 `buildLiveCollaborationChatContext`**（避免把日常私聊整段带进共读室）。
  - 门牌与向量召回通过 `injectMemoryPalace`（`trace.entryPoint === 'reading_room'`）写在角色的**浅拷贝**上，不污染原角色对象。
  - **正文永不进持久化库与记忆**：仅当前轮发送划线句及前后各 320 字符临时上下文（`buildHighlightContext`），用完即丢。
  - **协议约定**：允许表情包、禁止语音条与日常动作指令；角色名与用户名均用真实变量名，不写「你仍然是角色本人」。
- **心象统一入口（关键防炸点）**：
  - `buildReadingRoomThinkingPrompt` 必须走上游统一的 `getThinkingChainSettings(char, user)` + `buildThinkingChainPrompt(...)`，**严禁手写判断或查找已删除的 `thinkingChainPromptEnabled`**。
  - 上游修改公共函数签名时，共读室文件不在冲突清单内，务必全仓检查调用方（见 [RULES.md #9](../RULES.md#9-上游改公共函数签名时必须全仓-grep-非冲突调用方2026-11-24-教训)）。

---

## 二、多条记忆归档、增量游标与私聊纪念小卡片

### 1. 多条记忆卡片提取与增量游标（2026-12-12 迭代）
- **一轮直拆多条卡片**（`features/readingRoom/archive.ts`）：使用记忆宫殿副 LLM（`memoryPalaceConfig.lightLLM`，不碰对话 API），区分「未配置」与「网络/接口报错」（报错不改动窗口状态）。按 24,000 字分批转写（`buildReadingArchiveBatchTranscripts`），排除心象与划线前后文，由 `buildReadingMultiMemoryPrompt` 一次输出 1～N 条带 7 房间分类、日期、情绪与标签的记忆卡片，直接向量化入库与巩固。
- **预览页可编辑**（`ReadingArchiveReview.tsx`）：支持改字、切房间、改日期、删除、手动加一条，以及切换「只整理新讨论 / 整理整个窗口」。
- **增量游标**：写入成功后在窗口记录 `memoryArchivedLastMessageId` 与 `memoryArchivedLastMessageAt`（撤销归档不清除）；有新讨论时按钮亮橙色提示，游标消息被删时按时间戳兜底。旧窗口无游标时首次确认按整窗跑并记下位置。
- **暂不自动建事件盒**（久已确认先不加）。

### 2. 归档人称防反转（2026-11-24 修复 + 待核实状态）
- **问题根因**：旧转写用通用词「用户 / 角色」且引用三行高频出现「用户」，导致模型把第一人称「我」写成用户而非角色。
- **当前实现**：转写（含新版 `buildReadingArchiveBatchTranscripts`）与提示词（含 `buildReadingMultiMemoryPrompt`）均改用**双方真名**，并明确声明「署名 X 的是你自己说的话，『我』只能指 X，绝不能指 Y」。
- **验收状态区分（严禁混为一谈）**：
  - 2026-11-24 单条归档修复后在原记录中标为「线上还没验」；
  - 2026-12-12 多条记忆卡片链路已继承上述真名与人称规则并经久验收合入，但**并不等同于针对 11-24 人称反转问题做过专项回归验收**；若后续偶发仍反转，预案是把转写行首升级为更硬的 `[我]` / `[对方]` 标记（已存错的旧记忆不自动改）。
- **协同模块对照**：上游 `features/collaboration/engine.ts` 的 `collaborationMemoryTranscript` 也有类似通用词写法，但久未遇到问题且不想增加上游改动点，保持不动。

### 3. 写入记忆后发送私聊居中纪念小卡片（2026-12-13）
- **风格**：居中精装手账书本卡片（暖焦糖燕麦硬壳书封、左侧书脊竖排 `B O O K   N O T E`、奶油纸翻页厚度、右上燕尾书签与四角星、衬线日期、楷体书名、宋体浅虚线概括）。
- **零额外请求**：提取记忆卡片时顺带生成 20～55 字 `chatCardSummary`（兼容旧版裸数组返回与纯手写兜底），预览页底部可开关、可编辑；发送进私聊不自动触发角色回复，不随「撤销归档」删掉。
- **上游接线点**：`types.ts`（`MessageType` 加 `'reading_card'`）、`utils/chatMessageVisibility.ts`（隐藏系统日志时保留 `reading_card`，预览返回 `'[共读记录]'`）、`components/chat/MessageItem.tsx`（`isSystem` 居中渲染 `<ReadingRoomCard />` + `React.memo` 比对 `readingCard`）。

---

## 三、视觉外观与交互偏好（2026-12-22 配色与卷轴定版，已真机验收）

> 区分约束级别：外观重构不限制未来功能迭代；以下交互与视觉偏好为久明确拍板并真机验收通过的设定，修改前须征得同意。

- **已有划线交互**：**保持长按才弹出操作条**，不要改成短按（防阅读误触）。
- **核心配色体系（克制古典书籍风，去泛黄、去满屏金色、去拟物塑料感）**：
  - **外层（书架 / 共读设置 / 顶底栏 / 弹窗外框）**：**午夜墨蓝底**（`#0f131c`～`#131826`，配冷月光细线星轨与深墨黑灰书架层板）× **清透象牙素纸**（`#f5f2ea` 细腻棉纸肌理，去掉偏黄贴图与头像偏黄滤镜）× **克制淡香槟金**（仅用于选中态、徽记与极细框线，普通说明文字与未选中项用素白/雾灰）× **复古酒红**（新建窗口丝带书签、选中火漆印、主确认操作）。
  - **阅读页卷轴与抽屉（菜单 / 划线浮条 / 目录 / 划线列表 / 讨论面板）**：日间同步为清透象牙棉纸（`#f4f0e6`），夜间适配午夜墨蓝暗卷（`#161c2a`）；正文阅读区仍严守 `READING_THEMES.day` 原护眼色值（`#f6ecd9` / `#3a3027` / `#fbf6ec`，防破主题单测）。
- **关键视觉细节偏好**：
  - **共读设置魔法书羽毛笔**：纯 SVG **复古铜版画风格哑光香槟金羽毛笔**（`FineLineFeatherSvg`，带双色刻线与羽片排线明暗、无金属高光），**完整落在象牙白书页右上角空白处**（`FOLIO I / II` 眉题右侧，不横跨深浅底色、不叠字，纯装饰 `pointer-events-none`）；历史贴图 `assets/parchment-tile.jpg` 与 `assets/brass-feather.png` 已不再被页面引用。
  - **共读设置手札排印**：讨论窗口去掉外层嵌套卡片框，**直接排印在书页上**并以极细横线分隔；当前选中窗口以左侧酒红细竖边 + 右侧火漆印标识；「写进记忆」保持与「归档」分离，呈轻薄扁平纸面细框条。
  - **纸卷轴透视与材质（`ScrollRollerCap`）**：**严禁在卷轴两端加正对镜头的螺旋截面**；轴身用与下方纸面同色系的哑光棉纸柔和纵向渐变 + 细微纸纤纹理与内折卷缝阴影，两端用微方正剪裁纸端（`2.5px` 圆角，去塑料圆杆与白高光感）微探出纸边。
  - **阅读器底部阅卷签菜单（`ReadingView.tsx`）**：展开书页配淡香槟金细线内框与四角花纹 → 顶部《书名》+ 进度眉题 → 三列等分无框书签导航（`书架 ｜ 目录 ｜ 划线`）→ 紧凑星月金线分隔 → 左对齐三行等宽古籍设置（`字号` 纸面刻线标尺、`纸色` 与 `翻页` 等宽古典铭牌，选中态为**深午夜墨蓝填充 + 香槟金双细边框**）→ 居中衬线尾记。
  - **「我的划线」列表瘦身**：左侧水彩竖边 + 原文 + 单行底栏（点击当前色小墨滴才为该条展开 4 色盘 + `问角色` + 删除）。
  - **书架进阅读页**：420ms 纯视觉 3D 封面翻开覆幕（`pointer-events-none`，严禁干扰 `ReadingView` 分页测量）。
  - **表单对比度**：`ReadingArchiveReview` 内 `<select>` / `<input type="date">` 显式配 `[color-scheme:light]`。

---

## 四、关键文件、定位关键词与验证

- **关键词**：`ReadingRoom`、`reading_room`、`reading_card`、`ReadingRoomCard`、`buildReadingMultiMemoryPrompt`
- **主要新建目录/文件**：`apps/ReadingRoomApp.tsx`、`features/readingRoom/*`（含 `assets/`、`GrimoireIcons.tsx`、`ParchmentScrollPrimitives.tsx`、`grimoire.css`）、`utils/readingRoom*`、`components/chat/ReadingRoomCard.tsx` / `.css`
- **既有上游接线点**：`types.ts`、`constants.tsx`、`components/PhoneShell.tsx`、`components/os/acnhIcons.tsx`、`components/os/appPreload.ts`、`utils/safeAreaApps.ts` / `.test.ts`、`utils/blurPolicy.ts`、`utils/chatMessageVisibility.ts`、`utils/memoryPalace/pipeline.ts`、`utils/memoryPalace/trace.ts`、`context/OSContext.tsx`、`components/chat/MessageItem.tsx`
- **验证方法**：
  ```bash
  pnpm vitest run utils/readingRoomArchive.test.ts utils/readingRoomRequest.test.ts utils/readingRoomTheme.test.ts utils/readingRoomHighlight.test.ts utils/safeAreaApps.test.ts
  ```
