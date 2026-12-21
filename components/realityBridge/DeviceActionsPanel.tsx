import React, { useEffect, useState } from 'react';
import {
  ANDROID_REALITY_BRIDGE_CHANGED_EVENT,
  executeDeviceAction,
  hasAndroidRealityBridge,
  loadAndroidRealityBridgeConfig,
  updateAndroidRealityBridgeConfig,
  type AndroidRealityBridgeConfig,
  type ParsedDeviceAction,
  type RealityActionKey,
} from '../../utils/androidRealityBridge';

interface Props {
  onToast?: (msg: string, type?: 'success' | 'error' | 'info') => void;
  compact?: boolean;
}

const ACTION_ITEMS: Array<{
  key: RealityActionKey;
  title: string;
  desc: string;
  testAction: (torchNext: boolean) => ParsedDeviceAction;
  testLabel: (torchOn: boolean) => string;
}> = [
  {
    key: 'torch',
    title: '手电筒',
    desc: '允许角色帮你打开或关闭手机闪光灯',
    testAction: (next) => ({ kind: 'torch', on: next }),
    testLabel: (on) => (on ? '试着关灯' : '试着开灯'),
  },
  {
    key: 'volume',
    title: '音量调节',
    desc: '允许角色调节媒体 / 铃声 / 闹钟音量或静音',
    testAction: () => ({ kind: 'volume', stream: 'media', op: 'up', level: 0 }),
    testLabel: () => '试一下',
  },
  {
    key: 'alarm',
    title: '闹钟与倒计时',
    desc: '允许角色帮你唤起系统时钟设闹钟或倒计时',
    testAction: () => ({ kind: 'timer', seconds: 60, label: '现实桥测试倒计时' }),
    testLabel: () => '试设1分倒计时',
  },
];

/**
 * 角色现实小动作配置面板：
 * 同时复用于「私聊输入框 + 面板 → 手机动作弹窗」与「聊天设置 → 手机现实动作折叠卡」，
 * 两边读写同一份本机配置并实时联动。
 */
const DeviceActionsPanel: React.FC<Props> = ({ onToast, compact = false }) => {
  const bridgeReady = hasAndroidRealityBridge();
  const [cfg, setCfg] = useState<AndroidRealityBridgeConfig>(() => loadAndroidRealityBridgeConfig());
  const [torchPreviewOn, setTorchPreviewOn] = useState(false);
  const [lastFeedback, setLastFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    const sync = () => setCfg(loadAndroidRealityBridgeConfig());
    window.addEventListener(ANDROID_REALITY_BRIDGE_CHANGED_EVENT, sync);
    return () => window.removeEventListener(ANDROID_REALITY_BRIDGE_CHANGED_EVENT, sync);
  }, []);

  const toggleMaster = () => {
    const next = updateAndroidRealityBridgeConfig((prev) => ({
      ...prev,
      actionsEnabled: !prev.actionsEnabled,
    }));
    setCfg(next);
  };

  const toggleItem = (key: RealityActionKey) => {
    const next = updateAndroidRealityBridgeConfig((prev) => ({
      ...prev,
      actions: {
        ...prev.actions,
        [key]: !prev.actions[key],
      },
    }));
    setCfg(next);
  };

  const runTest = (item: (typeof ACTION_ITEMS)[number]) => {
    const nextTorch = !torchPreviewOn;
    const res = executeDeviceAction(item.testAction(nextTorch), { manualTest: true });
    if (item.key === 'torch' && res.ok) setTorchPreviewOn(nextTorch);
    setLastFeedback({ ok: res.ok, text: res.message });
    onToast?.(res.message, res.ok ? 'success' : 'error');
  };

  return (
    <div className={compact ? 'space-y-2.5 text-slate-700' : 'space-y-3 text-slate-700'}>
      {!bridgeReady && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] leading-relaxed text-amber-800">
          当前糯米机 APK 版本尚未包含手机现实桥，下载并覆盖安装最新版糯米机 APK 后即可生效（不丢聊天数据）。
        </div>
      )}

      {/* 总开关 */}
      <button
        type="button"
        disabled={!bridgeReady}
        onClick={toggleMaster}
        className="w-full flex items-center justify-between gap-3 rounded-xl bg-slate-50 border border-slate-200/80 px-3 py-2.5 text-left disabled:opacity-50"
      >
        <div className="min-w-0">
          <div className="text-xs font-bold text-slate-700">允许角色操作手机小动作</div>
          <div className="text-[10px] text-slate-400 mt-0.5">
            只调用 1 次 API；仅对你下方打开的项目生效，单轮最多执行 1 项
          </div>
        </div>
        <span
          className={`shrink-0 w-10 h-6 rounded-full p-0.5 transition-colors flex items-center ${
            cfg.actionsEnabled && bridgeReady ? 'bg-emerald-500 justify-end' : 'bg-slate-300 justify-start'
          }`}
        >
          <span className="w-5 h-5 rounded-full bg-white shadow-sm" />
        </span>
      </button>

      {/* 3 项子开关 + 试一下 */}
      <div className="space-y-2">
        {ACTION_ITEMS.map((item) => {
          const checked = cfg.actions[item.key];
          return (
            <div
              key={item.key}
              className="rounded-xl border border-slate-200/80 bg-white px-3 py-2.5 flex items-center justify-between gap-2"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-700">{item.title}</span>
                  <button
                    type="button"
                    disabled={!bridgeReady}
                    onClick={() => runTest(item)}
                    className="px-2 py-0.5 rounded-full bg-slate-100 hover:bg-slate-200 text-[10px] font-semibold text-slate-600 disabled:opacity-40"
                  >
                    {item.testLabel(torchPreviewOn)}
                  </button>
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">{item.desc}</div>
              </div>
              <button
                type="button"
                disabled={!bridgeReady}
                aria-label={`开关${item.title}`}
                aria-pressed={checked}
                onClick={() => toggleItem(item.key)}
                className={`shrink-0 w-9 h-5 rounded-full p-0.5 transition-colors flex items-center disabled:opacity-40 ${
                  checked && bridgeReady ? 'bg-primary justify-end' : 'bg-slate-300 justify-start'
                }`}
              >
                <span className="w-4 h-4 rounded-full bg-white shadow-sm" />
              </button>
            </div>
          );
        })}
      </div>

      {lastFeedback && (
        <div
          className={`rounded-xl px-3 py-2 text-[11px] leading-relaxed ${
            lastFeedback.ok
              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
              : 'bg-rose-50 text-rose-700 border border-rose-200'
          }`}
        >
          {lastFeedback.text}
        </div>
      )}

      <p className="text-[10px] text-slate-400 leading-relaxed">
        此设置由输入框「+ → 手机动作」与「聊天设置」实时同步，仅保存在本机设备，不进备份；绝不触碰短信、电话、通讯录或系统亮度。
      </p>
    </div>
  );
};

export default DeviceActionsPanel;
