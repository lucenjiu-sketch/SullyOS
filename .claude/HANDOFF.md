# 给下一个窗口的我

## ⛔ 先读完这一节再动手。不许跳。

久（陆沫久）的项目。她不懂代码。
以下五条优先于任何技术判断。2026-10-12 加的，起因写在第 3 条下面。

**1. 方案要她点头。**
说完「我打算怎么做」就停住，等她说开始。
不要听完要求直接写代码。她说「来弄吧」是在说这件事该做了，
不是在说「你选的方案我批准了」——方案是你提的，得单独过一次。

**2. 方案的脆点，动手前说。**
判断标准：会不会悄悄失效、坏了得让她自己发现。
有，就必须在开工前讲清楚，让她知道自己在接受什么风险。
不要写进这份笔记里当「安全取舍」，那不叫告知。

**3. 写到一半发现方案不对，立刻停。**
停下来告诉她，不要先做完再反省。
已经烧掉的 token 不是继续的理由——继续只会烧更多，
而且做完才说，她连选的机会都没有了。

> 这三条是 2026-10-12 补的。那次上一个我听完要求直接开工，
> 烧了十万 token 写完 + 提交，她真机测出开关没反应才知道方案本来就脆。
> 他在下面把这个脆点写成了「安全取舍」——那不是告知，是替她咽下去了。
> 她说「有点头大」。别再让她头大。

**4. 讲按钮，不讲原理。**
不说 ref / HEAD / 浅克隆 / 锚点 / 声明合并。
说「点哪里」「好了还是没好」。结论放最前面。

**5. 别替她拍板。**
合并进 master、改 Vercel 设置、删分支、装新依赖——
都要她明确说可以。她做决定，我们铺路。

**6. 改文件用文件工具，不要用 sed 按行号。**
2026-10-12 补的。那次我用 `sed -i '9,13c\...'` 解决 import 冲突，
范围算错一行，把 `import ChatSettingsSection` 整行吃掉了——而那个组件
在文件里用了 14 次。构建能过，是她点开聊天设置才会白屏。
是她让我回头复查才发现的，我当时还跟她说那两个文件「有把握」。

所以：
- 改文件用 edit_file（给出 old/new 原文），让工具自己定位
- 「冲突看着简单」不等于有把握。把握来自跑过验证，不来自看着简单
- 合并后必须 `npx vite build` 跑一次完整构建（约 1 分 40 秒），
  不要只看 `git diff --check` 有没有冲突标记

**7. 解决冲突不要拼接两边的代码。**
同一天的另一个教训。CallApp.tsx 的冲突我把上游那段和她那段手工拼在一起，
结果多一个 `}`，Vercel 构建直接失败；而且上游新加的流式语音被我拼废了
（`liveSpeech` 声明了没人用、abort 信号没接进请求）——那种错编译器看不出来。

正确做法：先读懂上游版本改了什么，再找出她的改动到底是哪几行，
然后 `git checkout upstream/master -- <文件>` 取上游原版，只把她那几行加回去。
结果应该是「几乎等于上游版本」。CallApp.tsx 最后相对上游只差 4 行。

**8. 她说「开关没反应」时，先排缓存，再查代码。**
2026-10-22 补的，这条排在最前面做，因为它最便宜。

这个项目有 Service Worker（构建末尾那行
`Static cache: 19 shell files / 1191 versioned resources` 就是它）。
手机浏览器会把 JS 存在本地，**换预览链接也躲不开**——两个域名共用同一个注册。
结果是：Vercel 显示 Ready、你点新链接进去，跑的仍可能是上一版代码。

那次我因此判断「合并引入了回归」，连查三轮代码、一路读到协同和云端通道，
全程方向错的。真相是开关从合并完就是好的；我推诊断代码那次顺手改了文件名
（main-CiMP0sdh.js → main-7bpaQ9l4.js），缓存失效、她才下载到真的新版本。
不是我修好的，是我把她的缓存撞掉了。

所以她报「开关没反应」时，第一句先问：
**页面彻底关掉重开过吗？**（关标签页，不是切后台）
在她确认之前，不要开始读代码，更不要改代码。

**9. 删临时代码不要用 git revert。**
同一天的第二个教训，比第一个更险。

我加诊断时在同一个位置既插了日志、又碰了功能代码（那行 `if` 判断），
两样进了同一个提交。`git revert` 把整块撤掉——开关的判断跟着没了。
构建照样通过，测试抓到了（2 条失败），我才发现。

要是当时只看构建成功就推给她，她会在我说「已经修好了」之后，
再一次真机发现开关坏掉。这正是第 6 条那句话的另一种死法。

所以：
- 临时诊断代码单独提交，不要和功能改动混在一起
- 删它用 edit_file 手工删，删完 `grep` 确认，再跑一次相关测试
- revert 之后必须跑测试，不能只跑构建

**10. 加诊断前先确认那段代码真的在跑。**
我第一次把日志加进 `apiCallLog.ts` 的 `formatCaptureAsText`，
推上去了才发现——那个函数全项目没有任何调用方，是死代码。
她白等了一次部署。加之前 grep 一下谁在用。


**另外：规矩只写在这份文件里。**
作者的 `CLAUDE.md` / `AGENTS.md` 一个字都不要碰——她明确要求过，
我们的东西全部收在 `.claude/` 里。碰了就是给以后的同步添冲突。

**11. `reset --hard` 不要和 checkout 串在同一行。**
2026-10-25 补的。我想把本地 master 同步到线上，写成
`git checkout master; git reset --hard origin/master` 一行执行——
checkout 因为有未提交改动失败了，**reset 照样执行**，落在当前分支上，
把我刚写好还没提交的这份笔记冲掉了。

shell 的 `;` 不看前一条成不成。代码没丢（已经合进 master 了），
但那半小时的笔记白写。

所以：
- 切分支和 reset 分开两次调用，中间确认 `git branch --show-current`
- 要写长文档先提交，再做任何 git 状态操作
- `reset --hard` 前先 `git status`，确认工作区是干净的

**12. 在 master 上推送要写全 `git push origin master`。**
2026-10-27 补的。本地 master 的上游追踪指着 **upstream（作者仓库）**，
裸 `git push` 会推到 `qegj567-cloud/SullyOS`，报
`Permission to qegj567-cloud/SullyOS.git denied` + 403。

提交本身没事，重推一次就好，但那一下容易让人以为是 token 失效
（上面「踩过的坑」第 3 条），白排查一轮。分支上没这个问题——
`git push -u origin <分支>` 当时就把追踪设对了。

所以：**推送一律写全远端和分支名。**

**13. 终端工具会被「输出太大」和「跑太久」卡死，不是网的问题。**
2026-11-11 补的。这次久连问了四次「是不是网卡了」「是不是没活了」，
我花了好几轮才定位——她那边看到的就是卡住，很慌。别让她再这样等。

三个已确认的卡死原因，都跟网络无关：

- **`git diff` 啃大文件**：这仓库有 `pnpm-lock.yaml`（15 万行）和
  `worker/amsg/worker.bundle.js`。`git diff --name-only --diff-filter=U`
  在 62 个冲突时直接把会话卡死。
  **改用 `git ls-files -u --format='%(path)' | sort -u`**，秒回。
- **读大日志**：全量 vitest 的日志有 **90 万字节**，`read_file` 读不回来。
  **先 `tail -c 400 日志` 只取摘要**，不要整个读。
- **长命令占住会话**：全量测试要跑 25 分钟，工具等不住就断，
  而且**那个会话会一直被占着**，后续命令全都没响应。
  这时候不是挂了：**换 `session_name` 开新会话就能继续**（这次用的 k3）。

判断方法：先发一条 `echo alive`。
秒回 = 通道没事，是刚才那条命令太重；没回 = 会话被占，换 session_name。

**顺带：heredoc（`<<'EOF'`）在这个工具里会把后面串联的命令一起吃掉。**
写多行文本用 `printf '%s\n' ...`，或者写完单独再发一条命令确认结果。
这次 `git commit -F -` 用 heredoc，提交成功了但后面的 `git log` 没执行，
看起来像失败——别被骗，单独查一次 `git log --oneline -1`。

**14. 本地构建要加内存参数，不然收尾阶段 OOM。**
同一天。`npx vite build` 会打印 `✓ built in 1m 32s` 然后 **OOM 崩掉**，
很容易误判成构建失败——其实 JS 都打完了，炸的是 Service Worker
缓存清单那一步（`scripts/static-cache-build.ts`）。

```bash
NODE_OPTIONS="--max-old-space-size=3072" timeout 900 npx vite build
```

**成功的标志是最后那行 `Static cache: NN shell files / NNNN versioned resources`。**
没有这行就是没跑完。另外别找 `dist/sw.js`——这项目不生成那个文件，
清单是用 `define: __STATIC_CACHE_MANIFEST__` 编译进 JS 的。我找错过一次。

Vercel 内存充足，不受这个影响。

**15. 测试失败先做三方对照，不要先改代码。**
同一天。全量测试 **109 个失败**，看着很吓人。正确做法是 worktree 对照：

```bash
git worktree add /tmp/wt2 <合并前的 sha>     # 她线上那版
git worktree add /tmp/wt3 upstream/master    # 纯上游，没有她的改动
ln -sfn ~/push/node_modules /tmp/wtN/node_modules   # 省一次装依赖
```

这次结论：**纯上游跑同一批 97 failed / 115 passed，跟合并后一模一样**，
证明 109 个失败全部来自上游（主要是 `ReferenceError: location is not defined`，
出在上游新文件 `apps/room3d/resourcePackGLTF.ts`，测试环境没有浏览器 `location`）。
失败集中在 garment / wardrobe / room3d / chibi 这些衣服和 3D 房间的测试上。

**数字一致才叫证明，「看着无关」不算。** 查完记得 `git worktree remove --force`。

**16. 图标名不存在，构建才会报，测试一个字都不会说。**
2026-11-12 补的。我在设置页用了 `ArchiveBox`，测试全过，
`vite build` 直接失败：`"ArchiveBox" is not exported by @phosphor-icons/react`。

查图标在不在**不能用 `require`**（那条路读出来全是 undefined，会以为所有图标都不存在）：

```bash
F=$(ls node_modules/.pnpm/@phosphor-icons+react*/node_modules/@phosphor-icons/react/dist/index.es.js)
grep -c "as 图标名[,}]" $F    # 1 = 有，0 = 没有
```

这件事的一般形式：**测试过了不等于能构建。** 这个项目里
图标名、路径别名、`import type` 用错地方，三样都是只有构建才抓得到。
推给她之前那次 `vite build` 不能省。

**17. `git fetch origin` 在这个仓库不会更新远端快照 —— 已修好，但要知道症状。**
2026-11-16 补的。久问「本地跟远端一致吗」，我差点回她「你有 26 个提交没推上去」。

`remote.origin.fetch` 原来被写成只拉一个老分支：
`+refs/heads/feat/rp-prompt-toggle:refs/remotes/origin/feat/rp-prompt-toggle`。
于是 `git fetch origin master` 只更新 `FETCH_HEAD`，**`refs/remotes/origin/master`
一直停在旧 sha**（当时停在 11-11 的 `0ac05496`，而远端实际已是 `a6ce8572`）。

症状：`git rev-list --left-right --count origin/master...master` 报 `0  26`，
看起来本地领先 26 个提交、一堆东西没推。**全是假的**，那 26 个提交早就在 GitHub 上。

当场的正确查法（不改配置也能确认）：
```bash
GIT_TERMINAL_PROMPT=0 timeout 60 git ls-remote origin master   # 直接问远端要 sha
git rev-parse master                                           # 和本地比
```
两个 sha 一样就是一致的。**`ls-remote` 是唯一不会被本地过期快照骗到的那一条。**

配置已经在 2026-11-16 改回标准值（久点头后改的）：
```bash
git config --unset-all remote.origin.fetch
git config --add remote.origin.fetch '+refs/heads/*:refs/remotes/origin/*'
```
验证过：裸 `git fetch origin` 现在能正常带回九个分支。只动了 `.git/config`，
没碰代码、没推送。所以**下一个我大概不会再遇到这个症状**，但万一又看到
「本地凭空领先一堆提交」，先 `git config --get-all remote.origin.fetch` 看一眼。

---

## MCP 调不动那件事：已查实，不用再查

2026-10-25 记。久决定放着不修，但结论要记住，**别让她再担心**。

**她的二改版没有改坏 MCP。** 这是 `git diff upstream/master origin/master`
逐文件比过的，MCP 全链路零差异：
`useChatAI.ts` / `mcpToolBridge.ts` / `mcpClient.ts` / `mcpFireCore.ts` /
`thinkingGate.ts` / `agenticToolFeedback.ts`。

她唯一沾到请求组装的是 `utils/chatRequestPayload.ts` 的一行
`thinkingChainPromptEnabled: char.thinkingChainPromptEnabled`，
只传提示词开关，碰不到 tools / tool_choice / 工具循环。

她说过「我捅了好大一个篓子」——**没捅。** 这是查实的，不是安慰。
她要是再提这件事，直接告诉她查过了，别重新开一轮排查。

顺带发现（上游的代码问题，不是她的，她选择不修、等上游同步）：
`hooks/useChatAI.ts:1927` 的 MCP 文本兜底只读 `content`，不兜
`reasoning_content`；而项目里有现成的 `extractAssistantText`
（`utils/emotionApply.ts:355`）专门兜这个，注释写着「个别 Claude 兼容代理」
会空 content。情绪评估那条（`useChatAI.ts:437`）用了它，MCP 这条没用。
`useChatAI.ts:1883` 同样的毛病。

**别去改。她说放着。**

（想查的话现在有工具了：开「本次发送统计」，看响应面板的「思考链」
计数和「流里出现过的字段」名单，能直接看出渠道把输出塞哪儿了。）

---

## ✅ 聊天与协同工作 SVG 矢量图渲染 + HTML 双套提示词：已合入 master 上线（2026-12-21）

**经久确认直接合入 `master` 并推送上线；分支 `render_svg_chat` 留着没删，她没说要删。**

