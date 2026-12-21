import React, { useEffect, useState } from 'react';
import { CaretDown } from '@phosphor-icons/react';
import type { CharacterProfile } from '../../types';
import {
  getAndroidPetShellBridge,
  loadFloatingPetAutonomous,
  loadFloatingPetSingWithAudio,
  loadFloatingPetTouchTalk,
  loadSavedFloatingPetCharId,
  saveFloatingPetAutonomous,
  saveFloatingPetCharId,
  saveFloatingPetSingWithAudio,
  saveFloatingPetTouchTalk,
} from '../../utils/floatingPetChat';

interface AndroidPetShellSectionProps {
  characters: CharacterProfile[];
  addToast: (msg: string, type: 'info' | 'success' | 'error') => void;
}

function broadcastPetOverlaySync(payload: Record<string, unknown>) {
  if (typeof BroadcastChannel === 'undefined') return;
  try {
    const ch = new BroadcastChannel('sullyos-pet-overlay-sync');
    ch.postMessage(payload);
    ch.close();
  } catch {
    // 忽略广播异常
  }
}

/**
 * 仅在安卓悬浮桌宠外壳 App 内打开时显示。
 * 放在「设置」中，不在画面边缘挂载多余按钮。
 */
export const AndroidPetShellSection: React.FC<AndroidPetShellSectionProps> = ({ characters, addToast }) => {
  const bridge = getAndroidPetShellBridge();
  const [overlayOn, setOverlayOn] = useState<boolean>(() => {
    try {
      return Boolean(bridge?.isOverlayRunning?.());
    } catch {
      return false;
    }
  });
  const [petCharId, setPetCharId] = useState<string>(() => loadSavedFloatingPetCharId() || characters[0]?.id || '');
  const [touchTalk, setTouchTalk] = useState<boolean>(() => loadFloatingPetTouchTalk());
  const [singWithAudio, setSingWithAudio] = useState<boolean>(() => loadFloatingPetSingWithAudio());
  const [autonomous, setAutonomous] = useState<boolean>(() => loadFloatingPetAutonomous());
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [readyToRefresh, setReadyToRefresh] = useState(false);

  useEffect(() => {
    if (!characters.length) return;
    if (!petCharId || !characters.some(c => c.id === petCharId)) {
      setPetCharId(characters[0].id);
    }
  }, [characters, petCharId]);

  useEffect(() => {
    if (!bridge) return;
    try {
      bridge.setAutonomousEnabled?.(autonomous);
    } catch {
      // 忽略旧版外壳无此接口
    }
    const sync = () => {
      try {
        setOverlayOn(Boolean(bridge.isOverlayRunning?.()));
      } catch {
        // 忽略原生状态读取异常
      }
    };
    window.addEventListener('focus', sync);
    document.addEventListener('visibilitychange', sync);
    const handler = () => sync();
    window.addEventListener('sully-pet-shell-state', handler);
    return () => {
      window.removeEventListener('focus', sync);
      document.removeEventListener('visibilitychange', sync);
      window.removeEventListener('sully-pet-shell-state', handler);
    };
  }, [bridge]);

  if (!bridge) return null;

  const handleToggleOverlay = () => {
    const next = !overlayOn;
    try {
      const started = bridge.setOverlayEnabled?.(next);
      if (typeof started === 'boolean') {
        setOverlayOn(started);
        if (next && !started) {
          addToast('请先在弹出的系统页面里打开悬浮窗权限，再回来点一次开启', 'info');
        }
      } else {
        setOverlayOn(next);
      }
    } catch {
      addToast('切换桌面外桌宠失败，请重试', 'error');
    }
  };

  const handleCharChange = (nextId: string) => {
    setPetCharId(nextId);
    saveFloatingPetCharId(nextId);
    broadcastPetOverlaySync({ type: 'char', charId: nextId });
    const name = characters.find(c => c.id === nextId)?.name;
    if (name) addToast(`桌面外桌宠已切换为 ${name}`, 'success');
  };

  const handleToggleTouchTalk = () => {
    const next = !touchTalk;
    setTouchTalk(next);
    saveFloatingPetTouchTalk(next);
    broadcastPetOverlaySync({ type: 'touchTalk', enabled: next });
  };

  const handleToggleSingWithAudio = () => {
    const next = !singWithAudio;
    setSingWithAudio(next);
    saveFloatingPetSingWithAudio(next);
    broadcastPetOverlaySync({ type: 'singWithAudio', enabled: next });
  };

  const handleToggleAutonomous = () => {
    const next = !autonomous;
    setAutonomous(next);
    saveFloatingPetAutonomous(next);
    try {
      bridge.setAutonomousEnabled?.(next);
    } catch {
      // 忽略旧版外壳无此接口
    }
    broadcastPetOverlaySync({ type: 'autonomous', enabled: next });
  };

  const handleConfirmFetchUpdate = async () => {
    setConfirmOpen(false);
    setClearing(true);
    try {
      // 只清理网页静态缓存与 Service Worker 缓存，绝对不动 IndexedDB / localStorage 存档
      if (typeof caches !== 'undefined') {
        const keys = await caches.keys();
        await Promise.all(keys.map(k => caches.delete(k).catch(() => false)));
      }
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map(r => r.update().catch(() => undefined)));
      }
      bridge.clearWebCache?.();
      setReadyToRefresh(true);
      addToast('旧缓存已清理，点右侧「立即刷新」就能加载最新版', 'success');
    } catch {
      addToast('清理旧缓存失败，请稍后重试', 'error');
    } finally {
      setClearing(false);
    }
  };

  const handleReloadAll = () => {
    try {
      if (bridge.reloadAll) {
        bridge.reloadAll();
        return;
      }
    } catch {
      // 回退普通刷新
    }
    window.location.reload();
  };

  return (
    <div className="space-y-3">
      {/* 桌面外悬浮桌宠开关 */}
      <div className="flex items-center justify-between gap-3 rounded-xl bg-white/75 px-3.5 py-3 border border-slate-200/70">
        <div className="min-w-0">
          <div className="text-[13px] font-semibold text-slate-800">桌面外悬浮桌宠</div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            开启后，切到手机桌面或刷视频时 Q 版小人依然贴在边上，双击可快捷聊天
          </div>
        </div>
        <button
          type="button"
          onClick={handleToggleOverlay}
          className={`shrink-0 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors ${
            overlayOn
              ? 'bg-emerald-500 text-white'
              : 'bg-slate-200 text-slate-700'
          }`}
        >
          {overlayOn ? '已开启' : '未开启'}
        </button>
      </div>

      {/* 桌宠偏好设置（折叠收拢：角色 / 触碰说话 / 放音频唱歌） */}
      <div className="rounded-xl bg-white/75 border border-slate-200/70 overflow-hidden">
        <button
          type="button"
          onClick={() => setPrefsOpen(open => !open)}
          aria-expanded={prefsOpen}
          className="w-full flex items-center justify-between gap-3 px-3.5 py-3 text-left"
        >
          <div className="min-w-0">
            <div className="text-[13px] font-semibold text-slate-800">桌宠偏好设置</div>
            <div className="text-[11px] text-slate-500 mt-0.5 truncate">
              {[
                characters.find(c => c.id === petCharId)?.name ? `角色：${characters.find(c => c.id === petCharId)?.name}` : null,
                touchTalk ? '触碰说话开' : '触碰说话关',
                singWithAudio ? '放音频唱歌开' : '放音频唱歌关',
                autonomous ? '自己溜达开' : '自己溜达关',
              ]
                .filter(Boolean)
                .join(' · ')}
            </div>
          </div>
          <CaretDown
            size={16}
            weight="bold"
            className={`shrink-0 text-slate-400 transition-transform ${prefsOpen ? 'rotate-180' : ''}`}
          />
        </button>

        {prefsOpen && (
          <div className="border-t border-slate-200/70 divide-y divide-slate-200/60 px-3.5">
            {characters.length > 0 && (
              <div className="flex items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <div className="text-[12px] font-semibold text-slate-800">桌宠角色</div>
                  <div className="text-[10.5px] text-slate-500 mt-0.5">
                    外面的 Q 版小人和快捷聊天对象会跟着换
                  </div>
                </div>
                <select
                  value={petCharId}
                  onChange={e => handleCharChange(e.target.value)}
                  aria-label="选择桌面外桌宠角色"
                  className="shrink-0 max-w-[132px] rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800"
                >
                  {characters.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="flex items-center justify-between gap-3 py-2.5">
              <div className="min-w-0">
                <div className="text-[12px] font-semibold text-slate-800">触碰桌宠时说话</div>
                <div className="text-[10.5px] text-slate-500 mt-0.5">
                  关掉后点它或拖动不会冒台词，只有发消息回复时才冒气泡
                </div>
              </div>
              <button
                type="button"
                onClick={handleToggleTouchTalk}
                className={`shrink-0 px-3 py-1 rounded-full text-[11px] font-semibold transition-colors ${
                  touchTalk
                    ? 'bg-emerald-500 text-white'
                    : 'bg-slate-200 text-slate-700'
                }`}
              >
                {touchTalk ? '已开启' : '已关闭'}
              </button>
            </div>

            <div className="flex items-center justify-between gap-3 py-2.5">
              <div className="min-w-0">
                <div className="text-[12px] font-semibold text-slate-800">放音频时跟着唱</div>
                <div className="text-[10.5px] text-slate-500 mt-0.5">
                  拉出来时手机放歌/音频会跟着节拍哼唱；贴边时保持安静
                </div>
              </div>
              <button
                type="button"
                onClick={handleToggleSingWithAudio}
                className={`shrink-0 px-3 py-1 rounded-full text-[11px] font-semibold transition-colors ${
                  singWithAudio
                    ? 'bg-emerald-500 text-white'
                    : 'bg-slate-200 text-slate-700'
                }`}
              >
                {singWithAudio ? '已开启' : '已关闭'}
              </button>
            </div>

            <div className="flex items-center justify-between gap-3 py-2.5">
              <div className="min-w-0">
                <div className="text-[12px] font-semibold text-slate-800">闲着自己溜达</div>
                <div className="text-[10.5px] text-slate-500 mt-0.5">
                  放出来发呆时会偶尔踱步、挥手、伸懒腰或跳一下；贴边和放歌时保持安静
                </div>
              </div>
              <button
                type="button"
                onClick={handleToggleAutonomous}
                className={`shrink-0 px-3 py-1 rounded-full text-[11px] font-semibold transition-colors ${
                  autonomous
                    ? 'bg-emerald-500 text-white'
                    : 'bg-slate-200 text-slate-700'
                }`}
              >
                {autonomous ? '已开启' : '已关闭'}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 获取最新更新 + 立即刷新 */}
      <div className="rounded-xl bg-white/75 px-3.5 py-3 border border-slate-200/70 space-y-2.5">
        <div>
          <div className="text-[13px] font-semibold text-slate-800">检查并获取最新更新</div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            每次同步上游或改完功能部署后点这里，只清网页旧缓存、不会清聊天记录（仅更新网页内容；悬浮窗外壳本身的改动需要安装新版 APK）
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={clearing}
            onClick={() => setConfirmOpen(true)}
            className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-slate-800 text-white disabled:opacity-50"
          >
            {clearing ? '正在清理旧缓存…' : '获取最新更新'}
          </button>

          {readyToRefresh && (
            <button
              type="button"
              onClick={handleReloadAll}
              className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-blue-500 text-white shadow-sm"
            >
              立即刷新
            </button>
          )}
        </div>

        {confirmOpen && (
          <div className="rounded-xl bg-amber-50/90 border border-amber-200/80 p-3 space-y-2">
            <div className="text-xs font-medium text-amber-950">
              确定要获取最新更新吗？
            </div>
            <div className="text-[11px] text-amber-800 leading-relaxed">
              只会清理旧的页面缓存，你的聊天记录、角色和设置都不会受影响。如果角色正在回复，建议等回完再点。
            </div>
            <div className="flex items-center gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => void handleConfirmFetchUpdate()}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-600 text-white"
              >
                确定
              </button>
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="px-3 py-1.5 rounded-lg text-xs font-medium bg-white text-slate-600 border border-slate-200"
              >
                取消
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default AndroidPetShellSection;
