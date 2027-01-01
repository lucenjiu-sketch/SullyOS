# 私聊体验增强模块（Chat Enhancements）

本文件汇集私聊与协同体验方向的 **8 项独立定制功能**，各功能使用稳定的二级标题（`##`），后续修改某一项时按章节定位读取即可，无需全文加载。

---

## 一、外部 API 整轮翻译（三种显示样式）

### 当前有效行为与用户要求
- **两层单选（久拍板）**：聊天设置 → 翻译与语音 → 消息翻译拆成「翻译方式（角色自带双语 / 外部 API 翻译）」×「译文显示（点击切换 / 同时展开 / 外挂字幕）」，两种方式共用全部三种显示样式且**互斥**。
- **手动触发**：仅在长按角色文本气泡弹出的消息操作菜单中点「翻译这轮」（不放输入框上方条），只翻该锚点所在的连续一轮，不做批量翻更早记录；**不设独立重翻按钮**（再按一次「翻译这轮」即重翻）。
- **「点击切换」默认保持原文**：外部 API 选「点击切换」翻完后保持原文，气泡右下角出现「翻译」按钮，点击在原文与译文间切换。
- **双语提示词零注入**：选任一外部 API 样式时，`isSelfTranslationStyle()` 为 `false`，`buildChatOutputStylePrompt` **一个字的双语提示词都不注入**；`readChatTranslationConfig` 同步口径，定时主动消息行为一致。
- **API 复用与失败处理**：复用「心象设置」的 `apiConfig.thinkingTranslationApi`（不新增设置页），未配齐时明确提示，超时 90 秒；整轮按 `id` 严格对齐，条数或 `id` 不符则**整轮失败不部分落地**（宁可重试也不把译文配错气泡）。

### 数据结构与存储兼容
- **样式键复用**：继续使用既有 `localStorage` 键 `chat_translate_style_${charId}`，取值 `'bubble' | 'subtitle' | 'external' | 'external_bubble' | 'external_collapsed'`，不新增键，不影响备份迁移；旧 `'external'` 自动映射为「外部 API + 外挂字幕」。
- **译文落库与隐私**：译文写入 `message.metadata.turnTranslation = { source, text }`，其中 `source` 是经 `stripTranslatableText`（现已含 `stripColoredTextTags`、`stripSvgBlocks`、剥除 `[[...]]` 命令、语音标签、`[html]` 卡片与双语残留）处理后的正文快照。正文修改则快照失配、旧译文自动失效；加表情包命令不会让译文失效；落库前重读 DB 最新正文。
- **隐私与边界**：`turnTranslation` **永不进聊天上下文、不变成角色发言、不随角色卡分享**。

### 关键文件与定位关键词
- **关键词**：`isSelfTranslationStyle`、`isExternalTranslationStyle`、`isSubtitleTranslationStyle`、`splitChatTranslationMode`、`composeChatTranslationMode`、`chatTurnTranslation`、`external_bubble`、`external_collapsed`
- **新建文件**：`utils/chatTurnTranslation.ts`、`utils/chatTurnTranslation.test.ts`
- **既有接线点**：`utils/chatTranslationStyle.ts`、`utils/chatOutputStylePrompt.ts`、`components/chat/TranslationStylePicker.tsx`、`components/chat/ChatModals.tsx`、`components/chat/MessageItem.tsx`、`apps/Chat.tsx`

### 容易静默失效的细节（务必守护）
1. **`MessageItem.tsx` 的 `React.memo` 比较函数**：必须比对 `prev.msg.metadata?.turnTranslation?.source` 与 `?.text`，漏掉会落库但界面完全不刷新且不报错。
2. **统一走样式判定 helper（勿写回早期 `=== 'external'` 硬编码）**：
   - 外挂字幕层与字幕设置入口：`isSubtitleTranslationStyle(translationStyle, translationExpanded)`（`apps/Chat.tsx` 与 `ChatModals.tsx`）；
   - 长按「翻译这轮」显示：`isExternalTranslationStyle(translationStyle)`；
   - `MessageItem.tsx` 分别处理 `showExternalSubtitle`（`external`）、`showExternalBubble`（`external_bubble`）、`showExternalCollapsed`（`external_collapsed`）。