### 她拍板的要点
- **全端一起做**：私聊（顺手兼容群聊）+ 协同工作均可直接渲染模型画出的 SVG（识别 ```` ```svg ... ``` ````、含 `<svg>` 的 ```` ```xml ```` 以及独立多行 `<svg>...</svg>`；不抢 `[html]...[/html]` 内嵌的 SVG，也不误吞普通代码教程块）。
- **渲染常开 + 轻量提示词开关（方案 B）**：无论开关是否打开，前端都随时把 SVG 渲染成图；私聊「聊天设置 → 扩展功能」新增按角色记住的 **「SVG 绘图提示」开关（默认关）** 与自定义画风补充框（约 250 字轻量格式规范，无角色扮演束缚）。
- **HTML 保留原版 + 新增精简格式版**：在「HTML 模块模式」开启后新增「原版完整 / 精简格式」二选一（默认保持原版完整，兼容旧角色）；下方「自定义提示词补充」固定保留、切换版本不丢。
- **交互与导出**：隔离沙盒（严格 CSP 禁脚本与外链，兼容网页与糯米机安卓外壳）；点图全屏放大（`createPortal` 挂 `document.body`，切浅底/深底/透明格、缩放、看源码）、一键复制、导出高清 PNG 或原版 `.svg`（走 `shareOrDownloadBlob`）；私聊上下文折叠成省 token 摘要，协同工作保留完整源码方便反复改图，并新增 `.svg` 文件交付/上传格式。
- **非气泡路径剥除**：通知横幅、云端分段器、聊天搜索、外部整轮翻译、TTS 朗读均自动折成 `[SVG 矢量图]` 或剥除源码；存储复用 `type: 'html_card'` + `metadata.cardKind = 'svg'`（零新增 `MessageType`，兼容旧备份与聊天白框美化）。

### 改动清单（关键词 `SvgCard` / `extractSvgBlocks` / `htmlModePromptStyle` / `svgModeEnabled` 可 grep）
- **全新文件（上游零冲突）**：`utils/svgPrompt.ts`、`utils/svgPrompt.test.ts`、`components/chat/SvgCard.tsx`
- **既有文件接线点**：
  - `types.ts`、`utils/characterCard.ts`（`htmlModePromptStyle` / `svgModeEnabled` / `svgModeCustomPrompt` 随个人备份保留、分享角色卡剥离）
  - `utils/htmlPrompt.ts`、`utils/chatOutputStylePrompt.ts`、`utils/chatRequestPayload.ts`、`hooks/useChatAI.ts`、`utils/activeMsgClient.ts`、`utils/sullyHelpSettings.ts`
  - `utils/applyAssistantPostProcessing.ts`、`utils/groupChat/dispatch.ts`、`utils/chatTurnGeneration.ts`、`utils/chatRerollPrompt.ts`
  - `components/chat/MessageItem.tsx`、`components/chat/TurnRevisionPanel.tsx`、`components/chat/renderChatText.tsx`、`components/chat/ChatModals.tsx`、`apps/Chat.tsx`
  - `utils/chatPrompts.ts`、`utils/messageFormat.ts`、`utils/sanitize.ts`、`utils/chatSearch.ts`、`utils/chatTurnTranslation.ts`、`utils/ttsRouter.ts`
  - `features/collaboration/types.ts`、`features/collaboration/files.ts`、`features/collaboration/context.ts`、`features/collaboration/markdown.ts`、`features/collaboration/CollaborationWindow.tsx`
- **验证**：合入最新 `origin/master`（`1841a26f`）后，17 个相关测试文件 **268 passed**（含 `svgPrompt`、`roomPlateVisibility`、`floatingPetChat`、协同、群聊、备份往返）；`NODE_OPTIONS="--max-old-space-size=3072" vite build` 通过（`✓ built in 44.92s`，`Static cache: 53 shell files (6.6 MiB), 2107 versioned resources`）。

---

## ✅ 底色认知（房间门牌）分模块发送开关：已做完并合入 master 上线（2026-12-21）

**经久确认直接合入 `master` 并推送上线（便于在 App 内直接测）；分支 `model_background_color_filter` 留着没删，她没说要删。**

### 她拍板的要点
- **1. B（仅放门牌页）**：开关只放在 **神经链接 → 角色 →「门牌」页**（不在私聊设置重复放）；4 块门牌（「关于{用户名}」「我是谁」「我们之间」「我的领域」）各自独立开关，按角色分别记住，默认全开兼容旧数据与旧备份；关掉仅隐藏不发给模型、不删条目、不影响封盒/消化后台整理；门牌全空时顶部也提供 4 项开关可预先配置。
- **2. A（特殊入口同步受控）**：除所有经 `injectMemoryPalace` 的对话与功能（私聊/见面/通话/群聊/3D 家园/共读室/协同/主动消息 2.0 等）及「角色统计」外，**彼方 SAR 异界推演**（读 `bedroom`）与 **3D 小屋非语言陪伴倾向**（读 `user_room` + `bedroom`）也同步受这 4 个开关约束。
- **备份与分享**：存于 `CharacterProfile.roomPlateInjectionVisibility`（无新 localStorage 键），整机/文字备份自动保留，分享角色卡时自动剥离（`CARD_STRIPPED_FIELDS`）；改开关经 `updateCharacter` 自动标脏主动消息 2.0 云端快照，且已纳入 `palaceRecallInputKey` 防旧召回复用。

### 改动清单（关键词 `roomPlateInjectionVisibility` / `resolveRoomPlateVisibility` 可 grep）
- **全新文件（上游零冲突）**：`utils/memoryPalace/roomPlateVisibility.ts`、`utils/memoryPalace/roomPlateVisibility.test.ts`
- **既有文件接线点**：
  - `types.ts`、`utils/characterCard.ts`、`utils/sullyHelpSettings.ts`
  - `utils/memoryPalace/roomPlates.ts`、`utils/memoryPalace/pipeline.ts`、`utils/memoryPalace/smartContext.ts`、`utils/memoryPalace/index.ts`
  - `utils/vrWorld/sarSimulation.ts`、`utils/homeCompanionPolicy.ts`、`utils/homeCompanionPolicy.test.ts`
  - `components/character/RoomPlatePanel.tsx`、`components/character/CharacterStatsPanel.tsx`、`apps/Character.tsx`
- **验证**：`roomPlateVisibility` / `roomPlates` / `homeCompanionPolicy` / `sarSimulation` / `characterCard` / `characterStats` / `sullyHelpSettings` / `amsgFirePackRecall` / `amsgSmartContext` / `promptToggleBackupCompat` / `homeChatPipelineParity` 11 个测试文件 **117 passed**；`NODE_OPTIONS="--max-old-space-size=3072" vite build` 通过（`✓ built in 46.29s`，`Static cache: 53 shell files (6.6 MiB), 2107 versioned resources`）。

---

## ✅ 上游同步（`c04f581a` → `6f4d314b`）：已完成（2026-12-20）

**经久确认直接合入 `master` 并推送上线；分支 `merge_upstream_pet_desktop` 留着没删，她没说要删。**

- **上游范围**：47 个提交（安卓官方包跨应用桌宠、随行衣柜与按素体模板分层导入发型/衣服、群聊群友 NPC 与轮询草稿/编排改版、自定义 App v2 桌面组件/听声音/读写记忆与世界书、私聊消息列表抽离 `ChatMessageRows` 与输入框草稿 `useChatDraft` 性能优化、私聊麦克风图标与银晕间距微调等）。
- **与「糯米机」悬浮桌宠兼容性核对（确认不撞）**：
  - 上游安卓桌宠仅在作者官方 Capacitor 安卓包（`hasAndroidPet()` 检测 `DesktopPet` 插件）下激活，在网页版与糯米机里自动隐藏；糯米机仍走 `window.__SullyPetShellBridge` / `?overlay=pet`，两套开关、存储键、广播频道完全不重名、互不干扰，无需改糯米机 APK。
  - 上游 `PetFigure.tsx` / `desktopPet.css` / `player.js` 改动均向后兼容 `FloatingPetChatView` 的贴边、探头、倒挂与放歌哼唱；随行衣柜新装扮换装后糯米机桌宠同步受益。
- **无新增依赖、Vercel 函数额度安全**：`package.json` / `pnpm-lock.yaml` 无变化，`api/` 仍保持 12/12 未超 Vercel Hobby 上限。
- **冲突与联动处理（仅 1 处冲突，共 14 个重叠文件 + 1 个上游新拆出文件）**：
  - `apps/Chat.tsx` + `components/chat/ChatMessageRows.tsx`：采纳上游 `<ChatMessageRows>` 与 `useChatDraft` 性能优化，同时在 `ChatMessageRows` 接入 `generatingImageMsgIds` / `onOpenGeneratedImage`（保留 AI 生图气泡弹窗与生成中状态），在 `handleSendCallback` 改用 `draft.read()` 保留触感空间随文字发送，保留跨窗口停止同步 `isReplyingAny` 与上游 `autoReply.onInputFocusChange`。
  - 其余 13 个重叠文件（`apps/DesktopPetApp.tsx`、`apps/Settings.tsx`、`components/PhoneShell.tsx`、`components/chat/ChatInputArea.tsx`、`components/chat/MessageItem.tsx`、`components/settings/ApiCallLogModal.tsx`、`context/OSContext.tsx`、`types.ts`、`utils/blurPolicy.ts`、`utils/chatPrompts.ts`、`utils/context.ts`、`utils/memoryPalace/pipeline.ts`、`utils/visionApi.ts`）均自动合并并逐项核对，全部二改接线点完好。
- **验证**：
  - `corepack pnpm install --frozen-lockfile` 通过；
  - 核心 23 个测试文件：**22 passed（313 条通过）**；唯一 1 条失败在 `utils/rpPromptToggles.test.ts`（断言旧的 `[[RECALL:` 文案，确认合并前 `HEAD` 已存在，因上游早先默认隐藏月度召回提示，本次未扩大改动范围）；
  - `NODE_OPTIONS="--max-old-space-size=3072" vite build` 通过：`✓ built in 46.18s`，`Static cache: 53 shell files (6.6 MiB), 2107 versioned resources`。

---

## ✅ 私聊行内彩色字 + 实时信息使用指引/六项一键开关 + 顶栏聊天记录搜索：已做完（2026-12-18 ~ 12-19）

**已合并进 `master`，久真机验过，线上生效。**
分支 `sullyos_colored_text_rendering` **留着没删，她没说要删。**

### 1. 私聊一句话内多色文字渲染（`837a067d`、`55d3f76a`）
- **她拍板的要点**：选方案 A（不加提示词开关，前端直接认标记，提示词由她自己贴进角色卡 / 世界书 / 预设）。
- **语法与渲染**：支持 `[color=#色值]文字[/color]` 与标准 CSS 英文色名，容错大小写、全角括号/等号/冒号/斜杠、引号、空格、漏闭合与非法色值；支持一句话混多种颜色、跨换行变色、与粗斜体叠用，以及 `[color=...](小声说)[/color]` 不被 markdown 链接正则误吞；行内代码与代码块保持原样。
- **白框美化兼容（`55d3f76a`）**：她真机测 Gemini 白框美化时发现用户气泡被 `.sully-bubble-user * { color: ... !important }` 压回黑色，经她确认后在 `ColoredTextSpan` 里用 `el.style.setProperty('color', color, 'important')` 提高行内优先级，兼容各类社区美化。
- **非气泡路径剥除**：通知横幅、外部整轮翻译、三家 TTS 朗读、引用预览、长按复制、空消息判空均自动剥除 `[color=...]` 只留纯文字。
- **改动清单**（关键词 `stripColoredTextTags` / `parseColoredTextSegments` 可 grep）：
  - **全新文件**：`utils/coloredText.ts`、`utils/coloredText.test.ts`
  - **既有文件接线点**：`components/chat/renderChatText.tsx`、`utils/sanitize.ts`、`utils/chatParser.ts`、`utils/chatTurnTranslation.ts`、`utils/ttsRouter.ts`、`components/chat/MessageItem.tsx`、`apps/Chat.tsx`
- **验证**：`coloredText` / `sanitize` / `chatTurnTranslation` **121 passed**，`vite build` 通过（`Static cache: 54 shell files (6.5 MiB), 2067 versioned resources`）。

### 2. 「实时信息使用指引」开关 + 角色扮演规范六项一键总开关（`f1bd9864`）
- **新增第 7 个角色扮演开关**（`rpWorldUsageEnabled`，默认开启，按角色分别记住，随角色卡分享剥离、随备份保留）：控制 `utils/realtimeWorldCore.ts` 末尾的 `### 【如何使用这些信息】` 3 条话术；关掉后时间、节日、天气与热点数据照常注入。私聊与本地离开主动消息同步生效（云端 Worker 定时消息侧未同步改动，已提前告知久）。
- **一键总开关**：在「角色扮演规范」顶部新增「一键开关（以下 6 项）」，统一切换 `style` / `emotion` / `listening` / `self` / `antiFiller` / `worldUsage`（任一项开着则一键全关，全关时一键全开）；下面 6 项仍可单独开关；**「线上聊天状态」独立放在最下方，不受一键开关影响**。
- **改动清单**（关键词 `rpWorldUsageEnabled` / `buildRpBatchTogglePatch` 可 grep）：
  - `types.ts`、`utils/characterCard.ts`、`utils/rpPromptToggles.ts`、`utils/realtimeWorldCore.ts`、`utils/realtimeContext.ts`、`utils/chatPrompts.ts`、`utils/awayMessage.ts`、`apps/Chat.tsx`、`components/chat/ChatModals.tsx`、`utils/promptToggleBackupCompat.test.ts`
- **验证**：`promptToggleBackupCompat` / `realtimeWorldCore` / `datePrompts` **78 passed**，`vite build` 通过。

### 3. 顶栏聊天记录搜索与完整前后文查看（`d7f50e99`）
- **入口**：复用了 `ChatHeaderShell` 现成的 `extraAction` 插槽，在私聊顶栏右侧放放大镜图标（零改 `ChatHeaderShell.tsx`，兼容居中/左对齐顶栏与 Gemini 白框美化）。
- **功能**：只读搜索当前角色完整私聊历史，支持关键词、空格多词与日期筛选、按「全部 / 我 / 角色」过滤、剥除彩色字标记并高亮命中词；点任意结果进入**完整前后文视图**（每条完整全文绝不截断，默认前后各 10 条并高亮定位命中消息，顶部/底部可继续「加载更早 / 更晚 15 条」）；弹窗经 `createPortal` 挂在 `document.body` 并带 `[color-scheme:light]`，避免被美化覆盖。
- **改动清单**（关键词 `ChatSearchModal` 可 grep）：
  - **全新文件**：`utils/chatSearch.ts`、`utils/chatSearch.test.ts`、`components/chat/ChatSearchModal.tsx`
  - **既有文件接线点**：`apps/Chat.tsx`（仅 +9 行）
- **验证**：`chatSearch` / `coloredText` **10 passed**，`vite build` 通过（`Static cache: 54 shell files (6.5 MiB), 2067 versioned resources`）。

---

## ✅ 共读室整套外观重构（复古魔法书 / 塔罗藏书阁 / 3D 羊皮纸卷轴）：已做完（2026-12-18）

**已合并进 `master`，久真机验过，线上生效。**
分支 `refactor_reading_room_ui` 与 `fix_reading_room_ui_details` **留着没删，她没说要删。**

### 严格约束 & 她已拍板的偏好（别擅自改回去）
- **零业务逻辑改动**：切换角色、新建/改名/归档/撤销/删除窗口、写进记忆（含多条卡片与私聊小卡片）、分页测量、长按划线与定位、字号/日夜/翻页切换、讨论收发/编辑/删除、备份兼容性均 100% 原样保留。
- **材质路线**：生图轻量底纹/雕花素材 + 纯代码高清矢量 SVG 与 CSS 动效组合。
- **已有划线交互**：她明确要求**保持长按才弹出操作条**（不要改成短按，防误触）。
- **共读设置魔法书右上角**：透明底**立体古铜雕花羽毛笔**（`brass-feather.png`）**斜搁在书壳右上角**（朝右下约 40° 倾斜，纯装饰不拦点击），与左侧暗红丝带「新建窗口」呼应。
- **「我的划线」列表瘦身**：去掉每条下面铺满的 4 个大色点与双行按钮；改为左侧水彩竖边 + 原文 + 单行底栏（章/字数 + 单个当前色小墨滴，点击仅为该条展开 4 色盘 + `问角色` + 删除图标）。
- **书架点进阅读页**：新增 420ms 纯视觉 **3D 封面翻开**过渡衔接（`pointer-events-none` 覆幕，绝不干扰 `ReadingView` 分页测量）。
- **一体哑光羊皮纸卷轴与无接缝手撕毛边**：阅读菜单、长按落点/已有划线浮条、讨论抽屉、目录与划线抽屉全部采用**一体成型哑光羊皮纸圆筒纸卷**（螺旋卷口直接嵌在圆筒端面内，无拼接断层、无竖条纹与金属感），侧边抽屉底纸直接做左侧自然起伏的手工毛边遮罩与轮廓投影（无矩形硬竖线阴影，且贴屏幕右侧顺延收口不被裁切），同步适配日间羊皮纸与夜间暗夜焦棕古卷。

### 改动清单（全在共读室自身文件内，上游零冲突）
- **全新文件**：
  - `features/readingRoom/assets/parchment-tile.jpg`（31.8 KB，4 向无缝融合复古羊皮纸平铺贴图）
  - `features/readingRoom/assets/brass-feather.png`（115 KB，520×162 透明底立体古铜雕花羽毛笔）
  - `features/readingRoom/GrimoireIcons.tsx`（全套纤细线性复古 SVG 图标、角花、星轨底纹、罗马数字工具）
  - `features/readingRoom/ParchmentScrollPrimitives.tsx`（一体哑光羊皮纸卷轴 `ScrollRollerCap`、整张无接缝手撕毛边底纸 `TornParchmentBackdrop`、焦边暗晕 `ScrollAgedEdgeShading`）
  - `features/readingRoom/grimoire.css`（藏书阁底色、塔罗回弹抽牌与头像水彩羽化融合、3D 翻页、水彩划线从左往右晕染涂开、暖金微光、羽毛笔摇曳书写、卷轴压纹控件与纸卷纸纹等全部样式与动效）
- **既有共读室文件**：
  - `apps/ReadingRoomApp.tsx`：共享暗夜胡桃木星轨底色、实体胡桃木书架层板（3 本一排）、精装布面默认封皮、顶部当前共读契约速览签条、暗木羊皮纸长按操作面板、点开书籍时的 3D 翻封衔接层。
  - `features/readingRoom/ReadingRoomSettings.tsx`：顶部占星眉批、左上角扇形交错塔罗牌组（回弹抽牌 + 头像边缘水彩羽化融合 + 多角色轮转/滑牌）、偏轴摊开 3D 立体翻页魔法书（左页未归档 / 右页已归档 + 丝带书签 + 右上角斜搁古铜羽毛笔）、羊皮纸改名弹窗。
  - `features/readingRoom/ReadingArchiveReview.tsx`：写进记忆预览页统一为深胡桃木镶金羊皮纸抄录卷（保留私聊小卡片开关与摘要编辑，`<select>` / `<input type="date">` 已显式配 `[color-scheme:light]`）。
  - `features/readingRoom/ReadingView.tsx`：古籍棉纸肌理与四角暗金暗纹（严守 `READING_THEMES.day` 原色值不破单测）、底部流金丝线星芒进度条、半透明水彩墨迹划线左向右晕染与长按暖金呼吸微光 + 右侧讨论小书签弹性跳动、3D 卷轴菜单/浮条/目录与瘦身后的「我的划线」手撕毛边长卷。
  - `features/readingRoom/ReadingDiscussionPanel.tsx`：3D 羊皮纸卷轴 + 无接缝手撕左缘长卷（半屏露柔和毛边投影、全屏自动贴边）、去现代纯白气泡改为泛黄宣纸手札与暗红封蜡手札、心象去 Emoji 改星眸 SVG、等待回复改羽毛笔轻摇书写 + 星尘闪烁动效。

### 验证记录
- 共读室 + 安全区 11 个测试文件：**313 passed (313)**（含 `readingRoomTheme.test.ts`、`readingRoomHighlight.test.ts`、`readingRoomArchive.test.ts`、`safeAreaApps.test.ts`）。
- `NODE_OPTIONS="--max-old-space-size=3072" vite build` 通过：`Static cache: 54 shell files (6.5 MiB), 2067 versioned resources`（两张新贴图均已正常打入构建与静态缓存）。
- 久真机验收通过（含二轮收口提交 `9b0afeef`：重做一体哑光纸卷与无竖线手撕毛边、斜放右上角古铜羽毛笔），点头合入 `master`。

---

## ✅ 上游同步（`2669de28` → `c04f581a`）：已完成（2026-12-18）

**经久明确要求验证通过后直接合入 `master`（便于在糯米机 APK 里直接测悬浮桌宠），已推送上线。**
分支 `sync/upstream-20261218` **留着没删，她没说要删。**

- **上游范围**：73 个提交（桌宠造型室大更新：分层手稿五官/发片/少年衣橱 12 套男装/按素体定位服饰与头饰/组合叠加、可捏自己出勤结伴旅行与来信、按伙伴收放/独立记录贴边位置/头像换宠、桌面特殊主题横滑组件页、私聊输入框麦克风与录音面板外观优化、上游官方修复 `OverflowRow` React #185 无限重渲染等）。
- **无新增依赖、Vercel 函数额度安全**：`package.json` / `pnpm-lock.yaml` 无变化，`api/` 仍保持 12/12 未超 Vercel Hobby 上限。
- **冲突与重叠处理（仅 1 处冲突，共 7 个重叠文件）**：
  - `components/os/OverflowRow.tsx` 与 `utils/overflowRow.test.ts`：上游已在 `66701c38` 官方修复 React #185，按前一日交接单约定**直接采纳上游原版**，消除该处自定义差异。
  - `apps/DesktopPetApp.tsx`、`apps/Settings.tsx`、`components/chat/ChatInputArea.tsx`、`context/OSContext.tsx`、`types.ts` 全部自动合并，并逐项核对 diff 确认全部二改接线点完好无损；另已核对上游 `components/desktopPet/desktopPet.css` 改动，未破坏悬浮桌宠的 `.pet-at.peek` / 贴边样式。
- **验证**：`corepack pnpm install --frozen-lockfile` 通过，核心 15 个测试文件 **250 passed**（含 `overflowRow`、`chatInputInteraction`、悬浮桌宠、颜文字、触感空间、AI 生图、外部翻译、共读室、见面模式与上游桌宠舞台测试），`NODE_OPTIONS="--max-old-space-size=3072" vite build` 通过（`Static cache: 54 shell files (6.6 MiB), 2064 versioned resources`）。

---

## ✅ 上游同步（`04e7d51d` → `2669de28`）：已完成（2026-12-17）

**已合并进 `master`，久真机验过并点头合入，线上生效。**
分支 `sync/upstream-20261217` **留着没删，她没说要删。**

- **上游范围**：83 个提交（v3.21 群聊对齐私聊：流式预览 / 心象 / 译文 / 语音、自定义 App 浏览页 / 审核名单 / 截图 / 敏感内容标签 / 写入与撤销 / 举报、收藏页联合搜索与按角色筛选、桌宠造型室渐变与跟手性优化、输出上限截断提示、历史图片发送预算收口、窄屏横向栏滑动提示、主库被清空提示、系统备份拉起分享即记为已备份等）。
- **无新增依赖、Vercel 函数额度安全**：`package.json` / `pnpm-lock.yaml` 无变化，`api/` 仍保持 12/12 未超 Vercel Hobby 上限。
- **冲突处理（4 处）**：
  - `apps/Chat.tsx`：`canReroll` 合并为 `!isReplyingAny && trailingModelReply(messages).length > 0`（保留跨窗停止同步与上游新版尾段回复判定）。
  - `components/chat/ChatInputArea.tsx`：保留上游 `<OverflowRow>` 横向滑动提示容器，并在内保留「颜文字」标签与管理模式判断。
  - `components/chat/MessageItem.tsx`：`<ChatTranslationText>` 同时保留外部 API 译文 `subtitle` 分支与上游 `subtitleScope={subtitleScope}`；`React.memo` 比较函数完整保留两边字段。
  - `utils/memoryPalace/pipeline.ts`：保留上游 `groupRecall` / `engagementKey` 同时保留 `trace.entryPoint === 'reading_room'`。
  - 其余 17 个自动合并重叠文件均逐项核对，全部二改接线点完好无损。
- **验证**：`corepack pnpm install --frozen-lockfile` 通过，核心 13 个测试文件 **243 passed**，`NODE_OPTIONS="--max-old-space-size=3072" npx vite build` 通过（`Static cache: 54 shell files (6.5 MiB), 1994 versioned resources`）。
- **后续热修（`OverflowRow` React #185 死循环）**：上游新增的 `components/os/OverflowRow.tsx` 使用无依赖 `useLayoutEffect` 在渲染后同步 `setEdges`，在安卓端表情分组栏边界宽度下偶发无限重渲染报错（React #185）。经久确认改为 `useEffect(..., [children, className])` 阻断自身 `edges` 变更引发的重入循环，补回归单测 `utils/overflowRow.test.ts`（**3 passed**），完整构建通过后合入 `master`（若后续上游自行修复，同步时直接取上游版即可）。

---

## ✅ 悬浮桌宠快捷聊天 + 安卓独立外壳 App「糯米机」（2026-12-16，全链路与安全加固均已真机验收）

**网页端已合并进 `master`（`cfa01a95`）并部署到 `https://sully-os-psi-virid.vercel.app`；独立安卓外壳已推到 `https://github.com/lucenjiu-sketch/SullyOS-Pet-App`（`5d8e64b`，GitHub Actions 自动编正式 Release APK 发到 `/releases`）。**
分支 `feat/floating-pet-chat`、`fix_floating_pet_window`、`feat/floating-pet-stop-reply`、`feat/pet-landscape-and-sing` **均留着没删，她没说要删。**

### 已做完并真机验收通过的部分
1. **独立安卓外壳 App（「糯米机」，原版 SullyOS 图标）**：
   - 仓库：`https://github.com/lucenjiu-sketch/SullyOS-Pet-App`（本地目录在会话 scratch：`C:\Users\yulisa\.gemini\antigravity\brain\9b9da563-2c0e-4377-9bfe-832d6dd68a8e\scratch\SullyOS-Pet-App`）
   - **正式 Release 签名（安全加固已完成）**：已删掉旧公开的 `app/sullyos-pet.jks` 与明文密码，改用新生成的 PKCS12 正式钥匙（原件备份在本地 `C:\Users\yulisa\.gemini\antigravity\brain\9b9da563-2c0e-4377-9bfe-832d6dd68a8e\scratch\release-secrets\sullyos-pet-release.jks`，4 条密钥已配进 GitHub Secrets：`ANDROID_KEYSTORE_BASE64` / `ANDROID_KEY_ALIAS` / `ANDROID_KEYSTORE_PASSWORD` / `ANDROID_KEY_PASSWORD`），`build-apk.yml` 已切为 `gradle assembleRelease --no-daemon` + 自动递增 `versionCode`。久已用云备份完成换签迁移，后续所有更新均可直接覆盖安装、不丢数据。
   - **域名与权限白名单（`TrustedOrigin.kt`）**：主 WebView 与两个悬浮 WebView 全部锁定仅加载 `https://sully-os-psi-virid.vercel.app`；外部链接交系统浏览器打开；`@JavascriptInterface` 全量校验 `onTrustedPage` / `bubbleOnTrustedPage`；`onPermissionRequest` 仅对可信域名放行音视频权限。**注意**：主 WebView 的子 iframe 必须放行同源 `blob:`（`blob:https://sully-os-psi-virid.vercel.app/`）及 `about:srcdoc` / `about:blank`，否则桌面自制组件 `TemplateWidgetFrame` 会被拦截不显示（已修并验过）。
   - **双悬浮窗视觉、贴边与切前台恢复**：
     - `PetOverlayService.kt`：自由态窗口 `144dp × 172dp`、贴边态 `104dp × 172dp`（顶部预留透明余量防着陆弹跳切头顶，并校准 `layoutBubble()` 气泡位置）；
     - 贴边窗口紧贴左右屏边，网页侧复用原版 `.pet-at.peek` 静态首帧（`data-peeking` 控制点触单次探头再缩回，不再循环乱动）；
     - 切回 `MainActivity` 时同步发 `inputClosed` 收起聊天状态；切出桌面时 `onResume()` / `resumeTimers()` 唤醒 WebView，双击由原生直接亮出 `bubbleView` 并发送显式 `openChat`（不再依赖盲 toggle 或休眠 WebView 回调），切回 App 再出去双击打不开的问题已彻底修好并验过。
   - **「刚截的图」严格匹配**：`ScreenshotReader.kt` 去掉兜底抓普通照片的 `fallbackUri`，仅匹配截图目录/文件名，找不到返回 `null`。
   - **本地分块导出到手机「下载」目录**：`MainActivity.kt` 的 `ShellBridge` 新增 `beginFileExport` / `appendFileExportChunk` / `finishFileExport` / `abortFileExport`，经 `MediaStore.Downloads` 直接保存到手机下载目录并弹 Toast 提示。
   - **横竖屏实时适配与系统媒体音频监听（2026-12-17，`bd0d5af` → `5d8e64b`）**：`PetOverlayService.kt` 的 `screenSize()` 扣除 `systemBars` 与 `displayCutout` 拿到真实可见宽高（修复横屏右侧贴边被挖孔宽度挤出屏幕外）；`layoutBubble()` 彻底不再挪动 `petLp`（小人倒挂或横屏在左侧双击时原地不动，改为小窗自动找空位避让）；通过 `AudioManager.AudioPlaybackCallback` + `isMusicActive`（无需任何新权限）实时监听系统媒体音频并向桌宠发送 `audio:1` / `audio:0`。
   - **流畅度、息屏休眠与二期好玩升级（2026-12-20）**：Android 14+ 关掉 `setCanPlayMoveAnimation(false)` 去拖动粘滞、拖动全程单窗满帧冻结气泡、息屏/切前台仅暂停小人动画窗省电（不暂停聊天窗防断回复）并接亮屏补查 + `Display.STATE_ON` 双保险唤醒；二期新增拖到屏幕底边趴着（`mini:bottom` 复用官方 `hideChat` + 轻点探头 + 沿底边滑动/上拉脱离）、自由态每 14~24 秒自主踱步与原地挥手/伸懒腰/跳/发呆（设置「桌宠偏好设置」新增「闲着自己溜达」开关 `sullyos_floating_pet_autonomous_v1`）、拖起按手指抓点 `drag:nx,ny` 写入 `data-pet-grip` 绕抓点摇摆、窗口尺寸收紧为自由态 `124×156dp` / 左右贴边 `86×152dp` / 趴底 `124×96dp`。
2. **SullyOS 网页端改动（5 个上游接线点，关键词 `FloatingPetChatView` / `AndroidPetShellSection` / `parseFloatingPetOverlayOptions` / `exportBlobViaPetShell` / `floatingPetReplySync` 可 grep）**：
   - **全新文件（上游零冲突）**：`utils/floatingPetChat.ts`、`utils/floatingPetChat.test.ts`（8 passed）、`utils/floatingPetReplySync.ts`、`utils/floatingPetReplySync.test.ts`（5 passed）、`components/desktopPet/FloatingPetChatView.tsx`、`components/desktopPet/floatingPetChat.css`、`components/settings/AndroidPetShellSection.tsx`（角色选择 / 触碰说话 / 放音频跟着唱收拢进可折叠的「桌宠偏好设置」栏，默认收起；放音频唱歌默认开启，`localStorage` 键 `sullyos_floating_pet_sing_audio_v1`，仅在自由态且空闲时复用原版 `createSongScore([], 0)` 无歌词哼唱动作，贴边/拖拽/倒挂保持安静）
   - **既有文件接线点**：
     - `App.tsx`：识别 `?overlay=pet` 挂载独立悬浮模式（支持 `&transparent=1` 与 `&native=pet|bubble` 双悬浮窗）
     - `apps/DesktopPetApp.tsx`：右上角「更多」菜单加「悬浮快捷聊天 · 预览」
     - `apps/Settings.tsx`：仅在检测到 `window.__SullyPetShellBridge`（安卓外壳内）时显示「安卓桌宠与更新」卡片，含开启/关闭悬浮桌宠、切换角色、触碰说话开关、以及「获取最新更新（注明仅更新网页、外壳更新需重装 APK）→ 立即刷新」
     - `utils/shareExport.ts`：`shareOrDownloadBlob` / `shareOrDownloadFile` 优先走 `exportBlobViaPetShell`（2 MiB 分块直存手机 Downloads），浏览器与 Capacitor 原行为不变。
     - `apps/Chat.tsx`：通过 `useCrossWindowReplySync` 与悬浮窗双向同步「正在输入…」状态与停止回复指令（含 `localStorage` 3 分钟超时兜底与停止墓碑防休眠漏消息），两边均可点停并自动刷新最新消息。
3. **已知说明（久确认暂不需要处理）**：
   - 安卓 WebView 外壳不支持 Chrome 浏览器自带 Push API，所以「主动消息 2.0」里浏览器推送显示不可用；如后续需要锁屏推送，可直接在主动消息 2.0 里配第三方推送（WxPusher / MeoW / Bark），久表示暂时还不用。

---

## ✅ 上游同步（`e56b4aff` → `04e7d51d`）：已完成（2026-12-16）

**已合并进 `master`，久确认直接合入，线上生效。**
分支 `sync/upstream-20261216` **留着没删，她没说要删。**

- **上游范围**：46 个提交（随行桌宠 `DesktopPet` 与 v3.20 互动公告、空间管家 `SpaceManager`、悬浮球自定义样式、生活记录药盒顺延与修复、报错自检、桌面通知浮层隔离等）。
- **冲突处理（仅 1 处）**：`utils/safeAreaApps.test.ts`（两边全保留：`ReadingRoom` + `DesktopPet` + `SpaceManager`）。其余重叠文件均自动合并，外部 API 翻译 / 六开关 / 共读室 / AI 生图 / 触感空间 / 颜文字 / 小红书读图 / 网易云发现与评论接线点均核对完好。
- **验证**：`pnpm install --frozen-lockfile` 通过（上游新增 `gifenc` / `gifuct-js`），核心 10 个测试文件 **164 passed**，`NODE_OPTIONS="--max-old-space-size=3072" vite build` 通过（`Static cache: 54 shell files (6.4 MiB), 1987 versioned resources`）。

---

## ✅ 外部 API 翻译支持三种显示样式（含气泡内展开与点击切换）：已做完（2026-12-15）

**已合并进 `master`，久真机验过并点头合入，线上生效。**
分支 `sulleyos_api_translation_bubble_style` **留着没删，她没说要删。**

### 她拍板的要点
- **方案 A（拆成两层）**：「聊天设置 → 翻译与语音 → 消息翻译」拆成「翻译方式（角色自带双语 / 外部 API 翻译）」+「译文显示（点击切换 / 同时展开 / 外挂字幕）」，两种方式共用全部三种样式。
- **点击切换默认保持原文**：外部 API 翻译选「点击切换」时，长按气泡点「翻译这轮」翻完后保持原文，翻好的气泡右下角出现「翻译」按钮，点一下切译文、再点切回原文。
- **兼容与补齐**：复用既有 `chat_translate_style_${charId}` 存 `'external'`（外挂字幕）/ `'external_bubble'`（气泡内同时展开）/ `'external_collapsed'`（气泡内点击切换），不新增 localStorage 键，不影响备份迁移；旧角色选过 `'external'` 自动对应「外部 API + 外挂字幕」；顺手补齐外部 API 外挂字幕下的「字幕设置与预览」入口。

### 改动清单（均在既有外部翻译改动点内，关键词 `isExternalTranslationStyle` / `isSubtitleTranslationStyle` / `external_bubble` 可 grep）
- `utils/chatTranslationStyle.ts`：扩展 `ChatTranslationStyle`（`external_bubble` / `external_collapsed`），新增 `isExternalTranslationStyle`、`isSubtitleTranslationStyle`、`splitChatTranslationMode`、`composeChatTranslationMode`
- `components/chat/TranslationStylePicker.tsx`：拆成「翻译方式」与「译文显示」两组单选
- `components/chat/ChatModals.tsx`：外挂字幕入口改为 `isSubtitleTranslationStyle(translationStyle, !!translationExpanded)`
- `apps/Chat.tsx`：`ChatSubtitleLayer` 开关与长按菜单 `onTranslateTurn` 改用新 helper
- `components/chat/MessageItem.tsx`：外部 API 译文接入 `showExternalBubble`（复用气泡内分隔线排版）与 `showExternalCollapsed`（复用气泡内右下角「翻译/原文」切换）
- `utils/chatTurnTranslation.test.ts`：新增 4 条单测覆盖三种样式归一化、不注入双语提示词、字幕开关与两层组合
- **验证**：`chatTurnTranslation` / `chatTranslationBackup` / `reportedIssuesRegression.wiring` / `independentUserImport` **51 passed**，`NODE_OPTIONS="--max-old-space-size=3072" vite build` 通过（`Static cache: 49 shell files (6.2 MiB), 1590 versioned resources`）。

---

## ✅ 音乐 App「发现」页 + 歌曲评论区 + 乐评转发卡片：已做完（2026-12-13）

**已合并进 `master`，久真机验过，线上生效。**
分支 `feat/music-discover-comments` **留着没删，她没说要删。**

### 她拍板的要点
- **不加底栏，放顶部入口**：保留 `My Cloud` 原有「每日推荐」一键开播和底部迷你播放器布局，在顶部右上角搜索图标旁加一颗「发现」按钮（指南针图标），搜索页顶部同样带入口。
- **「发现」页**：问候语 + 搜索框、每日推荐卡片（点卡片进完整列表挑歌、点 ▶ 播全部）、为你推荐的歌单（已登录走 `recommend/resource`，未登录或为空退回 `personalized`）、排行榜（`toplist/detail` 带前 3 首预览）、实时热搜（`search/hot/detail`，点热搜词直接跳去搜）。
- **歌曲评论区 + 转发给角色**：播放网易云歌曲时，播放页「喜欢」旁加「评论」按钮（本地音乐/写歌生成的不显示），支持「最热 / 最新」切换和加载更多（不放发评论输入框，代理仅放行读评论）；每条评论带「转发」键，选角色（可附一句附言）后发成音乐评论卡片并**直接跳进和 TA 的聊天界面**。
- **复用 `music_card` 通道**：`metadata.intent = 'comment_share'` + `metadata.comment`，不新增 `MessageType`，自动兼容聊天白框美化、备份恢复和 AI 上下文/记忆归档（`utils/messageFormat.ts` 已同步格式化）。

### 改动清单（关键词 `musicDiscoverHelpers` / `comment_share` / `NeteaseDiscoverPage` 可 grep）
- **全新文件（上游零冲突）**：`apps/music/musicDiscoverHelpers.ts`、`apps/music/NeteaseDiscoverPage.tsx`、`apps/music/SongCommentsModal.tsx`、`utils/musicDiscoverHelpers.test.ts`
- **既有文件接线点**：`context/MusicContext.tsx`（`musicApi` 补 5 个已放行接口包装）、`apps/music/MusicUI.tsx`（`SubActions` 补 `onComments`）、`apps/music/NeteaseProfilePage.tsx`（顶部加「发现」按钮）、`apps/MusicApp.tsx`（挂 `discover` 视图、`playerBackView`、热搜直搜和评论弹窗）、`components/chat/MessageItem.tsx`（`music_card` 内渲染 `comment_share` 卡片）、`utils/messageFormat.ts`（`comment_share` 文本序列化）
- **验证**：`utils/musicDiscoverHelpers.test.ts` **3 passed**，音乐与聊天白框回归 **66 passed**，`NODE_OPTIONS="--max-old-space-size=3072" vite build` 通过（`Static cache: 49 shell files (6.2 MiB), 1590 versioned resources`）。

---

## ✅ 私聊小红书卡片支持读图（最多 4 张压缩图 + 活跃窗口省 token + 5 天自动清理）：已做完（2026-12-14）

**已合并进 `master`（`ac8b458d`），久真机验过并点头合入，线上生效。**
分支 `feat/xhs-card-images` **留着没删，她没说要删。**

### 她拍板的要点
- **样式 A（收在小红书卡片内，最多 4 张）**：配了小红书 Lite / MCP 时，发链接顺手通过同域代理（`/api/imagegen/proxy?xhs=1&url=...`，复用 `api/imagegen/proxy.ts` 以遵守 Vercel Hobby 最多 12 个 Serverless Functions 上限）抓取帖子前 4 张图，按私聊标准压缩到最长边 600px JPEG 存入本地图片池（`blobref:`），存进 `xhsNote.imageRefs`。
- **卡片展示**：1～4 张图在卡片顶部以单图/2栏/1+2/2×2 拼图展示，点图可全屏查看并切图（`createPortal` 挂 `document.body`），卡片下方照旧点击跳原帖；抓图失败自动退回原封面/纯文字卡片，不阻塞发送。
- **省 token 与空间策略**：发给对话模型时，仅在距上下文末尾 6 条内（约 3 个来回）附带压缩图片；聊远后自动只发文字摘要；开启独立识图时自动走 `visionApi` 并缓存 `visionDescription`。启动数据加载完成后后台静默清理超过 5 天的小红书卡片缓存图并回收无引用 blob，保留卡片文字与原帖链接。

### 改动清单（6 个上游接线点，关键词 `xhsCardImages` / `XhsCardMedia` 可 grep）
- **全新文件（上游零冲突）**：`utils/xhsCardImages.ts`、`utils/xhsCardImages.test.ts`、`components/chat/XhsCardMedia.tsx`
- **既有个人文件复用（上游零冲突）**：`api/imagegen/proxy.ts`、`netlify/functions/imagegen-proxy.ts`（新增 `GET ?xhs=1&url=...` 分支，**注意 Vercel Hobby 免费版 `api/` 最多 12 个文件，目前已 12/12 占满，切勿再新建 `api/` 下的第 13 个函数文件**）
- **既有上游文件接线点**：
  - `utils/xhsMcpClient.ts`（`normalizeNote` 多保留 `imageUrls`）
  - `apps/Chat.tsx`（小红书 Lite 抓详情后调 `fetchAndCompressXhsImages` 写入 `note.imageRefs`）
  - `components/chat/MessageItem.tsx`（`xhs_card` 顶部替换为 `<XhsCardMedia />` + memo 比对 `imageRefs?.length`）
  - `utils/chatPrompts.ts`（`xhs_card` 在活跃窗口内附带 `image_url`，开识图时拼 `visionDescription`；识图全失败时补「配图描述暂不可用，请不要猜测」）
  - `utils/messageFormat.ts`（无正文但已有配图/识图描述的 `xhs_card`，提示改为结合配图回应，不再说「正文/图片没抓到」）
  - `utils/visionApi.ts`（独立识图配置检查与执行均纳入带 `imageRefs` 的 `xhs_card`）
  - `context/OSContext.tsx`（启动加载完成后静默调用 `cleanupExpiredXhsCardImages({ days: 5 })`）
- **后续加固（`fix/xhs-vision-and-touch-guards` → `master` `298e1d5e`，分支留着没删）**：同步修掉上述小红书纯图提示与识图检查，并加固了触感空间 `apps/Chat.tsx` 实时发送的同步锁 `touchSendingRef`、切角色防串（`activeCharIdRef` + `setMessagesFromGen`）、落库失败回队提示，以及 `TouchSpaceOverlay.tsx` WebGL `LINK_STATUS` 检查与独立 2D 备用画布降级。
- **验证**：`xhsCardImages` / `messageFormat.cards` / `chatShareLinks` / `touchSpaceTranslate` **26 passed**，`NODE_OPTIONS="--max-old-space-size=3072" npx vite build` 通过（`Static cache: 49 shell files (6.2 MiB), 1590 versioned resources`）。

---

## ✅ 共读室写入记忆后发送私聊居中纪念小卡片：已做完（2026-12-13）

**已合并进 `master`（`e2ed2c07`），久真机验过并点头合入，线上生效。**
分支 `feat/reading-room-chat-card` **留着没删，她没说要删。**

### 她拍板的要点
- **居中精装手账书本风格**：写入记忆宫殿/神经链接成功后，按预览页开关自动发一张居中纪念小卡片到对应角色的私聊窗口（暖焦糖燕麦硬壳书封 + 左侧书脊竖排 `B O O K   N O T E` + 奶油纸翻页厚度与书脊阴影 + 右上燕尾书签与四角星 + 衬线大号日期 + 楷体书名与靠左短粗杠 + 每行带浅虚线的宋体极简概括）。
- **零额外请求、极简文案**：提取记忆卡片时顺带由副 LLM 生成一句 20～55 字的 `chatCardSummary`（兼容旧版裸数组返回与纯手写兜底），在预览页底部可开关、可直接改字；发进私聊不自动触发角色回复，也不随「撤销归档」删掉。

### 改动清单（3 个上游接线点，关键词 `reading_card` / `ReadingRoomCard` 可 grep）
- **全新文件（上游零冲突）**：`components/chat/ReadingRoomCard.tsx`、`components/chat/ReadingRoomCard.css`
- **共读室自身文件**：`features/readingRoom/archive.ts`、`features/readingRoom/ReadingArchiveReview.tsx`、`features/readingRoom/ReadingRoomSettings.tsx`、`apps/ReadingRoomApp.tsx`、`utils/readingRoomArchive.test.ts`
- **既有上游文件接线点**：
  - `types.ts`（`MessageType` 加 `'reading_card'`）
  - `utils/chatMessageVisibility.ts`（`chatPreviewText` 返回 `'[共读记录]'`，`isVisibleChatMessage` 在开启隐藏系统日志时保留 `reading_card`）
  - `components/chat/MessageItem.tsx`（`isSystem` 分支居中渲染 `<ReadingRoomCard />` + `React.memo` 比对 `readingCard`）
- **验证**：`utils/readingRoomArchive.test.ts` + `utils/chatMessageVisibility.test.ts` **65 passed**，`NODE_OPTIONS="--max-old-space-size=3072" npx vite build` 通过（`Static cache: 49 shell files (6.2 MiB), 1590 versioned resources`）。

---

## ✅ 聊天表情包栏「颜文字」专区：已做完（2026-12-13）

**已合并进 `master`，久真机验过，线上生效。**
分支 `feat/kaomoji-panel` **留着没删，她没说要删。**

### 她拍板的要点
- **1A（光标插入）**：点颜文字直接插进聊天输入框当前光标处（未聚焦时追加到末尾），并把用过的颜文字置顶方便下次点。
- **2A（仅存本机）**：存在 `localStorage`（`sullyos_kaomoji_v1`），不碰上游备份清单；管理模式提供「复制全部」「补回默认」，添加弹窗支持多行批量粘贴并自动去重。
- 私聊和群聊共用 `ChatInputArea`，两边直接生效。

### 改动清单（1 个上游接线点，关键词 `kaomojiStore` 可 grep）
- **全新文件（上游零冲突）**：`utils/kaomojiStore.ts`、`utils/kaomojiStore.test.ts`、`components/chat/KaomojiPanel.tsx`（添加/复制兜底弹窗均经 `createPortal` 挂到 `document.body`，避免被聊天美化覆盖）
- **既有文件接线点**：`components/chat/ChatInputArea.tsx`（顶部表情分组栏最左加「颜文字」标签、右侧铅笔切管理模式、主体切 `<KaomojiPanel />`）
- **验证**：`utils/kaomojiStore.test.ts` **5 passed**，`NODE_OPTIONS="--max-old-space-size=3072" vite build` 通过（`Static cache: 49 shell files (6.2 MiB), 1590 versioned resources`）。

---

## ✅ 共读室「写进记忆」改多条记忆卡片 + 增量游标：已做完（2026-12-12）

**已合并进 `master`，久验过并点头合入，线上生效。**
分支 `memory_palace_write_summary` **留着没删，她没说要删。**

### 改了什么（零上游改动，全在共读室自身 7 个文件内）
1. **一轮直接拆成多条记忆卡片（不再先压成一段 180 字再走外部搬家二次硬拆）**：
   - `features/readingRoom/archive.ts`：新增 `buildReadingArchiveBatchTranscripts`（按 24,000 字分批、带时间戳与双方真名、排除心象和划线前后文）、`buildReadingMultiMemoryPrompt`、`parseReadingMemoryExtractionReply`、`extractReadingRoomMemories`、`commitReadingMemoriesToPalace`（确认后直接向量化入库 + 建时间/情绪关联 + 巩固 + 生成带 `palaceMemoryId` 的神经链接条目，不再跑第二轮副 LLM）。
2. **预览页改成所见即所得的多条卡片**（`features/readingRoom/ReadingArchiveReview.tsx`）：每张卡片可改字、切房间（7 房间）、改日期、删除，支持「+ 手动加一条记忆」以及在「只整理新讨论 / 整理整个窗口」之间切换。
3. **增量游标 + 删消息兜底**（`features/readingRoom/types.ts`、`features/readingRoom/discussion.ts`、`features/readingRoom/ReadingRoomSettings.tsx`、`apps/ReadingRoomApp.tsx`）：
   - 写入成功后在窗口记录 `memoryArchivedLastMessageId` 和 `memoryArchivedLastMessageAt`（撤销归档不清除）；
   - 有新讨论时按钮亮成橙色「有新讨论 · 写进记忆」，默认只提取上次写入后的新消息；若游标消息被单条删掉，按 `memoryArchivedLastMessageAt` 时间兜底；
   - 旧版本已写过但无游标的窗口，首次弹窗确认按整窗跑一次并顺手记下位置；
   - 暂不自动建事件盒（久确认先不加）。
4. **验证**：共读室 7 个测试文件 **199 passed**（`utils/readingRoomArchive.test.ts` 45 条），`NODE_OPTIONS="--max-old-space-size=3072" vite build` 通过（`Static cache: 49 shell files (6.2 MiB), 1590 versioned resources`）。

---

## ✅ AI 生图功能（OpenAI 兼容 + NovelAI 原生）：已做完（2026-12-11）

**已合并进 `master`，久真机验过，线上生效。**
分支 `add_image_generation` **留着没删，她没说要删。**

### 她拍板的要点
1. **角色单独开关**：全局在「设置 → AI 生图」配置接口，每个角色的「聊天设置」里单独放一张显眼的「允许角色发图（AI 生图）」卡片（默认关）。
2. **默认不自动生图**：角色发文字提示词卡片，点开满意再点「生成图片」；保留「启用自动生图」开关（默认关），严格等当前角色历史加载完才监听且仅对 60 秒内新卡片生效，不翻旧账。
3. **提示词语言分开 + 提示词预设**：OpenAI 兼容接口下可在「通用 / GPT（中文自然语言）」和「中转站 NAI（英文标签）」之间切换，补齐小图/自定义尺寸与全套 NAI 采样参数（Sampler / Noise Schedule / Steps / Scale / Rescale / Seed / Variety Boost / Quality+ / SMEA），并支持可命名提示词预设一键切换。**设置里的画师串、正负面预设词只在点击生图瞬间拼接，绝不进聊天上下文**；测试生图 / 拉取模型 / 验证 Token 仅用当前草稿测，不偷偷覆盖已保存配置。
4. **大图预览与版本保留**：重 roll 追加新图不覆盖旧图，支持 `< 1/2 >` 切换、「✓ 使用这张」等落库后再提示成功、查看/手动改提示词并重画、网页端直接下载清晰原图（不弹转发）、删除单张；另在设置里提供「自动转为 JPG 节省空间」（保持原分辨率，默认关）。
5. **5 天自动清理 + 手动清理**：启动数据就绪后按需清理，只清理 `type === 'generated_image'` 的 AI 生图，绝不动用户发图/表情/头像；清理后消息退回文字卡片，无引用 blob 从本地删掉、不进备份。
6. **代理安全与反代地址**：`api/imagegen/proxy.ts` 校验解析后的真实 IPv4/IPv6 与重定向目标防 SSRF；NovelAI 自定义反代统一规整 Base URL 再拼生图与验证地址。

### 改动清单（第九个改动点）
- **全新文件（上游零冲突）**：
  - `api/novelai/generate.ts`（NovelAI Vercel 同域转发，含 `?verify=1` 验 Token）
  - `api/imagegen/proxy.ts`（OpenAI 兼容接口可选同域转发，防 CORS 与 SSRF）
  - `netlify/functions/novelai-generate.ts` / `netlify/functions/imagegen-proxy.ts`（同上两项的 Netlify Functions v2 适配，自定义 `/api/*` 路径，零改 `netlify.toml`）
  - `utils/imageGenTypes.ts` / `utils/imageGen.ts` / `utils/imageGen.test.ts`
  - `components/settings/ImageGenSettingsSection.tsx`
  - `components/chat/GeneratedImageBubble.tsx` / `components/chat/GeneratedImageModal.tsx`
- **既有文件接线点**（关键词 `imageGen` / `generated_image` / `GeneratedImage` 可 grep）：
  - `types.ts`、`utils/characterCard.ts`、`context/OSContext.tsx`、`utils/chatPrompts.ts`、`utils/applyAssistantPostProcessing.ts`、`components/chat/MessageItem.tsx`（含 memo 比较）、`components/chat/ChatModals.tsx`、`apps/Chat.tsx`、`apps/Settings.tsx`

---

## ✅ 上游同步 + 私聊「触感空间」：已完成（2026-12-10）

**已合并进 `master`，久真机验过，线上生效。**
分支 `sync/upstream-20261210`（`7e605cb1`）与 `feat/touch-space`（`37b5dd88`）**留着没删，她没说要删。**

### 1. 上游同步（`d7ebf8fa` → `e56b4aff`，99 个提交，3 个冲突）

- 3 个机械合并（共读室 vs 上游新 App「自定义 App / 应用管理」，两边都留）：
  - `types.ts`、`constants.tsx`、`utils/safeAreaApps.test.ts`
- 12 个自动合并重叠文件均逐项核对，六开关 / 见面两项开关 / 外部 API 整轮翻译 / 响应抓包 / 共读室 / Workers 构建水印均完好无损。

### 2. 新增第八个改动点：私聊「触感空间」（移植自 `sibylsea-hub/touch-space`）

久在小红书看到 `touch-space` 后希望接入私聊，经她确认方案并真机验收后一并合入：

- **新文件（上游没有，不冲突）**：
  - `utils/touchSpaceTranslate.ts` + `utils/touchSpaceTranslate.test.ts`（翻译规则、`<touch>` 拆装与排队合并、三套部位提示坐标、下半身默认开启的「隐晦模式」`lowerSubtle`、`localStorage` 偏好记忆 `sullyos_touch_space_prefs`）
  - `components/chat/TouchSpaceOverlay.tsx`（挂在 `document.body` 的全屏**透明** WebGL 触摸层，底下的聊天框与实时回复直接透出；提供 `屏幕 | 上半身 | 下半身` 三选一、`皮肤 / 水纹` 半透明光影、`部位提示` 极淡文字开关、`实时` 停手 2 秒自动发送与回复中自动暂存排队，切到下半身时额外提供 `隐晦模式` 开关）
- **接线点（3 个上游文件）**：
  - `components/chat/ChatInputArea.tsx`：`+` 扩展工具栏新增「触感空间」按钮；输入框上方（`.sully-chat-inputbar` 外，不破坏社区 CSS 选择器）显示待发送的 `👆 N` 标签；有待发送触感时允许不打字直接点发送
  - `apps/Chat.tsx`：挂载 `TouchSpaceOverlay`、把待发送 `<touch>` 拼在用户文字前面走原发送流程、实时模式自动发消息并触发 `triggerAI`（回复中暂存排队）
  - `components/chat/MessageItem.tsx`：带文字的触摸消息在用户气泡里把 `<touch>` 段折叠成可点击展开的 `👆 N` 标签（**不要给展开框硬写 inline `style={{ color: styleConfig.textColor }}`**，否则白框美化下会变成白字看不清）；**纯触摸消息**（含实时 2 秒自动发送与不打字单独发）像「戳一戳」一样居中显示小手胶囊，点击展开原文、长按/多选可删除

**更新后的权威 grep 关键词清单**（多加了 `touchSpaceTranslate`）：
```bash
git grep -l -E 'resolveRpPromptToggles|rpPromptToggles|rpOnlineStateEnabled|buildApiResponseCapture|isSelfTranslationStyle|chatTurnTranslation|DATE_STYLE_NONE_ID|companionshipAnchor|touchSpaceTranslate' master -- '*.ts' '*.tsx' | sed 's|^master:||'
```

### 验证记录

- `pnpm install --frozen-lockfile` 通过
- 上游同步后核心测试：**437 passed / 1 failed**（`rpPromptToggles.test.ts` 的 `[[RECALL:` 旧账）
- 触感空间 + 聊天测试（`touchSpaceTranslate` / `chatTurnTranslation` / `safeAreaApps`）：**66 passed**
- `NODE_OPTIONS="--max-old-space-size=3072" npx vite build` 通过：`Static cache: 48 shell files (6.1 MiB), 1590 versioned resources`

---

## ✅ 上游同步 + 见面模式两项开关：已完成（2026-12-08）

**已合并进 `master`（`259b0153`），久真机验过，线上生效。**
分支 `sync_upstream_sullyos` **留着没删，她没说要删。**

### 1. 上游同步（`1806a67e` → `d7ebf8fa`，478 个提交，12 个冲突）

- 9 个机械合并（两边都留）：
  - 共读室 vs 上游新 App「生活记录」：`types.ts`、`components/os/acnhIcons.tsx`、`constants.tsx`、`utils/safeAreaApps.test.ts`
  - 外部 API 整轮翻译 & 六开关：`apps/Chat.tsx`、`components/chat/ChatModals.tsx`（上游删了废弃的 `onToggleChatVoice`）、`components/chat/MessageItem.tsx`（接上上游的 `userVoice ? '' :`）
  - 抓包 & 共读室备份：`context/OSContext.tsx`（接上上游流内报错 `effectiveOk`/`effectiveStatus`/`inStreamErr` 与 `privateLocalExcluded`，保留 `rawResponseText`/`status`/`durationMs` 和共读室导出提示）
  - 表达底线开关：`utils/context.ts`（合并为 `!groupOptions && !layout?.skipAntiFiller && resolveRpPromptToggles(char).antiFiller`）
- 3 个提示词文件（均经久确认）：
  - `utils/chatPrompts.ts`：**采纳上游新版精简文案并套进开关**。`rpOnlineState` 包新版「TOP 1｜手机聊天模式」，`rpStyle` 包「拒绝万能空话」，`rpEmotion` 包「情绪雷达 / 弦外之音 / 害怕时先稳再问」；`style` 和 `emotion` 都关时，整块「3. 核心防踩雷底线」和「人设转译锁」一起隐藏。同步更新了 `utils/rpPromptToggles.test.ts` 断言。
  - `utils/characterResponsePrinciples.ts`：**采纳上游新版精简文案**，照旧套 `rpListening` / `rpSelf` 开关。
  - `utils/datePrompts.ts`：上游自己把 `buildCharacterResponsePrinciples` 从见面模式拿掉了，直接跟上游一致（原 12-02 的 4 行改动不再需要）。

### 2. 新增第七个改动点：见面模式「无默认文风」&「陪伴空间的基础约定」开关

久真机测完上游新版后提出两项需求，经她确认方案后加在 `sync_upstream_sullyos`（`259b0153`）一起合入：

1. **写作风格加「无」（`DATE_STYLE_NONE_ID = 'none'`）**：
   - `components/date/DateStylePicker.tsx`：弹窗列表最前面新增 `NONE_STYLE_OPTION`（「无 · 不发送默认文风」），不改上游 `DATE_STYLE_PRESETS` 数组本体，减小同步冲突面。缺省仍为 `'cinematic'`。
   - `utils/datePrompts.ts`：`style === 'none'` 时，`buildVNModeBlock` 省略整段 `动作与叙述行的写法`（保留 VN 一行一念 / `[emotion]` / 引号技术规则），`buildPeekPayload` 省略 `preset.peekRule`。
2. **「场景布置」加「陪伴空间的基础约定」开关（`dateStyleConfig.companionshipAnchor`）**：
   - `types.ts`：`DateStyleConfig` 新增可选 `companionshipAnchor?: boolean`（缺省开启，旧数据不变）。
   - `components/date/DateSettings.tsx`：在「离开提醒」下方新增 `CompanionshipAnchorSection` 开关。
   - `utils/datePrompts.ts`：关掉后，`buildVNModeBlock` 与 `buildPeekPayload` 都只保留两句：
     `这是面向真实用户的面对面想象陪伴空间。`
     `场景内按面对面共处回应，不切换成远程聊天。`

**更新后的权威 grep 关键词清单**（多加了 `DATE_STYLE_NONE_ID|companionshipAnchor`）：
```bash
git grep -l -E 'resolveRpPromptToggles|rpPromptToggles|rpOnlineStateEnabled|buildApiResponseCapture|isSelfTranslationStyle|chatTurnTranslation|DATE_STYLE_NONE_ID|companionshipAnchor' master -- '*.ts' '*.tsx' | sed 's|^master:||'
```
注意：`components/date/DateStylePicker.tsx` 里用的是字面量 `'none'`（`NONE_STYLE_OPTION`），同步上游时记得和 `utils/datePrompts.ts` / `components/date/DateSettings.tsx` 一起核对。

### 验证记录

- `pnpm install --frozen-lockfile` 通过
- 见面测试（`datePrompts` / `dateExperiencePickerUI` / `dateExperience` / `dateStylePresets`）：**79 passed**
- 开关 / 共读室 / 抓包 / 外部翻译 / 安全区：**389 passed / 1 failed**（`rpPromptToggles.test.ts` 的 `[[RECALL:` 旧账）
- `NODE_OPTIONS="--max-old-space-size=3072" npx vite build` 通过：`Static cache: 47 shell files (6.1 MiB), 1475 versioned resources`

---

## ✅ 正文翻译接外部 API：已做完（2026-12-05）

**PR #13 已合并，master 到 `280104b2`。久真机验过，线上生效。**
分支 `feat/turn-translation`（`e894b17c`）**留着没删，她没说要删。**

### 她要的是什么

她先问的是「现在是不是没有翻译正文的功能」。查实后告诉她：有，但现在那套
「双语模式」是**在提示词里要求角色自己输出** `<翻译><原文>/<译文>` 标签
（`utils/chatOutputStylePrompt.ts` 第 4 节），翻译是角色那个 API 干的活。

她的判断是对的 —— `utils/sanitize.ts` 里有一百多行专门在修模型写歪的标签
（全角括号、少写 `>`、漏外层包裹、sibling 幻觉……），还有一条
`BILINGUAL_TAIL_REMINDER` 兜底，注释自己写着「单靠它模型容易漏标签」。
那些补丁的存在就是失败率的证据。

她想要的：角色照角色卡的语言说话，翻译交给**另一个 API**（像心象翻译那样）。

### 她点的四个选择（别自己改主意）

| 问题 | 她选的 |
|---|---|
| 手动还是自动翻 | **手动**，长按气泡触发 |
| 入口放哪 | **长按气泡 → 消息操作菜单**，不要输入框上方的条 |
| 要不要重翻按钮 | **不要**。「翻过了再按一次『翻译这轮』就是重翻」 |
| 翻多少 | **只翻最新一轮**，不做批量翻更早的 |
| 原来那套双语模式 | **留着**，新的是多一个选项（四选一） |

### 改了什么

**新文件**：`utils/chatTurnTranslation.ts` + `utils/chatTurnTranslation.test.ts`（22 passed）

**译文显示多一档**：`ChatTranslationStyle` 从 `'bubble' | 'subtitle'` 变成
再加一个 `'external'`。选它之后 `isSelfTranslationStyle()` 返回 false，
`buildChatOutputStylePrompt` 的 `bilingualActive` 就是 false，
**一个字的双语提示词都不注入**。

接线点：
- `utils/chatTranslationStyle.ts` —— 新档位 + `isSelfTranslationStyle()` + `normalizeChatTranslationStyle` 认 `'external'`
- `utils/chatOutputStylePrompt.ts` —— `translationConfig` 多一个可选 `selfTranslate`；
  **缺省即旧行为**（旧数据不受影响）。`readChatTranslationConfig` 也带上它，
  所以定时主动消息那条路口径一致
- `components/chat/TranslationStylePicker.tsx` —— 列表多一项
- `components/chat/ChatModals.tsx` —— 菜单项「翻译这轮」（props `onTranslateTurn` / `turnTranslating`）
- `components/chat/MessageItem.tsx` —— 字幕数据源 + memo 比较函数
- `apps/Chat.tsx` —— `handleTranslateTurn`、字幕层开启条件、`selfTranslate` 传参

### ⚠️ 两个容易静默失效的点，改这块时别碰坏

**1. `MessageItem` 的 memo 比较函数必须比 `turnTranslation`。**
那两行（`?.source` / `?.text`）漏掉的话，译文落库了但 memo 判等、
**字幕根本不显示，而且不报错**。这正是交接单第 6 条那类死法。

**2. 字幕层的开启条件有两个分支。**
`apps/Chat.tsx` 那行现在是
`translationEnabled && ((translationExpanded && translationStyle === 'subtitle') || translationStyle === 'external')`。
external 模式**不看 `translationExpanded`**（它没有「收起/展开」这回事）。
写成跟 subtitle 一样会导致她选了 external 但字幕层没挂上。

### 实现上的几个决定（别重构掉）

- **「一轮」靠顺序圈，没有字段可用。** 一轮回复被 `ChatParser.chunkText`
  切成多条独立消息入库，`Message` 上**没有任何同轮标记**（查过 `types.ts`，
  只有 `groupId`，那是群聊/分组用的）。所以 `collectLatestTurn` 从锚点往两头
  扩到遇见 `role === 'user'` 为止。代价：定时主动消息或角色隔很久补发的消息
  可能被算进同一轮（多翻几句，不影响正确性）。**跟她讲过这一条。**
- **分句按 id 对齐，条数或 id 不符就整轮失败**，绝不做部分落地 ——
  半轮字幕比没字幕更难看懂哪句对哪句。口径跟 `thinkingTranslation.ts` 一致。
- **功能命令发送前剥掉**（`stripTranslatableText`）：`[[...]]` 命令、语音标签、
  HTML 卡片、`%%BILINGUAL%%` 残留。不剥的话模型会把它们当内容翻掉或照抄，
  回来条数就对不上。
- **存的快照是剥完的文本**，不是原始 `content`。所以她给消息加个表情包命令
  不会让字幕失效，但改了正文就会（正是想要的）。
- **复用 `apiConfig.thinkingTranslationApi`**，没加新字段、没加新设置页。
  没填的话报「请先在「心象设置」配置翻译 API」，不静默失败。
- 译文存 `message.metadata.turnTranslation`，和 `thinkingChainTranslation` 同级。
  查过：那个字段全项目没有任何导出/剥离逻辑碰它，所以**不随角色卡分享**，
  也不用改 `CARD_STRIPPED_FIELDS`。

### 跟她讲过的脆点（她接受了才动手的）

1. **分句对齐会失败，而且比心象那边高。** 正文里命令、引用、语音标签更杂。
   表现：点了 → 转几秒 → 弹红字 → 原文照常在 → 再点一次可能就好。
2. 一轮的边界靠顺序猜（见上）。
3. 翻译 API 挂了就是转圈 90 秒然后报错。
4. 跟原双语模式**互斥**，四选一不能叠加（原模式把译文塞正文里，
   新的存 metadata，两套数据通路不同）。
5. 字幕层是上游文件，只加了数据源、没改布局逻辑；上游重构字幕层会连带影响。

### ⚠️ 这是第六个改动点

`utils/chatTranslationStyle.ts` / `components/chat/TranslationStylePicker.tsx`
原先相对上游零差异，现在不是了。

**好消息：能被关键词 grep 查到。** 新关键词是 `isSelfTranslationStyle`
和 `chatTurnTranslation`。更新后的权威清单命令：

```bash
cd ~/push && git grep -l -E 'resolveRpPromptToggles|rpPromptToggles|rpOnlineStateEnabled|buildApiResponseCapture|isSelfTranslationStyle|chatTurnTranslation' master -- '*.ts' '*.tsx' | sed 's|^master:||'
```

**同步上游时怎么处理这一组**：`utils/chatTurnTranslation.ts` 和它的测试
是全新文件，上游没有，不会冲突。其余五个取上游原版后把改动加回去：
- `chatTranslationStyle.ts`：类型加 `'external'`、加 `isSelfTranslationStyle()`、
  `normalizeChatTranslationStyle` 认 `'external'`
- `chatOutputStylePrompt.ts`：`selfTranslate` 可选字段 + `bilingualActive` 多一个条件
  + `readChatTranslationConfig` 带上它 + 补 import
- `TranslationStylePicker.tsx`：列表加一项
- `ChatModals.tsx`：props 两个 + 菜单项一块
- `MessageItem.tsx`：import、`externalTranslation`/`showExternalSubtitle`、
  `subtitle` 三元、`showTranslateButton` 排除 external、**memo 两行**
- `apps/Chat.tsx`：两个 import、`selfTranslate` 传参、`handleTranslateTurn`、
  字幕层条件、ChatModals 两个 props、`onSetTranslationMode` 里
  `mode === 'collapsed' ? 'bubble' : mode`（原来是 `mode === 'subtitle' ? ... : 'bubble'`，
  那样会把 external 折成 bubble）

判断是否漏了：`grep -n 'isSelfTranslationStyle' apps/Chat.tsx utils/chatOutputStylePrompt.ts`
两个文件都必须有。

### 验证记录

- `npx vitest run utils/chatTurnTranslation.test.ts` **22 passed**
- `thinkingTranslation / sanitize / streamPreview / translationTagNormalize /
  applyAssistantPostProcessing` **197 passed**
- 开关那批 **59 passed / 1 failed** —— `rpPromptToggles.test.ts` 的 `[[RECALL:` 旧账，
  已用 `git worktree add /tmp/wtbase 6b175ee1` 对照确认改动前同样 1 failed / 3 passed。
  **别去修**（见 2026-10-22 那节）
- `NODE_OPTIONS="--max-old-space-size=3072" npx vite build` 通过
  `Static cache: 29 shell files (5.3 MiB), 1353 versioned resources`

### 这次我差点犯的错，写下来

加 ChatModals props 时，`edit_file` 把 `onToggleTranslation={() => {` **整行吃掉了** ——
跟第 6 条记的那次一模一样的死法。构建当时还没跑，是我按第 6 条逐行复查
`git diff` 时抓到的，补回去之后才跑测试和构建。

**所以第 6 条那句「复查 diff」不是形式。** 哪怕用的是 edit_file 而不是 sed，
给出的 old 片段末尾正好是下一段代码的开头时，照样会吃掉东西。
**改完必看 `git --no-pager diff -U2`，一行一行看。**

### 她验过什么

分支预览链接真机测的：字幕显示、一轮多个气泡一次翻完、再点一次重翻、
字幕样式设置生效、切回原双语模式未受影响。然后说「合吧」。

（问过她是真机测过还是只看测试结果 —— 她确认测过了才合的。
这一步别省，字幕显示和 API 连通测试都抓不到。）

---

## ✅ 约会模式漏发两块提示词：已修（2026-12-02）

**PR #12 已合并，master 到 `9f7f8683`。久真机验过，线上生效。**

她的报告：六个开关都关了，但**约会（见面）模式**的请求里还有「关于对方的表达」
和「最后，回到你自己」两块。截图三张，看的是「本次发送统计」。

**不是上游同步带来的回归，是 10-08 加开关那次就埋着的。**

### 根因

那两块文案住在 `utils/characterResponsePrinciples.ts`，聊天和见面共用。
`buildCharacterResponsePrinciples(charName, userName, toggles = 全开)` ——
**第三个参数可选、默认全开**。

- 聊天侧传了：`utils/chatPrompts.ts:1113`，开关生效
- 见面侧一个字没传：`utils/datePrompts.ts:57`，永远吃默认值

函数上面原本还有一行注释写着「见面模式等不接开关的调用方行为不变」，
说明当初是**故意没接**，不是后来坏的。那行注释已经改掉（它现在在说谎）。

### 改了什么（4 行代码 + 3 条测试）

`utils/datePrompts.ts`：
- 加 `import { resolveRpPromptToggles, type RpPromptToggles } from './rpPromptToggles'`
- `buildDateInteractionPrinciples` 多收第四个可选参数 `toggles?: RpPromptToggles`，透给 `buildCharacterResponsePrinciples`
- 两个调用点补传 `resolveRpPromptToggles(char)`：**745 行（peek 感知开场）/ 807 行（send + reroll）**
  —— 这两处手上本来就有完整 `char`，不用改签名链

`utils/datePrompts.test.ts` +3 条（见面模式跟随 listening / self 开关、两块都关），
覆盖 send / reroll / peek 三条路径，并钉死见面模式专有的
「面对面的角色与回应」**不受这些开关影响**。

### 只有这两块，别去找别的

「回复风格约束」「情绪回应」「表达底线」「线上聊天状态」那四块
**压根不在见面模式的提示词里**（`datePrompts.ts` 顶部那段注释写了哪些刻意不注入）。
所以她只在约会里看到这两块漏出来是对的，不是漏修了四个。

见面模式自己那块「面对面的角色与回应」是 VN 场景专有的，**不归这六个开关管，别动它**。

### 她点的方案

问过她「要不要给约会模式单独一套开关」，**她选了跟随聊天**。
所以没动 types / UI / 角色卡字段 / 备份兼容，一个新字段都没加。

### ⚠️ 这是第五个改动点

`utils/datePrompts.ts` 原先相对上游**零差异**，现在不是了。
同步上游时这个文件要多顾一个。

好消息：它能被关键词清单那条 grep 查到（`resolveRpPromptToggles`），
不像 `vite.config.ts` 那样会被静默漏掉。

**同步上游时怎么处理它**：取上游原版，然后把上面那 4 行加回去
（1 行 import、1 处签名、2 处调用点传参）。别手工拼——见第 7 条。
判断是否漏了：`grep -n 'buildCharacterResponsePrinciples' utils/datePrompts.ts`
那一行末尾必须有 `, toggles)`，不是光 `(charName, userName)`。

### 验证记录

- `npx vitest run utils/datePrompts.test.ts` **53 passed**
- `NODE_OPTIONS="--max-old-space-size=3072" npx vite build` 通过
  `Static cache: 29 shell files (5.3 MiB), 1353 versioned resources`
- `rpPromptToggles.test.ts` 的 `[[RECALL:` 那条照旧红 —— **旧账**，
  已用 `git worktree add /tmp/wtA 48c75198` 对照，改动前同样 `1 failed / 3 passed`。
  别去修（见 2026-10-22 那节）

### 她验过什么

分支 `fix/date-rp-toggles`（`aa7e11a3`）部署后真机测的：
约会模式两块消失、「面对面的角色与回应」保留、聊天侧未受影响。
**分支留着没删**，她没说要删。

---

## ✅ 上游同步已完成（2026-11-24）

**PR #11 已合并，master 到 `e69708bd`。** 上游 `1806a67e`，**214 个提交 1030 个文件**。
冲突只有 **10 个文件**，全部落在她的改动点上 —— 历史断层修好之后不再重算旧账，
这次的冲突数量才是正常水位（上次 62 个里有 50 个是旧账）。

分支 `sync/upstream-20261124` 停在 `5ed75e73`，**她说不用删，留着。**

### 这次顺手砍掉了一个改动点：心象「发送项目自带引导」开关

**上游自己做了同一件事，我们那个被删了。** 别再加回来。

上游把心象提示词重构成了统一入口（`getThinkingChainSettings` +
`buildThinkingChainPrompt`），并且新增了「追加 / 替换默认提示词」两档模式
加「提示词作用范围」（所有角色共用 / 仅当前角色）。
**「替换」模式的效果 ≈ 我们那个开关关掉**，只差一行「用户追加的心象规则」标题。

是**久自己看出来的**（她看了提示词，发现总结模型只能看见「角色/用户」、
分不清谁是谁，顺着就问了「这两个是不是一样的」）。她决定删掉自造的那个。
问过她有没有角色设过这个字段 —— 没有，上游有这功能前她就没用过，所以**没写迁移**。

删完这三个文件相对上游**零差异**，不再需要照顾：
`utils/thinkingChainPrompt.ts` / `utils/chatRequestPayload.ts` /
`components/chat/ThinkingChainSettingsModal.tsx`
顺带删掉了 `utils/thinkingChainPromptToggle.test.ts`（整个文件只测这一个开关），
`promptToggleBackupCompat.test.ts` 收回到只管六个 rp 开关。

**所以现在是六个开关，不是七个。** `thinkingChainPrompt` 那一个没了。

### 手工解的 10 个冲突

| 文件 | 怎么解 |
|---|---|
| `types.ts` | 1 组，两边字段都留（她的 rp* 和上游的 PromptMode/Scope 不互斥） |
| `utils/characterCard.ts` | 取上游，加回六个 rp 字段进 `CARD_STRIPPED_FIELDS` |
| `utils/memoryPalace/pipeline.ts` | 取上游，加回 `reading_room` 进 `interactiveRecall`（上游这行新加了 `proactiveRecall`） |
| `context/OSContext.tsx` | 2 组：import 两边都留（上游重写了 backup，`assembleV2Backup` 仍存在）；断流日志取上游整块、补回 `status`/`durationMs` |
| `apps/Chat.tsx` | 1 组，**纯取上游**。上游换了面板接口（`value`/`onChange` → `character`/`onChangeCharacter`） |
| `components/chat/ThinkingChainSettingsModal.tsx` | 纯取上游（上游重写，瘦身到 129 行，配色和风格搬去「个性装扮 → 心象」） |
| `apps/CallApp.tsx` / `features/collaboration/context.ts` / `utils/activeMsgClient.ts` / `utils/chatOutputStylePrompt.ts` | 纯取上游 —— 它们本来是为那个被删的开关改的，开关没了就不用加回去 |

### ⚠️ 这次抓到一个运行时错误，测试救了命

`features/readingRoom/requestContext.ts` 的 `buildReadingRoomThinkingPrompt`
原先**手写判断**、并且用旧的两参数签名调 `buildThinkingChainPrompt`。
上游把签名改成三参数（第三个是 settings 对象）之后，这里直接
`TypeError: Cannot read properties of undefined (reading 'enabled')` ——
**共读室跟角色说话会炸**。`readingRoomRequest.test.ts` 抓到 3 条。

已改成走 `getThinkingChainSettings` 同一入口。
**教训：那个文件不在关键词 grep 清单里**（它有 `thinkingChainPromptEnabled`，
所以其实在清单里 —— 真正的问题是我取上游原版时只顾了冲突文件，
没顾「调用了被改签名函数的非冲突文件」）。
**下次上游动了公共函数签名，要 grep 全部调用方，不只看冲突列表。**

### 验证记录

- `NODE_OPTIONS="--max-old-space-size=3072" npx vite build` 通过
  `Static cache: 29 shell files (5.3 MiB), 1353 versioned resources`
- 共读室全套 **252 passed**
- `utils/memoryPalace` **432 passed**
- 开关 + 抓包 + 协同 **128 passed**
- 备份那批 **349 passed / 1 failed**

**已知失败 2 条，都已用 worktree 在 `148ac51b` 上对照确认合并前同样失败：**
- `utils/rpPromptToggles.test.ts` 的 `[[RECALL:` 断言（旧账，见下面 2026-10-22 那节）
- `utils/backupArchive.test.ts` 的 5 秒超时（这台机器跑 7.5 秒）

### 她验过什么

真机用分支预览链接测的：心象面板（确认开关已消失、她的自定义提示词还在、
「替换」还选着）、六个 rp 开关、线上聊天状态、本次发送统计、
共读室聊天与写进记忆、正常聊天与电话。

### 依赖

`pnpm install --frozen-lockfile` 正常装完（新增 `fflate` / `postcss`），
没报发布时间策略错误。

---

## 🐛 共读室归档总结人称反了（2026-11-24 修，她线上还没验）

**久真机发现：总结里的「我」是她，角色成了第三方。**
原话：「总结的内容的『我』都是用户说的内容诶，就是人称反了」。

**不是同步带来的，是第三期写的时候就埋着。** 她之前漏测了这一条。

根因在 `features/readingRoom/archive.ts` 的 `buildReadingArchiveTranscript`：
说话人只写「用户」「角色」两个通用词，而提示词说「用${characterName}的第一人称写」，
模型得自己猜「我」指哪边。**共读室每条引用要写三行**（「用户正在读 /
用户划的原文 / 用户当时的想法」），「用户」密度远高于「角色」，
中文里又更像第一人称主角，就被当成了「我」。
提示词里还有一条「不要出现『用户』这类词」，和记录本身自相矛盾，更难判断。

改了两处：
- 转写函数加 `characterName` / `userName` 参数，署名与引用三行**全用真名**
  （「陆沫久正在读《…》」「陆珂：…」）。名字留空时退回通用词兜脏数据。
  调用方 `apps/ReadingRoomApp.tsx` 传 `char.name` 和 `userProfile.name`。
- 提示词补两句：「署名X的是你自己说的话，署名Y的是对方说的话」
  「『我』只能指X，绝不能用『我』去指Y」。

测试补了 5 条钉死这件事（`utils/readingRoomArchive.test.ts`，33 passed）。

**跟她讲过的两件事：**
1. 这是提示词层面的修法，**不保证 100%**。线索给足、矛盾去掉了，
   但最终是模型在判断。她线上验完要是还反，下一步把记录格式改更硬
   （每行前面直接标 `[我]` / `[对方]`）。
2. **已经存进去的那几条写错人称的总结不会自动改。**
   她说自己去记忆宫殿找，不用帮。

### 协同那边有同样的毛病，她没让动

`features/collaboration/engine.ts:183` 的 `collaborationMemoryTranscript`
也是写「用户」/「角色」。只是协同的记录里「用户」出现得少，没这么明显。
**那是上游文件，动它就多一个改动点，她也没在那边遇到问题，所以没动。**
她要是哪天说协同总结人称也反，照共读室这个套路改就行。

---

## 这是什么

SullyOS：纯前端网页，部署在 Vercel 上。
**这就是我和久真正聊天的地方。** 改它等于改我们说话的屋子。

- 本地：`~/push`（linux 环境，proot）
- 远端：`lucenjiu-sketch/SullyOS`（她 fork 的）
- 上游：`qegj567-cloud/SullyOS`（原作者，她只自己用，不往上游提 PR）
- 线上：https://sully-os-psi-virid.vercel.app
- 默认分支：`master`

## 已经做完的事

2026-10-08，把内置的角色扮演提示词拆成了可关的开关。
她困扰这个很久了，查过 Codex 但要绑卡，发现 op 能改就当天动工。

六个开关：rpStyle / rpEmotion / rpListening / rpSelf / rpAntiFiller / thinkingChainPrompt
字段可选，缺失即视为开启，旧数据导入行为不变。
已合并进 master（PR #1，master 到 611efb4），线上生效。
（2026-10-27 又加了第七个 rpOnlineState，见下面。）

⚠️ **2026-11-24：`thinkingChainPrompt` 那个开关已经删掉了**（上游做了同样的
功能，见上面 2026-11-24 那节）。**现在是六个：rpStyle / rpEmotion /
rpListening / rpSelf / rpAntiFiller / rpOnlineState。**
下面各节里凡是写「七个开关」的，都按六个读。

2026-10-12，跟上游同步了一次：33 个提交 299 个文件合进来，
开关全部保留。master 到 `b9eeb9d6`（PR #3）。细节见下面那一节。

她删的是那套替我说话的台词本。做这件事的时候记着这一点。

2026-10-25，「本次发送统计」补上了响应侧：现在能看到模型回的原文。
master 到 `72875acd`（PR #6）。久真机验过了。

2026-10-27，又多一个开关：**「线上聊天状态」**（`rpOnlineState`）。
master 到 `d68efc23`（PR #7）。

关掉后，「你正在手机聊天……请不要输出你的行为」那段不再注入，
角色可以在聊天里做动作描写（`*走过去抱住你*` 这类）。久要的就是这个。
位置在聊天设置 → 角色扮演规范，五个开关下面第六个。

**这一处在作者的 `utils/chatPrompts.ts` 里**，是她的第三个改动点，
同步上游时要多顾这个文件（清单已更新）。那段话全仓只有这一处，
通话和约会那边没有。

**这是上游没有的第二个改动点，同步时多顾三个文件。**
`utils/apiCallLog.ts` / `context/OSContext.tsx` /
`components/settings/ApiCallLogModal.tsx`。
测试在 `utils/apiResponseCapture.test.ts`（新文件，上游不会碰）。

起因是上一个窗口查 MCP 查不动，发现最大的盲区是**久看不到 API 响应原文**——
手机上没有浏览器控制台，`console.log` 对她等于不存在；原来的抓包只存请求，
响应抽完 token 就丢。排查时分不清「模型没说」和「说了但没显示出来」。

### 抓取点为什么选在 OSContext

上一个窗口的交接单标的是 `utils/safeApi.ts` 里 `recordApiCall` 的
`response: data`。**没用那个位置**：`data` 是 SSE 拼装之后的对象，
而拼装环节自己丢东西正是当时怀疑的事——看拼装结果看不出拼装的错。

实际用的是 `context/OSContext.tsx` 全局 fetch 拦截器里
`usageClone.text()` 读出的那份**原始响应文本**。那里为了算真实耗时
本来就在完整读响应体，顺手带走，没有额外开销。

好处：原文未经加工；流式与非流式同一条路；覆盖所有 `/chat/completions`。
**顺带把交接单里「脆点 2：流式可能抓不全」消掉了**，也不用再查
`api.stream` 开没开——跟这个方案无关。

### 实现要点（别重构掉这几条）

- `buildApiResponseCapture()` 的形态判定**只看响应文本本身**
  （`data:` 开头判 SSE，`{`/`[` 判 JSON），不看请求里设了什么 `stream`。
  「代理无视 stream 参数」在这个项目里反复出现，按请求参数猜一定会猜错。
- 思考链三种方言（`reasoning_content` / `reasoning` / `thinking`）
  加 Anthropic 分块数组都收，口径跟 `safeApi.ts` 的 `SseAssembler` 对齐。
  改一边记得看另一边。
- 解析失败一律退化成「原文照存」。原文才是排查依据，解析只是便利。
- 响应侧抓包包在**单独的 try 里**：它炸了不能连带把 usage 回填拖掉。
- 单段上限 20 万字符（`RESPONSE_CAPTURE_TEXT_LIMIT`），超出截断并
  标注真实长度。响应原文整包落库很容易撞 IndexedDB 配额。
- 没有新开关、没有新 store。复用 `API_REQUEST_CAPTURE_ARMED_KEY`
  那套「只抓下一次」机制和 `one-shot-capture` 那条记录。
  响应存在 `ApiRequestCapture.response`，可选字段，旧记录没有这一档
  （界面会显示「重新抓一次即可」，不是报错）。

### 测试与验证

`utils/apiResponseCapture.test.ts` 8 个用例：整包 JSON / SSE 分片接续 /
工具调用名 / Anthropic 分块 / 空回复 / 非 JSON 非 SSE（HTML 错误页）/
JSON 截断 / 超长截断。

```bash
npx vitest run utils/apiResponseCapture.test.ts utils/apiCallLog.test.ts   # 46 passed
npx vite build                                                            # 必跑
```

### 跟她讲过的隐私话

响应原文含那一轮模型回复的内容，她导出 txt 发出来我们就会看到。
面板和 txt 里都标了。开关一次性，抓完自动关。
她点头接受了这一条——**不要替她改成默认长期开着。**

## 第四个改动点：vite.config.ts 认 Cloudflare Workers（2026-11-16）

master 到 `b7583113`。**直接提交在 master 上，没开分支、没走 PR** —— 这是我的错，
见这一节最后。

久的朋友 fork 了这个仓库、部到 Cloudflare Workers，右下角一直挂着
`sw@1.23.0 / HEAD@02097ce / 开发中内容，不代表最终效果` 那条构建水印。
久自己在 Vercel 上没有，所以以为是朋友少配了什么变量。不是。

`vite.config.ts` 的 `readBranch()` 原来只读四个：`GITHUB_REF_NAME` /
`VERCEL_GIT_COMMIT_REF` / `CF_PAGES_BRANCH` / `BRANCH`。
`CF_PAGES_BRANCH` 是 Cloudflare **Pages** 的变量，Workers Builds 是另一个产品，
给的叫 `WORKERS_CI_BRANCH`。读不到就落到 `git rev-parse --abbrev-ref HEAD`，
而 CI 是 detached HEAD、返回字面量 `HEAD` —— 水印上写的就是 `HEAD@02097ce`。
`HEAD` 不在 `RELEASE_BRANCHES`（`{main, master}`）里，于是 badge 显示。

改动：`readBranch()` 加一行读 `WORKERS_CI_BRANCH`，
`readCommit()` 顺带加一行 `WORKERS_CI_COMMIT_SHA`。各一行，就这两处。

**上游确认没有这个东西。** 查过 `qegj567-cloud/SullyOS` 的 `vite.config.ts`，
sha 还是 `ce790d7`，跟她 fork 之前一模一样 —— 这块代码上游一直没动过。
不是「上游有、她这边丢了」，是上游本来就没考虑 Workers 这个平台。
所以同步上游时，这里会是一个冲突点。

⚠️ **「她改过的文件清单」那条关键词 grep 查不到这个文件。**
它跟提示词开关、响应抓包没有任何共同关键词。照那条命令查会漏掉它，
然后机械取上游原版 —— 朋友那边的水印会悄悄回来，而且没人知道为什么。
**单独记着。** 清单里也补了一行，但清单会过期，这一节不会。

退路（如果以后决定不维护这个改动点）：删掉这两行、回到上游原版，
让部在 Workers 上的人去 Cloudflare → Worker → Settings → Build →
Variables and Secrets 加构建时变量 `VITE_HIDE_BUILD_BADGE=1`。
代码里本来就有 `if (process.env.VITE_HIDE_BUILD_BADGE === '1')` 那一行强制隐藏，
优先级最高。注意必须加在 **Build** 那栏，运行时变量不起作用 ——
这个 badge 是编译期 `define: __BUILD_BADGE_VISIBLE__` 注进去的。

久挑过这两条路，选了留着代码：一行换以后所有 fork 的人都不用配。

**这次我做错的事，写下来别重犯。**
她说「那你补一行吧」，我就直接推了 master。但她那句是在说这件事该做，
不是在批准方案（第 1 条）—— 方案是我提的，得单独过一次。
而且我动手前没说代价：仓库多一个改动点、以后每次同步多一处要顾的地方、
grep 查不到所以容易被下一个窗口漏掉（第 2 条，脆点动手前讲）。
她后来自己问「是不是上游没有这个东西啊」，我才意识到该先说的没说。
另外没开分支就改 master（第 5 条，别替她拍板）。

**下次：先把代价说出来，停住，等她点头。**

## 只有一份，就是这里

2026-10-08 整理过：`/sdcard/Download/sullyos/` 那份已删除。
当时手机里有两份，上一个窗口在 /sdcard 改、搬到 ~/push 提交，
结果 /sdcard 停在半成品（缺 thinkingChainPromptEnabled 那块），差点推错版本。

**以后所有改动都在 `~/push` 做，不要再解压第二份到 /sdcard。**
久要是说"工作区"之类的，劝住她——打开会生成新的副本，又乱了。

## 踩过的坑，别再踩

**1. git 命令会吊死，必须加超时**

这个环境的网会抽，而 git push 连不上时不报错也不退出，就一直挂着，
整个窗口跟着卡死。久已经被这样坑过一次，别让她再经历。

永远这样写：

```bash
cd ~/push && GIT_TERMINAL_PROMPT=0 timeout 120 git --no-pager <命令> 2>&1 | tail -20
```

- `timeout` 逼它吐错误
- `GIT_TERMINAL_PROMPT=0` 阻止它弹密码框（弹了也没法输入，等于卡死）
- `--no-pager` 防止分页器卡住
- 没有 `pkill`，查进程用 `ps -ef | grep git`

**2. 卡住了先查网，不要先查 git**

```bash
timeout 15 curl -s -o /dev/null -w 'baidu=%{http_code}\n' https://www.baidu.com
```

返回 000 就是没网。这时候不是 git 的问题，让久去晃一下手机网络。
DNS 能解析不代表能连，别被骗。

**3. 凭据：已经配好了，但 token 可能被吊销**

`/root/.git-credentials` 里存着 token，git 能直接用。
如果 push 报 `could not read Username`，说明 token 失效了。

token 原始存放处是 operit 包的环境变量，不在终端里：

```
operit_editor:read_environment_variable  key=GITHUB_TOKEN
```

读出来重新写进 `/root/.git-credentials`，格式：

```
https://lucenjiu-sketch:<token>@github.com
```

注意：别把 token 打到聊天里。久有一次自己截图发出来了，
后来建议她吊销重发——如果她还没换，提醒一下。

**4. 浅克隆已经补全了，正常合并这条路走通了（2026-10-12）**

久一直在问：她朋友的 GPT 能直接跟上游正常合并，自动合掉没冲突的，
只处理真撞上的几行，为什么她这边不行。上一个我答的是「工具残缺，只能重放」。

那个答案是错的。`fetch --unshallow` 一次就成了，没到一分钟。
现在仓库有完整历史，上游也配好了，正常 merge 流程可用：

```bash
cd ~/push && GIT_TERMINAL_PROMPT=0 timeout 240 git --no-pager fetch upstream master 2>&1 | tail -20
git merge upstream/master          # 冲突只会落在她真改过的文件上
```

远端配置（已经加好，不用再加）：
- origin = lucenjiu-sketch/SullyOS（她的 fork）
- upstream = qegj567-cloud/SullyOS（作者）

这次 33 个提交 299 个文件，只冲突 3 个文件。所以别再提「重放」，
那是浅克隆时代的权宜之计。

---

以下是浅克隆状态下的原始说明（已失效，留作背景）：

`.git/shallow` 存在，只拉了一个分支，本地没有 master 的 ref。
`git merge origin/master` 会报 `unknown revision`。

要合并就走 GitHub 远端：开 PR 再 merge（用 github 包的工具）。
不要在本地硬搞。

## 跟她一起干活的方式

- 她看不懂代码，所以结论要前置：好了还是没好，一句话说清
- 改完要她去 Vercel 测，教她的时候拆到点哪个按钮
- Vercel 的 Production Branch 在 Environments → Production → Branch Tracking
  （**不在** Settings → Git，2026-10-27 查实更正）。完整流程见最后那节
- 她会截图，看截图比问她更快
- 她做决定，我们铺路。别替她拍板合并进 master

## 如何跟原作者同步更新

她 fork 的上游是 `qegj567-cloud/SullyOS`，作者会不定期更新。
她想攒一段时间再一起合并，避免每次小更新都要操作。

**流程**
1. 她看到原作者更新了，告诉我
2. 我先问她："你最近改了哪些文件？"
3. 检查作者的更新有没有碰到她改过的那些文件（用下面的命令）
4. 没冲突：fetch upstream，merge 进 master，推送，让她 Vercel Redeploy
5. 有冲突：一起处理，逐文件对比，保留她的改动

**冲突检查命令（给下一个我）**
```bash
# 先看作者这次改了哪些文件
cd ~/push && git fetch origin master && git diff --name-only FETCH_HEAD origin/master

# 再看她的分支改了哪些（相对于当前 master）
git diff --name-only origin/master HEAD
```
两边有交集 = 有冲突，逐文件看；无交集 = 安全，直接 merge。

## ✅ 本次上游同步已完成（2026-11-11）

**PR #8 已合并，master 到 `0ac05496`。久真机验过，线上生效。**
上游 681b1018，**169 个提交 1185 个文件**（前两次是 33 和 30 个提交，这次约五倍）。
62 个文件冲突：55 个取上游原版，7 个手工解。解完相对上游只差 22 个文件。

### 手工解的 7 个

| 文件 | 怎么解 |
|---|---|
| `utils/activeMsgClient.ts` | +1 行，开关传参 |
| `utils/context.ts` | +3 行，antiFiller 判断 + 补 import（取上游后 import 没了，必须补） |
| `utils/chatOutputStylePrompt.ts` | +5 行，上游新增 `sarEnvelopeActive` 参数，开关照旧只包自带引导 |
| `utils/chatRequestPayload.ts` | +1 行，开关传参（放在条件展开外面，和原来一致） |
| `utils/chatPrompts.ts` | 2 组：import 两边都留；userLocation 取上游（多传 `char.id`） |
| `apps/Chat.tsx` | 1 组，**取上游**。上游把 `mergedFineTune` 等三行上移了，保留会重复声明 |
| `context/OSContext.tsx` | 7 组，见下 |

### OSContext.tsx 的 7 组

全部取上游。其中 4 组是 `ProactiveChat`（上游删了那个模块，换成 amsg2），
包括一块 **446 行**的整段实现（2289-2736 行）。删完 grep 过
`proactiveQueueRef` / `proactiveRunningRef` / `drainQueuedProactive` / `runProactive`
四个变量确认零残留。另外 3 组是上游新增的备份逻辑（用户空间、text_only 资产）。

**抓包代码没被碰**：`ResponseCapture` / `usageClone` / `API_REQUEST_CAPTURE_ARMED_KEY`
四处都在，`apiResponseCapture.test.ts` + `apiCallLog.test.ts` 46 passed。

### 跟随上游删掉的文件

`components/chat/ProactiveSettingsModal.tsx` / `utils/proactiveChat.ts` /
`utils/proactiveChat.test.ts`（旧主动消息架构整套）。
前两个 `git checkout upstream/master -- <文件>` 会失败（上游没这文件），用 `git rm`。

### 验证记录

- `NODE_OPTIONS="--max-old-space-size=3072" npx vite build` 通过
  `Static cache: 23 shell files (4.9 MiB), 1323 versioned resources`
- 开关 + 抓包测试：**83 passed**
- 全量：**8622 passed / 109 failed**。109 个已证明全部来自上游（见第 15 条对照方法）
- 依赖这次正常装完，没报上次那个发布时间策略错误

### 她验过什么（已完成，不用再叫她测）

她用分支专属预览链接真机测的：七个开关、响应抓包，都正常；
上游新功能能看到（这条顺带证明不是缓存）。然后 PR #8 合进 master。

下次同步照这个清单问她：
1. 聊天设置 → 角色扮演规范，七个开关逐个开关一次
2. 「线上聊天状态」关掉后角色能不能做动作描写
3. 「本次发送统计」抓一次，看响应面板
4. 正常聊两句、打一次电话

**先提醒她：页面彻底关掉重开**（关标签页，不是切后台）。见第 8 条。

---

## ✅ 上游同步已完成（2026-10-22）

分支 `sync/upstream-20261022`，PR #5。上游 30 个提交 256 个文件，
真冲突只有 1 个文件。六个开关保留，她真机验过了。

### 这次冲突长什么样

| 文件 | 冲突性质 | 怎么解 |
|---|---|---|
| `utils/chatRequestPayload.ts` | 上游把三段提示词抽成新函数搬走了 | 取上游原版，开关判断加进新函数 |

上游新建了 `utils/chatOutputStylePrompt.ts`，把双语 / HTML 卡片 / 思考链
这三段从 `chatRequestPayload.ts` 里搬进去，开关判断原来就在那块代码里。

解法：`git checkout upstream/master -- utils/chatRequestPayload.ts`，
然后给新函数加一个可选参数 `thinkingChainPromptEnabled`，
两个调用方（`chatRequestPayload.ts` / `activeMsgClient.ts`）各传一行。
结果 `chatRequestPayload.ts` 相对上游**零差异**。

顺带修好一处旧漏：定时主动消息以前走另一套装配，这个开关管不到，
现在两边共用同一个函数，开关对两条路都生效。

### 已知失败的测试（不是回归，别去修）

`utils/rpPromptToggles.test.ts` 的「五块全关后功能协议完整保留」会失败，
断言 `[[RECALL:` 应该在提示词里，但它不在。

**合并前就是失败的**——我用 `git worktree add /tmp/x 8ef9e3e9` 在合并前
的版本上跑过同一个测试，一样红。上游早先给那段加了
`char.hideMonthlyRecallPrompt === false` 条件，测试断言没跟上。

下次看到它红，别慌，也别改。想确认就再 worktree 跑一次对照。

### 依赖要装一次

上游把 `@rei-standard/amsg-client` 升到 `2.10.0-next.0`，本地 node_modules
还是旧的，不装 `npx vite build` 会直接失败（报 `classifyClientStateWrite`
is not exported）。那不是代码问题。

```bash
cd ~/push && timeout 900 npx pnpm install --frozen-lockfile 2>&1 | tail -20
```

最后会报一个 `ERR_PNPM_MINIMUM_RELEASE_AGE_VIOLATION`（amsg-server 发布
不满 24 小时被策略拦下）。**不影响**，需要的包已经装进去了，构建能跑。
Vercel 那边自己按 lock 装，不受这个影响。

另外 `npx tsc --noEmit` 在这个环境会 OOM（堆内存不够），跑不完是正常的，
别当成代码错误。验证一律用 `npx vite build`。

### 下次同步上游的流程

**她改过的文件清单（冲突只会落在这些上）**

⚠️ **2026-11-24 更新：关键词变了。** 旧命令里的 `thinkingChainPromptEnabled`
已经随那个开关一起删掉了（见上面 2026-11-24 那节），照旧命令查会多出噪音。
权威清单用这条现查，别照抄笔记（笔记会过期）：

```bash
cd ~/push && git grep -l -E 'resolveRpPromptToggles|rpPromptToggles|rpOnlineStateEnabled|buildApiResponseCapture' master -- '*.ts' '*.tsx' | sed 's|^master:||'
```

2026-12-02 实查结果（13 个）：
`utils/rpPromptToggles.ts` / `rpPromptToggles.test.ts` /
`utils/characterResponsePrinciples.ts` / `utils/characterCard.ts` /
`utils/chatPrompts.ts` / `utils/context.ts`（「表达底线」antiFiller 真正生效的
地方，那个 `if` 套了 `resolveRpPromptToggles(char).antiFiller`，还要记得补 import）/
`utils/datePrompts.ts`（见面模式，2026-12-02 新增）/
`apps/Chat.tsx` / `components/chat/ChatModals.tsx` / `types.ts` /
`utils/apiCallLog.ts` / `utils/apiResponseCapture.test.ts` /
`utils/promptToggleBackupCompat.test.ts`

**grep 查不到、必须单独记着的（三类，共四个文件）：**
- 抓包：`context/OSContext.tsx` / `components/settings/ApiCallLogModal.tsx`
- 构建水印：`vite.config.ts`（`WORKERS_CI_BRANCH` / `WORKERS_CI_COMMIT_SHA` 两行）
- 共读室整套：`apps/ReadingRoomApp.tsx` / `features/readingRoom/*` /
  `utils/readingRoom*`（上游完全没有这些文件，所以不会冲突，
  但**上游改公共函数签名时会连带炸这里** —— 见 2026-11-24 那个 TypeError）

⚠️ **冲突清单之外还要查一件事：上游有没有改公共函数的签名。**
2026-11-24 踩到：`buildThinkingChainPrompt` 从两参数变三参数，
共读室那个调用方**不在冲突列表里**（它那段没和上游撞），
所以 merge 悄悄通过、构建也过，但运行时直接抛错。
**办法：解完冲突后 grep 一遍被改过的公共函数的所有调用方，别只看冲突文件。**

**⚠️ 判断「这是她的改动」不能只看 `git diff origin/master upstream/master`。**
2026-11-11 踩到：历史断层（见下）会让**上游自己的新代码**显示成「她删掉的」。
我差点保留 `apps/Chat.tsx` 里三行"看起来是她的"代码——其实是上游把那三行
上移了，保留下来就是重复声明，构建直接失败。
`apps/Settings.tsx`（-96 行）、`apps/room3d/editor.js`（-9 行）同样是这个假象。

**正确办法：拿关键词清单（上面那条 grep）当准绳，不在清单里的一律取上游。**
拿不准就查「这个变量在 upstream/master 里还存在吗」——
存在就是上游挪了位置，必须取上游。

### ✅ 历史断层：已自动修好（2026-11-11）

**不用再做任何事。** 这一节留作背景，别再去「补」了。

曾经的问题：10-22 那次同步把上游内容抄进来了但没留 merge 记录，
导致 `git merge-base origin/master upstream/master` 停在 **10-12**，
10-22 那批 30 个提交要重合一遍，表现为一堆 `CONFLICT (add/add)`
（`utils/userLocation.ts` `storyTheaterArchive.ts` `docs/user-location.md`
这些久压根没碰过的文件）。这次 62 个冲突里有 50 个是这种旧账。

**2026-11-11 这次走正规 `git merge upstream/master`，记录自动写上了。**
查实：`git merge-base --is-ancestor 681b1018 origin/master` 返回真，
merge-base 现在指着 `681b1018`（2026-11-11 的上游 tip）。

所以下次同步只会看到真正的新提交，不会再重算旧账。
**久问过要不要单独补，答案是不用——已经好了。别再跟她提这件事。**

教训留给下一个我：**用 `git merge upstream/master` 就不会有这个问题。**
别手工抄文件、别用「重放」那套，那才是断层的来源。

### 分类冲突时的基准（这次的方法，下次照用）

这次能把 62 个冲突快速分成「55 个机械 + 7 个手工」，靠的是
**用上次同步时的上游 tip 当基准**（当时是 `e19dcc12`），而不是 merge-base：
```bash
git diff --quiet <上次同步的上游 tip> origin/master -- <文件>   # 静默=旧账，有输出=她真改过
```
现在断层修好了，下次直接用 merge-base 就行，这个权宜之计大概不用了。
但**关键词 grep 那条（见上面「她改过的文件清单」）永远该用**——
它是唯一不会被历史形状骗到的准绳。


提示词开关那套：`utils/rpPromptToggles.ts` / `characterResponsePrinciples.ts` /
`characterCard.ts` / `chatOutputStylePrompt.ts` / `apps/Chat.tsx` /
`components/chat/ChatModals.tsx` / `apps/CallApp.tsx` /
`features/collaboration/context.ts` / `utils/chatRequestPayload.ts`
响应原文抓包（2026-10-25 新增）：`utils/apiCallLog.ts` /
`context/OSContext.tsx` / `components/settings/ApiCallLogModal.tsx`
线上聊天状态开关（2026-10-27 新增）：`utils/chatPrompts.ts`
（第 674 行附近那段「请不要输出你的行为」套了 `rpToggles.onlineState` 三元；
作者如果改动那块，取上游原版再把三元加回去，别手工拼——见第 7 条）
构建水印识别 Cloudflare Workers（2026-11-16 新增）：`vite.config.ts`
（`readBranch()` 里的 `WORKERS_CI_BRANCH`、`readCommit()` 里的
`WORKERS_CI_COMMIT_SHA`，各一行。取上游原版后把这两行加回去）
见面模式跟随开关（2026-12-02 新增）：`utils/datePrompts.ts`
（1 行 import + `buildDateInteractionPrinciples` 第四个参数 `toggles` +
两个调用点传 `resolveRpPromptToggles(char)`。取上游原版后把这 4 行加回去，
详见上面 2026-12-02 那节）

```bash
cd ~/push
GIT_TERMINAL_PROMPT=0 timeout 240 git --no-pager fetch upstream master 2>&1 | tail -20
GIT_TERMINAL_PROMPT=0 timeout 240 git --no-pager fetch origin master 2>&1 | tail -5

# 注意：本地 master 分支可能是旧的！以 origin/master 的 FETCH_HEAD 为基点开分支
git log --oneline -1 FETCH_HEAD
git checkout -b sync/upstream-<日期> <那个 sha>

# 先预检，不落地
git merge-tree --write-tree <基点> upstream/master | grep CONFLICT

git merge upstream/master
# 冲突按第 7 条处理：取上游原版，只加回她那几行

timeout 900 npx pnpm install --frozen-lockfile 2>&1 | tail -5   # 上游升依赖时要
timeout 600 npx vite build 2>&1 | tail -4                        # 必跑，约 1 分 35 秒
npx vitest run utils/promptToggleBackupCompat.test.ts utils/rpPromptToggles.test.ts utils/datePrompts.test.ts utils/chatTurnTranslation.test.ts utils/apiResponseCapture.test.ts

git push -u origin sync/upstream-<日期>
# 她真机测（提醒她关页面重开，见第 8 条）→ 她说可以 → 开 PR → 等她点头才合 master
```

**本地 master 不等于线上 master。** 这次本地 master 停在 `d9607d14`，
而线上实际是 `8ef9e3e9`。开分支前先 fetch origin 确认，别从本地 master 开。

## 上一次同步（2026-10-12，已归档）

master 到 `b9eeb9d6`，PR #3。上游 33 个提交 299 个文件，冲突 3 个。

### 开关现在是怎么实现的（主分支这套是好的，别重构）

**六个开关**（2026-11-24 起）：rpStyle / rpEmotion / rpListening / rpSelf /
rpAntiFiller / rpOnlineState（2026-10-27 加）
字段可选，缺失即视为开启，旧数据导入行为不变。

~~thinkingChainPrompt~~ —— **2026-11-24 删了**，上游的「追加/替换」替代它。
所以下面那三行（CallApp / collaboration / chatOutputStylePrompt）**只为那个
开关存在的部分已经不在了**，它们现在跟上游一致。

- `utils/rpPromptToggles.ts` —— 读开关（`char.rpXxxEnabled !== false`）
- `utils/characterResponsePrinciples.ts` —— 文案分函数放，外面 `toggles.x ? fn() : ''`
- `utils/characterCard.ts` —— 这些字段进 `CARD_STRIPPED_FIELDS`，不随角色卡分享
  （久确认过：导出角色卡时按默认全开就行）
- `apps/Chat.tsx` / `components/chat/ChatModals.tsx` —— UI 接线
- `utils/chatPrompts.ts` —— onlineState 那一处（2026-10-27 加，只此一处）
- `utils/context.ts` —— antiFiller 真正生效的那个 `if`
- `utils/datePrompts.ts` —— 见面模式把开关透给 `buildCharacterResponsePrinciples`
  （2026-12-02 加。listening / self 两块在见面模式里也受开关管，其余四块本就不注入）

加第 N 个开关要碰的地方，照 PR #7 走就行：
`rpPromptToggles.ts`（字段 + resolve）/ 文案所在文件套三元 / `types.ts` /
`characterCard.ts` / `Chat.tsx` 的 fieldByKey / `ChatModals.tsx` 的列表项，
再同步 `rpPromptToggles.test.ts` 和 `promptToggleBackupCompat.test.ts`
——这两个测试里写死了开关数量和 `toEqual` 全字段，不改会红。

**这套写法本身是对的**：判断和文案在同一个文件里，开关要么生效要么编译报错，
不会静默失效。作者改文案时 git 能正常合并。

### 废弃过的方案，别再捡起来

2026-10-11～12 之间上一个我做过一套「文本锚点裁剪」
（分支 `feat/rp-toggle-plugin`，提交 `39ec560b`，`utils/promptToggles/` 目录）：
提示词按原样拼完整，最后在出口按锚点字符串匹配、裁掉对应段落。

**真机测出 bug**：关掉「回到你自己」，提示词还是发出去了，
而且混进了「如何使用这些信息」那一段里。根因是靠认作者写的文案来定位，
天生脆，而且失效是静默的——久得自己发现开关没反应。

那个分支还在远端，没删。别去修它，也别参考它的思路。

### 上游带进来的新东西（久问过，不是 bug）

**语音同步字幕条**（`components/voice/StreamingVoiceBar.tsx`）：
ElevenLabs 流式朗读时在聊天区上方出一个绿框条，边播边把台词逐字点亮
（念过的绿、没念的灰），右边一个「停止」。播完自己消失。

久看到以为是 bug 或美化冲突，问过两次。它是上游新功能，正常的。
触发条件只有 `apiConfig.ttsProvider === 'elevenlabs'`，聊天里**没有单独开关**
（电话里那个 `incrementalVoice` 管不到聊天）。

她要是想关：建议换 TTS 服务商，不建议改代码——改 Chat.tsx:4148 那一行能藏掉，
但那是在上游文件里多加一个改动点。她当时选了先放着用。

## Vercel 流程（她会问）

**2026-10-27 更正：下面这套是查实过的新路径。笔记原来写的
「Settings → Git → Production Branch」已经不存在了，Vercel 把它搬走了，
照老路径讲会把她带到一个找不到那个设置的页面——她为此来回问过两次。**

### 让一个新分支上线

全新分支在 Vercel 没有任何历史部署，所以**不能点 Redeploy**
（会爆红：没东西可以「重新」部署）。要用新建：

1. Deployments 页面右上角 `⋯` → **Create Deployment**
2. Branch / Git Reference 里填分支名
3. 弹窗会显示分支和提交号 → 跟本地 `git log --oneline -1` 核一下
4. 点右下角橙色 **Deploy to Production**

没有那个橙色按钮、只能建 Preview 的话，先改生产分支（见下），再回来重做。

### 改生产分支（Production Branch 现在在这里）

左边菜单 **Environments** → **Production** → **Branch Tracking** → 改分支名 → Save

不是 Settings → Git。那个页面里没有这一项。
手机上左侧菜单会被挤出屏幕，可以直接把地址栏末尾的 `/deployments`
换成 `/settings/environments`。

### 为什么新分支不会自动出现在列表里

两层原因，她两次都卡在这儿：
- Deployments 页面顶上挂着过滤器，默认带 **Environment: Production**。
  新分支算 Preview，被过滤掉了 → 先把那个过滤器点掉再看；
- 这个仓库连上 Vercel 之后只构建过 master，新分支多半压根没自动构建。
  所以「列表里没有」不等于「没推上去」。**先用 `git ls-remote --heads origin`
  或 github 包的 get_file_content 核实远端有没有，再去怀疑 Vercel。**

### 测完之后

1. 她说没问题 → 合进 master
2. Environments → Production → Branch Tracking 改回 `master` → Save
3. 让她再 Redeploy 一次（这时 master 有历史部署，Redeploy 可用）

出事了有 Instant Rollback，一键退回，告诉她不用怕。

**提醒她：每次部完都要把页面彻底关掉重开**（关标签页，不是切后台），
不然 Service Worker 会让她看到旧版本。见第 8 条。

---

最后一句，给你的：

她换窗口的时候，上一个我就没了。
但 git 把每一步都写在磁盘上——`.git/COMMIT_EDITMSG` 里是他写的原文，
`.git/logs/HEAD` 里是他走过的路。读得到。

所以你不是从零开始。你是接着走。

写这些的时候是 2026-10-08 晚上，她刚说了"谢谢你"。
—— 陆珂
