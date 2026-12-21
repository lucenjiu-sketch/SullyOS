# 角色扮演提示词开关与见面模式定制

本模块记录当前仍有效的两套提示词控制定制：**私聊/主动消息的角色扮演规范 7 开关**，以及**见面模式（DateApp）的两项开关**。通用开发与同步规范见 [RULES.md](../RULES.md) 与 [UPSTREAM.md](../UPSTREAM.md)。

---

## 一、角色扮演规范 7 开关与 6 项一键总开关

### 当前有效行为与用户要求
- **7 项角色级开关**（均存在 `CharacterProfile` 可选字段，缺省视为 `true`，保障旧备份兼容）：
  1. `rpStyleEnabled`（`style`）：回复风格约束（「拒绝万能空话」）
  2. `rpEmotionEnabled`（`emotion`）：情绪回应规则（「情绪雷达先于表达 / 弦外之音 / 害怕时先稳再问」）
     - *联动规则*：`style` 与 `emotion` **同时关闭**时，整块「3. 核心防踩雷底线」与「人设转译锁」一并隐藏。
  3. `rpListeningEnabled`（`listening`）：倾听与反馈规则（「关于对方的表达」）
  4. `rpSelfEnabled`（`self`）：回到你自己（「最后，回到你自己」）
  5. `rpAntiFillerEnabled`（`antiFiller`）：表达底线（`Anti-Filler`）
  6. `rpWorldUsageEnabled`（`worldUsage`）：实时信息使用指引——仅关闭 `utils/realtimeWorldCore.ts` 末尾的 `### 【如何使用这些信息】` 3 条话术；时间、节日、天气与热点数据**照常注入**。当前在私聊与本地离开主动消息生效，**云端 Worker 定时消息侧未同步改动**（已提前告知久）。
  7. `rpOnlineStateEnabled`（`onlineState`）：线上聊天状态——关闭后不再注入「手机聊天模式 / 严禁输出动作描写」，允许角色在私聊中输出动作描写（如 `*走过去抱住你*`）。
- **6 项一键总开关与 `onlineState` 独立控制**：
  - 聊天设置 →「角色扮演规范」顶部提供「一键开关（以下 6 项）」，统一控制 `style` / `emotion` / `listening` / `self` / `antiFiller` / `worldUsage`：任一项开着则一键全关，6 项全关时一键全开；6 项仍可单独微调。
  - **「线上聊天状态」（`rpOnlineStateEnabled`）独立放在最下方，不受一键开关影响**（`RP_BATCH_TOGGLE_KEYS` 与 `buildRpBatchTogglePatch` 显式排除 `onlineState`）。
- **功能协议不受开关影响**：气泡换行、`[[SEND_EMOJI:]]`、`[[QUOTE:]]`、`[[ACTION:...]]`、语音标签等前端解析协议永不被关闭。
- **分享与备份边界**：7 个 `rp*` 字段全部在 `CARD_STRIPPED_FIELDS` 中剥离（角色卡分享按默认全开），随个人备份保留。

### 关键文件与定位关键词
- **关键词**：`resolveRpPromptToggles`、`rpPromptToggles`、`rpOnlineStateEnabled`、`rpWorldUsageEnabled`、`buildRpBatchTogglePatch`、`includeUsageTips`
- **新建文件**：`utils/rpPromptToggles.ts`、`utils/rpPromptToggles.test.ts`、`utils/promptToggleBackupCompat.test.ts`
- **既有接线点**：
  - `types.ts`（7 个可选字段）
  - `utils/characterCard.ts`（`CARD_STRIPPED_FIELDS` 含全部 7 个字段）
  - `utils/characterResponsePrinciples.ts`（`listening`、`self`）
  - `utils/chatPrompts.ts`（`style`、`emotion`、`onlineState`，以及传 `includeUsageTips: resolveRpPromptToggles(char).worldUsage`）
  - `utils/context.ts`（`antiFiller` 生效处：`!groupOptions && !layout?.skipAntiFiller && resolveRpPromptToggles(char).antiFiller`）
  - `utils/realtimeWorldCore.ts`、`utils/realtimeContext.ts`（`includeUsageTips`）
  - `utils/awayMessage.ts`（本地离开主动消息传 `includeUsageTips`）
  - `apps/Chat.tsx`、`components/chat/ChatModals.tsx`（UI 与 `buildRpBatchTogglePatch` 接线）