3. **`apps/Chat.tsx` 的 `onSetTranslationMode`**：保持 `mode === 'collapsed' ? 'bubble' : mode`，防止把 `external*` 折回 `'bubble'`。
4. **已知脆点（已向久说明）**：一轮边界靠连续 `role === 'assistant'` 顺序圈出（消息表无同轮字段），定时主动消息或间隔补发可能被算进同一轮；正文含杂项标记时分句对齐失败率高于心象翻译，失败后保留原文可重按。

### 验证方法
```bash
pnpm vitest run utils/chatTurnTranslation.test.ts
```
同步上游后确认 `isSelfTranslationStyle` 同时存在于 `apps/Chat.tsx` 与 `utils/chatOutputStylePrompt.ts`。

---

## 二、私聊行内彩色字渲染

### 当前有效行为与用户要求
- **方案 A（久拍板）**：不加提示词开关，前端直接解析渲染彩色标记，提示词由久自行写入角色卡 / 世界书 / 预设。
- **语法与容错**：支持 `[color=#色值]文字[/color]` 与标准 CSS 英文色名；容错大小写、全角括号/等号/冒号/斜杠、引号、空格、漏闭合与非法色值；支持一句话多色、跨换行变色、粗斜体叠用，且 `[color=...](小声说)[/color]` 不被 Markdown 链接正则误吞；行内代码与代码块原样保留。
- **白框美化兼容**：社区美化（如 Gemini 白框）常见 `.sully-bubble-user * { color: ... !important }` 压色，经久确认在 `ColoredTextSpan` 中使用 `el.style.setProperty('color', color, 'important')` 提高优先级。
- **非气泡路径自动剥除**：通知横幅、外部整轮翻译、三家 TTS 朗读、引用预览、长按复制、空消息判空与聊天搜索均剥除 `[color=...]` 仅留纯文字。

### 关键文件与定位关键词
- **关键词**：`stripColoredTextTags`、`parseColoredTextSegments`、`ColoredTextSpan`
- **新建文件**：`utils/coloredText.ts`、`utils/coloredText.test.ts`
- **既有接线点**：`components/chat/renderChatText.tsx`、`utils/sanitize.ts`、`utils/chatParser.ts`、`utils/chatTurnTranslation.ts`、`utils/ttsRouter.ts`、`components/chat/MessageItem.tsx`、`apps/Chat.tsx`、`utils/chatSearch.ts`

### 验证方法
```bash
pnpm vitest run utils/coloredText.test.ts utils/sanitize.test.ts utils/chatTurnTranslation.test.ts
```

---

## 三、顶栏聊天搜索快捷入口与发送方筛选

### 当前有效行为与用户要求
- **背景与演进（2026-12-28）**：上游 v3.25 新增了官方「查找聊天记录」（支持日期/时刻、模糊匹配、跳转原气泡与返回搜索结果、复制楼层 `#id`）。经久同意，撤除原有的独立自定义搜索页（`ChatSearchModal` / `utils/chatSearch.ts`），改为在官方搜索页上补充发送方筛选并保留顶栏放大镜快捷入口。
- **顶栏快捷入口**：`apps/Chat.tsx` 复用 `ChatHeaderShell` 既有的 `extraAction` 插槽在私聊顶栏右侧放放大镜按钮，点击直接打开官方 `ChatHistorySearch`（并收起底部输入面板），**零改动 `ChatHeaderShell.tsx`**，兼容居中/左对齐顶栏与白框美化。
- **发送方筛选**：在 `components/chat/ChatHistorySearch.tsx` 搜索框下方提供「全部 / 只看我 / 只看角色（群聊：只看成员）」三态筛选（`HistoryRoleFilter`），直接接入 `loadRangeMessagePage` 的 `accept` 游标过滤，保证分页数量、「加载更多」与跳回原消息完全准确，同时使用 `sully-chat-dialog-choice` 兼容白框样式。
- **彩色字与 SVG 兼容**：`utils/chatMessageSearch.ts` 的 `searchableChatMessageText` 先剥除 `[color=...]` 标记并将 SVG 源码折成 `[SVG 矢量图]`，避免跨色词搜不到或预览漏出源码。

### 关键文件与定位关键词
- **关键词**：`HistoryRoleFilter`、`searchableChatMessageText`、`extraAction`
- **既有接线点**：`apps/Chat.tsx`、`components/chat/ChatHistorySearch.tsx`、`utils/chatMessageSearch.ts`、`utils/chatMessageSearch.test.ts`

