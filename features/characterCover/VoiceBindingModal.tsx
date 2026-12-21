import React, { useEffect, useRef, useState } from 'react';
import { ArrowsClockwise, Check, MicrophoneStage, Pause, Play, Trash, X } from '@phosphor-icons/react';
import type { APIConfig, CharacterProfile } from '../../types';
import { canSynthesizeSpeech, synthesizeSpeechDetailed } from '../../utils/ttsRouter';
import { readWavDuration, toMonoWavBlob } from './audioUtils';
import { HAIMIAN_CLONE_SCRIPT } from './constants';
import {
  formatHaimianError,
  getHaimianSongFileUrls,
  getHaimianVoiceStatus,
  listHaimianVoices,
  registerHaimianVoice,
  uploadHaimianAudio,
  type HaimianEndpointConfig,
  type HaimianVoice,
} from './haimianClient';
import type { VoiceBinding } from './store';

interface Props {
  character: CharacterProfile;
  apiConfig: APIConfig;
  endpointConfig: HaimianEndpointConfig;
  currentBinding?: VoiceBinding;
  onBind: (voiceId: string, title: string) => void;
  onUnbind: () => void;
  onOpenSettings: () => void;
  onClose: () => void;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

const VoiceBindingModal: React.FC<Props> = ({
  character,
  apiConfig,
  endpointConfig,
  currentBinding,
  onBind,
  onUnbind,
  onOpenSettings,
  onClose,
}) => {
  const [voices, setVoices] = useState<HaimianVoice[]>([]);
  const [loadingVoices, setLoadingVoices] = useState(false);
  const [voiceNote, setVoiceNote] = useState('');
  const [cloning, setCloning] = useState(false);
  const [cloneStatus, setCloneStatus] = useState('');
  const [manualId, setManualId] = useState(currentBinding?.voiceId || '');
  const [manualTitle, setManualTitle] = useState(currentBinding?.title || character.name);
  const [previewingId, setPreviewingId] = useState('');

  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const previewUrlRef = useRef<string>('');

  const hasEndpoint = Boolean(endpointConfig.workerUrl.trim() && endpointConfig.cookie.trim());
  const ttsReady = canSynthesizeSpeech(character, apiConfig);

  const stopPreview = () => {
    previewAudioRef.current?.pause();
    previewAudioRef.current = null;
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = '';
    }
    setPreviewingId('');
  };

  useEffect(() => () => stopPreview(), []);

  const refreshVoices = async () => {
    if (!hasEndpoint) {
      setVoiceNote('请先在右上角「设置与指引」填好 Worker 网址和海绵 Cookie。');
      return;
    }
    setLoadingVoices(true);
    setVoiceNote('');
    try {
      const list = await listHaimianVoices(endpointConfig);
      setVoices(list);
      if (!list.length) {
        setVoiceNote('账号里还没有可用音色，可以点上方「一键克隆」给 TA 做一个。');
      }
    } catch (err) {
      setVoiceNote(formatHaimianError(err));
    } finally {
      setLoadingVoices(false);
    }
  };

  useEffect(() => {
    if (hasEndpoint) void refreshVoices();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasEndpoint]);

  const handlePreviewVoice = async (voice: HaimianVoice) => {
    if (previewingId === voice.id) {
      stopPreview();
      return;
    }
    if (!voice.previewVid) {
      setVoiceNote('这个音色没有可试听的片段。');
      return;
    }
    try {
      setVoiceNote('正在加载试听…');
      const urls = await getHaimianSongFileUrls(endpointConfig, voice.previewVid);
      if (!urls.length) throw new Error('海绵没有返回试听地址。');
      stopPreview();
      let blobUrl = '';
      for (const url of urls) {
        try {
          const resp = await fetch(url, { referrerPolicy: 'no-referrer' });
          if (!resp.ok) continue;
          const blob = await resp.blob();
          if (blob.size > 0) {
            blobUrl = URL.createObjectURL(blob);
            break;
          }
        } catch {
          /* try next */
        }
      }
      if (!blobUrl) throw new Error('试听片段加载失败，请稍后重试。');
      const audio = new Audio(blobUrl);
      previewAudioRef.current = audio;
      previewUrlRef.current = blobUrl;
      audio.onended = () => {
        stopPreview();
        setVoiceNote('');
      };
      audio.onerror = () => {
        stopPreview();
        setVoiceNote('试听播放失败。');
      };
      await audio.play();
      setPreviewingId(voice.id);
      setVoiceNote('');
    } catch (err) {
      stopPreview();
      setVoiceNote(formatHaimianError(err));
    }
  };

