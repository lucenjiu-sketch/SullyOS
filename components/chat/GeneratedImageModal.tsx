import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { GeneratedImageMeta } from '../../utils/imageGenTypes';
import { getBlobForRef, useBlobRefUrl } from '../../utils/blobRef';
import { shareOrDownloadBlob } from '../../utils/shareExport';
import { useConfirmDialog } from '../../hooks/useConfirmDialog';

interface GeneratedImageModalProps {
  open: boolean;
  meta: GeneratedImageMeta | null;
  generating: boolean;
  onClose: () => void;
  onGenerate: (customPrompt?: string) => Promise<void> | void;
  onSavePrompt: (nextPrompt: string) => Promise<void> | void;
  onSelectActive: (index: number) => Promise<void> | void;
  onDeleteImage: (imageId: string) => Promise<void> | void;
  addToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

const GeneratedImageModal: React.FC<GeneratedImageModalProps> = ({
  open,
  meta,
  generating,
  onClose,
  onGenerate,
  onSavePrompt,
  onSelectActive,
  onDeleteImage,
  addToast,
}) => {
  const { requestConfirm, confirmDialog } = useConfirmDialog({ portal: true, zIndex: 10050 });
  const images = Array.isArray(meta?.images) ? meta!.images : [];
  const activeIndex = typeof meta?.activeIndex === 'number' ? meta!.activeIndex : 0;

  const [viewIndex, setViewIndex] = useState<number>(activeIndex);
  const [showPromptPanel, setShowPromptPanel] = useState(false);
  const [editingPrompt, setEditingPrompt] = useState(false);
  const [promptDraft, setPromptDraft] = useState(meta?.prompt || '');
  const [savingImage, setSavingImage] = useState(false);

  // 打开或图片数量变化（如重 roll 新增一张）时同步定位
  const prevLenRef = React.useRef<number>(images.length);
  useEffect(() => {
    if (!open) return;
    setPromptDraft(meta?.prompt || '');
    if (images.length > prevLenRef.current) {
      // 新图生成完成，自动切到最新一张查看
      setViewIndex(images.length - 1);
    } else {
      setViewIndex(Math.max(0, Math.min(images.length - 1, activeIndex)));
    }
    prevLenRef.current = images.length;
  }, [open, images.length, activeIndex, meta?.prompt]);

  useEffect(() => {
    if (!open) {
      setShowPromptPanel(false);
      setEditingPrompt(false);
    }
  }, [open]);

  const safeViewIndex = images.length > 0 ? Math.max(0, Math.min(images.length - 1, viewIndex)) : 0;
  const currentImg = images[safeViewIndex];
  const resolvedUrl = useBlobRefUrl(currentImg?.ref);

  if (!open || !meta) return null;

  const handleDownloadOriginal = async () => {
    if (!currentImg?.ref) return;
    setSavingImage(true);
    try {
      const blob = await getBlobForRef(currentImg.ref);
      if (!blob) {
        addToast('原图数据已不存在，可点击重新生成', 'error');
        return;
      }
      const ext = blob.type === 'image/jpeg' ? 'jpg' : blob.type === 'image/webp' ? 'webp' : 'png';
      const fileName = `sully-image-${currentImg.createdAt || Date.now()}.${ext}`;
      const outcome = await shareOrDownloadBlob({
        blob,
        fileName,
        shareTitle: '保存生成的图片',
        preferDownloadOnWeb: true,
      });
      if (outcome === 'downloaded') addToast('原图已开始下载', 'success');
      else if (outcome === 'shared') addToast('已调起系统保存/分享', 'success');
    } catch (err: any) {
      addToast(err?.message || '保存原图失败', 'error');
    } finally {
      setSavingImage(false);
    }
  };

  const handleDeleteCurrent = async () => {
    if (!currentImg) return;
    const ok = await requestConfirm({
      title: '删除这张生成图片',
      message:
        images.length > 1
          ? `确定删除第 ${safeViewIndex + 1} / ${images.length} 张图片吗？其余版本会保留，画面描述也会保留。`
          : '确定删除这张生成的图片吗？删除后聊天里会退回为文字提示词卡片，随时可以重新生成。',
      confirmText: '删除',
      cancelText: '取消',
      variant: 'danger',
    });
    if (!ok) return;
    await onDeleteImage(currentImg.id);
  };

  const handleCommitPromptOnly = async () => {
    const trimmed = promptDraft.trim();
    if (!trimmed) {
      addToast('提示词不能为空', 'error');
      return;
    }
    await onSavePrompt(trimmed);
    setEditingPrompt(false);
    addToast('提示词已更新', 'success');
  };

  const handleRegenerateWithDraft = async () => {
    const trimmed = promptDraft.trim();
    if (!trimmed) {
      addToast('提示词不能为空', 'error');
      return;
    }
    await onSavePrompt(trimmed);
    setEditingPrompt(false);
    await onGenerate(trimmed);
  };

  const content = (
    <div
      className="fixed inset-0 z-[9999] bg-black/82 backdrop-blur-sm flex flex-col items-center justify-center p-4 text-white"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[440px] flex flex-col items-center gap-3.5 max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 模式 A：还没有生成图片 → 文字描述浮层（类似截图 5） */}
        {images.length === 0 ? (
          <div className="w-full flex flex-col items-center gap-5 px-2">
            {editingPrompt ? (
              <div className="w-full space-y-2.5">
                <div className="text-xs text-white/70">编辑画面描述（生图时会自动拼上你在设置里填的预设词）</div>
                <textarea
                  rows={7}
                  value={promptDraft}
                  onChange={(e) => setPromptDraft(e.target.value)}
                  className="w-full rounded-2xl bg-white/12 border border-white/20 px-3.5 py-3 text-sm leading-relaxed text-white placeholder:text-white/40 focus:outline-none focus:ring-2 focus:ring-emerald-400"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPromptDraft(meta.prompt || '');
                      setEditingPrompt(false);
                    }}
                    className="flex-1 rounded-full bg-white/15 hover:bg-white/20 py-2.5 text-sm font-medium"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    onClick={handleCommitPromptOnly}
                    className="flex-1 rounded-full bg-white/25 hover:bg-white/30 py-2.5 text-sm font-medium"
                  >
                    只保存词
                  </button>
                  <button
                    type="button"
                    disabled={generating}
                    onClick={handleRegenerateWithDraft}
                    className="flex-1 rounded-full bg-emerald-500 hover:bg-emerald-400 py-2.5 text-sm font-semibold disabled:opacity-50"
                  >
                    {generating ? '生成中…' : '保存并生图'}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="w-full max-h-[56vh] overflow-y-auto px-2 text-base leading-relaxed italic text-white/95 whitespace-pre-wrap break-words">
                  {meta.prompt || '（无画面描述）'}
                </div>
                <div className="flex items-center gap-2.5 flex-wrap justify-center">
                  <button
                    type="button"
                    disabled={generating}
                    onClick={() => onGenerate()}
                    className="rounded-full bg-white/22 hover:bg-white/30 border border-white/20 px-6 py-2.5 text-sm font-semibold transition disabled:opacity-50 flex items-center gap-2"
                  >
                    {generating && (
                      <span className="inline-block w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                    )}
                    {generating ? '正在生成图片…' : '生成图片'}
                  </button>
                  <button
                    type="button"
                    disabled={generating}
                    onClick={() => setEditingPrompt(true)}
                    className="rounded-full bg-white/12 hover:bg-white/20 px-4 py-2.5 text-sm font-medium transition disabled:opacity-50"
                  >
                    修改提示词
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-full bg-white/10 hover:bg-white/20 px-4 py-2.5 text-sm text-white/80 transition"
                  >
                    关闭
                  </button>
                </div>
              </>
            )}
          </div>
        ) : (
          /* 模式 B：已有生成图片 → 完整大图 + 版本切换 + 操作栏（类似截图 6） */
          <>
            <div className="relative w-full flex items-center justify-center rounded-2xl overflow-hidden bg-black/40 max-h-[62vh]">
              {resolvedUrl ? (
                <img
                  src={resolvedUrl}
                  alt={meta.prompt || 'AI 生成图片'}
                  className="max-w-full max-h-[62vh] object-contain rounded-2xl select-none"
                />
              ) : (
                <div className="py-20 text-sm text-white/60">图片加载中…</div>
              )}

              {generating && (
                <div className="absolute inset-0 bg-black/55 flex flex-col items-center justify-center gap-2 text-sm font-medium">
                  <span className="inline-block w-7 h-7 border-2 border-white/35 border-t-white rounded-full animate-spin" />
                  <span>正在重 roll 生成新图…</span>
                </div>
              )}
            </div>

            {/* 查看 / 编辑提示词面板 */}
            {(showPromptPanel || editingPrompt) && (
              <div className="w-full rounded-2xl bg-white/12 border border-white/15 p-3 space-y-2">
                {editingPrompt ? (
                  <>
                    <textarea
                      rows={4}
                      value={promptDraft}
                      onChange={(e) => setPromptDraft(e.target.value)}
                      className="w-full rounded-xl bg-black/40 border border-white/20 px-3 py-2 text-xs leading-relaxed text-white focus:outline-none focus:ring-1 focus:ring-emerald-400"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setPromptDraft(meta.prompt || '');
                          setEditingPrompt(false);
                        }}
                        className="flex-1 rounded-xl bg-white/15 py-1.5 text-xs"
                      >
                        取消
                      </button>
                      <button
                        type="button"
                        onClick={handleCommitPromptOnly}
                        className="flex-1 rounded-xl bg-white/25 py-1.5 text-xs font-medium"
                      >
                        只改词
                      </button>
                      <button
                        type="button"
                        disabled={generating}
                        onClick={handleRegenerateWithDraft}
                        className="flex-1 rounded-xl bg-emerald-500 hover:bg-emerald-400 py-1.5 text-xs font-semibold disabled:opacity-50"
                      >
                        改词并重 roll
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="max-h-28 overflow-y-auto text-xs leading-relaxed text-white/90 whitespace-pre-wrap break-words">
                    {currentImg?.promptUsed || meta.prompt}
                  </div>
                )}
              </div>
            )}

            {/* 版本切换条 + ✓ 使用这张 */}
            <div className="flex items-center justify-center gap-2.5">
              <button
                type="button"
                disabled={safeViewIndex <= 0}
                onClick={() => setViewIndex((v) => Math.max(0, v - 1))}
                aria-label="上一张"
                className="w-9 h-9 rounded-full bg-white/12 hover:bg-white/22 disabled:opacity-30 flex items-center justify-center transition"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                  <path d="M15 18l-6-6 6-6" />
                </svg>
              </button>

              <span className="px-3.5 py-1.5 rounded-full bg-white/12 text-xs font-semibold tabular-nums">
                {safeViewIndex + 1} / {images.length}
              </span>

              <button
                type="button"
                disabled={safeViewIndex >= images.length - 1}
                onClick={() => setViewIndex((v) => Math.min(images.length - 1, v + 1))}
                aria-label="下一张"
                className="w-9 h-9 rounded-full bg-white/12 hover:bg-white/22 disabled:opacity-30 flex items-center justify-center transition"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                  <path d="M9 18l6-6-6-6" />
                </svg>
              </button>

              <button
                type="button"
                onClick={async () => {
                  try {
                    await onSelectActive(safeViewIndex);
                    addToast('已设为当前展示图片', 'success');
                  } catch (err: any) {
                    addToast(err?.message || '切换展示图片失败，请重试', 'error');
                  }
                }}
                className={`rounded-full px-4 py-2 text-xs font-semibold flex items-center gap-1.5 transition ${
                  safeViewIndex === activeIndex
                    ? 'bg-emerald-500 text-white shadow-sm'
                    : 'bg-emerald-500/80 hover:bg-emerald-500 text-white'
                }`}
              >
                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6">
                  <path d="M20 6L9 17l-5-5" />
                </svg>
                {safeViewIndex === activeIndex ? '当前使用中' : '使用这张'}
              </button>
            </div>

            {/* 底部圆形操作按钮栏 */}
            <div className="flex items-center justify-center gap-2.5 pt-0.5">
              {/* 查看提示词 */}
              <button
                type="button"
                title="查看提示词"
                aria-label="查看提示词"
                onClick={() => {
                  setEditingPrompt(false);
                  setShowPromptPanel((v) => !v);
                }}
                className={`w-11 h-11 rounded-full flex items-center justify-center border transition ${
                  showPromptPanel && !editingPrompt
                    ? 'bg-white/30 border-white/50'
                    : 'bg-white/15 hover:bg-white/25 border-white/15'
                }`}
              >
                <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                  <polyline points="14 2 14 8 20 8" />
                  <line x1="8" y1="13" x2="16" y2="13" />
                  <line x1="8" y1="17" x2="13" y2="17" />
                </svg>
              </button>

              {/* 重 roll（追加新图，不删旧图） */}
              <button
                type="button"
                title="重新生成（保留旧图）"
                aria-label="重新生成"
                disabled={generating}
                onClick={() => onGenerate()}
                className="w-11 h-11 rounded-full bg-white/15 hover:bg-white/25 border border-white/15 flex items-center justify-center transition disabled:opacity-40"
              >
                <svg
                  className={`w-5 h-5 ${generating ? 'animate-spin' : ''}`}
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                >
                  <polyline points="23 4 23 10 17 10" />
                  <polyline points="1 20 1 14 7 14" />
                  <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
                </svg>
              </button>

              {/* 手动改提示词 */}
              <button
                type="button"
                title="修改提示词"
                aria-label="修改提示词"
                disabled={generating}
                onClick={() => {
                  setShowPromptPanel(false);
                  setEditingPrompt((v) => !v);
                }}
                className={`w-11 h-11 rounded-full flex items-center justify-center border transition disabled:opacity-40 ${
                  editingPrompt
                    ? 'bg-white/30 border-white/50'
                    : 'bg-white/15 hover:bg-white/25 border-white/15'
                }`}
              >
                <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                  <path d="M12 20h9" />
                  <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                </svg>
              </button>

              {/* 保存原图 */}
              <button
                type="button"
                title="保存原图"
                aria-label="保存原图"
                disabled={savingImage}
                onClick={handleDownloadOriginal}
                className="w-11 h-11 rounded-full bg-white/15 hover:bg-white/25 border border-white/15 flex items-center justify-center transition disabled:opacity-40"
              >
                <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                  <polyline points="7 10 12 15 17 10" />
                  <line x1="12" y1="15" x2="12" y2="3" />
                </svg>
              </button>

              {/* 删除当前这张 */}
              <button
                type="button"
                title="删除当前图片"
                aria-label="删除当前图片"
                disabled={generating}
                onClick={handleDeleteCurrent}
                className="w-11 h-11 rounded-full bg-rose-600/85 hover:bg-rose-500 border border-rose-400/40 flex items-center justify-center transition disabled:opacity-40"
              >
                <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                  <polyline points="3 6 5 6 21 6" />
                  <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                  <path d="M10 11v6" />
                  <path d="M14 11v6" />
                  <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
                </svg>
              </button>

              {/* 关闭 */}
              <button
                type="button"
                title="关闭"
                aria-label="关闭"
                onClick={onClose}
                className="w-11 h-11 rounded-full bg-white/15 hover:bg-white/25 border border-white/15 flex items-center justify-center transition"
              >
                <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>
          </>
        )}
      </div>
      {confirmDialog}
    </div>
  );

  return createPortal(content, document.body);
};

export default GeneratedImageModal;
