# 音乐「发现」与评论、响应原文抓包、构建水印与决策模型 MCP 筛选

本文件包含四组相互独立的功能/基础设施定制，各使用清晰、稳定的二级标题（`##`），按需定位对应章节即可。

---

## 一、音乐「发现」页、歌曲评论区与乐评转发

### 当前有效行为与用户要求
- **入口布局（久拍板）**：不新增底部导航栏，保留 `My Cloud` 原有「每日推荐」一键开播与底部迷你播放器；在右上角搜索图标旁加「发现」指南针按钮（搜索页顶部同样保留入口）。
- **「发现」页内容**：问候语 + 搜索框、每日推荐卡片（点卡片进完整列表挑歌、点 ▶ 播全部）、为你推荐歌单（已登录走 `recommend/resource`，未登录或为空回退 `personalized`）、排行榜（`toplist/detail` 含前 3 首预览）、实时热搜（`search/hot/detail`，点击直接跳搜）。
- **歌曲评论区与转发**：仅网易云歌曲播放页「喜欢」旁显示「评论」按钮（本地音乐与写歌生成不显示）；支持「最热 / 最新」切换与加载更多（仅读不放发评论输入框，代理仅放行读评论）；每条评论可点击「转发」选角色（可附一句附言），发出乐评卡片后**直接跳进与该角色的私聊界面**。
- **通道复用**：复用 `music_card`（`metadata.intent = 'comment_share'` + `metadata.comment`），不新增 `MessageType`，自动兼容白框美化、备份恢复与 AI 上下文/记忆归档（`utils/messageFormat.ts` 同步序列化）。
- **代理白名单避坑（已真机验证）**：原作者默认公共代理（`proxy.friedsully.com`）已收窄网易云接口白名单，仅放行原版所用接口，会拦截本模块的推荐歌单（`recommend/resource`、`personalized`）、排行榜（`toplist/detail`）、实时热搜（`search/hot/detail`）与歌曲评论（`comment/music`）并返回 `HTTP 404`。若出现上述报错，须基于本仓 `worker/index.js` 自建 Cloudflare Worker（指向自建 `api-enhanced` 解析后端），再填入 **音乐 → 设置 → 服务地址**（仅作用于音乐，不影响系统全局网络代理）。为防公开暴露滥用，文档内不记录具体自建地址。

### 关键文件与定位关键词
- **关键词**：`musicDiscoverHelpers`、`comment_share`、`NeteaseDiscoverPage`、`SongCommentsModal`、`onComments`、`onOpenDiscover`
- **新建文件**：`apps/music/musicDiscoverHelpers.ts`、`apps/music/NeteaseDiscoverPage.tsx`、`apps/music/SongCommentsModal.tsx`、`utils/musicDiscoverHelpers.test.ts`
- **既有上游接线点**：`context/MusicContext.tsx`（5 个接口包装）、`apps/music/MusicUI.tsx`、`apps/music/NeteaseProfilePage.tsx`、`apps/MusicApp.tsx`、`components/chat/MessageItem.tsx`、`utils/messageFormat.ts`

### 验证方法
```bash
pnpm vitest run utils/musicDiscoverHelpers.test.ts
```

---

## 二、「本次发送统计」响应原文抓包（含 MCP 与语音字幕条定论）

### 当前有效行为与设计原因
- **目的**：手机端无浏览器控制台，抓包补上响应侧原文后可分辨「模型没说」与「说了但未显示出来」。
- **为什么抓在 `context/OSContext.tsx` 而不是 `utils/safeApi.ts`**：`safeApi.ts` 的 `data` 是 SSE 拼装后的对象，拼装本身若丢内容从结果看不出来；在 `OSContext.tsx` 全局 fetch 拦截器中复用 `usageClone.text()` 读取未经加工的原始响应体，无额外开销，且流式与非流式走同一条路，覆盖全部 `/chat/completions`。
- **核心实现约束（不可重构掉）**：
  1. `buildApiResponseCapture()` 只看响应文本自身形态（`data:` 开头判 SSE、`{`/`[` 判 JSON），**不信请求里的 `stream` 参数**（反代常无视该参数）；
  2. 思考链收齐三种方言（`reasoning_content` / `reasoning` / `thinking`）及 Anthropic 分块数组，口径与 `safeApi.ts` 的 `SseAssembler` 对齐；
  3. 解析失败退化为原文照存；抓包逻辑独立 `try`，不得拖垮 usage 统计回填；
  4. 单段上限 20 万字符（`RESPONSE_CAPTURE_TEXT_LIMIT`），防撞 IndexedDB 配额；
  5. 复用既有 `API_REQUEST_CAPTURE_ARMED_KEY` 一次性开关与 `ApiRequestCapture.response` 可选字段（兼容旧记录）。
- **隐私红线**：响应原文含完整回复内容，导出 txt 分享时他人可见，面板与导出文本均已标注。开关一次性、抓完自动关，**绝不改成默认长期开启**。

### 关键文件、定位关键词与验证
- **关键词**：`buildApiResponseCapture`、`RESPONSE_CAPTURE_TEXT_LIMIT`、`API_REQUEST_CAPTURE_ARMED_KEY`、`rawResponseText`、`CaptureResponseView`
- **新建文件**：`utils/apiResponseCapture.test.ts`
- **既有接线点**：`utils/apiCallLog.ts`、`context/OSContext.tsx`、`components/settings/ApiCallLogModal.tsx`
- **验证**：`pnpm vitest run utils/apiResponseCapture.test.ts utils/apiCallLog.test.ts`

