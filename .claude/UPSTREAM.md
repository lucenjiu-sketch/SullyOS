# 上游同步手册（UPSTREAM）

- **上游仓库（upstream）**：`qegj567-cloud/SullyOS`（原作者，本项目不向上游提 PR）
- **个人仓库（origin）**：`lucenjiu-sketch/SullyOS`（默认分支 `master`）
- **同步节奏**：攒一段时间再合并，减少小更新频次；**每次同步的合并与推送仍需久明确确认，单次授权不延续**（见 [RULES.md](./RULES.md#5-别替她拍板单次授权不延续原-5)）。

---

## 一、标准同步流程

> 命令写法按所用 Shell（Windows PowerShell 5.1 / Git Bash / Linux）调整，详见 [ENVIRONMENT.md](./ENVIRONMENT.md)。

1. **拉取最新远端**（切勿以陈旧的本地 `master` 开分支）：
   - `git fetch upstream master`
   - `git fetch origin master`
   - 用 `git ls-remote origin master` 与 `git rev-parse origin/master` 确认远端快照未滞后（[RULES.md #17](./RULES.md#17-看到本地凭空领先一堆提交时核对远端配置并用-ls-remote-实查原-17)）。
2. **基于最新 `origin/master` 开同步分支**：`git checkout -b sync/upstream-YYYYMMDD origin/master`。
3. **预检冲突（不落地）**：`git merge-tree --write-tree origin/master upstream/master`（或先看交集文件）。
4. **正规合并（严禁手工抄文件或重放）**：
   - 执行 `git merge upstream/master`（2026-10-22 手工抄文件曾导致 merge-base 断层，2026-11-11 起已通过正规 merge 修复，务必保持）。
   - 查看冲突文件清单用 `git ls-files -u`，不要直接对大文件跑全量 `git diff`。
5. **处理冲突（严格按 [RULES.md #7/#8](./RULES.md#8-解决上游冲突不手工拼接两边代码原-7)）**：
   - 不在下方「自定义改动定位表」中的冲突文件 → 默认取上游原版 `git checkout upstream/master -- <文件>`（若上游已删除该文件则 `git rm <文件>`）。
   - 拿不准某段代码是不是自定义改动时，**不要只看 `git diff origin/master upstream/master`**（上游挪动代码也会显成差异），以「定位表 + 查变量在 `upstream/master` 是否仍存在」为准。
   - 落在自定义接线点的冲突 → 先读懂上游改动，取上游原版后再把自定义那几行干净贴回，**不手工拼两边**。
6. **非冲突文件的公共签名巡检（关键防漏）**：
   - 核对本次上游是否修改了公共函数签名（例如 2026-11-24 `buildThinkingChainPrompt` 从 2 参变 3 参导致 `features/readingRoom/requestContext.ts` 非冲突但运行时 `TypeError`）。
   - 凡上游改过签名的公共函数，全仓搜索其所有调用方，重点覆盖 `features/readingRoom/` 与自定义 `utils/`。
7. **装依赖、核对平台约束与验证**：
   - 若 `pnpm-lock.yaml` 有变化，执行 `pnpm install --frozen-lockfile`（Windows 若 `pnpm` 未直接入 PATH 可用 `corepack pnpm`）。
   - 核对 `api/` 文件数量（见下方平台状态）。
   - 跑自定义核心单测 + `pnpm run typecheck`（能提前抓出非冲突自定义文件的类型/签名漂移）+ 完整 `vite build`（确认出现 `Static cache: ...`）。
   - 出现意外测试失败需判定归因时，按 [RULES.md #16](./RULES.md#16-需判断测试失败是否为回归时用-worktree-做三方对照原-15) 做三方对照。
8. **推送分支与真机验收**：
   - 写全远端推送 `git push -u origin sync/upstream-YYYYMMDD`。
   - 请久用分支预览链接或部署真机测试（**先提醒彻底关闭标签页重开清 SW 缓存**）；她明确同意后再合入 `master`。

---

## 二、自定义改动权威定位表（2026-12-28 源码校准）

> 说明：以下清单于 2026-12-28 校准，后续补入私人藏书室、决策模型按服务器筛选 MCP 工具、私聊输入框小字与预判，以及私聊自主查阅记忆宫殿与修正确认卡片，共 **23 组现存自定义功能**（最近一次上游同步至 `1b4c2504f`，2027-01-01，随 `24610181b` 真机验收合入 `master`）。

### 组合定位关键词（Bash / Git Bash 示例）

```bash
git grep -l -E 'resolveRpPromptToggles|rpWorldUsageEnabled|buildRpBatchTogglePatch|isSelfTranslationStyle|isExternalTranslationStyle|isSubtitleTranslationStyle|chatTurnTranslation|DATE_STYLE_NONE_ID|NONE_STYLE_OPTION|companionshipAnchor|touchSpaceTranslate|TouchSpaceOverlay|pendingTouchStrokes|imageGenEnabled|GeneratedImageBubble|kaomojiStore|KaomojiPanel|xhsCardImages|XhsCardMedia|musicDiscoverHelpers|comment_share|NeteaseDiscoverPage|FloatingPetChatView|AndroidPetShellSection|buildFloatingPetOverlayUrl|exportBlobViaPetShell|floatingPetReplySync|stripColoredTextTags|parseColoredTextSegments|HistoryRoleFilter|ReadingRoom|reading_room|reading_card|buildApiResponseCapture|CaptureResponseView|WORKERS_CI_BRANCH|roomPlateInjectionVisibility|resolveRoomPlateVisibility|SvgCard|extractSvgBlocks|htmlModePromptStyle|svgModeEnabled|CharacterCover|character_cover|cover_share|coverWorkId|HAIMIAN_COVER_WORKER_SOURCE|androidRealityBridge|PhoneStateAwarenessPanel|DeviceActionsPanel|DEVICE_ACTION|sourceTextSearchEnabled|sourceSearchTrace|SourceTextSearchModal|runSourceTextSearch|MemoryLibrary|startsInLibrary|saveLibraryPortrait|libraryPortraits|filterMcpServersByDecision|MCP_SERVER_INCLUDE_THRESHOLD|activeMcpServers|chatInputHintMode|resolveChatInputHintMode|resolveChatInputHintCss|stripChatInputHintTags|memoryPalaceAgentSearchEnabled|memoryPalaceAgentReviseEnabled|MemoryPalaceSearchModal|MemoryRevisionCard|runMemoryPalaceAgentSearch' -- '*.ts' '*.tsx'
```

*(PowerShell 可用 `Select-String -Pattern` 对同一正则检索，详见 [ENVIRONMENT.md](./ENVIRONMENT.md)。)*

### 按功能分项清单

| # | 功能 | 新建文件（上游零冲突） | 既有上游文件接线点（合并必核对） | 模块文档 |
|---|---|---|---|---|
| 1 | **角色扮演规范 7 开关 + 6 项一键总开关** | `utils/rpPromptToggles.ts`, `utils/rpPromptToggles.test.ts`, `utils/promptToggleBackupCompat.test.ts` | `types.ts`, `utils/characterCard.ts`, `utils/characterResponsePrinciples.ts`, `utils/chatPrompts.ts`, `utils/context.ts`, `utils/realtimeWorldCore.ts`, `utils/realtimeContext.ts`, `utils/awayMessage.ts`, `apps/Chat.tsx`, `components/chat/ChatModals.tsx` | [rp-prompts-and-date.md](./modules/rp-prompts-and-date.md#一角色扮演规范-7-开关与-6-项一键总开关) |
| 2 | **见面模式「无」文风与陪伴空间开关** | —（复用上游测试 `utils/datePrompts.test.ts`） | `types.ts`, `utils/datePrompts.ts`, `components/date/DateStylePicker.tsx`, `components/date/DateSettings.tsx` | [rp-prompts-and-date.md](./modules/rp-prompts-and-date.md#二见面模式无默认文风与陪伴空间开关) |
| 3 | **外部 API 整轮翻译（3 种显示样式）** | `utils/chatTurnTranslation.ts`, `utils/chatTurnTranslation.test.ts` | `utils/chatTranslationStyle.ts`, `utils/chatOutputStylePrompt.ts`, `components/chat/TranslationStylePicker.tsx`, `components/chat/ChatModals.tsx`, `components/chat/MessageItem.tsx`, `apps/Chat.tsx` | [chat-enhancements.md](./modules/chat-enhancements.md#一外部-api-整轮翻译三种显示样式) |
| 4 | **私聊行内彩色字渲染** | `utils/coloredText.ts`, `utils/coloredText.test.ts` | `components/chat/renderChatText.tsx`, `utils/sanitize.ts`, `utils/chatParser.ts`, `utils/chatTurnTranslation.ts`, `utils/ttsRouter.ts`, `components/chat/MessageItem.tsx`, `apps/Chat.tsx`, `utils/chatMessageSearch.ts` | [chat-enhancements.md](./modules/chat-enhancements.md#二私聊行内彩色字渲染) |
| 5 | **顶栏聊天搜索快捷入口 + 官方搜索发送方筛选** | —（复用上游 `utils/chatMessageSearch.test.ts`） | `apps/Chat.tsx`（复用 `ChatHeaderShell` 的 `extraAction` 直达官方 `ChatHistorySearch`）、`components/chat/ChatHistorySearch.tsx`（`HistoryRoleFilter` 全部/只看我/只看角色或成员）、`utils/chatMessageSearch.ts`（剥除彩色字与 SVG 源码） | [chat-enhancements.md](./modules/chat-enhancements.md#三顶栏聊天搜索快捷入口与发送方筛选) |
| 6 | **聊天表情包栏「颜文字」专区** | `utils/kaomojiStore.ts`, `utils/kaomojiStore.test.ts`, `components/chat/KaomojiPanel.tsx` | `components/chat/ChatInputArea.tsx` | [chat-enhancements.md](./modules/chat-enhancements.md#四聊天表情包栏颜文字专区) |
| 7 | **私聊「触感空间」** | `utils/touchSpaceTranslate.ts`, `utils/touchSpaceTranslate.test.ts`, `components/chat/TouchSpaceOverlay.tsx` | `components/chat/ChatInputArea.tsx`, `apps/Chat.tsx`, `components/chat/MessageItem.tsx` | [chat-enhancements.md](./modules/chat-enhancements.md#五私聊触感空间) |
| 8 | **私聊小红书卡片读图与清理** | `utils/xhsCardImages.ts`, `utils/xhsCardImages.test.ts`, `components/chat/XhsCardMedia.tsx`（复用 `api/imagegen/proxy.ts`、`netlify/functions/imagegen-proxy.ts`） | `utils/xhsMcpClient.ts`, `utils/sendSharedXhsNote.ts`, `components/chat/MessageItem.tsx`, `utils/chatPrompts.ts`, `utils/messageFormat.ts`, `utils/visionApi.ts`, `context/OSContext.tsx` | [chat-enhancements.md](./modules/chat-enhancements.md#六私聊小红书卡片读图与自动清理) |
| 9 | **AI 生图（OpenAI 兼容 + NovelAI）** | `api/novelai/generate.ts`, `api/imagegen/proxy.ts`, `netlify/functions/novelai-generate.ts`, `netlify/functions/imagegen-proxy.ts`, `utils/imageGenTypes.ts`, `utils/imageGen.ts`, `utils/imageGen.test.ts`, `components/settings/ImageGenSettingsSection.tsx`, `components/chat/GeneratedImageBubble.tsx`, `components/chat/GeneratedImageModal.tsx` | `types.ts`, `utils/characterCard.ts`, `context/OSContext.tsx`, `utils/chatPrompts.ts`, `utils/applyAssistantPostProcessing.ts`, `components/chat/MessageItem.tsx`, `components/chat/ChatMessageRows.tsx`, `components/chat/ChatModals.tsx`, `apps/Chat.tsx`, `apps/Settings.tsx` | [image-generation.md](./modules/image-generation.md) |
| 10 | **音乐「发现」页 + 评论区 + 乐评转发** | `apps/music/musicDiscoverHelpers.ts`, `apps/music/NeteaseDiscoverPage.tsx`, `apps/music/SongCommentsModal.tsx`, `utils/musicDiscoverHelpers.test.ts` | `context/MusicContext.tsx`, `apps/music/MusicUI.tsx`, `apps/music/NeteaseProfilePage.tsx`, `apps/MusicApp.tsx`, `components/chat/MessageItem.tsx`, `utils/messageFormat.ts` | [music-and-diagnostics.md](./modules/music-and-diagnostics.md#一音乐发现页歌曲评论区与乐评转发) |
| 11 | **共读室（含多条记忆 / 纪念卡 / 视觉重构）** | `apps/ReadingRoomApp.tsx`, `features/readingRoom/*`, `utils/readingRoom*`, `components/chat/ReadingRoomCard.tsx`, `components/chat/ReadingRoomCard.css` | `types.ts`, `constants.tsx`, `components/PhoneShell.tsx`, `components/os/acnhIcons.tsx`, `utils/safeAreaApps.ts`, `utils/safeAreaApps.test.ts`, `utils/blurPolicy.ts`, `utils/chatMessageVisibility.ts`, `utils/chatPreviewText.ts`, `utils/memoryPalace/pipeline.ts`, `utils/memoryPalace/trace.ts`, `utils/userSpaceBackup.ts`, `context/OSContext.tsx`, `components/chat/MessageItem.tsx` | [reading-room.md](./modules/reading-room.md) |
| 12 | **悬浮桌宠快捷聊天 & 安卓外壳接入** | `utils/floatingPetChat.ts`, `utils/floatingPetChat.test.ts`, `utils/floatingPetReplySync.ts`, `utils/floatingPetReplySync.test.ts`, `components/desktopPet/FloatingPetChatView.tsx`, `components/desktopPet/floatingPetChat.css`, `components/settings/AndroidPetShellSection.tsx` | `App.tsx`, `apps/DesktopPetApp.tsx`, `apps/Settings.tsx`, `utils/shareExport.ts`, `apps/Chat.tsx` | [floating-pet-android.md](./modules/floating-pet-android.md) |
| 13 | **「本次发送统计」响应原文抓包** | `utils/apiResponseCapture.test.ts` | `utils/apiCallLog.ts`, `context/OSContext.tsx`, `components/settings/ApiCallLogModal.tsx` | [music-and-diagnostics.md](./modules/music-and-diagnostics.md#二本次发送统计响应原文抓包) |
| 14 | **Cloudflare Workers 构建水印识别** | — | `vite.config.ts`（`readBranch` 读 `WORKERS_CI_BRANCH`、`readCommit` 读 `WORKERS_CI_COMMIT_SHA`） | [music-and-diagnostics.md](./modules/music-and-diagnostics.md#三cloudflare-workers-构建水印识别) |
| 15 | **底色认知（房间门牌）分模块发送开关** | `utils/memoryPalace/roomPlateVisibility.ts`, `utils/memoryPalace/roomPlateVisibility.test.ts` | `types.ts`, `utils/characterCard.ts`, `utils/sullyHelpSettings.ts`, `utils/memoryPalace/{roomPlates,pipeline,smartContext,index}.ts`, `utils/vrWorld/sarSimulation.ts`, `utils/homeCompanionPolicy.ts`, `components/character/{RoomPlatePanel,CharacterStatsPanel}.tsx`, `apps/Character.tsx` | [memory-palace-enhancements.md](./modules/memory-palace-enhancements.md) |
| 16 | **聊天与协同工作 SVG 渲染 + HTML 双套提示词** | `utils/svgPrompt.ts`, `utils/svgPrompt.test.ts`, `components/chat/SvgCard.tsx` | `types.ts`, `utils/characterCard.ts`, `utils/htmlPrompt.ts`, `utils/chatOutputStylePrompt.ts`, `utils/chatRequestPayload.ts`, `hooks/useChatAI.ts`, `utils/activeMsgClient.ts`, `utils/sullyHelpSettings.ts`, `utils/applyAssistantPostProcessing.ts`, `utils/groupChat/dispatch.ts`, `utils/chatTurnGeneration.ts`, `utils/chatRerollPrompt.ts`, `components/chat/{MessageItem,TurnRevisionPanel,renderChatText,ChatModals}.tsx`, `apps/Chat.tsx`, `utils/{chatPrompts,messageFormat,sanitize,chatMessageSearch,chatTurnTranslation,ttsRouter}.ts`, `features/collaboration/{types,files,context,markdown}.ts`, `features/collaboration/CollaborationWindow.tsx` | [chat-enhancements.md](./modules/chat-enhancements.md#七聊天与协同工作-svg-矢量图渲染--html-双套提示词) |
| 17 | **翻唱室（海绵音乐角色翻唱与原创演唱）** | `apps/CharacterCoverApp.tsx`, `features/characterCover/*`, `worker/haimian-cover-worker.js`, `utils/characterCover.test.ts` | `types.ts`, `constants.tsx`, `components/PhoneShell.tsx`, `components/os/acnhIcons.tsx`, `utils/safeAreaApps.ts`, `utils/safeAreaApps.test.ts`, `utils/blurPolicy.ts`, `utils/storageStats.ts`, `context/MusicContext.tsx`, `utils/messageFormat.ts`, `components/chat/MessageItem.tsx` | [character-cover.md](./modules/character-cover.md) |
| 18 | **安卓现实桥第一档（电量网络感知 + 手电筒/音量/闹钟倒计时）** | `utils/androidRealityBridge.ts`, `utils/androidRealityBridge.test.ts`, `components/realityBridge/*` | `components/settings/UserLocationSettings.tsx`, `apps/Settings.tsx`, `components/chat/ChatInputArea.tsx`, `components/chat/ChatModals.tsx`, `apps/Chat.tsx`, `utils/chatPrompts.ts`, `utils/applyAssistantPostProcessing.ts`, `utils/sanitize.ts`, `utils/ttsRouter.ts` | [floating-pet-android.md](./modules/floating-pet-android.md) |
| 19 | **角色主动翻找历史原文（私聊 + 见面 + 共读 + 次数上限 + 气泡查看）** | `utils/sourceTextSearch.ts`, `utils/sourceTextSearch.test.ts`, `components/chat/SourceTextSearchModal.tsx` | `types.ts`, `apps/Character.tsx`, `utils/chatPrompts.ts`, `utils/applyAssistantPostProcessing.ts`, `utils/sanitize.ts`, `components/chat/MessageItem.tsx`, `components/chat/ChatMessageRows.tsx`, `apps/Chat.tsx`, `utils/characterCard.ts`, `tools/card-inspector.html`, `utils/sullyHelpSettings.ts` | [chat-enhancements.md](./modules/chat-enhancements.md#八角色主动翻找历史原文私聊触发--多来源检索--可点击查看) |
| 20 | **私人藏书室（记忆宫殿双入口）** | `apps/memoryLibrary/`, `components/MemoryEditFields.tsx`, `utils/memoryPalace/libraryStart.ts` | `apps/MemoryPalaceApp.tsx`, `utils/appShortcutLaunch.ts`, `types.ts`, `utils/db.ts`, `utils/userSpaceBackup.ts`, `utils/independentUserRemap.ts`, `utils/analytics.ts`, `utils/analyticsSnapshot.ts`, `utils/sullyHelpSettings.ts` | [私人藏书室](./modules/memory-palace-enhancements.md#二私人藏书室) |
| 21 | **决策模型按服务器筛选 MCP 工具按需发送** | `utils/mcpDecisionFilter.ts`, `utils/mcpDecisionFilter.test.ts` | `types.ts`, `utils/decisionApi.ts`, `utils/apiConfigNormalize.ts`, `components/settings/DecisionModelSettings.tsx`, `utils/analyticsSnapshot.ts`, `utils/analyticsSnapshot.test.ts`, `utils/decisionAnalytics.ts`, `utils/decisionAnalytics.test.ts`, `utils/sullyHelpSettings.ts`, `utils/mcpToolBridge.ts`, `utils/chatRequestPayload.ts`, `hooks/useChatAI.ts`, `utils/groupChat/mcp.ts`, `apps/GroupChat.tsx`, `features/collaboration/engine.ts` | [music-and-diagnostics.md](./modules/music-and-diagnostics.md#四决策模型按服务器筛选-mcp-工具按需发送) |
| 22 | **私聊输入框小字与预判（角色留小字 + 预判下一句 + 白框占位覆盖）** | `utils/chatInputHint.ts`, `utils/chatInputHintCss.ts`, `utils/chatInputHint.test.ts` | `types.ts`, `utils/characterCard.ts`, `tools/card-inspector.html`, `utils/userSpaceBackup.ts`, `utils/chatPrompts.ts`, `utils/applyAssistantPostProcessing.ts`, `utils/sanitize.ts`, `components/chat/BlobRefStyle.tsx`, `components/chat/ChatInputArea.tsx`, `components/chat/ChatModals.tsx`, `apps/Chat.tsx`（及重新生成的 `chatRuntime.generated.css` / `chatPreview.generated.css`） | [chat-enhancements.md](./modules/chat-enhancements.md#九私聊输入框小字与预判角色留小字--预判下一句--白框占位覆盖) |
| 23 | **私聊自主查阅记忆宫殿与气泡下修正确认卡片** | `utils/memoryPalace/memoryAgentTools.ts`, `utils/memoryPalace/memoryAgentTools.test.ts`, `components/chat/MemoryPalaceSearchModal.tsx`, `components/chat/MemoryRevisionCard.tsx` | `types.ts`, `apps/Character.tsx`, `apps/Chat.tsx`, `hooks/useChatAI.ts`, `components/chat/MessageItem.tsx`, `components/chat/ChatMessageRows.tsx`, `utils/chatPrompts.ts`, `utils/chatRequestPayload.ts`, `utils/applyAssistantPostProcessing.ts`, `utils/sanitize.ts`, `utils/streamPreview.ts`, `utils/characterCard.ts`, `tools/card-inspector.html`, `utils/sullyHelpSettings.ts` | [memory-palace-enhancements.md](./modules/memory-palace-enhancements.md#三私聊自主查阅记忆宫殿与气泡下修正确认卡片) |

### 容易被单次搜索漏掉的隐蔽接线点（合并后必逐一核对）

1. **`components/chat/MessageItem.tsx` 的 `React.memo` 比较函数**：必须保留 `turnTranslation?.source`/`text`、`generatedImage`（含 `activeIndex`、`images?.length`、`prompt`）、`readingCard`、`xhsNote?.imageRefs?.length`、`cardKind`、`svgSource`、`sourceSearchTrace` / `onOpenSourceSearchTrace`、`memorySearchTrace` / `onOpenMemorySearchTrace`、`memoryRevisionProposals` / `onConfirmMemoryRevision`，漏任一项都会静默不刷新。
2. **`context/OSContext.tsx` & `utils/userSpaceBackup.ts`**：`OSContext.tsx` 保留四处——全局 fetch 拦截器传 `rawResponseText`/`status`/`durationMs`、启动后 5 天清理 AI 生图与小红书卡片图、`setActiveImageGenConfig`、旧版备份 `data.readingRoom` 恢复；自 v3.25 起所有新版统一备份导出与恢复均在 `utils/userSpaceBackup.ts` 中处理，共读室独立库以 ZIP 内 `reading-room.json`（`manifest.readingRoom`）导出与恢复，媒体包不带且原版包无此字段时不清空本机书架。
3. **`vite.config.ts`**：仅两行环境变量读取，不与其他功能共享关键词。
4. **`utils/realtimeContext.ts` & `utils/realtimeWorldCore.ts`**：传参名为 `includeUsageTips`（而非 `rpWorldUsageEnabled`）。
5. **`context/MusicContext.tsx` / `apps/music/MusicUI.tsx` / `apps/music/NeteaseProfilePage.tsx`**：`recommendResource` / `toplistDetail` / `comment/music`、`onComments`、`onOpenDiscover`。
6. **`apps/DesktopPetApp.tsx`**：保留 `buildFloatingPetOverlayUrl` 与「悬浮快捷聊天」入口（紧邻 `<PetThemeControl theme={theme}/>`）；同时核对 `components/desktopPet/desktopPet.css` 变更未破坏 `.pet-at.peek` 贴边样式，且上游官方安卓桌宠（`hasAndroidPet()`）在网页与糯米机内自动隐藏、不与 `window.__SullyPetShellBridge` 冲突。
7. **聊天搜索已并入官方组件（2026-12-28）**：原独立 `ChatSearchModal` / `utils/chatSearch.ts` 已移除；现改为在 `apps/Chat.tsx` 顶栏 `extraAction` 直开官方 `ChatHistorySearch`，并在 `components/chat/ChatHistorySearch.tsx` 增加发送方筛选（`HistoryRoleFilter`）以及在 `utils/chatMessageSearch.ts` 剥除彩色字/SVG 源码。
8. **`apps/Chat.tsx` 与 `components/chat/ChatMessageRows.tsx`（2026-12-20 上游拆出）**：`ChatMessageRows` 需保留 `generatingImageMsgIds` / `onOpenGeneratedImage`（AI 生图弹窗与生成中状态）、`sourceSearchTrace` / `onOpenSourceSearchTrace`（翻找历史原文气泡胶囊）以及 `memorySearchTrace` / `onOpenMemorySearchTrace` / `memoryRevisionProposals` / `onConfirmMemoryRevision`（记忆宫殿查阅胶囊与修正确认卡片），`apps/Chat.tsx` 的 `handleSendCallback` 需经 `draft.read()` 保留触感空间随文字发送，并保留跨窗口停止同步 `isReplyingAny`。
9. **`utils/chatPreviewFixtures.ts`（2026-12-24 上游穷举校验）**：上游 `CHAT_TYPE_SAMPLES` 对 `MessageType` 做穷举约束，自定义消息类型 `'generated_image' | 'reading_card'` 需保留在 `Exclude<MessageType, ...>` 名单内，否则 `pnpm run typecheck` 会报错。
10. **非冲突自定义文件与上游共享钩子联动**：`apps/CharacterCoverApp.tsx` 播放进度需走 `useMusicProgress()`（上游已把 `progress` 从 `useMusic()` 拆出）；`components/desktopPet/FloatingPetChatView.tsx` 藏边状态 `peek` 挂在单个 `Pet` 记录上（不再挂 `PetState` 顶层）；`components/realityBridge/PhoneStateAwarenessPanel.tsx` 使用通用 `components/os/Switch`（原 `AwarenessSwitch` 已由上游移除）。
11. **决策模型用途清单同步（`mcpTools`）**：若上游新增决策模型用途，需同步核对 `types.ts`（`DecisionUse`）、`utils/decisionApi.ts`（`DECISION_USE_DEFAULTS`）、`utils/apiConfigNormalize.ts`（`DECISION_USE_KEYS`）、`utils/decisionAnalytics.ts`（`DECISION_USE_LABELS`）及 `utils/analyticsSnapshot.ts`（`decisionModelUses`，注意单格枚举值 ≤ 12 字符限制，避免撞隐私守卫单测）。
12. **小红书卡片配图拉取已迁入 `utils/sendSharedXhsNote.ts`（2027-01-01）**：上游将私聊小红书发送与「原卡重新获取」拆进 `utils/sendSharedXhsNote.ts`，`fetchAndCompressXhsImages` 现经该文件内 `attachXhsCardImages` 同时覆盖首次发送与重拉原卡（不再写在 `apps/Chat.tsx`）。
13. **输出上限公共取值守卫（`utils/outputLimit.test.ts`，2027-01-01）**：上游新增全仓静态扫描，要求所有请求体 `max_tokens` 走 `taskMaxTokens` / `dialogueMaxTokens` 公共取值（不允许裸写数字或 `api.maxTokens ?? N`），自定义调用点如 `utils/chatTurnTranslation.ts` 与 `features/readingRoom/archive.ts` 均须遵循；另 `components/os/appPreload.ts` 已由上游移除重复 `importers` 表，统一复用 `PhoneShell.tsx` 的 `APP_BY_ID`。

### 已退出历史清单的旧改动点（同步时直接跟上游，勿再加回）

- **`thinkingChainPromptEnabled` 心象开关**（2026-11-24 删除，由上游「追加/替换」取代）：`utils/thinkingChainPrompt.ts`、`utils/chatRequestPayload.ts`、`components/chat/ThinkingChainSettingsModal.tsx`、`apps/CallApp.tsx`、`features/collaboration/context.ts`、`utils/activeMsgClient.ts` 的旧开关改动均已清除。
- **见面模式 `buildCharacterResponsePrinciples` 4 行传参**（2026-12-08 上游已从 `utils/datePrompts.ts` 移除该函数调用）。
- **`components/os/OverflowRow.tsx` React #185 本地热修**（2026-12-18 上游官方已修复并采纳上游原版）。
- **独立顶栏聊天搜索页 `components/chat/ChatSearchModal.tsx` / `utils/chatSearch.ts` / `utils/chatSearch.test.ts`**（2026-12-28 经久同意撤除，改在官方 `ChatHistorySearch.tsx` 上加发送方筛选并保留顶栏放大镜快捷入口）。

---

## 三、平台约束、兼容性与回归验证清单

### 1. 平台与数据兼容核对
- **Vercel Serverless Functions 上限（状态项，核实于 2027-01-01）**：`api/` 目录下实查为 **10 个 `.ts` 文件**（含自定义的 `api/imagegen/proxy.ts` 与 `api/novelai/generate.ts`；上游移除 2 个旧 MiniMax 接口后，较 Vercel Hobby 免费版 12 函数上限余留 **2 个空位**）。新增接口前仍须先核实当前套餐额度与文件数，优先复用现有端点。
- **角色卡剥离字段（`utils/characterCard.ts` → `CARD_STRIPPED_FIELDS`）**：7 个 `rp*` 开关字段 + `chatInputHintMode` + `imageGenEnabled` + `roomPlateInjectionVisibility` + `htmlModePromptStyle` + `svgModeEnabled` + `svgModeCustomPrompt` + `sourceTextSearchEnabled` + `sourceTextSearchMaxCalls` + `memoryPalaceAgentSearchEnabled` + `memoryPalaceAgentSearchMaxCalls` + `memoryPalaceAgentReviseEnabled` 必须保留在剥离名单内，且 `tools/card-inspector.html` 的 `LANGUAGE` 清单须与其完全一致（受 `utils/characterCard.test.ts` 守卫）。
- **备份兼容性**：确认 `SUPPORTED_IMPORT_FORMAT_VERSIONS`、`utils/userSpaceBackup.ts` 中的共读室独立库 `reading-room.json` 导出/恢复钩子及 `OSContext.tsx` 旧版 `data.readingRoom` 恢复未被冲掉；自定义本机偏好（颜文字 `sullyos_kaomoji_v1`、触感偏好 `sullyos_touch_space_prefs`、悬浮桌宠偏好 `sullyos_floating_pet_*`、翻唱室配置 `sullyos_character_cover_*`、安卓现实桥配置 `sullyos_android_reality_bridge_v1`、输入框临时小字 `sully_chat_input_hints_v1`）与独立曲库 `sully-character-cover` 保持不污染上游主备份清单。

### 2. 核心回归测试推荐范围
```bash
pnpm vitest run \
  utils/promptToggleBackupCompat.test.ts \
  utils/datePrompts.test.ts \
  utils/chatTurnTranslation.test.ts \
  utils/coloredText.test.ts \
  utils/chatMessageSearch.test.ts \
  utils/kaomojiStore.test.ts \
  utils/touchSpaceTranslate.test.ts \
  utils/xhsCardImages.test.ts \
  utils/imageGen.test.ts \
  utils/musicDiscoverHelpers.test.ts \
  utils/floatingPetChat.test.ts \
  utils/floatingPetReplySync.test.ts \
  utils/apiResponseCapture.test.ts \
  utils/readingRoomArchive.test.ts \
  utils/readingRoomRequest.test.ts \
  utils/readingRoomBackup.test.ts \
  utils/readingRoomBackupStore.test.ts \
  utils/safeAreaApps.test.ts \
  utils/memoryPalace/roomPlateVisibility.test.ts \
  utils/svgPrompt.test.ts \
  utils/characterCover.test.ts \
  utils/androidRealityBridge.test.ts \
  utils/sourceTextSearch.test.ts \
  utils/memoryPalace/memoryAgentTools.test.ts \
  utils/mcpDecisionFilter.test.ts \
  utils/chatInputHint.test.ts \
  utils/chatInputCssCompatibility.test.ts \
  utils/sendSharedXhsNote.test.ts \
  utils/characterCard.test.ts \
  utils/outputLimit.test.ts
```
- **关于 `utils/rpPromptToggles.test.ts`**：历史记录中该文件的 `[[RECALL:` 断言因上游给回忆提示加了 `char.hideMonthlyRecallPrompt === false` 条件而多次失败（经 worktree 对照为旧账，当时约定不改）。当前实际结果请以实际运行为准；若遇失败，按三方对照确认是否为同一旧账。

### 3. 交付真机验收核对单
先提醒久：**页面彻底关掉重开（关标签页，不是切后台）**，再按本次改动波及范围抽验：
1. 聊天设置 → 角色扮演规范（6 项一键开关 + 独立「线上聊天状态」+「实时信息使用指引」）。
2. 外部 API 翻译（切换样式、长按「翻译这轮」、字幕/气泡显示）与私聊彩色字、SVG 矢量图渲染 / HTML 双套切换、顶栏搜索、颜文字、触感空间、AI 生图、小红书读图。
3. 神经链接 → 角色 →「门牌」4 项分模块开关；「本次发送统计」抓一次响应原文；共读室打开、讨论与写进记忆；音乐「发现」与评论转发；悬浮桌宠（若涉桌宠改动）。
4. 正常私聊与通话及上游新增功能是否可见（顺带确认未命中旧缓存）。
5. 记忆宫殿 → 右上角书本 → 大量记忆首次开书与切房间 → 事件盒展信 → 手札编辑 → 退回书架和桌面 → 重开直达书架 → 全局设置切回原版。相框、封盒和备份核对见[私人藏书室](./modules/memory-palace-enhancements.md#二私人藏书室)。
