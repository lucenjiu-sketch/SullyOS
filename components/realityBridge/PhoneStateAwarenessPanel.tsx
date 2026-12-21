import React, { useEffect, useState } from 'react';
import AwarenessSwitch from '../settings/AwarenessSwitch';
import {
  ANDROID_REALITY_BRIDGE_CHANGED_EVENT,
  formatDeviceSnapshotSummary,
  hasAndroidPetShell,
  hasAndroidRealityBridge,
  loadAndroidRealityBridgeConfig,
  readDeviceSnapshot,
  updateAndroidRealityBridgeConfig,
  type AndroidDeviceSnapshot,
  type AndroidRealityBridgeConfig,
} from '../../utils/androidRealityBridge';

/**
 * 放在「设置 → 实时感知 → 环境感知 → 手机状态」里。
 * 网页端可见但会明确说明需在新版糯米机安卓外壳内生效；数据仅存本机，不进备份。
 */
const PhoneStateAwarenessPanel: React.FC = () => {
  const inPetShell = hasAndroidPetShell();
  const bridgeReady = hasAndroidRealityBridge();
  const [cfg, setCfg] = useState<AndroidRealityBridgeConfig>(() => loadAndroidRealityBridgeConfig());
  const [snapshot, setSnapshot] = useState<AndroidDeviceSnapshot | null>(() =>
    bridgeReady ? readDeviceSnapshot() : null,
  );

  useEffect(() => {
    const sync = () => setCfg(loadAndroidRealityBridgeConfig());
    window.addEventListener(ANDROID_REALITY_BRIDGE_CHANGED_EVENT, sync);
    return () => window.removeEventListener(ANDROID_REALITY_BRIDGE_CHANGED_EVENT, sync);
  }, []);

  const refreshSnapshot = () => {
    if (!hasAndroidRealityBridge()) {
      setSnapshot(null);
      return;
    }
    setSnapshot(readDeviceSnapshot());
  };

  const handleToggle = (enabled: boolean) => {
    const next = updateAndroidRealityBridgeConfig((prev) => ({
      ...prev,
      perceptionEnabled: enabled,
    }));
    setCfg(next);
    if (enabled && bridgeReady) refreshSnapshot();
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="text-sm font-bold text-slate-700">手机状态感知</div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            让角色在私聊时知道你的真实电量、是否在充电与网络类型（WiFi / 流量）
          </div>
        </div>
        <AwarenessSwitch
          aria-label="开启手机状态感知"
          checked={cfg.perceptionEnabled}
          disabled={!bridgeReady}
          onChange={(e) => handleToggle(e.target.checked)}
        />
      </div>

      {!inPetShell && (
        <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-3 py-2.5 text-[11px] leading-relaxed text-slate-500">
          当前是普通网页环境，无法读取手机真实电量与网络。使用最新版 <strong>「糯米机」安卓客户端</strong> 打开 SullyOS 即可启用。
        </div>
      )}

      {inPetShell && !bridgeReady && (
        <div className="rounded-xl bg-amber-50 border border-amber-200/80 px-3 py-2.5 text-[11px] leading-relaxed text-amber-800">
          已检测到糯米机外壳，但当前安装的 APK 版本较旧，尚未包含手机现实桥。下载并覆盖安装最新版糯米机 APK 后即可启用（不会丢失聊天记录）。
        </div>
      )}

      {bridgeReady && (
        <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-3 py-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-600">当前实测状态</span>
            <button
              type="button"
              onClick={refreshSnapshot}
              className="text-[11px] font-semibold text-primary px-2 py-0.5 rounded-lg hover:bg-primary/10"
            >
              刷新
            </button>
          </div>
          <div className="text-xs text-slate-700 font-medium">
            {formatDeviceSnapshotSummary(snapshot) || '暂未读到设备状态，请点右侧「刷新」重试'}
          </div>
          <div className="text-[10px] text-slate-400 leading-relaxed">
            零高危权限，仅在私聊发消息时按需读取，不挂后台常驻服务；开关仅保存在本机，不写入备份文件。
          </div>
        </div>
      )}
    </div>
  );
};

export default PhoneStateAwarenessPanel;
