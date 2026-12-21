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
