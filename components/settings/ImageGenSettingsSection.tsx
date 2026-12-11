import React, { useEffect, useState } from 'react';
import type { APIConfig } from '../../types';
import { useConfirmDialog } from '../../hooks/useConfirmDialog';
import {
  cleanupGeneratedImages,
  fetchOpenAiImageModels,
  generateWithNovelAi,
  generateWithOpenAi,
  getGeneratedImagesStats,
  maybeConvertBlobToJpeg,
  verifyNovelAiToken,
  type GeneratedImagesStats,
} from '../../utils/imageGen';
import {
  NOVELAI_BUILTIN_MODELS,
  NOVELAI_RESOLUTIONS,
  NOVELAI_SAMPLERS,
  NOVELAI_SCHEDULES,
  normalizeImageGenConfig,
  OPENAI_IMAGE_QUALITIES,
  OPENAI_IMAGE_SIZES,
  type ImageGenConfig,
  type ImageGenPromptPreset,
  type ImageGenPromptStyle,
} from '../../utils/imageGenTypes';

interface ImageGenSettingsSectionProps {
  apiConfig: APIConfig;
  updateApiConfig: (cfg: Partial<APIConfig>) => void;
  addToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

const SwitchPill: React.FC<{ checked: boolean; onChange: (next: boolean) => void; ariaLabel: string }> = ({
  checked,
  onChange,
  ariaLabel,
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={ariaLabel}
    onClick={() => onChange(!checked)}
    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
      checked ? 'bg-emerald-500' : 'bg-slate-200'
    }`}
  >
    <span
      className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
        checked ? 'translate-x-5' : 'translate-x-0.5'
      }`}
    />
  </button>
);

interface PromptPresetBarProps {
  style: ImageGenPromptStyle;
  presets: ImageGenPromptPreset[];
  selectedPresetId: string;
  onSelectPreset: (presetId: string) => void;
  onSaveAsNew: (name: string) => void;
  onUpdateSelected: () => void;
  onDeleteSelected: () => void;
}

const PromptPresetBar: React.FC<PromptPresetBarProps> = ({
  style,
  presets,
  selectedPresetId,
  onSelectPreset,
  onSaveAsNew,
  onUpdateSelected,
  onDeleteSelected,
}) => {
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const filtered = presets.filter((p) => p.style === style);
  const active = filtered.find((p) => p.id === selectedPresetId);

  const handleConfirmCreate = () => {
    const trimmed = newName.trim();
    if (!trimmed) return;
    onSaveAsNew(trimmed);
    setNewName('');
    setCreating(false);
  };

  return (
    <div className="rounded-xl bg-white/90 border border-slate-200/80 p-2.5 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold text-slate-600">
          提示词预设（{style === 'nai' ? 'NAI 英文标签' : '通用 / GPT'}）
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setCreating((v) => !v)}
            className="rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-2 py-1 text-[11px] font-semibold text-emerald-700"
          >
            {creating ? '取消' : '+ 存为预设'}
          </button>
          {active && (
            <>
              <button
                type="button"
                onClick={onUpdateSelected}
                className="rounded-lg bg-slate-100 hover:bg-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700"
              >
                更新
              </button>
              <button
                type="button"
                onClick={onDeleteSelected}
                className="rounded-lg bg-rose-50 hover:bg-rose-100 px-2 py-1 text-[11px] font-medium text-rose-600"
              >
                删除
              </button>
            </>
          )}
        </div>
      </div>

      <select
        value={active ? active.id : ''}
        onChange={(e) => onSelectPreset(e.target.value)}
        className="w-full rounded-lg bg-slate-50 border border-slate-200 px-2.5 py-1.5 text-xs text-slate-700"
      >
        <option value="">
          {filtered.length > 0 ? `选择已保存预设（共 ${filtered.length} 个）…` : '暂无预设，填好词后点「+ 存为预设」'}
        </option>
        {filtered.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>

      {creating && (
        <div className="flex gap-1.5 pt-0.5">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleConfirmCreate();
            }}
            placeholder="给这套预设起个名字，如 日系厚涂 / Q版…"
            className="flex-1 min-w-0 rounded-lg bg-slate-50 border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800"
          />
          <button
            type="button"
            disabled={!newName.trim()}
            onClick={handleConfirmCreate}
            className="shrink-0 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-white px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
          >
            保存
          </button>
        </div>
      )}
    </div>
  );
};

