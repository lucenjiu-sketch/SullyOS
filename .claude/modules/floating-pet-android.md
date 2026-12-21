# 悬浮桌宠快捷聊天与安卓独立外壳「糯米机」

本功能由两个独立仓库协同实现，各自维护一份权威文档，避免重复记录：

- **SullyOS 网页端（本仓库）**：负责 `?overlay=pet` 悬浮页面、桌宠交互与跨窗同步、设置页「安卓桌宠与更新」卡片、`shareExport` 分块导出调用方，以及**安卓现实桥第一档**（手机状态感知与手电筒/音量/闹钟倒计时单次 API 触发）。
- **安卓独立外壳「糯米机」（相对路径 `../SullyOS-Pet-App/`，仓库 `lucenjiu-sketch/SullyOS-Pet-App`）**：负责主 WebView 宿主、系统双悬浮窗与手势布局、域名/权限白名单、最新截图读取、MediaStore 分块下载保存、现实桥第一档原生接口（`DeviceRealityBridge.kt`）及 GitHub Actions Release 自动签名打包。安卓端完整架构、桥接实现与发布细节见 [SullyOS-Pet-App/HANDOFF.md](../../../SullyOS-Pet-App/HANDOFF.md)（两个仓库同级存放于父目录下）。

---

## 一、SullyOS 网页端实现

### 当前有效行为与用户要求
- **独立悬浮入口**：识别 URL 参数 `?overlay=pet`（支持 `&transparent=1` 与 `&native=pet|bubble` 双悬浮窗模式），挂载独立 `FloatingPetChatView`。
- **桌面桌宠入口**：在桌宠 App 右上角「更多」菜单提供「悬浮快捷聊天 · 预览」与「悬浮桌宠主题色」选项。
- **安卓外壳设置卡片**：仅在检测到 `window.__SullyPetShellBridge`（运行于安卓外壳内）时，在设置页显示「安卓桌宠与更新」卡片：
  - 控制悬浮桌宠开关、展开可折叠的「桌宠偏好设置」栏（默认收起：角色选择、触碰说话、放音频跟着唱、闲着自己溜达）；
  - 提供「获取最新更新→立即刷新」（仅清 HTTP 缓存重载网页，外壳更新需重装 APK）。
- **放音频跟着唱 & 自由态自主溜达**：
  - 放音频跟着唱默认开启（`localStorage` 键 `sullyos_floating_pet_sing_audio_v1`），仅在自由态且空闲时复用原版 `createSongScore([], 0)` 无歌词哼唱动作，贴边 / 拖拽 / 倒挂保持安静；
  - 自由态自主溜达（「闲着自己溜达」，`localStorage` 键 `sullyos_floating_pet_autonomous_v1`）开启时，亮屏空闲每 14～24 秒自主踱步或触发挥手 / 伸懒腰 / 跳 / 发呆，任意交互/放歌/开窗立即让路。
- **趴底边与抓点摇摆（2026-12-20 二期升级）**：
  - 拖到屏幕底边进入 `mini:bottom` 趴底边态（复用官方 `hideChat` + 轻点探头 + 沿底边滑/上拉脱离）；
  - 拎起拖动时接收原生抓点 `drag:nx,ny` 写入 `data-pet-grip` 实现绕抓点摇摆；窗口收紧为自由态 `124×156dp` / 左右贴边 `86×152dp` / 趴底 `124×96dp`。
- **与上游官方安卓桌宠互不冲突（2026-12-20 同步核对）**：上游官方 Capacitor 安卓桌宠仅在检测到 `hasAndroidPet()`（`DesktopPet` 插件）时启用，在网页版与糯米机内自动隐藏；糯米机走 `window.__SullyPetShellBridge` / `?overlay=pet`，两套开关、存储键、广播频道完全独立，且随行衣柜新装扮换装后糯米机桌宠同步受益。
- **跨窗口回复状态与停止同步**：私聊主窗与悬浮窗通过 `useCrossWindowReplySync` 双向同步「正在输入…」与停止指令（含 `localStorage` 3 分钟超时兜底与停止墓碑防休眠漏消息），两边均可点停并刷新最新消息。
- **大文件分块导出**：`utils/shareExport.ts` 的 `shareOrDownloadBlob` / `shareOrDownloadFile` 优先走 `exportBlobViaPetShell`（2 MiB 分块经 `ShellBridge` 直存手机 Downloads），普通浏览器与 Capacitor 原逻辑不变。
- **安卓现实桥第一档（2026-12-21 上线并真机验收通过）**：
  - **状态感知**：放在「设置 → 实时感知 → 环境感知 → 手机状态」（`PhoneStateAwarenessPanel.tsx`），默认关闭；开启后在私聊（`chat.private`、非云端打包）实时将电量、充电状态与 WiFi/流量注入 `volatileState`（不影响主提示词缓存）；
  - **角色现实小动作（选法 B，零音乐冲突）**：仅包含 **手电筒（开/关）、音量调节（媒体/铃声/闹钟）、系统闹钟与倒计时** 3 项（刻意不做系统媒体切歌，避免与 SullyOS 音乐 App 冲突）；总开关与 3 项子开关默认全关，在私聊输入框「+ 第 3 页 → 手机动作」与「聊天设置 → 手机现实动作」双入口实时联动（仅糯米机内显示），每项均带「试一下」手动测试按钮；
  - **单次 API 触发机制**：与 SullyOS 原有动作一致，仅在回复末尾附隐藏标签 `[[DEVICE_ACTION:...]]`（`sanitize.ts` 与 `ttsRouter.ts` 同步剥离，不进气泡、通知和朗读），`applyAssistantPostProcessing.ts` 仅在实时本地回复（`!skipSecondPassLLM`）执行至多 1 个已授权动作，并落库一条 `📱 ...` 系统回执提示（云端回放绝不重复触发硬件）。

