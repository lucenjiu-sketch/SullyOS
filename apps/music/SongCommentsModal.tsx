import React, { useCallback, useEffect, useState } from 'react';
import { useOS } from '../../context/OSContext';
import { useMusic, musicApi, type Song } from '../../context/MusicContext';
import { DB } from '../../utils/db';
import { AppID } from '../../types';
import { C, MizuHeader, BokehBg, CoverArt } from './MusicUI';
import TokenImg from '../../components/os/TokenImg';
import { Heart, PaperPlaneTilt, X } from '@phosphor-icons/react';
import {
  type MusicCommentItem,
  buildMusicCommentSharePayload,
  formatCompactCount,
  parseNeteaseComments,
} from './musicDiscoverHelpers';

interface Props {
  song: Song;
  onClose: () => void;
}

const PAGE_SIZE = 20;

const SongCommentsModal: React.FC<Props> = ({ song, onClose }) => {
  const { characters, setActiveCharacterId, openApp, addToast } = useOS();
  const { cfg } = useMusic();

  const [tab, setTab] = useState<'hot' | 'latest'>('hot');
  const [total, setTotal] = useState<number>(0);
  const [hotComments, setHotComments] = useState<MusicCommentItem[]>([]);
  const [latestComments, setLatestComments] = useState<MusicCommentItem[]>([]);
  const [hasMoreLatest, setHasMoreLatest] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 转发弹窗状态
  const [sharingComment, setSharingComment] = useState<MusicCommentItem | null>(null);
  const [shareNote, setShareNote] = useState('');
  const [sendingCharId, setSendingCharId] = useState<string | null>(null);

  const loadInitial = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const raw = await musicApi.songComments(cfg, song.id, PAGE_SIZE, 0);
      const parsed = parseNeteaseComments(raw);
      setTotal(parsed.total);
      setHotComments(parsed.hotComments);
      setLatestComments(parsed.comments);
      setHasMoreLatest(parsed.more);
      // 没有热评时自动切到最新，避免一进来空白
      if (parsed.hotComments.length === 0 && parsed.comments.length > 0) {
        setTab('latest');
      }
    } catch (e: any) {
      setError(e?.message || '评论加载失败，请稍后重试');
    } finally {
      setLoading(false);
    }
  }, [cfg, song.id]);

  useEffect(() => {
    void loadInitial();
  }, [loadInitial]);

  const loadMoreLatest = useCallback(async () => {
    if (loadingMore || !hasMoreLatest) return;
    setLoadingMore(true);
    try {
      const raw = await musicApi.songComments(cfg, song.id, PAGE_SIZE, latestComments.length);
      const parsed = parseNeteaseComments(raw);
      setLatestComments((prev) => {
        const seen = new Set(prev.map((item) => item.commentId));
        const extra = parsed.comments.filter((item) => !seen.has(item.commentId));
        return [...prev, ...extra];
      });
      setHasMoreLatest(parsed.more);
    } catch (e: any) {
      addToast(`加载更多失败：${e?.message || '请稍后重试'}`, 'error');
    } finally {
      setLoadingMore(false);
    }
  }, [cfg, song.id, latestComments.length, loadingMore, hasMoreLatest, addToast]);

  const handleForwardToChar = useCallback(async (charId: string, charName: string) => {
    if (!sharingComment || sendingCharId) return;
    setSendingCharId(charId);
    try {
      const payload = buildMusicCommentSharePayload(song, sharingComment, shareNote);
      await DB.saveMessage({
        charId,
        role: 'user',
        type: payload.type,
        content: payload.content,
        metadata: payload.metadata,
      });
      addToast(`已转发给 ${charName}`, 'success');
      setSharingComment(null);
      setShareNote('');
      onClose();
      setActiveCharacterId(charId);
      openApp(AppID.Chat);
    } catch (e: any) {
      addToast(`转发失败：${e?.message || '请稍后重试'}`, 'error');
    } finally {
      setSendingCharId(null);
    }
  }, [sharingComment, sendingCharId, song, shareNote, addToast, onClose, setActiveCharacterId, openApp]);

  const visibleList = tab === 'hot' ? hotComments : latestComments;

  return (
    <div
      className="absolute inset-0 z-50 flex flex-col"
      style={{ background: `linear-gradient(180deg, #ffffff 0%, ${C.bg} 55%, ${C.bgDeep} 100%)` }}
    >
      <BokehBg />
      <MizuHeader
        title={total > 0 ? `评论 (${total.toLocaleString()})` : '评论'}
        onBack={onClose}
      />

      <div className="flex-1 overflow-y-auto px-4 pt-3 pb-8 relative z-10 shizuku-scrollbar space-y-3">
        {/* 当前歌曲信息卡 */}
        <div className="rounded-2xl p-3 shizuku-glass flex items-center gap-3">
          <CoverArt value={song.albumPic} className="w-[46px] h-[46px] object-cover rounded-xl shrink-0" iconSize={18} />
          <div className="flex-1 min-w-0">
            <div className="text-sm font-semibold truncate" style={{ color: C.primary, fontFamily: `'Noto Serif','Georgia',serif` }}>
              {song.name}
            </div>
            <div className="text-[11px] truncate mt-0.5" style={{ color: C.muted }}>
              {song.artists}
            </div>
          </div>
        </div>

        {/* 最热 / 最新 切换 */}
        <div className="flex items-center gap-2 pt-0.5">
          <button
            type="button"
            onClick={() => setTab('hot')}
            className="px-3.5 py-1.5 rounded-full text-xs font-medium transition-all"
            style={{
              background: tab === 'hot' ? `linear-gradient(135deg, ${C.primary}, ${C.accent})` : 'rgba(255,255,255,0.6)',
              color: tab === 'hot' ? '#fff' : C.muted,
              border: tab === 'hot' ? '1px solid transparent' : `1px solid ${C.glow}35`,
            }}
          >
            最热{hotComments.length > 0 ? ` (${hotComments.length})` : ''}
          </button>
          <button
            type="button"
            onClick={() => setTab('latest')}
            className="px-3.5 py-1.5 rounded-full text-xs font-medium transition-all"
            style={{
              background: tab === 'latest' ? `linear-gradient(135deg, ${C.primary}, ${C.accent})` : 'rgba(255,255,255,0.6)',
              color: tab === 'latest' ? '#fff' : C.muted,
              border: tab === 'latest' ? '1px solid transparent' : `1px solid ${C.glow}35`,
            }}
          >
            最新
          </button>
        </div>

        {/* 评论列表 */}
        {loading ? (
          <div className="py-16 text-center text-xs" style={{ color: C.muted }}>
            正在读取评论区…
          </div>
        ) : error ? (
          <div className="rounded-2xl p-5 shizuku-glass text-center space-y-2.5">
            <div className="text-xs" style={{ color: C.muted }}>{error}</div>
            <button
              type="button"
              onClick={() => void loadInitial()}
              className="px-4 py-1.5 rounded-full text-xs text-white"
              style={{ background: `linear-gradient(135deg, ${C.primary}, ${C.accent})` }}
            >
              重试
            </button>
          </div>
        ) : visibleList.length === 0 ? (
          <div className="py-16 text-center text-xs" style={{ color: C.faint }}>
            {tab === 'hot' ? '暂时没有精彩热评，切到「最新」看看吧' : '这首歌还没有评论'}
          </div>
        ) : (
          <div className="space-y-2.5">
            {visibleList.map((item) => (
              <div
                key={`${tab}-${item.commentId}`}
                className="rounded-2xl p-3.5 shizuku-glass space-y-2"
              >
                <div className="flex items-start gap-2.5">
                  {/* 评论者头像 */}
                  <div
                    className="w-8 h-8 rounded-full overflow-hidden shrink-0 flex items-center justify-center text-xs font-semibold text-white"
                    style={{ background: `linear-gradient(135deg, ${C.primary}, ${C.lavender})` }}
                  >
                    {item.userAvatar ? (
                      <img
                        src={item.userAvatar}
                        alt=""
                        className="w-full h-full object-cover"
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).style.display = 'none';
                        }}
                      />
                    ) : (
                      item.userName.slice(0, 1)
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium truncate" style={{ color: C.primary }}>
                        {item.userName}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setSharingComment(item);
                          setShareNote('');
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10.5px] font-medium shrink-0 active:scale-95 transition-transform"
                        style={{
                          background: `${C.primary}14`,
                          color: C.primary,
                          border: `1px solid ${C.primary}28`,
                        }}
                        title="转发这条评论给角色"
                      >
                        <PaperPlaneTilt size={11} weight="fill" />
                        转发
                      </button>
                    </div>

                    <p
                      className="mt-1.5 text-[13px] leading-relaxed whitespace-pre-wrap break-words"
                      style={{ color: C.text }}
                    >
                      {item.content}
                    </p>

                    <div className="mt-2 flex items-center justify-between text-[10px]" style={{ color: C.faint }}>
                      <span>
                        {[item.timeStr, item.ipLocation].filter(Boolean).join(' · ')}
                      </span>
                      <span className="inline-flex items-center gap-1" style={{ color: item.likedCount > 0 ? C.sakura : C.faint }}>
                        <Heart size={11} weight={item.likedCount > 0 ? 'fill' : 'regular'} />
                        {formatCompactCount(item.likedCount)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            ))}

            {tab === 'latest' && hasMoreLatest && (
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => void loadMoreLatest()}
                className="w-full py-2.5 rounded-2xl text-xs shizuku-glass disabled:opacity-60"
                style={{ color: C.primary }}
              >
                {loadingMore ? '加载中…' : '加载更多评论'}
              </button>
            )}
          </div>
        )}
      </div>

      {/* 转发给角色弹窗 */}
      {sharingComment && (
        <div
          className="absolute inset-0 z-50 flex items-end justify-center bg-black/35 backdrop-blur-[2px]"
          onClick={() => !sendingCharId && setSharingComment(null)}
        >
          <div
            className="w-full max-h-[78%] rounded-t-3xl bg-white text-slate-800 flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 pt-4 pb-3 border-b border-slate-100">
              <div className="text-sm font-semibold text-slate-800">转发这条乐评给</div>
              <button
                type="button"
                onClick={() => !sendingCharId && setSharingComment(null)}
                className="p-1 rounded-full text-slate-400 hover:bg-slate-100"
              >
                <X size={16} />
              </button>
            </div>

            {/* 评论预览 */}
            <div className="px-5 pt-3 pb-2 space-y-2.5">
              <div className="rounded-xl p-3 bg-slate-50 border border-slate-100">
                <div className="text-[11px] font-medium text-slate-500 truncate">
                  《{song.name}》— {song.artists}
                </div>
                <div className="mt-1 text-xs text-slate-700 line-clamp-3 leading-relaxed">
                  “{sharingComment.content}”
                </div>
                <div className="mt-1 text-[10px] text-slate-400">
                  —— {sharingComment.userName}
                  {sharingComment.likedCount > 0 ? ` · ♥ ${formatCompactCount(sharingComment.likedCount)}` : ''}
                </div>
              </div>

              <input
                type="text"
                value={shareNote}
                onChange={(e) => setShareNote(e.target.value)}
                placeholder="顺便附一句想说的话（可选）…"
                maxLength={120}
                className="w-full rounded-xl px-3 py-2 text-xs bg-slate-50 border border-slate-200 text-slate-800 outline-none focus:border-indigo-300"
              />
            </div>

            {/* 角色选择列表 */}
            <div className="flex-1 overflow-y-auto px-4 pb-6 pt-1 space-y-1.5">
              {characters.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">
                  还没有可以转发的角色
                </div>
              ) : (
                characters.map((char) => {
                  const busy = sendingCharId === char.id;
                  return (
                    <button
                      key={char.id}
                      type="button"
                      disabled={!!sendingCharId}
                      onClick={() => void handleForwardToChar(char.id, char.name)}
                      className="w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl hover:bg-slate-50 active:scale-[0.99] transition-all disabled:opacity-60 text-left"
                    >
                      <div className="w-10 h-10 rounded-full overflow-hidden shrink-0 bg-slate-100 flex items-center justify-center">
                        {char.avatar ? (
                          <TokenImg value={char.avatar} alt="" className="w-full h-full object-cover" />
                        ) : (
                          <span className="text-xs font-semibold text-slate-500">{char.name.slice(0, 1)}</span>
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-medium text-slate-800 truncate">{char.name}</div>
                        <div className="text-[11px] text-slate-400 truncate">
                          {busy ? '正在发送并跳转…' : '点击发送并前往聊天'}
                        </div>
                      </div>
                      <span
                        className="px-2.5 py-1 rounded-full text-[11px] font-medium shrink-0"
                        style={{ background: `${C.primary}15`, color: C.primary }}
                      >
                        发送
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default SongCommentsModal;