  const handleOneClickClone = async () => {
    if (cloning) return;
    if (!hasEndpoint) {
      setCloneStatus('请先配置好 Worker 网址和海绵 Cookie。');
      return;
    }
    if (!ttsReady) {
      setCloneStatus(
        `${character.name} 还没有配置好说话语音。请先在「设置 → 语音与写歌」填好语音 API，并在角色资料里绑定语音音色。`,
      );
      return;
    }
    setCloning(true);
    try {
      setCloneStatus(`正在让 ${character.name} 用现有语音朗读克隆台词…`);
      const ttsRes = await synthesizeSpeechDetailed(HAIMIAN_CLONE_SCRIPT, character, apiConfig);
      if (!ttsRes?.url) throw new Error('语音合成没有返回音频，请检查角色的语音配置。');
      const audioResp = await fetch(ttsRes.url);
      if (!audioResp.ok) throw new Error('读取合成语音失败。');
      const rawBlob = await audioResp.blob();
      setCloneStatus('正在转为单声道干声 WAV…');
      const wavBlob = await toMonoWavBlob(rawBlob);
      const dur = await readWavDuration(wavBlob);
      setCloneStatus(`拿到 ${dur.toFixed(1)} 秒干声，正在上传至海绵…`);
      const { vid } = await uploadHaimianAudio(endpointConfig, wavBlob);
      setCloneStatus('正在提交音色训练…');
      const registered = await registerHaimianVoice(endpointConfig, vid, character.name);
      setCloneStatus('音色训练中（通常 10～60 秒）…');
      let finalStatus = registered.status;
      for (let attempt = 0; attempt < 40 && finalStatus !== 2 && finalStatus !== 3; attempt += 1) {
        await delay(5000);
        finalStatus = await getHaimianVoiceStatus(endpointConfig, registered.voiceId);
      }
      if (finalStatus !== 2) {
        throw new Error('音色训练未完成或失败（常见原因：干声太短、含混响或背景音）。');
      }
      onBind(registered.voiceId, character.name);
      setCloneStatus(`${character.name} 的唱腔训练完成并已自动绑定！`);
      void refreshVoices();
    } catch (err) {
      setCloneStatus(formatHaimianError(err));
    } finally {
      setCloning(false);
    }
  };

  const handleManualSave = () => {
    const cleanId = manualId.trim();
    if (!/^\d+$/.test(cleanId)) {
      setVoiceNote('音色 ID 必须是纯数字。');
      return;
    }
    onBind(cleanId, manualTitle.trim() || character.name);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 p-0 sm:p-4">
      <div className="w-full max-w-md max-h-[88vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#faf7fb] text-[#2f2538] shadow-2xl overflow-hidden">
        {/* 顶栏 */}
        <div className="shrink-0 flex items-center justify-between px-4 py-3.5 bg-white border-b border-[#ece3f1]">
          <div>
            <h3 className="text-[15px] font-bold">配置「{character.name}」的唱腔</h3>
            <p className="text-[11px] text-[#7f708d] mt-0.5">
              {currentBinding
                ? `当前已绑：${currentBinding.title || '未命名'}（ID ${currentBinding.voiceId}）`
                : '尚未绑定海绵唱腔'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              stopPreview();
              onClose();
            }}
            className="p-2 rounded-full hover:bg-[#f2eaf6] text-[#5e4d6e]"
            aria-label="关闭唱腔弹窗"
          >
            <X size={18} />
          </button>
        </div>