### 验证方法
```bash
pnpm vitest run utils/chatMessageSearch.test.ts utils/svgPrompt.test.ts
```

---

## 四、聊天表情包栏「颜文字」专区

### 当前有效行为与用户要求
- **光标插入 + 常用置顶（久选 1A）**：点击颜文字插进输入框当前光标处（未聚焦时追加末尾），并将用过的颜文字置顶；私聊与群聊共用 `ChatInputArea`，两边直接生效。
- **仅存本机（久选 2A）**：存在 `localStorage`（`sullyos_kaomoji_v1`），不碰上游备份清单；管理模式支持「复制全部」「补回默认」，添加弹窗支持多行批量粘贴并自动去重。
- **样式隔离**：添加/复制兜底弹窗经 `createPortal` 挂到 `document.body`，避免被聊天美化覆盖。

### 关键文件与定位关键词
- **关键词**：`kaomojiStore`、`KaomojiPanel`、`kaomojiTabActive`
- **新建文件**：`utils/kaomojiStore.ts`、`utils/kaomojiStore.test.ts`、`components/chat/KaomojiPanel.tsx`
- **既有接线点**：`components/chat/ChatInputArea.tsx`（顶部 `<OverflowRow>` 分组栏最左「颜文字」标签、右侧铅笔管理模式、主体面板切换）

### 验证方法
```bash
pnpm vitest run utils/kaomojiStore.test.ts
```

---

## 五、私聊「触感空间」

### 当前有效行为与用户要求
- 移植自 `sibylsea-hub/touch-space`：通过输入框 `+` 扩展工具栏打开挂在 `document.body` 的全屏**透明** WebGL 触摸层，底下的聊天界面与实时回复直接透出。
- **模式与偏好**：支持 `屏幕 | 上半身 | 下半身`、`皮肤 / 水纹` 光影、`部位提示` 极淡文字、`实时`（停手 2 秒自动发送，回复中自动暂存排队），下半身额外提供默认开启的「隐晦模式」（`lowerSubtle`）；偏好仅存本机 `localStorage`（`sullyos_touch_space_prefs`）。
- **展示形式**：
  - 待发送 `👆 N` 标签放在 `.sully-chat-inputbar` 外上方（不破坏社区美化选择器），有待发送触感时允许不打字直接发送；
  - 带文字的触摸消息在用户气泡内折叠为可展开 `👆 N` 标签；
  - **纯触摸消息**居中显示小手胶囊（类似「戳一戳」），点击展开原文，长按/多选可删除。

### 关键文件与定位关键词
- **关键词**：`touchSpaceTranslate`、`TouchSpaceOverlay`、`pendingTouchStrokes`、`touchSendingRef`
- **新建文件**：`utils/touchSpaceTranslate.ts`、`utils/touchSpaceTranslate.test.ts`、`components/chat/TouchSpaceOverlay.tsx`
- **既有接线点**：`components/chat/ChatInputArea.tsx`、`apps/Chat.tsx`、`components/chat/MessageItem.tsx`

### 容易破坏的细节（含加固要点）
1. **白框美化文字可读性**：气泡内展开框**不得硬写 inline `style={{ color: styleConfig.textColor }}`**，否则白框美化下会变成白字看不清。
2. **并发与防串角加固**：`apps/Chat.tsx` 使用同步锁 `touchSendingRef`、切角色校验 `activeCharIdRef` + `setMessagesFromGen`，落库失败需回队提示。
3. **WebGL 降级**：`TouchSpaceOverlay.tsx` 检查 `LINK_STATUS` 并在 WebGL 不可用时降级到独立 2D 备用画布。

### 验证方法
```bash
pnpm vitest run utils/touchSpaceTranslate.test.ts
```

---

## 六、私聊小红书卡片读图与自动清理

