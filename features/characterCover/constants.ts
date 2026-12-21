/**
 * 翻唱室（海绵音乐非官方适配）公共常量与本机存储键。
 *
 * 所有设置键均属本机设备状态（不写入主备份），防止分享备份时泄露个人海绵 Cookie。
 */

export const HAIMIAN_CLONE_SCRIPT =
  '今天天气很好，阳光从窗帘的缝隙里照进来，让整个房间都变得明亮。我准备收拾一下出门，沿着街边慢慢走到附近的咖啡馆，找一个靠窗的位置坐坐。想点一杯热拿铁，再选一块小蛋糕，一边看看路上的行人，一边整理最近的想法。';

/** 参考歌曲超过 5 分钟时平台容易改走 AI 重新作曲，限制在 5 分钟内。 */
export const MAX_REFERENCE_SECONDS = 300;
export const POLL_INTERVAL_MS = 10_000;
export const POLL_ATTEMPTS = 42;
/** 离开翻唱室再回来，30 分钟内的待取任务可自动续等。 */
export const RESUME_WINDOW_MS = 30 * 60_000;

export const COVER_CFG_KEY = 'sullyos_character_cover_cfg_v1';
export const COVER_VOICES_KEY = 'sullyos_character_cover_voices_v1';
export const COVER_PREFS_KEY = 'sullyos_character_cover_prefs_v1';
export const COVER_PENDING_KEY = 'sullyos_character_cover_pending_v1';
export const CHARACTER_COVER_DB = 'sully-character-cover';