        {/* 内容区 */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
          {!hasEndpoint && (
            <div className="rounded-2xl bg-[#fff3ec] border border-[#f5d8c6] p-3 text-[12px] text-[#9a4b25] flex items-center justify-between gap-2">
              <span>还未配置 Worker 网址或海绵 Cookie</span>
              <button
                type="button"
                onClick={() => {
                  stopPreview();
                  onClose();
                  onOpenSettings();
                }}
                className="shrink-0 px-3 py-1.5 rounded-xl bg-[#9a4b25] text-white text-[11px] font-semibold"
              >
                去配置
              </button>
            </div>
          )}

          {/* 方式一：一键克隆 */}
          <section className="rounded-2xl bg-white border border-[#eadff0] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-[13px] font-bold text-[#3d2d4d]">方式一：用 TA 现有语音一键克隆</div>
                <div className="text-[11px] text-[#837294] mt-0.5">
                  {ttsReady
                    ? '已检测到该角色配好了语音合成，可一键生成干声并克隆唱腔'
                    : '该角色暂未配置语音合成，可去设置里先配音色，或用下方方式二/三'}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={handleOneClickClone}
              disabled={cloning || !hasEndpoint || !ttsReady}
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-[#d46f99] to-[#8d61b0] text-white text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 active:scale-[0.98]"
            >
              <MicrophoneStage size={16} />
              {cloning ? '正在克隆唱腔…' : `一键克隆「${character.name}」的唱腔`}
            </button>
            {cloneStatus && (
              <div className="rounded-xl bg-[#f6effa] px-3 py-2 text-[11px] text-[#5e4675] leading-relaxed">
                {cloneStatus}
              </div>
            )}
          </section>

          {/* 方式二：从海绵账号已有音色选 */}
          <section className="rounded-2xl bg-white border border-[#eadff0] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="text-[13px] font-bold text-[#3d2d4d]">方式二：从海绵账号已有音色里选</div>
              <button
                type="button"
                onClick={refreshVoices}
                disabled={loadingVoices || !hasEndpoint}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#f3ebf8] text-[#6d4b8c] text-[11px] font-medium disabled:opacity-50"
              >
                <ArrowsClockwise size={13} className={loadingVoices ? 'animate-spin' : ''} />
                {loadingVoices ? '读取中' : '刷新'}
              </button>
            </div>
            {voiceNote && (
              <div className="rounded-xl bg-[#faf6fc] px-3 py-2 text-[11px] text-[#7c5d91] leading-relaxed">
                {voiceNote}
              </div>
            )}
            {voices.length > 0 && (
              <div className="max-h-52 overflow-y-auto space-y-1.5 pr-0.5">
                {voices.map((v) => {
                  const selected = currentBinding?.voiceId === v.id;
                  const ready = v.status === 2 || v.source === 3;
                  return (
                    <div
                      key={v.id}
                      className={`flex items-center gap-2 rounded-xl border px-3 py-2 ${
                        selected ? 'border-[#a574cc] bg-[#f6effb]' : 'border-[#eee5f4] bg-[#fcfafd]'
                      }`}
                    >
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[12px] font-semibold text-[#3a2c48] truncate">{v.title}</span>
                          <span
                            className={`shrink-0 text-[10px] px-1.5 py-0.5 rounded-full ${
                              v.source === 2 ? 'bg-[#fce8f1] text-[#b44c7a]' : 'bg-[#ece9f5] text-[#6b5e85]'
                            }`}
                          >
                            {v.source === 2 ? '我的' : '官方'}
                          </span>
                          {!ready && (
                            <span className="shrink-0 text-[10px] text-[#a66d2e]">训练中</span>
                          )}
                        </div>
                        <div className="text-[10px] text-[#9584a6] font-mono">ID: {v.id}</div>
                      </div>
                      {v.previewVid && (
                        <button
                          type="button"
                          onClick={() => handlePreviewVoice(v)}
                          className="p-1.5 rounded-lg border border-[#e3d7ea] bg-white text-[#6b4d86]"
                          title="试听"
                        >
                          {previewingId === v.id ? <Pause size={13} /> : <Play size={13} />}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={!ready}
                        onClick={() => {
                          stopPreview();
                          onBind(v.id, v.title);
                          onClose();
                        }}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold disabled:opacity-40 ${
                          selected ? 'bg-[#8d61b0] text-white' : 'bg-[#efe6f7] text-[#5e3f7a]'
                        }`}
                      >
                        {selected ? <Check size={13} /> : '选用'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* 方式三：手动填 voice_id */}
          <section className="rounded-2xl bg-white border border-[#eadff0] p-3.5 space-y-2.5">
            <div className="text-[13px] font-bold text-[#3d2d4d]">方式三：手动填写海绵音色 ID</div>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={manualId}
                onChange={(e) => setManualId(e.target.value)}
                placeholder="纯数字 voice_id"
                className="rounded-xl border border-[#e3d7ea] bg-[#fcfafd] px-3 py-2 text-[12px] text-[#2f2538]"
              />
              <input
                type="text"
                value={manualTitle}
                onChange={(e) => setManualTitle(e.target.value)}
                placeholder="备注名（可选）"
                className="rounded-xl border border-[#e3d7ea] bg-[#fcfafd] px-3 py-2 text-[12px] text-[#2f2538]"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleManualSave}
                className="flex-1 py-2 rounded-xl bg-[#f1e7f7] text-[#5c3d75] text-[12px] font-semibold"
              >
                绑定这个 ID
              </button>
              {currentBinding && (
                <button
                  type="button"
                  onClick={() => {
                    onUnbind();
                    onClose();
                  }}
                  className="px-3 py-2 rounded-xl bg-[#fdf0f2] text-[#b44357] text-[12px] font-semibold inline-flex items-center gap-1"
                >
                  <Trash size={13} />
                  解绑
                </button>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};

export default VoiceBindingModal;