const ImageGenSettingsSection: React.FC<ImageGenSettingsSectionProps> = ({
  apiConfig,
  updateApiConfig,
  addToast,
}) => {
  const { requestConfirm, confirmDialog } = useConfirmDialog({ portal: true });
  const [draft, setDraft] = useState<ImageGenConfig>(() => normalizeImageGenConfig(apiConfig.imageGen));
  const [selectedPresetId, setSelectedPresetId] = useState<string>('');
  const [fetchedModels, setFetchedModels] = useState<string[]>([]);
  const [fetchingModels, setFetchingModels] = useState(false);
  const [verifyingToken, setVerifyingToken] = useState(false);
  const [verifyInfo, setVerifyInfo] = useState<string>('');
  const [testing, setTesting] = useState(false);
  const [testPreviewUrl, setTestPreviewUrl] = useState<string | null>(null);
  const [testError, setTestError] = useState<string>('');
  const [stats, setStats] = useState<GeneratedImagesStats | null>(null);
  const [cleaning, setCleaning] = useState(false);

  useEffect(() => {
    setDraft(normalizeImageGenConfig(apiConfig.imageGen));
  }, [apiConfig.imageGen]);

  useEffect(() => {
    return () => {
      if (testPreviewUrl) URL.revokeObjectURL(testPreviewUrl);
    };
  }, [testPreviewUrl]);

  const refreshStats = async () => {
    try {
      const next = await getGeneratedImagesStats(draft.autoCleanupDays || 5);
      setStats(next);
    } catch {
      // ignore stats error
    }
  };

  useEffect(() => {
    void refreshStats();
  }, [draft.autoCleanupDays]);

  const commit = (next: ImageGenConfig, toastMsg?: string) => {
    setDraft(next);
    updateApiConfig({ imageGen: next });
    if (toastMsg) addToast(toastMsg, 'success');
  };

  const patchTop = (patch: Partial<ImageGenConfig>) => {
    const next = normalizeImageGenConfig({ ...draft, ...patch });
    commit(next);
  };

  const patchOpenAi = (patch: Partial<ImageGenConfig['openai']>) => {
    const next = normalizeImageGenConfig({
      ...draft,
      openai: { ...draft.openai, ...patch },
    });
    setDraft(next);
  };

  const patchNovelAi = (patch: Partial<ImageGenConfig['novelai']>) => {
    const next = normalizeImageGenConfig({
      ...draft,
      novelai: { ...draft.novelai, ...patch },
    });
    setDraft(next);
  };

  const handleSave = () => {
    commit(normalizeImageGenConfig(draft), 'AI 生图配置已保存');
  };

  // --- 提示词预设管理 ---
  const currentPromptStyle: ImageGenPromptStyle =
    draft.provider === 'novelai' ? 'nai' : draft.openai.promptStyle;

  const readCurrentPromptPair = (): { positive: string; negative?: string } => {
    if (draft.provider === 'novelai') {
      return { positive: draft.novelai.positivePrompt, negative: draft.novelai.negativePrompt };
    }
    if (draft.openai.promptStyle === 'nai') {
      return { positive: draft.openai.naiPositivePrompt, negative: draft.openai.naiNegativePrompt };
    }
    return { positive: draft.openai.extraPrompt };
  };

  const applyPromptPairToDraft = (pair: { positive: string; negative?: string }) => {
    if (draft.provider === 'novelai') {
      patchNovelAi({
        positivePrompt: pair.positive,
        ...(typeof pair.negative === 'string' ? { negativePrompt: pair.negative } : {}),
      });
    } else if (draft.openai.promptStyle === 'nai') {
      patchOpenAi({
        naiPositivePrompt: pair.positive,
        ...(typeof pair.negative === 'string' ? { naiNegativePrompt: pair.negative } : {}),
      });
    } else {
      patchOpenAi({ extraPrompt: pair.positive });
    }
  };

  const handleSelectPreset = (presetId: string) => {
    setSelectedPresetId(presetId);
    const found = draft.promptPresets.find((p) => p.id === presetId);
    if (!found) return;
    applyPromptPairToDraft({ positive: found.positive, negative: found.negative });
    addToast(`已套用预设「${found.name}」（点「保存生图配置」正式保存）`, 'info');
  };

  const handleSaveAsNewPreset = (name: string) => {
    const pair = readCurrentPromptPair();
    const entry: ImageGenPromptPreset = {
      id: `preset_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name,
      style: currentPromptStyle,
      positive: pair.positive,
      negative: pair.negative,
      updatedAt: Date.now(),
    };
    const nextPresets = [...draft.promptPresets, entry];
    const nextSaved = normalizeImageGenConfig({
      ...(apiConfig.imageGen || draft),
      promptPresets: nextPresets,
    });
    updateApiConfig({ imageGen: nextSaved });
    setDraft((prev) => ({ ...prev, promptPresets: nextPresets }));
    setSelectedPresetId(entry.id);
    addToast(`已保存预设「${name}」`, 'success');
  };

  const handleUpdateSelectedPreset = () => {
    const target = draft.promptPresets.find((p) => p.id === selectedPresetId);
    if (!target) return;
    const pair = readCurrentPromptPair();
    const nextPresets = draft.promptPresets.map((p) =>
      p.id === selectedPresetId
        ? { ...p, positive: pair.positive, negative: pair.negative, updatedAt: Date.now() }
        : p,
    );
    const nextSaved = normalizeImageGenConfig({
      ...(apiConfig.imageGen || draft),
      promptPresets: nextPresets,
    });
    updateApiConfig({ imageGen: nextSaved });
    setDraft((prev) => ({ ...prev, promptPresets: nextPresets }));
    addToast(`已更新预设「${target.name}」`, 'success');
  };

  const handleDeleteSelectedPreset = async () => {
    const target = draft.promptPresets.find((p) => p.id === selectedPresetId);
    if (!target) return;
    const ok = await requestConfirm({
      title: '删除提示词预设',
      message: `确定删除预设「${target.name}」吗？当前输入框里的词不会被清空。`,
      confirmText: '删除',
      cancelText: '取消',
      variant: 'danger',
    });
    if (!ok) return;
    const nextPresets = draft.promptPresets.filter((p) => p.id !== selectedPresetId);
    const nextSaved = normalizeImageGenConfig({
      ...(apiConfig.imageGen || draft),
      promptPresets: nextPresets,
    });
    updateApiConfig({ imageGen: nextSaved });
    setDraft((prev) => ({ ...prev, promptPresets: nextPresets }));
    setSelectedPresetId('');
    addToast(`已删除预设「${target.name}」`, 'info');
  };

  // --- 拉取模型 / 验证 Token / 测试生图：仅使用当前草稿，不偷偷持久化未提交配置 ---
  const handleFetchModels = async () => {
    setFetchingModels(true);
    try {
      const list = await fetchOpenAiImageModels(normalizeImageGenConfig(draft).openai);
      setFetchedModels(list);
      addToast(`已拉取 ${list.length} 个模型`, 'success');
    } catch (err: any) {
      addToast(err?.message || '拉取模型失败', 'error');
    } finally {
      setFetchingModels(false);
    }
  };

  const handleVerifyToken = async () => {
    setVerifyingToken(true);
    setVerifyInfo('');
    try {
      const res = await verifyNovelAiToken(normalizeImageGenConfig(draft).novelai);
      const msg = `验证通过${typeof res.tier === 'number' ? `（订阅档位 ${res.tier}）` : ''}${
        typeof res.anlas === 'number' ? ` · 剩余点数 ${res.anlas}` : ''
      }`;
      setVerifyInfo(msg);
      addToast(msg, 'success');
    } catch (err: any) {
      const msg = err?.message || 'Token 验证失败';
      setVerifyInfo(msg);
      addToast(msg, 'error');
    } finally {
      setVerifyingToken(false);
    }
  };

  const handleTestGenerate = async () => {
    const normalized = normalizeImageGenConfig(draft);
    setTesting(true);
    setTestError('');
    if (testPreviewUrl) {
      URL.revokeObjectURL(testPreviewUrl);
      setTestPreviewUrl(null);
    }
    try {
      const samplePrompt =
        normalized.provider === 'novelai' || normalized.openai.promptStyle === 'nai'
          ? '1girl, solo, upper body, holding warm tea cup by snowy window, soft sunlight'
          : '窗边木桌上放着一杯冒着热气的苹果茶，窗外下着细雪，暖黄色台灯光，温馨治愈插画';
      const rawBlob =
        normalized.provider === 'novelai'
          ? await generateWithNovelAi(samplePrompt, normalized.novelai)
          : await generateWithOpenAi(samplePrompt, normalized.openai);
      const finalBlob = await maybeConvertBlobToJpeg(rawBlob, normalized.convertToJpeg);
      const url = URL.createObjectURL(finalBlob);
      setTestPreviewUrl(url);
      addToast(`测试生图成功（${finalBlob.type || 'image/png'} · ${formatBytes(finalBlob.size)}）`, 'success');
    } catch (err: any) {
      const msg = err?.message || '测试生图失败';
      setTestError(msg);
      addToast(msg, 'error');
    } finally {
      setTesting(false);
    }
  };

  const handleCleanup = async (mode: 'expired' | 'all') => {
    const ok = await requestConfirm({
      title: mode === 'expired' ? '清理 5 天前生成的图片' : '清理全部 AI 生成图片',
      message:
        mode === 'expired'
          ? '将删除所有超过 5 天的 AI 生成图片原图，对应消息会退回为文字提示词卡片（点开仍可重新生成）。绝对不会影响你自己发的图片、表情包或头像。'
          : '将删除当前空间里所有 AI 生成的图片原图，对应消息会退回为文字提示词卡片（点开仍可重新生成）。绝对不会影响你自己发的图片、表情包或头像。',
      confirmText: '确认清理',
      cancelText: '取消',
      variant: 'danger',
    });
    if (!ok) return;

    setCleaning(true);
    try {
      const res = await cleanupGeneratedImages({ mode, days: draft.autoCleanupDays || 5 });
      await refreshStats();
      if (res.deletedImageCount === 0) {
        addToast('没有需要清理的 AI 生图', 'info');
      } else {
        addToast(`已清理 ${res.deletedImageCount} 张生图，释放 ${formatBytes(res.freedBytes)}`, 'success');
      }
    } catch (err: any) {
      addToast(err?.message || '清理失败', 'error');
    } finally {
      setCleaning(false);
    }
  };

  const isCustomOpenAiSize = !OPENAI_IMAGE_SIZES.some((s) => s.value === draft.openai.size);
  const isCustomNaiResolution = !NOVELAI_RESOLUTIONS.some((r) => r.value === draft.novelai.resolution);

  return (
    <div className="space-y-4 text-slate-700">
      {/* 总开关 */}
      <div className="rounded-2xl bg-slate-50/90 border border-slate-200/70 p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-sm font-semibold text-slate-800">启用 AI 生图</div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              开启后，还需在具体角色的「聊天设置」里打开「允许角色发图」才会生效。
            </div>
          </div>
          <SwitchPill
            checked={draft.enabled}
            onChange={(next) => patchTop({ enabled: next })}
            ariaLabel="启用 AI 生图"
          />
        </div>

        <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-200/60">
          <div className="min-w-0">
            <div className="text-sm font-semibold text-slate-800">启用自动生图</div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              默认关闭：角色先发文字卡片，你点开满意再手动生图（最省钱省点数）；开启后会自动出图。
            </div>
          </div>
          <SwitchPill
            checked={draft.autoGenerate}
            onChange={(next) => patchTop({ autoGenerate: next })}
            ariaLabel="启用自动生图"
          />
        </div>
      </div>

      {/* 生图提供方 / 引擎 */}
      <div className="space-y-1.5">
        <label className="block text-xs font-semibold text-slate-600">生图提供方 / 引擎</label>
        <select
          value={draft.provider}
          onChange={(e) => {
            setSelectedPresetId('');
            patchTop({ provider: e.target.value === 'novelai' ? 'novelai' : 'openai' });
          }}
          className="w-full rounded-xl bg-slate-100/90 border border-slate-200 px-3 py-2.5 text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-400/50"
        >
          <option value="openai">OpenAI 兼容（通用模型 / GPT / Flux / 中转站 NAI）</option>
          <option value="novelai">NovelAI 原生接口（官方 V3 / V4 / V4.5）</option>
        </select>
      </div>

      {/* OpenAI 兼容配置 */}
      {draft.provider === 'openai' && (
        <div className="space-y-3 rounded-2xl bg-slate-50/70 border border-slate-200/70 p-3.5">
          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-500">请求方式</label>
            <select
              value={draft.openai.requestMode}
              onChange={(e) => patchOpenAi({ requestMode: e.target.value === 'proxy' ? 'proxy' : 'direct' })}
              className="w-full rounded-xl bg-white border border-slate-200 px-3 py-2 text-sm text-slate-800"
            >
              <option value="direct">浏览器直连（需接口允许 CORS 跨域）</option>
              <option value="proxy">同域转发（解决部分中转站跨域拦截）</option>
            </select>
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-500">提示词模式（决定角色写哪种语言的描述）</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setSelectedPresetId('');
                  patchOpenAi({ promptStyle: 'natural' });
                }}
                className={`rounded-xl px-3 py-2 text-xs font-semibold border transition ${
                  draft.openai.promptStyle === 'natural'
                    ? 'bg-emerald-50 border-emerald-400 text-emerald-700'
                    : 'bg-white border-slate-200 text-slate-600'
                }`}
              >
                通用 / GPT（中文描述）
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedPresetId('');
                  patchOpenAi({ promptStyle: 'nai' });
                }}
                className={`rounded-xl px-3 py-2 text-xs font-semibold border transition ${
                  draft.openai.promptStyle === 'nai'
                    ? 'bg-emerald-50 border-emerald-400 text-emerald-700'
                    : 'bg-white border-slate-200 text-slate-600'
                }`}
              >
                中转站 NAI（英文标签）
              </button>
            </div>
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-500">Base URL</label>
            <input
              type="url"
              value={draft.openai.baseUrl}
              onChange={(e) => patchOpenAi({ baseUrl: e.target.value })}
              placeholder="例如 https://api.openai.com/v1"
              className="w-full rounded-xl bg-white border border-slate-200 px-3 py-2 text-sm text-slate-800"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-500">API Key</label>
            <input
              type="password"
              value={draft.openai.apiKey}
              onChange={(e) => patchOpenAi({ apiKey: e.target.value })}
              placeholder="sk-..."
              className="w-full rounded-xl bg-white border border-slate-200 px-3 py-2 text-sm text-slate-800"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-500">模型名</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={draft.openai.model}
                onChange={(e) => patchOpenAi({ model: e.target.value })}
                placeholder="例如 gpt-image-1 / flux / nai-diffusion-4-5-full"
                className="flex-1 min-w-0 rounded-xl bg-white border border-slate-200 px-3 py-2 text-sm text-slate-800"
              />
              <button
                type="button"
                disabled={fetchingModels}
                onClick={handleFetchModels}
                className="shrink-0 rounded-xl bg-slate-200/80 hover:bg-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 disabled:opacity-50"
              >
                {fetchingModels ? '拉取中…' : '拉取模型'}
              </button>
            </div>
            {fetchedModels.length > 0 && (
              <select
                value={fetchedModels.includes(draft.openai.model) ? draft.openai.model : ''}
                onChange={(e) => {
                  if (e.target.value) patchOpenAi({ model: e.target.value });
                }}
                className="w-full mt-1.5 rounded-xl bg-white border border-slate-200 px-3 py-2 text-xs text-slate-700"
              >
                <option value="">从拉取的 {fetchedModels.length} 个模型中选择…</option>
                {fetchedModels.map((id) => (
                  <option key={id} value={id}>
                    {id}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-500">尺寸</label>
              <select
                value={isCustomOpenAiSize ? '__custom__' : draft.openai.size}
                onChange={(e) => {
                  if (e.target.value === '__custom__') {
                    if (!isCustomOpenAiSize) patchOpenAi({ size: '640x960' });
                  } else {
                    patchOpenAi({ size: e.target.value });
                  }
                }}
                className="w-full rounded-xl bg-white border border-slate-200 px-3 py-2 text-sm text-slate-800"
              >
                {OPENAI_IMAGE_SIZES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
                <option value="__custom__">自定义尺寸…</option>
              </select>
              {isCustomOpenAiSize && (
                <input
                  type="text"
                  value={draft.openai.size}
                  onChange={(e) => patchOpenAi({ size: e.target.value })}
                  placeholder="宽x高，如 640x960"
                  className="w-full mt-1 rounded-xl bg-white border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800"
                />
              )}
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-500">质量</label>
              <select
                value={draft.openai.quality}
                onChange={(e) => patchOpenAi({ quality: e.target.value })}
                className="w-full rounded-xl bg-white border border-slate-200 px-3 py-2 text-sm text-slate-800"
              >
                {OPENAI_IMAGE_QUALITIES.map((q) => (
                  <option key={q.value} value={q.value}>
                    {q.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 提示词预设栏 */}
          <PromptPresetBar
            style={draft.openai.promptStyle}
            presets={draft.promptPresets}
            selectedPresetId={selectedPresetId}
            onSelectPreset={handleSelectPreset}
            onSaveAsNew={handleSaveAsNewPreset}
            onUpdateSelected={handleUpdateSelectedPreset}
            onDeleteSelected={handleDeleteSelectedPreset}
          />

          {draft.openai.promptStyle === 'natural' ? (
            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-500">
                补充提示词（生图时自动拼接，不会出现在聊天上下文）
              </label>
              <textarea
                rows={4}
                value={draft.openai.extraPrompt}
                onChange={(e) => patchOpenAi({ extraPrompt: e.target.value })}
                placeholder="可填写正面画风预设词、构图要求等…"
                className="w-full rounded-xl bg-white border border-slate-200 px-3 py-2 text-xs leading-relaxed text-slate-800"
              />
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-500">
                  画师串 / 正面质量提示词（生图时拼接，不进聊天上下文）
                </label>
                <textarea
                  rows={3}
                  value={draft.openai.naiPositivePrompt}
                  onChange={(e) => patchOpenAi({ naiPositivePrompt: e.target.value })}
                  className="w-full rounded-xl bg-white border border-slate-200 px-3 py-2 text-xs leading-relaxed text-slate-800"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-500">负面提示词（Negative Prompt）</label>
                <textarea
                  rows={3}
                  value={draft.openai.naiNegativePrompt}
                  onChange={(e) => patchOpenAi({ naiNegativePrompt: e.target.value })}
                  className="w-full rounded-xl bg-white border border-slate-200 px-3 py-2 text-xs leading-relaxed text-slate-800"
                />
              </div>

              {/* 中转站 NAI 完整采样参数 */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-500">采样器 (Sampler)</label>
                  <select
                    value={draft.openai.naiSampler || 'k_euler'}
                    onChange={(e) => patchOpenAi({ naiSampler: e.target.value })}
                    className="w-full rounded-xl bg-white border border-slate-200 px-3 py-2 text-sm text-slate-800"
                  >
                    {NOVELAI_SAMPLERS.map((s) => (
                      <option key={s.value} value={s.value}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-500">噪声表 (Noise Schedule)</label>
                  <select
                    value={draft.openai.naiSchedule || 'karras'}
                    onChange={(e) => patchOpenAi({ naiSchedule: e.target.value })}
                    className="w-full rounded-xl bg-white border border-slate-200 px-3 py-2 text-sm text-slate-800"
                  >
                    {NOVELAI_SCHEDULES.map((s) => (
                      <option key={s.value} value={s.value}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-500">步数 (Steps)</label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={draft.openai.naiSteps ?? ''}
                    onChange={(e) =>
                      patchOpenAi({ naiSteps: e.target.value ? Number(e.target.value) : undefined })
                    }
                    placeholder="28"
                    className="w-full rounded-xl bg-white border border-slate-200 px-3 py-2 text-sm text-slate-800"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-500">Scale (提示词相关性)</label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    step={0.5}
                    value={draft.openai.naiCfgScale ?? ''}
                    onChange={(e) =>
                      patchOpenAi({ naiCfgScale: e.target.value ? Number(e.target.value) : undefined })
                    }
                    placeholder="5.5"
                    className="w-full rounded-xl bg-white border border-slate-200 px-3 py-2 text-sm text-slate-800"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-500">Rescale (相关性调整)</label>
                  <input
                    type="number"
                    min={0}
                    max={1}
                    step={0.05}
                    value={draft.openai.naiCfgRescale ?? 0}
                    onChange={(e) => patchOpenAi({ naiCfgRescale: Number(e.target.value) || 0 })}
                    className="w-full rounded-xl bg-white border border-slate-200 px-3 py-2 text-sm text-slate-800"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-500">种子 (0 = 随机)</label>
                  <input
                    type="number"
                    min={0}
                    value={draft.openai.naiSeed ?? 0}
                    onChange={(e) => patchOpenAi({ naiSeed: Math.max(0, Number(e.target.value) || 0) })}
                    className="w-full rounded-xl bg-white border border-slate-200 px-3 py-2 text-sm text-slate-800"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4 pt-1">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.openai.naiVarietyBoost === true}
                    onChange={(e) => patchOpenAi({ naiVarietyBoost: e.target.checked })}
                    className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  Variety Boost（画面多样性）
                </label>
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.openai.naiQualityToggle !== false}
                    onChange={(e) => patchOpenAi({ naiQualityToggle: e.target.checked })}
                    className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  启用质量词 (Quality+)
                </label>
              </div>
            </div>
          )}
        </div>
      )}

      {/* NovelAI 原生配置 */}
      {draft.provider === 'novelai' && (
        <div className="space-y-3 rounded-2xl bg-slate-50/70 border border-slate-200/70 p-3.5">
          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-500">请求方式</label>
            <select
              value={draft.novelai.requestMode}
              onChange={(e) => {
                const v = e.target.value;
                patchNovelAi({ requestMode: v === 'direct' || v === 'custom' ? v : 'proxy' });
              }}
              className="w-full rounded-xl bg-white border border-slate-200 px-3 py-2 text-sm text-slate-800"
            >
              <option value="proxy">同域转发（推荐，解决 NovelAI 浏览器跨域拦截）</option>
              <option value="direct">浏览器直连（仅限允许跨域的环境）</option>
              <option value="custom">自定义反代地址</option>
            </select>
          </div>

          {draft.novelai.requestMode === 'custom' && (
            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-500">自定义反代 Base URL</label>
              <input
                type="url"
                value={draft.novelai.customBaseUrl}
                onChange={(e) => patchNovelAi({ customBaseUrl: e.target.value })}
                placeholder="例如 https://your-nai-proxy.example.com"
                className="w-full rounded-xl bg-white border border-slate-200 px-3 py-2 text-sm text-slate-800"
              />
            </div>
          )}

          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-500">NovelAI API Token (pst-...)</label>
            <div className="flex gap-2">
              <input
                type="password"
                value={draft.novelai.apiToken}
                onChange={(e) => patchNovelAi({ apiToken: e.target.value })}
                placeholder="pst-..."
                className="flex-1 min-w-0 rounded-xl bg-white border border-slate-200 px-3 py-2 text-sm text-slate-800"
              />
              <button
                type="button"
                disabled={verifyingToken}
                onClick={handleVerifyToken}
                className="shrink-0 rounded-xl bg-slate-200/80 hover:bg-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 disabled:opacity-50"
              >
                {verifyingToken ? '验证中…' : '验证 Token'}
              </button>
            </div>
            <div className="text-[11px] text-slate-400">
              「验证 Token」只检查凭证与剩余点数，不会发起生图。
            </div>
            {verifyInfo && <div className="text-xs text-emerald-600 font-medium">{verifyInfo}</div>}
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-500">模型 (Model)</label>
            <select
              value={
                NOVELAI_BUILTIN_MODELS.some((m) => m.value === draft.novelai.model)
                  ? draft.novelai.model
                  : '__custom__'
              }
              onChange={(e) => {
                if (e.target.value !== '__custom__') patchNovelAi({ model: e.target.value });
              }}
              className="w-full rounded-xl bg-white border border-slate-200 px-3 py-2 text-sm text-slate-800"
            >
              {NOVELAI_BUILTIN_MODELS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label} ({m.value})
                </option>
              ))}
              <option value="__custom__">自定义模型名</option>
            </select>
            {!NOVELAI_BUILTIN_MODELS.some((m) => m.value === draft.novelai.model) && (
              <input
                type="text"
                value={draft.novelai.model}
                onChange={(e) => patchNovelAi({ model: e.target.value })}
                placeholder="输入 NovelAI 模型标识"
                className="w-full mt-1.5 rounded-xl bg-white border border-slate-200 px-3 py-2 text-xs text-slate-800"
              />
            )}
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-500">分辨率 (Resolution)</label>
            <select
              value={isCustomNaiResolution ? '__custom__' : draft.novelai.resolution}
              onChange={(e) => {
                if (e.target.value === '__custom__') {
                  if (!isCustomNaiResolution) patchNovelAi({ resolution: '640x960' });
                } else {
                  patchNovelAi({ resolution: e.target.value });
                }
              }}
              className="w-full rounded-xl bg-white border border-slate-200 px-3 py-2 text-sm text-slate-800"
            >
              {NOVELAI_RESOLUTIONS.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
              <option value="__custom__">自定义分辨率…</option>
            </select>
            {isCustomNaiResolution && (
              <input
                type="text"
                value={draft.novelai.resolution}
                onChange={(e) => patchNovelAi({ resolution: e.target.value })}
                placeholder="宽x高，如 640x960"
                className="w-full mt-1 rounded-xl bg-white border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800"
              />
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-500">采样器 (Sampler)</label>
              <select
                value={draft.novelai.sampler}
                onChange={(e) => patchNovelAi({ sampler: e.target.value })}
                className="w-full rounded-xl bg-white border border-slate-200 px-3 py-2 text-sm text-slate-800"
              >
                {NOVELAI_SAMPLERS.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-500">噪声表 (Noise Schedule)</label>
              <select
                value={draft.novelai.schedule}
                onChange={(e) => patchNovelAi({ schedule: e.target.value })}
                className="w-full rounded-xl bg-white border border-slate-200 px-3 py-2 text-sm text-slate-800"
              >
                {NOVELAI_SCHEDULES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-500">步数 (Steps)</label>
              <input
                type="number"
                min={1}
                max={50}
                value={draft.novelai.steps}
                onChange={(e) => patchNovelAi({ steps: Number(e.target.value) || 28 })}
                className="w-full rounded-xl bg-white border border-slate-200 px-3 py-2 text-sm text-slate-800"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-500">Scale (提示词相关性)</label>
              <input
                type="number"
                min={1}
                max={20}
                step={0.5}
                value={draft.novelai.cfgScale}
                onChange={(e) => patchNovelAi({ cfgScale: Number(e.target.value) || 5.5 })}
                className="w-full rounded-xl bg-white border border-slate-200 px-3 py-2 text-sm text-slate-800"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-500">Rescale (相关性调整)</label>
              <input
                type="number"
                min={0}
                max={1}
                step={0.05}
                value={draft.novelai.cfgRescale}
                onChange={(e) => patchNovelAi({ cfgRescale: Number(e.target.value) || 0 })}
                className="w-full rounded-xl bg-white border border-slate-200 px-3 py-2 text-sm text-slate-800"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-500">种子 (0 = 随机)</label>
              <input
                type="number"
                min={0}
                value={draft.novelai.seed}
                onChange={(e) => patchNovelAi({ seed: Math.max(0, Number(e.target.value) || 0) })}
                className="w-full rounded-xl bg-white border border-slate-200 px-3 py-2 text-sm text-slate-800"
              />
            </div>
          </div>

          {/* 提示词预设栏 */}
          <PromptPresetBar
            style="nai"
            presets={draft.promptPresets}
            selectedPresetId={selectedPresetId}
            onSelectPreset={handleSelectPreset}
            onSaveAsNew={handleSaveAsNewPreset}
            onUpdateSelected={handleUpdateSelectedPreset}
            onDeleteSelected={handleDeleteSelectedPreset}
          />

          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-500">
              画师串 / 正面质量提示词（生图时组合，不进聊天上下文）
            </label>
            <textarea
              rows={3}
              value={draft.novelai.positivePrompt}
              onChange={(e) => patchNovelAi({ positivePrompt: e.target.value })}
              className="w-full rounded-xl bg-white border border-slate-200 px-3 py-2 text-xs leading-relaxed text-slate-800"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-500">负面提示词 (Undesired Content)</label>
            <textarea
              rows={3}
              value={draft.novelai.negativePrompt}
              onChange={(e) => patchNovelAi({ negativePrompt: e.target.value })}
              className="w-full rounded-xl bg-white border border-slate-200 px-3 py-2 text-xs leading-relaxed text-slate-800"
            />
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-1">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.novelai.varietyBoost}
                onChange={(e) => patchNovelAi({ varietyBoost: e.target.checked })}
                className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              Variety Boost（画面多样性）
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.novelai.qualityToggle}
                onChange={(e) => patchNovelAi({ qualityToggle: e.target.checked })}
                className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              启用质量词 (Quality+)
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.novelai.smea}
                onChange={(e) => patchNovelAi({ smea: e.target.checked })}
                className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              启用 SMEA (V3)
            </label>
          </div>
        </div>
      )}

      {/* 保存与测试按钮 */}
      <div className="space-y-1.5">
        <div className="flex gap-2.5">
          <button
            type="button"
            onClick={handleSave}
            className="flex-1 rounded-2xl bg-slate-800 hover:bg-slate-700 text-white py-2.5 text-sm font-semibold transition"
          >
            保存生图配置
          </button>
          <button
            type="button"
            disabled={testing}
            onClick={handleTestGenerate}
            className="flex-1 rounded-2xl bg-emerald-500 hover:bg-emerald-600 text-white py-2.5 text-sm font-semibold transition disabled:opacity-50"
          >
            {testing ? '正在测试生图…' : '测试生图'}
          </button>
        </div>
        <div className="text-[11px] text-slate-400 text-center">
          「测试生图 / 拉取模型 / 验证 Token」仅用当前草稿测试，满意后再点「保存生图配置」正式保存。
        </div>
      </div>

      {testError && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-600 break-words">
          {testError}
        </div>
      )}

      {testPreviewUrl && (
        <div className="rounded-2xl overflow-hidden border border-slate-200 bg-slate-100 p-2">
          <img src={testPreviewUrl} alt="测试生图结果" className="w-full max-h-72 object-contain rounded-xl" />
        </div>
      )}

      {/* 存储与自动清理 */}
      <div className="rounded-2xl bg-slate-50/90 border border-slate-200/70 p-3.5 space-y-3">
        <div className="text-xs font-semibold text-slate-600">存储与清理（仅针对 AI 生成的图片）</div>

        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-sm font-semibold text-slate-800">自动转为 JPG 节省空间</div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              开启后，生成的 PNG 原图将保持原分辨率自动转为高画质 JPG 存入，体积约为原图的 10%~20%，大幅减少存储占用；关闭则存无损原图。
            </div>
          </div>
          <SwitchPill
            checked={draft.convertToJpeg}
            onChange={(next) => patchTop({ convertToJpeg: next })}
            ariaLabel="自动转为 JPG 节省空间"
          />
        </div>

        <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-200/60">
          <div className="min-w-0">
            <div className="text-sm font-semibold text-slate-800">自动清理 5 天前生成的图片</div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              每次打开应用时自动清理超过 5 天的 AI 生成图片（不动你发的图）。清理后不进备份，原消息退回文字卡片仍可重新生成。
            </div>
          </div>
          <SwitchPill
            checked={draft.autoCleanupEnabled}
            onChange={(next) => patchTop({ autoCleanupEnabled: next })}
            ariaLabel="自动清理 5 天前生成的图片"
          />
        </div>

        <div className="pt-2 border-t border-slate-200/60 space-y-2">
          <div className="text-xs text-slate-500">
            {stats
              ? `当前已存 ${stats.totalImages} 张 AI 生图（约 ${formatBytes(stats.totalBytes)}），其中 ${stats.expiredImages} 张超过 5 天`
              : '正在统计已存 AI 生图…'}
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={cleaning}
              onClick={() => handleCleanup('expired')}
              className="flex-1 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 py-2 text-xs font-semibold text-slate-700 disabled:opacity-50"
            >
              清理 5 天前生图
            </button>
            <button
              type="button"
              disabled={cleaning}
              onClick={() => handleCleanup('all')}
              className="flex-1 rounded-xl bg-rose-50 border border-rose-200 hover:bg-rose-100 py-2 text-xs font-semibold text-rose-600 disabled:opacity-50"
            >
              清理全部生图
            </button>
          </div>
        </div>
      </div>

      {confirmDialog}
    </div>
  );
};

export default ImageGenSettingsSection;
