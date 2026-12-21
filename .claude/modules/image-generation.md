# AI 生图模块（OpenAI 兼容 + NovelAI 原生）

本模块记录私聊 AI 生图功能的配置、交互规则、代理安全边界与清理策略。

---

## 一、当前有效行为与用户已确认的要求

1. **双层开关（角色单独控制）**：
   - 全局在「设置 → AI 生图」配置接口参数；
   - 每个角色的「聊天设置」中单独放置「允许角色发图（AI 生图）」卡片（`imageGenEnabled`，默认关闭，随角色卡分享剥离）。
2. **默认不自动生图**：
   - 角色先发送文字提示词卡片，用户查看满意后再点击「生成图片」；
   - 提供「启用自动生图」开关（默认关闭）：严格等待当前角色历史加载完成后才监听，且**仅对 60 秒内的新卡片生效**，绝不翻旧账触发历史消息。
3. **提示词语言分开与可命名预设**：
   - OpenAI 兼容接口支持在「通用 / GPT（中文自然语言）」与「中转站 NAI（英文标签）」间切换；
   - 支持小图/自定义尺寸及全套 NAI 采样参数（Sampler / Noise Schedule / Steps / Scale / Rescale / Seed / Variety Boost / Quality+ / SMEA）与可命名提示词预设一键切换；
   - **隐私与上下文边界（重要）**：设置里的画师串、正负面预设词**仅在点击生图瞬间拼接，绝不进入聊天上下文**；
   - **草稿测试边界**：设置页的测试生图 / 拉取模型 / 验证 Token 仅使用当前草稿参数测试，不偷偷覆盖已保存配置。
4. **大图预览、多版本保留与图片格式**：
   - 重 roll 追加新图不覆盖旧图，支持 `< 1/2 >` 切换版本；
   - 「✓ 使用这张」等落库完成后再提示成功；支持查看/手动改提示词重画、网页端直接下载清晰原图（不弹系统转发）、删除单张；
   - 设置提供「自动转为 JPG 节省空间」（保持原分辨率，默认关闭）。
5. **5 天自动清理与手动清理**：
   - 启动数据加载就绪后按需执行（`context/OSContext.tsx`），**只清理 `type === 'generated_image'` 的 AI 生图**，绝不动用户发图、表情包或头像；
   - 清理后消息退回文字提示词卡片，无引用 blob 从本地删除且不进备份。

---

## 二、代理架构与安全 / 平台约束

- **Vercel Serverless Functions 状态（核实日期：2026-12-21）**：
  - 实查仓库 `api/` 目录下共有 **12 个 `.ts` 文件**（含本模块的 `api/novelai/generate.ts` 与 `api/imagegen/proxy.ts`），已达 Vercel Hobby 免费版 12 个函数上限。
  - 若需新增服务端代理逻辑，须先核实当前部署套餐额度与 `api/` 实有文件数，优先在现有端点按参数分支复用（如小红书读图复用了 `api/imagegen/proxy.ts` 的 `GET ?xhs=1&url=...`）。
- **Netlify 兼容**：同步提供 `netlify/functions/novelai-generate.ts` 与 `netlify/functions/imagegen-proxy.ts`（Netlify Functions v2 自定义 `/api/*` 路径，零改 `netlify.toml`）。
- **代理安全**：
  - `api/imagegen/proxy.ts` 校验解析后的真实 IPv4/IPv6 与重定向目标，防止 SSRF；
  - NovelAI 自定义反代统一规整 Base URL 后再拼接生图与 `?verify=1` 验证地址。

---

## 三、关键文件、数据结构与定位关键词

- **关键词**：`imageGen`、`imageGenEnabled`、`generated_image`、`GeneratedImageBubble`、`GeneratedImageModal`、`cleanupGeneratedImages`
- **新建文件（上游零冲突）**：
  - 代理：`api/novelai/generate.ts`、`api/imagegen/proxy.ts`、`netlify/functions/novelai-generate.ts`、`netlify/functions/imagegen-proxy.ts`
  - 核心与测试：`utils/imageGenTypes.ts`、`utils/imageGen.ts`、`utils/imageGen.test.ts`
  - 界面：`components/settings/ImageGenSettingsSection.tsx`、`components/chat/GeneratedImageBubble.tsx`、`components/chat/GeneratedImageModal.tsx`
- **既有上游接线点**：
  - `types.ts`、`utils/characterCard.ts`（`CARD_STRIPPED_FIELDS` 含 `imageGenEnabled`）
  - `context/OSContext.tsx`（同步 `setActiveImageGenConfig` 与启动后自动清理）
  - `utils/chatPrompts.ts`、`utils/applyAssistantPostProcessing.ts`
  - `components/chat/MessageItem.tsx`（渲染与 `React.memo` 比较）、`components/chat/ChatMessageRows.tsx`（`generatingImageMsgIds` / `onOpenGeneratedImage`）、`components/chat/ChatModals.tsx`、`apps/Chat.tsx`、`apps/Settings.tsx`

---

## 四、容易破坏的细节与验证方法

1. **`MessageItem.tsx` 的 `React.memo` 比较**：必须保留 `generatedImage`、`generatedImage?.activeIndex`、`generatedImage?.images?.length`、`generatedImage?.prompt` 四项比对，否则切图、重 roll 或改词后气泡不刷新。
2. **清理隔离**：不要把自动清理范围扩大到非 `generated_image` 消息类型；确保依赖 `isDataLoaded` 避免启动未就绪时误判。

```bash
pnpm vitest run utils/imageGen.test.ts
```
