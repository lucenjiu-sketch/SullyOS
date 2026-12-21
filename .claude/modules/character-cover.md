# 翻唱室（角色翻唱与专属唱腔原创演唱）

独立桌面 App（`AppID.CharacterCover`，桌面名「翻唱室」），经用户自建的独立 Cloudflare Worker 转发海绵音乐非官方网页接口，实现角色专属唱腔克隆、真实歌曲翻唱与原创演唱。已于 2026-12-21 完成本地测试、生产构建与真机验收。

---

## 一、当前有效行为与用户要求

- **独立桌面入口**：像「共读室」一样作为独立桌面 App 注册，不挤占音乐 App 与写歌 App 界面；`apps/MusicApp.tsx` 与 `apps/SongwritingApp.tsx` 零修改。
- **转发方式（路子 2：独立 Cloudflare Worker）**：
  - 独立单文件脚本 `worker/haimian-cover-worker.js`，纯 Web Crypto 实现火山 VOD 上传 SigV4 签名，浏览器端先算 CRC32、Worker 流式上传，不占 Vercel 12 个函数上限也不撞 4.5 MB 请求体上限；
  - 右上角「设置与指引」内置 5 步白话指引（已适配 Cloudflare 新版菜单 `Build → Compute → Workers & Pages`）、**「一键复制 Worker 代码」** 按钮（`?raw` 直引仓库源码，唯一来源）与两段式 **「测试连接」** 按钮（先验 `/health`，再验 Cookie 读音色）。
  - 现实前提：`*.workers.dev` 在国内直连需梯子或绑定自定义域名；海绵音乐属非官方接口，仅个人自用。
- **角色唱腔绑定**：
  - 支持 3 种方式：一键用角色在 SullyOS 已配好的语音合成（MiniMax / 鱼声 / ElevenLabs，经 `utils/ttsRouter.ts`）朗读固定台词转单声道 WAV 克隆训练；从海绵账号已有音色里选并无 Referer 试听；手填数字 `voice_id`。
- **「TA 翻唱」**：
  - 选歌 3 种来源：搜网易云（`offset = 0` 取前 15 条并拉歌词）、贴链接（自动识别 `?id=` / `/song/数字`；针对 `163cn.tv` 短链导入后按歌名、分享文案歌手与时长自动反查网易云拉取带时间戳 LRC 歌词）、传本地音频（≤ 5 分钟）；
  - 自动清洗歌词时间戳与制作名单、补 `[intro]/[verse]/[chorus]/[interlude]/[outro]` 与定位锚点；折叠区可调英文唱法预设、降调（避开 1–4 半音）、原唱声部与手工 JSON 兜底；
  - 任务提交后写入本机待取记录，30 分钟内离开重进可自动续等；成品优先无 Referer 直连 CDN 下载转码 M4A，失败回落 Worker 转发。
- **「原创演唱」**：
  - 复用同一角色唱腔，支持一键导入「写歌 App」（`useOS().songs`）歌词，或手写/段落快捷插入 + 曲风预设。
- **「作品库」与播放**：
  - 成品音频单独存于独立 IndexedDB 库 `sully-character-cover`（与本地音乐同策略，**不进主备份**，归入 `utils/storageStats.ts` 的 `'music'` 分类）；
  - 接入全局 `MusicContext.playSong`（支持锁屏控件与歌词同步），底部播放条内置 **进度滑条** 与 **`0.75x ～ 1.50x`（步长 `0.05x`）保音高倍速滑条** + 一键回 `1.0x`（切回非翻唱曲目自动归回 `1.0x`，不串味音乐 App）；
  - 支持 `shareOrDownloadBlob` 导出保存（糯米机内自动走分块直存 Downloads）、转发 `music_card`（`intent: 'cover_share'`）到私聊并跳转、二次确认删除。
- **隐私边界**：Worker 网址、海绵 Cookie、角色唱腔绑定、唱法偏好与待取记录均存本机 `localStorage`（`sullyos_character_cover_*`），**默认不进 SullyOS 主备份**，避免分享备份泄露账号。

---

## 二、关键文件与定位关键词

- **关键词**：`CharacterCover`、`character_cover`、`cover_share`、`coverWorkId`、`HAIMIAN_COVER_WORKER_SOURCE`
- **本机 `localStorage` 键（均不进备份）**：`sullyos_character_cover_cfg_v1`、`sullyos_character_cover_voices_v1`、`sullyos_character_cover_prefs_v1`、`sullyos_character_cover_pending_v1`
- **独立 IndexedDB 库（不进备份）**：`sully-character-cover`
- **新建文件（上游零冲突）**：
  - `worker/haimian-cover-worker.js`
  - `apps/CharacterCoverApp.tsx`
  - `features/characterCover/{constants,cookie,lyrics,audioUtils,neteaseLink,haimianClient,store,workerSource}.ts`
  - `features/characterCover/{SetupGuidePanel,VoiceBindingModal}.tsx`
  - `utils/characterCover.test.ts`
- **既有上游接线点（12 个文件）**：
  - 桌面与外壳：`types.ts`、`constants.tsx`、`components/PhoneShell.tsx`、`components/os/acnhIcons.tsx`、`components/os/appPreload.ts`、`utils/safeAreaApps.ts`、`utils/safeAreaApps.test.ts`、`utils/blurPolicy.ts`
  - 播放、存储与私聊卡片：`context/MusicContext.tsx`（`coverWorkId` 读库播放 + `playbackRate` 控制）、`utils/storageStats.ts`（`sully-character-cover` 归 `'music'`）、`utils/messageFormat.ts`、`components/chat/MessageItem.tsx`

---

## 三、验证方法

```bash
pnpm vitest run utils/characterCover.test.ts utils/safeAreaApps.test.ts utils/storageStats.test.ts utils/backupSecrets.test.ts
node --check worker/haimian-cover-worker.js
```