### 当前有效行为与用户要求
- **卡片内最多 4 张压缩图（久选样式 A）**：配置小红书 Lite / MCP 后，发链接或点击失败卡片「重新获取」时，经 `utils/sendSharedXhsNote.ts`（`attachXhsCardImages`）调用同域代理 `/api/imagegen/proxy?xhs=1&url=...` 抓取帖子前 4 张图，按私聊标准压缩到最长边 600px JPEG 存入本地图片池（`blobref:`），记入 `xhsNote.imageRefs`。
- **复用现有代理端点**：复用 `api/imagegen/proxy.ts`（及 `netlify/functions/imagegen-proxy.ts`）以节省 Vercel Hobby 函数额度（2027-01-01 实查 `api/` 为 10/12，仍优先复用现有端点）。
- **展示与容错**：1～4 张图在卡片顶部以单图/2栏/1+2/2×2 拼图展示，点图全屏查看切图（`createPortal` 挂 `document.body`），卡片下方照旧跳原帖；抓图失败退回原封面/纯文字，不阻塞发送。
- **省 token 与空间策略**：
  - 仅在距上下文末尾 **6 条内**（约 3 个来回）向对话模型附带压缩图，聊远后只发文字摘要；
  - 开启独立识图时纳入 `visionApi` 并缓存 `visionDescription`；识图全失败时明确提示「配图描述暂不可用，请不要猜测」；无正文但已有配图/识图描述时，不再误报「正文/图片没抓到」；
  - 启动数据加载完成后静默清理超过 **5 天** 的小红书缓存图并回收无引用 blob，保留卡片文字与原帖链接。

### 关键文件与定位关键词
- **关键词**：`xhsCardImages`、`XhsCardMedia`、`cleanupExpiredXhsCardImages`、`imageRefs`
- **新建文件**：`utils/xhsCardImages.ts`、`utils/xhsCardImages.test.ts`、`components/chat/XhsCardMedia.tsx`
- **个人文件复用**：`api/imagegen/proxy.ts`、`netlify/functions/imagegen-proxy.ts`
- **既有接线点**：`utils/xhsMcpClient.ts`、`utils/sendSharedXhsNote.ts`、`components/chat/MessageItem.tsx`（含 `React.memo` 比对 `xhsNote?.imageRefs?.length`）、`utils/chatPrompts.ts`、`utils/messageFormat.ts`、`utils/visionApi.ts`、`context/OSContext.tsx`

### 验证方法
```bash
pnpm vitest run utils/xhsCardImages.test.ts utils/sendSharedXhsNote.test.ts
```

---

## 七、聊天与协同工作 SVG 矢量图渲染 + HTML 双套提示词