### 关键文件、数据结构与定位关键词
- **关键词**：`FloatingPetChatView`、`AndroidPetShellSection`、`parseFloatingPetOverlayOptions`、`buildFloatingPetOverlayUrl`、`exportBlobViaPetShell`、`floatingPetReplySync`、`androidRealityBridge`、`PhoneStateAwarenessPanel`、`DeviceActionsPanel`、`DEVICE_ACTION`
- **本机 `localStorage` 键**（均属设备本地状态，不进主备份）：
  - `sullyos_floating_pet_char_v1`、`sullyos_floating_pet_pos_v1`、`sullyos_floating_pet_touch_talk_v1`、`sullyos_floating_pet_sing_audio_v1`、`sullyos_floating_pet_autonomous_v1`、`sullyos_android_reality_bridge_v1`
- **新建文件（上游零冲突）**：`utils/floatingPetChat.ts`、`utils/floatingPetChat.test.ts`、`utils/floatingPetReplySync.ts`、`utils/floatingPetReplySync.test.ts`、`utils/androidRealityBridge.ts`、`utils/androidRealityBridge.test.ts`、`components/desktopPet/FloatingPetChatView.tsx`、`components/desktopPet/floatingPetChat.css`、`components/settings/AndroidPetShellSection.tsx`、`components/realityBridge/PhoneStateAwarenessPanel.tsx`、`components/realityBridge/DeviceActionsPanel.tsx`
- **既有上游接线点**：
  - 桌宠与导出：`App.tsx`、`apps/DesktopPetApp.tsx`、`apps/Settings.tsx`、`utils/shareExport.ts`、`apps/Chat.tsx`
  - 现实桥第一档：`components/settings/UserLocationSettings.tsx`、`apps/Settings.tsx`、`components/chat/ChatInputArea.tsx`、`components/chat/ChatModals.tsx`、`apps/Chat.tsx`、`utils/chatPrompts.ts`、`utils/applyAssistantPostProcessing.ts`、`utils/sanitize.ts`、`utils/ttsRouter.ts`
- **上游样式协同检查**：同步上游 `components/desktopPet/desktopPet.css` 时，核对未破坏悬浮桌宠贴边复用的 `.pet-at.peek` 样式。

---

## 二、跨仓库联调契约与边界提醒

以下契约跨两仓库耦合，任一侧调整须同步核对 `../SullyOS-Pet-App/HANDOFF.md`：

1. **桥接对象与事件**：主窗依赖 `window.__SullyPetShellBridge`（含 `setAutonomousEnabled` 以及现实桥第一档 6 个接口 `getDeviceRealityCapabilities` / `getDeviceSnapshot` / `setTorch` / `setVolume` / `setAlarm` / `setTimer`）及 `sully-pet-shell-state` 事件；悬浮窗依赖 `window.__SullyPetOverlayBridge` 及 `window.__sullyPetNativeEvent(...)`（含 `openChat` / `inputClosed` / `mini:left|right|bottom` / `hang` / `free` / `peek` / `poke` / `drag:<nx>,<ny>` / `release` / `dizzy` / `walk:left|right` / `act:wave|stretch|jump|think` / `audio:1|0`）。
2. **桌面自制组件兼容性**：`TemplateWidgetFrame` 依赖外壳子 iframe 放行同源 `blob:` 与 `about:srcdoc` / `about:blank`（由安卓端 `TrustedOrigin.kt` 保障）。
3. **推送已知限制（久确认暂不处理）**：Android WebView 不支持 Web Push API，主动消息 2.0 浏览器推送在壳内不可用；如需锁屏推送可改配第三方通道（WxPusher / MeoW / Bark）。

---

## 三、验证方法

```bash
pnpm vitest run utils/floatingPetChat.test.ts utils/floatingPetReplySync.test.ts utils/androidRealityBridge.test.ts
```
涉及跨仓库联调时，需在安卓真机核对：自制桌面组件显示、切回主 App 再切桌面双击开小窗、横竖屏贴边、放音乐哼唱、导出备份到 Downloads 及语音输入麦克风授权。