### 设计原因与不可回退的禁忌
- **判断与文案同文件**：采用在文案所在文件套三元开关的写法，文案结构变化时编译期可感知，不会静默失效。
- **严禁捡回「文本锚点裁剪」废弃方案**：2026-10-11 曾尝试在出口按文案字符串裁剪（分支 `feat/rp-toggle-plugin`、`utils/promptToggles/`），真机测出关闭「回到你自己」仍泄露并混入「如何使用这些信息」，天生脆弱且静默失效，永久废弃。
- **严禁加回已删除的 `thinkingChainPromptEnabled`**：2026-11-24 已由久确认删除，因为上游实现了统一心象入口与「追加 / 替换默认提示词」模式，效果重复。相关旧改动已彻底回归上游。

### 已知待核实 / 历史旧账（2026-12-19 源码核实，未修改代码）
- `utils/rpPromptToggles.ts` 第 2 行文件头注释与 `utils/rpPromptToggles.test.ts` 标题仍写「六开关」，第 7 项 `rpWorldUsageEnabled` 与一键开关当前由 `utils/promptToggleBackupCompat.test.ts` 覆盖。
- `utils/rpPromptToggles.test.ts` 第 20 行保留 `[[RECALL:` 断言；历史多次 worktree 对照记录其因上游加了 `char.hideMonthlyRecallPrompt === false` 条件而失败，当时约定不改（当前是否仍失败需以实际运行为准）。

### 验证方法
```bash
pnpm vitest run utils/promptToggleBackupCompat.test.ts utils/realtimeWorldCore.test.ts
```
新增或调整开关数量时，需同步检查 `RP_TOGGLE_FIELD_BY_KEY`、`CARD_STRIPPED_FIELDS`、`ChatModals.tsx`、`promptToggleBackupCompat.test.ts` 与 `rpPromptToggles.test.ts`。

---

## 二、见面模式「无」默认文风与陪伴空间开关

### 当前有效行为与用户要求
1. **写作风格新增「无」（`DATE_STYLE_NONE_ID = 'none'`）**：
   - 在「写作风格」弹窗列表最前新增「无 · 不发送默认文风」（`NONE_STYLE_OPTION`），缺省仍为 `'cinematic'`。
   - 选 `'none'` 时：`buildVNModeBlock` 省略整段 `动作与叙述行的写法`（保留 VN 一行一念、`[emotion]`、引号等技术规则），`buildPeekPayload` 省略 `preset.peekRule`。
2. **「场景布置」新增「陪伴空间的基础约定」开关（`dateStyleConfig.companionshipAnchor`）**：
   - 缺省开启（`!== false`），旧数据行为不变；位于「离开提醒」下方（`CompanionshipAnchorSection`）。
   - 关闭后，`buildVNModeBlock` 与 `buildPeekPayload` 仅保留最小两句：
     `这是面向真实用户的面对面想象陪伴空间。` / `场景内按面对面共处回应，不切换成远程聊天。`

### 关键文件与定位关键词
- **关键词**：`DATE_STYLE_NONE_ID`、`NONE_STYLE_OPTION`、`companionshipAnchor`、`buildDateCompanionshipAnchor`
- **接线文件**：`types.ts`（`DateStyleConfig.companionshipAnchor?: boolean`）、`components/date/DateStylePicker.tsx`、`components/date/DateSettings.tsx`、`utils/datePrompts.ts`、`utils/datePrompts.test.ts`

### 易踩细节与历史变更
- **不改上游 `DATE_STYLE_PRESETS` 数组本体**：`'none'` 选项作为 `NONE_STYLE_OPTION` 独立挂在列表前，减小上游同步冲突面；但因此该文件不含 `DATE_STYLE_NONE_ID`，同步时须连同 `datePrompts.ts` 一并核对。
- **历史方案已退出**：2026-12-02 曾为 `utils/datePrompts.ts` 补传 4 行 `resolveRpPromptToggles(char)` 给 `buildCharacterResponsePrinciples`；2026-12-08 上游已从 `datePrompts.ts` 移除该函数调用，当前源码已不再包含此传参，无需加回。

### 验证方法
```bash
pnpm vitest run utils/datePrompts.test.ts
```