### 当前有效行为与用户要求
- **全端直接渲染（方案 B，久拍板）**：无论提示词开关是否开启，私聊、群聊与协同工作均自动将完整 ```` ```svg ... ``` ````、含 `<svg>` 的 ```` ```xml ```` 与独立多行 `<svg>...</svg>` 渲染成矢量图卡片；不抢 `[html]...[/html]` 内嵌的 SVG，也不误吞普通代码教程块（如 ```` ```tsx ```` / ```` ```html ````）。
- **轻量 SVG 提示词开关**：私聊「聊天设置 → 扩展功能」新增按角色记住的 **「SVG 绘图提示」开关（默认关）** 与自定义画风补充框；开启后注入约 250 字的纯格式与渲染边界规范（无角色扮演语气、不束缚风格）。
- **HTML 双套内置提示词（久明确要求保留原版）**：在「聊天设置 → 扩展功能 → HTML 模块模式」开启后新增 **「原版完整 / 精简格式」** 二选一（`htmlModePromptStyle`，默认 `'standard'` 兼容旧角色）；下方「自定义提示词补充」固定保留、切换版本不丢。
- **隔离安全、全屏放大与导出**：
  - `SvgCard` 在严格 CSP 隔离 iframe（`sandbox="allow-same-origin"`，禁脚本、禁外链、禁表单，保留 SVG 自身 `<filter>`）内渲染，兼容网页与糯米机安卓外壳；
  - 点击图片弹出全屏大图（`createPortal` 挂 `document.body` 隔离白框美化），支持切「浅底 / 深底 / 透明格」、缩放、看源码、一键复制、保存高清 PNG（自动白底防暗色相册看不清）或原版 `.svg`（统一走 `shareOrDownloadBlob`）。
- **私聊与协同分工**：
  - 私聊 / 群聊复用 `type: 'html_card'` + `metadata.cardKind = 'svg'`（零新增 `MessageType`，兼容旧备份与白框美化），发回模型的历史上下文折成省 token 摘要；通知横幅、云端分段器、聊天搜索、外部整轮翻译、TTS 朗读均自动折成 `[SVG 矢量图]` 或剥除源码；
  - 协同工作在消息内宽屏预览（流式吐码未闭合时显示「正在绘制 SVG 矢量图…」防闪烁），保留完整源码便于多轮改图，并在交付格式与上传入口支持 `.svg`。

### 已知脆点与边界（已向久告知）
- 图形代码过长撞到模型输出上限被截断（缺 `</svg>`）时，不会渲染成破图，退回显示原始代码文本；
- 不同手机字体宽窄差异偶发文字贴边，需让模型微调；不支持外链图片；
- 私聊为省 token 折叠历史源码，反复改图建议在协同工作里进行；
- 云端主动消息 2.0 若未同步重新部署远程 Worker，定时推送里偶发多行 SVG 仍按纯文本分段。

### 关键文件与定位关键词
- **关键词**：`SvgCard`、`extractSvgBlocks`、`stripSvgBlocks`、`sanitizeSvgSource`、`MINIMAL_HTML_PROMPT`、`htmlModePromptStyle`、`svgModeEnabled`、`svgModeCustomPrompt`
- **新建文件（上游零冲突）**：`utils/svgPrompt.ts`、`utils/svgPrompt.test.ts`、`components/chat/SvgCard.tsx`
- **既有接线点**：
  - 字段与剥离：`types.ts`、`utils/characterCard.ts`（`CARD_STRIPPED_FIELDS` 含 `htmlModePromptStyle` / `svgModeEnabled` / `svgModeCustomPrompt`）
  - 提示词与设置：`utils/htmlPrompt.ts`、`utils/chatOutputStylePrompt.ts`、`utils/chatRequestPayload.ts`、`hooks/useChatAI.ts`、`utils/activeMsgClient.ts`、`utils/sullyHelpSettings.ts`、`components/chat/ChatModals.tsx`、`apps/Chat.tsx`
  - 提取与渲染：`utils/applyAssistantPostProcessing.ts`、`utils/groupChat/dispatch.ts`、`utils/chatTurnGeneration.ts`、`utils/chatRerollPrompt.ts`、`components/chat/MessageItem.tsx`（含 `React.memo` 比对 `cardKind`/`svgSource`）、`components/chat/TurnRevisionPanel.tsx`、`components/chat/renderChatText.tsx`
  - 非气泡剥除与协同：`utils/chatPrompts.ts`、`utils/messageFormat.ts`、`utils/sanitize.ts`、`utils/chatSearch.ts`、`utils/chatTurnTranslation.ts`、`utils/ttsRouter.ts`、`features/collaboration/{types,files,context,markdown}.ts`、`features/collaboration/CollaborationWindow.tsx`

### 验证方法
```bash
pnpm vitest run utils/svgPrompt.test.ts utils/sanitize.test.ts utils/chatSearch.test.ts utils/chatTurnTranslation.test.ts utils/collaborationMarkdown.test.ts utils/collaborationFiles.test.ts
```

---

## 八、角色主动翻找历史原文（私聊触发 + 多来源检索 + 可点击查看）

### 当前有效行为与用户要求（2026-12-28 真机验收通过）
- **按角色开关（默认关闭）**：位于「神经链接 → 角色详情 → 记忆 → 记忆设置」（紧邻「允许按月查阅」，不放聊天页快捷入口）。开启后下方展开「每轮最多搜索次数」（`1 次` / `2 次` 默认 / `3 次`）。关闭时不注入提示词，模型误输出标签直接剥除不执行。
- **私聊触发、三来源联合检索**：私聊中记忆未召回时，角色可输出 `[[SEARCH_HISTORY: 关键词]]`（可选指定 `私聊 | ...`、`见面 | ...`、`共读 | ...`，可搭日期词），由前端在本地回连检索并回喂：
  - **私聊**：从 `messages` 表倒序分批扫可见私聊记录（复用 `isVisibleChatMessage` + `searchableChatMessageText`），每处命中自动带出**前 5 条 + 后 5 条**上下文，重叠/相邻窗口自动合并；
  - **见面**：走 `charId_source` 复合索引检索见面记录（复用 `dateHistoryText`），按 `dateEncounterId` 隔离场次边界取前后各 5 条；
  - **共读室**：按角色窗口（`by_char` / `by_window`）只搜讨论对话与引用元信息（书名/章节/划线句），**绝不碰整本小说正文 `contents`，也不读心象**；读取异常时降级跳过并 `console.warn`。
- **排除当前上下文与水位线内记录（防重复命中）**：私聊与见面检索仅扫严格早于当前 `contextMsgs` 最小消息编号（`resolveSourceSearchExcludeFromId`）的旧消息——水位线内记录、当前用户刚发的消息与本轮开场白既不会命中也不会被拼进前后 5 条；共读室讨论不在私聊上下文内，保持全量可搜。
- **前端硬次数上限（防刷 token）**：单轮回复严格受 `sourceTextSearchMaxCalls` 硬拦截。用完上限那一次回喂时明示禁再搜；若模型仍输出标签，前端直接剥离、不执行也不发额外请求；同轮一次连写多个标签亦按剩余额度截断。
- **气泡可点击胶囊 + 独立查看弹窗**：
  - 搜索期间顶栏复用 `recallStatus` 显示「正在翻找历史原文: xxx...」；
  - 轨迹以纯文本数组 `metadata.sourceSearchTrace` 挂在本轮**最后一条助手气泡**上（随备份保留、不重复塞进后续模型上下文）；
  - 气泡下方展示可点击胶囊（复用 `sully-chat-tool-trace` 兼容白框美化，多选时让位），点击打开挂在 `.sully-chat-root` 外的 `SourceTextSearchModal` 查看每次搜索词、来源标签、高亮命中句及前后 5 条上下文。

### 已知脆点与边界（已向久告知）
- 每次触发搜索多花 1 轮模型请求与等待时间；字面/模糊关键词搜不到完全不同的同义词（靠上限内换词缓解）；
- 仅本机私聊（含本机离开后消息）生效，云端主动消息 2.0 / 云端即时对话不注入该指令（不改动云端 Worker 编译包）；
- 角色全部历史都在当前水位线/上下文内时，搜索更早历史会返回未找到（并提示近期内容已在眼前对话中）。

### 关键文件与定位关键词
- **关键词**：`sourceTextSearchEnabled`、`sourceTextSearchMaxCalls`、`sourceSearchTrace`、`SourceTextSearchModal`、`runSourceTextSearch`、`resolveSourceSearchExcludeFromId`、`SEARCH_HISTORY`
- **新建文件（上游零冲突）**：`utils/sourceTextSearch.ts`、`utils/sourceTextSearch.test.ts`、`components/chat/SourceTextSearchModal.tsx`
- **既有接线点**：`types.ts`、`apps/Character.tsx`、`utils/chatPrompts.ts`、`utils/applyAssistantPostProcessing.ts`、`utils/sanitize.ts`、`components/chat/MessageItem.tsx`（含 `React.memo` 比对 `sourceSearchTrace` / `onOpenSourceSearchTrace`）、`components/chat/ChatMessageRows.tsx`、`apps/Chat.tsx`、`utils/characterCard.ts`（`CARD_STRIPPED_FIELDS` 含 `sourceTextSearchEnabled` / `sourceTextSearchMaxCalls`）、`tools/card-inspector.html`、`utils/sullyHelpSettings.ts`

### 验证方法
```bash
pnpm vitest run utils/sourceTextSearch.test.ts utils/applyAssistantPostProcessing.test.ts utils/applyAssistantPostProcessing.toolRounds.test.ts utils/chatRequestPayload.test.ts utils/awayMessage.test.ts utils/sanitize.test.ts
```

---

## 九、私聊输入框小字与预判（角色留小字 + 预判下一句 + 白框占位覆盖）

### 当前有效行为与用户要求（2027-01-01 随 `fb2a495f9` 真机验收通过）
- **按角色开关（默认关闭）**：位于私聊「＋ → 设置 → 输入框小字与预判」（紧邻「输入与发送」），存 `CharacterProfile.chatInputHintMode`，选后立即生效，4 档可选：
  1. **`off`（关闭）**：保持默认「发消息」或白框原输入框文字，零额外提示词。
  2. **`note`（角色留小字）**：通过 `[[INPUT_NOTE: 一句短话]]` 在私聊空白输入框灰字位展示角色悄悄留下的话（只看不填入）。**按久明确要求不加硬冷却期**，纯靠提示词引导平时克制、避免每轮模板化，而在吵架嘴硬心软、吃醋、撒娇等情绪反差场景下允许随时甚至连续几轮留小字。
  3. **`predict`（预判下一句）**：每轮末尾顺带输出 `[[INPUT_PREDICT: 一句短话]]`（不额外发 API 请求），显示在空白输入框灰字位；输入框为空时右侧出现小巧的「✨ 填入」按钮（`[data-sully-input-hint-fill]`），点一下填入草稿**不自动发送**，自己打字即隐藏。
  4. **`both`（两者都要）**：平时输出预判并支持一键填入；角色想留小字的那轮优先显示 `note`（同时出现两个标签时 `note` 优先，两者均从正文剥净）。
- **生命周期与范围**：
  - 仅在私聊主聊天（`scene === 'chat.private'`，不含首页精简聊天 `homePhone`、群聊、见面、共读室、云端主动消息）生效；
  - 本机按角色临时缓存于 `localStorage` 键 `sully_chat_input_hints_v1`（已列入 `utils/userSpaceBackup.ts` 的 `DEVICE_STATE_KEYS` 不进备份；角色开关 `chatInputHintMode` 随 `characters` 正常进个人备份、分享角色卡经 `CARD_STRIPPED_FIELDS` 与 `tools/card-inspector.html` 剥离）；
  - 用户发新消息（`sendText` 写库成功后）、点击「重新生成」、或新回复未产出提示字时立刻清掉旧提示；切换角色时保留各自未消费的提示。
- **流式隐藏与正文无残留**：`[[INPUT_NOTE:...]]` / `[[INPUT_PREDICT:...]]` 复用 `utils/streamPreview.ts` 既有的 `[[` 流式隐藏规则；`utils/applyAssistantPostProcessing.ts` 在首轮及工具回连轮提取并剥离，`utils/sanitize.ts` 对气泡正文与通知横幅做终态兜底清洗（含未闭合残尾与全角冒号容错）。
- **白框占位覆盖（不破坏装扮）**：
  - `utils/chatInputHintCss.ts` 在 `components/chat/BlobRefStyle.tsx` 渲染白框 CSS 时按 PostCSS 精准重写（绝不回写用户保存/分享的 CSS）：仅当 `.sully-chat-input-wrap` 与 `.sully-chat-textarea` 挂有内部属性 `data-sully-input-hint` 时，暂时让白框中**带非空文字 `content`** 的 `::before`/`::after` 伪元素与隐藏原生 `::placeholder` 的规则让位，同时保护 `[data-sully-input-hint-fill]` 不被宽泛的 `.sully-chat-input-wrap button` 规则藏掉；
  - 保留 `content: ""` 与 `url(...)` 的纯视觉边框/背景/贴纸装饰，也保留原本可见的自定义 `::placeholder` 配色；无小字/清掉后白框 100% 恢复原样。

### 已知脆点与边界（已向久告知）
- 手机单行输入框宽度有限，超过约 12～16 字会被截断显示省略号；
- 极个别白框若将提示字直接画死在底图图片（PNG/SVG）中，灰字会叠在底图上；若白框在输入框外框用纯文字写了装饰符号（如 `♡`/`✦`），有小字期间该符号会随文字伪元素暂时让位，发完消息后恢复；
- 预判下一句与留小字均为顺带输出，个别弱模型偶发掉格式或猜偏时由清洗层兜底、不污染气泡。

### 关键文件与定位关键词
- **关键词**：`chatInputHintMode`、`resolveChatInputHintMode`、`extractChatInputHint`、`stripChatInputHintTags`、`resolveChatInputHintCss`、`CHAT_INPUT_HINTS_STORAGE_KEY`、`INPUT_NOTE`、`INPUT_PREDICT`
- **新建文件（上游零冲突）**：`utils/chatInputHint.ts`、`utils/chatInputHintCss.ts`、`utils/chatInputHint.test.ts`
- **既有接线点**：`types.ts`、`utils/characterCard.ts`、`tools/card-inspector.html`、`utils/userSpaceBackup.ts`、`utils/chatPrompts.ts`、`utils/applyAssistantPostProcessing.ts`、`utils/sanitize.ts`、`components/chat/BlobRefStyle.tsx`、`components/chat/ChatInputArea.tsx`、`components/chat/ChatModals.tsx`、`apps/Chat.tsx`、`components/chat/chatRuntime.generated.css`、`components/chat/chatPreview.generated.css`

### 验证方法
```bash
pnpm vitest run utils/chatInputHint.test.ts utils/chatInputCssCompatibility.test.ts utils/characterCard.test.ts utils/sanitize.test.ts utils/streamPreview.test.ts
```