### 已知上游现象定论（久已确认放着不动，切勿重复排查或擅自修改）
1. **MCP 调不动不是二改改坏的**：历史逐文件核对 MCP 全链路与上游零差异；发现上游 `hooks/useChatAI.ts` 的 MCP 文本兜底未用 `extractAssistantText` 兜空 `content` + `reasoning_content`（情绪评估条用了），久决定不动、等上游自修。今后若再问起，直接说明已查实并非二改引入，可用响应抓包看字段定位渠道问题。
2. **ElevenLabs 语音同步字幕条不是 bug**：`components/voice/StreamingVoiceBar.tsx` 在 `apiConfig.ttsProvider === 'elevenlabs'` 时于聊天上方出现逐字点亮绿框条，属上游自带功能，聊天无单独开关。久选择先保留不改上游代码。

---

## 三、Cloudflare Workers 构建水印识别

### 当前有效行为与原因
- **背景**：Cloudflare Workers Builds 注入的环境变量是 `WORKERS_CI_BRANCH` / `WORKERS_CI_COMMIT_SHA`（而非 Pages 的 `CF_PAGES_BRANCH`）；未识别时 CI detached HEAD 会落到字面量 `'HEAD'`，导致在 Workers 部署 `master` 也在右下角显示开发水印。
- **当前改动**（`vite.config.ts` 仅两处各加一行）：
  - `readBranch()` 增加 `if (process.env.WORKERS_CI_BRANCH) return process.env.WORKERS_CI_BRANCH;`
  - `readCommit()` 增加 `if (process.env.WORKERS_CI_COMMIT_SHA) return process.env.WORKERS_CI_COMMIT_SHA.slice(0, 7);`
- **定位关键词**：`WORKERS_CI_BRANCH`、`WORKERS_CI_COMMIT_SHA`（**不与其他自定义功能共享关键词，同步上游时务必单独核对 `vite.config.ts`**）。
- **退路（若未来不再维护）**：删掉两行回归上游，让 Workers 部署者在构建期环境变量（Build，而非运行时）配置 `VITE_HIDE_BUILD_BADGE=1`。久此前明确选择保留这两行代码以便利后续 fork。

---

## 四、决策模型按服务器筛选 MCP 工具按需发送

### 当前有效行为与用户确认规则（2026-12-30 真机验收合入 `master`）
- **背景与目标**：原版只要启用了 MCP 服务器，普通闲聊也会每轮全量发送全部工具定义（消耗大量 token 且触发 `toolModeActive` 强制关闭思考链）。接入决策模型后，在发给主 AI 前先按**服务器**粒度做一次是非题预筛，闲聊时省略全部 MCP 定义（0 工具 token，且保留思考链与群聊/协同流式），需要时只带命中的服务器。
- **两个开关的分工（用户已确认）**：
  - **「设置 → MCP → 管理」里的服务器开关**：关掉即始终不发、决策模型也不询问。
  - **「设置 → API 配置 → 决策模型」里的「MCP 工具按需发送」开关（`mcpTools`，默认开启）**：开 = 由决策模型按服务器筛选；关 = 停用筛选、退回原本的「只要 MCP 开着就全量发送」。
- **筛选策略与安全回退**：
  - 每轮最多发 1 次决策请求，每台对该聊天可见的已启用服务器占 1 道是非题（附紧凑工具摘要与防提示词注入说明，私聊与记忆召回并行，群聊轮询模式整轮仅问 1 次并与自定义 App 读取并行）。
  - 放行阈值偏宽松：`MCP_SERVER_INCLUDE_THRESHOLD = 0.30`（宁可多带、尽量不漏；如后续真机反馈漏带或误带可直接微调该常量）。
  - 超时 1.5 秒（`MCP_DECISION_TIMEOUT_MS`）、未配置决策模型、演示模式、用途开关关闭、网络失败、返回空答案或单题未答时，一律保守回退保留原服务器。
- **覆盖范围与暂不改动边界**：
  - 已接入：**私聊**（本地路径）、**群聊**（导演模式与轮询模式）、**协同工作**。
  - 暂不动：**主动消息 2.0 云端即时对话与定时主动消息**（`timelyByWorker: true` 不经前端筛选，Worker 侧维持原样，后续按需再评估）；内置瑞幸/麦当劳/小红书客户端保持原样。
- **备份与统计约束**：
  - `mcpTools` 存于既有 `apiConfig.decisionApi.uses` 白名单，自动随主配置备份导入导出，老备份缺省按开启生效。
  - 冷启动快照 `decisionModelUses` 受隐私守卫单格 ≤ 12 字符限制，四个用途全开时记为 `'全开'`（其余组合拼接，最长 10 字符）。

### 关键文件、定位关键词与验证
- **关键词**：`filterMcpServersByDecision`、`MCP_SERVER_INCLUDE_THRESHOLD`、`mcpTools`、`activeMcpServers`
- **新建文件**：`utils/mcpDecisionFilter.ts`、`utils/mcpDecisionFilter.test.ts`
- **既有上游接线点**：`types.ts`、`utils/decisionApi.ts`、`utils/apiConfigNormalize.ts`、`components/settings/DecisionModelSettings.tsx`、`utils/analyticsSnapshot.ts`、`utils/analyticsSnapshot.test.ts`、`utils/decisionAnalytics.ts`、`utils/decisionAnalytics.test.ts`、`utils/sullyHelpSettings.ts`、`utils/mcpToolBridge.ts`、`utils/chatRequestPayload.ts`、`hooks/useChatAI.ts`、`utils/groupChat/mcp.ts`、`apps/GroupChat.tsx`、`features/collaboration/engine.ts`
- **验证**：`pnpm vitest run utils/mcpDecisionFilter.test.ts utils/decisionApi.test.ts utils/decisionAnalytics.test.ts utils/analyticsSnapshot.test.ts utils/apiConfigNormalize.test.ts utils/mcpClient.test.ts utils/chatRequestPayload.test.ts utils/collaborationMcp.test.ts`
