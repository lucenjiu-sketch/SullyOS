import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useOS } from '../../context/OSContext';
import { useMusic, musicApi, type Song } from '../../context/MusicContext';
import {
  C, Sparkle, MizuHeader, BokehBg, SongRow, MiniPlayer, CoverArt,
} from './MusicUI';
import { MagnifyingGlass, Play, ArrowClockwise, Fire } from '@phosphor-icons/react';
import {
  type DiscoverHotSearchItem,
  type DiscoverPlaylistItem,
  type DiscoverToplistItem,
  formatCompactCount,
  getGreetingByHour,
  normalizeNeteaseSong,
  parseHotSearchList,
  parseRecommendPlaylists,
  parseToplistDetail,
} from './musicDiscoverHelpers';

interface Props {
  onBack: () => void;
  onOpenPlayer: () => void;
  onOpenSearch: () => void;
  onSearchKeyword: (keyword: string) => void;
  onOpenSettings: () => void;
}

type DetailState =
  | null
  | { kind: 'daily'; title: string; subtitle: string; songs: Song[] }
  | { kind: 'playlist'; id: number; title: string; coverUrl?: string; subtitle?: string; songs: Song[]; loading: boolean };

const fmtTime = (s: number) => {
  if (!isFinite(s) || s < 0) s = 0;
  const m = Math.floor(s / 60);
  const ss = Math.floor(s % 60);
  return `${m}:${ss.toString().padStart(2, '0')}`;
};

const NeteaseDiscoverPage: React.FC<Props> = ({
  onBack,
  onOpenPlayer,
  onOpenSearch,
  onSearchKeyword,
  onOpenSettings,
}) => {
  const { addToast, characters, userProfile } = useOS();
  const {
    cfg, current, playing, playSong, togglePlay, nextSong, prevSong,
    listeningTogetherWith, removeListeningPartner,
    regeneratingId, regeneratingStatus,
  } = useMusic();

  const [loading, setLoading] = useState(true);
  const [dailySongs, setDailySongs] = useState<Song[]>([]);
  const [playlists, setPlaylists] = useState<DiscoverPlaylistItem[]>([]);
  const [toplists, setToplists] = useState<DiscoverToplistItem[]>([]);
  const [hotSearches, setHotSearches] = useState<DiscoverHotSearchItem[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [detail, setDetail] = useState<DetailState>(null);

  const isLoggedIn = Boolean(cfg.cookie && cfg.cookie.trim());
  const now = useMemo(() => new Date(), []);
  const greeting = getGreetingByHour(now.getHours());
  const dateLabel = `${now.getMonth() + 1} / ${now.getDate()}`;

  const companions = useMemo(() => (
    listeningTogetherWith
      .map((id) => characters.find((c) => c.id === id))
      .filter((c): c is typeof characters[number] => !!c)
      .map((c) => ({ id: c.id, name: c.name, avatar: c.avatar }))
  ), [listeningTogetherWith, characters]);

  const charsWithSong = useMemo(() => {
    if (!current) return [];
    return characters
      .map((c) => {
        const pl = c.musicProfile?.playlists.find((p) => p.songs.some((s) => s.id === current.id));
        return pl ? { id: c.id, name: c.name, playlistTitle: pl.title } : null;
      })
      .filter((x): x is { id: string; name: string; playlistTitle: string } => !!x);
  }, [current, characters]);

  const isCurrentRegenerating = !!current && current.id === regeneratingId;

  const loadDiscover = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [dailyRes, playlistRes, toplistRes, hotRes] = await Promise.allSettled([
        isLoggedIn ? musicApi.recommendSongs(cfg) : Promise.resolve(null),
        isLoggedIn ? musicApi.recommendResource(cfg) : musicApi.personalized(cfg, 12),
        musicApi.toplistDetail(cfg),
        musicApi.searchHotDetail(cfg),
      ]);

      let anyOk = false;

      if (dailyRes.status === 'fulfilled' && dailyRes.value) {
        const rawDaily = dailyRes.value?.data?.dailySongs || dailyRes.value?.recommend || [];
        if (Array.isArray(rawDaily) && rawDaily.length > 0) {
          setDailySongs(rawDaily.map(normalizeNeteaseSong).filter((s) => s.id > 0));
          anyOk = true;
        } else {
          setDailySongs([]);
        }
      } else {
        setDailySongs([]);
      }

      if (playlistRes.status === 'fulfilled' && playlistRes.value) {
        let parsed = parseRecommendPlaylists(playlistRes.value);
        // 已登录但 recommend/resource 为空时退回公开推荐歌单
        if (parsed.length === 0 && isLoggedIn) {
          try {
            const fallback = await musicApi.personalized(cfg, 12);
            parsed = parseRecommendPlaylists(fallback);
          } catch {
            // ignore fallback failure
          }
        }
        setPlaylists(parsed.slice(0, 12));
        if (parsed.length > 0) anyOk = true;
      }

      if (toplistRes.status === 'fulfilled' && toplistRes.value) {
        const parsed = parseToplistDetail(toplistRes.value);
        // 优先展示带前 3 首预览的官方核心榜
        const withTracks = parsed.filter((item) => item.tracks.length > 0);
        setToplists((withTracks.length > 0 ? withTracks : parsed).slice(0, 6));
        if (parsed.length > 0) anyOk = true;
      }

      if (hotRes.status === 'fulfilled' && hotRes.value) {
        const parsed = parseHotSearchList(hotRes.value);
        setHotSearches(parsed.slice(0, 10));
        if (parsed.length > 0) anyOk = true;
      }

      if (!anyOk) {
        setLoadError('推荐内容加载失败，可能是网络或网易云接口波动');
      }
    } catch (e: any) {
      setLoadError(e?.message || '推荐内容加载失败');
    } finally {
      setLoading(false);
    }
  }, [cfg, isLoggedIn]);

  useEffect(() => {
    void loadDiscover();
  }, [loadDiscover]);

  const openPlaylistDetail = useCallback(async (id: number, title: string, coverUrl?: string, subtitle?: string) => {
    setDetail({ kind: 'playlist', id, title, coverUrl, subtitle, songs: [], loading: true });
    try {
      const res = await musicApi.playlistTrackAll(cfg, id, 60, 0);
      const tracks = Array.isArray(res?.songs) ? res.songs.map(normalizeNeteaseSong).filter((s: Song) => s.id > 0) : [];
      setDetail((prev) => (
        prev && prev.kind === 'playlist' && prev.id === id
          ? { ...prev, songs: tracks, loading: false }
          : prev
      ));
      if (!tracks.length) {
        addToast('这个歌单暂时没有可显示的歌曲', 'info');
      }
    } catch (e: any) {
      addToast(`读取歌单失败：${e?.message || '请稍后重试'}`, 'error');
      setDetail((prev) => (
        prev && prev.kind === 'playlist' && prev.id === id
          ? { ...prev, loading: false }
          : prev
      ));
    }
  }, [cfg, addToast]);

  const handlePlayDailyAll = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    if (!isLoggedIn) {
      addToast('请先在「我的」里登录网易云账号查看每日推荐', 'info');
      return;
    }
    if (!dailySongs.length) {
      addToast('今日推荐还没加载出来，稍等一下或点右上角刷新', 'info');
      return;
    }
    playSong(dailySongs[0], { alsoSetQueue: true, replaceQueue: dailySongs, startIdx: 0 });
    onOpenPlayer();
  }, [isLoggedIn, dailySongs, playSong, onOpenPlayer, addToast]);

  const handleOpenDailyList = useCallback(() => {
    if (!isLoggedIn) {
      addToast('请先在「我的」里登录网易云账号查看每日推荐', 'info');
      return;
    }
    if (!dailySongs.length) {
      addToast('今日推荐暂时为空，可以点右上角刷新重试', 'info');
      return;
    }
    setDetail({
      kind: 'daily',
      title: `每日推荐 · ${dateLabel}`,
      subtitle: `今天为你选了 ${dailySongs.length} 首`,
      songs: dailySongs,
    });
  }, [isLoggedIn, dailySongs, dateLabel, addToast]);

  const miniPlayerNode = current ? (
    <MiniPlayer
      name={current.name}
      artists={current.artists}
      albumPic={current.albumPic}
      playing={playing}
      onTap={onOpenPlayer}
      onPrev={prevSong}
      onToggle={togglePlay}
      onNext={nextSong}
      userAvatar={userProfile?.avatar}
      userName={userProfile?.name}
      companions={companions}
      onKickCompanion={removeListeningPartner}
      charsWithSong={charsWithSong}
      regenStatus={isCurrentRegenerating ? regeneratingStatus : undefined}
    />
  ) : null;

  // ── 歌单 / 榜单 / 日推详情子页 ──
  if (detail) {
    const isDetailLoading = detail.kind === 'playlist' && detail.loading;
    return (
      <div
        className="flex flex-col h-full relative"
        style={{ background: `linear-gradient(180deg, #ffffff 0%, ${C.bg} 50%, ${C.bgDeep} 100%)` }}
      >
        <BokehBg />
        <MizuHeader
          title={detail.title.length > 14 ? `${detail.title.slice(0, 14)}…` : detail.title}
          onBack={() => setDetail(null)}
        />

        <div className="flex-1 overflow-y-auto px-3 pt-2 pb-28 relative z-10 shizuku-scrollbar">
          <div className="px-2 pb-2.5 flex items-center justify-between gap-2">
            <div className="text-[11px] truncate flex-1" style={{ color: C.muted }}>
              {detail.subtitle || (detail.songs.length > 0 ? `共 ${detail.songs.length} 首` : '')}
            </div>
            {detail.songs.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  playSong(detail.songs[0], { alsoSetQueue: true, replaceQueue: detail.songs, startIdx: 0 });
                  onOpenPlayer();
                }}
                className="px-3 py-1.5 rounded-full text-[11px] font-medium flex items-center gap-1 shrink-0 whitespace-nowrap active:scale-95 transition-transform"
                style={{
                  background: `linear-gradient(135deg, ${C.primary}, ${C.accent})`,
                  color: '#fff',
                  boxShadow: `0 2px 10px ${C.glow}35`,
                }}
              >
                <Play size={11} weight="fill" />
                播放全部
              </button>
            )}
          </div>

          {isDetailLoading ? (
            <div className="py-16 text-center text-xs" style={{ color: C.muted }}>
              正在读取歌单曲目…
            </div>
          ) : detail.songs.length === 0 ? (
            <div className="py-16 text-center text-xs" style={{ color: C.faint }}>
              暂无歌曲
            </div>
          ) : (
            <div className="space-y-0.5">
              {detail.songs.map((s, idx) => (
                <SongRow
                  key={`${s.id}-${idx}`}
                  name={s.name}
                  artists={s.artists}
                  album={s.album}
                  albumPic={s.albumPic}
                  duration={fmtTime(s.duration)}
                  isVip={s.fee === 1}
                  isActive={current?.id === s.id}
                  onClick={() => {
                    playSong(s, { alsoSetQueue: true, replaceQueue: detail.songs, startIdx: idx });
                  }}
                />
              ))}
            </div>
          )}
        </div>

        {miniPlayerNode}
      </div>
    );
  }

  // ── 发现主页 ──
  const firstHotWord = hotSearches[0]?.searchWord || '搜索想听的歌或歌手';
  const firstDailyPreview = dailySongs[0]
    ? `${dailySongs[0].name} — ${dailySongs[0].artists} 等`
    : (isLoggedIn ? '点击查看今日专属推荐' : '登录网易云账号即可解锁每日推荐');

  return (
    <div
      className="flex flex-col h-full relative"
      style={{ background: `linear-gradient(180deg, #ffffff 0%, ${C.bg} 50%, ${C.bgDeep} 100%)` }}
    >
      <BokehBg />
      <MizuHeader
        title="发现"
        onBack={onBack}
        right={
          <div className="flex items-center gap-1">
            <button
              onClick={() => void loadDiscover()}
              className="p-1.5 rounded-full transition-all active:scale-95"
              style={{ color: C.primary }}
              title="刷新推荐"
              disabled={loading}
            >
              <ArrowClockwise size={16} weight="bold" className={loading ? 'animate-spin' : ''} />
            </button>
          </div>
        }
      />

      <div className="flex-1 overflow-y-auto px-4 pt-3 pb-28 space-y-5 relative z-10 shizuku-scrollbar">
        {/* 问候 + 搜索框 */}
        <div className="space-y-3">
          <div>
            <h1 className="text-xl font-semibold tracking-tight" style={{ color: C.primary, fontFamily: `'Noto Serif','Georgia',serif` }}>
              {greeting}
            </h1>
            <p className="text-[11px] mt-0.5" style={{ color: C.muted }}>
              {dailySongs.length > 0
                ? `根据你的口味，今天更新了 ${dailySongs.length} 首推荐`
                : isLoggedIn
                  ? '挑一首今天想听的歌吧'
                  : '未登录网易云，已为你准备热门歌单与榜单'}
            </p>
          </div>

          <button
            type="button"
            onClick={onOpenSearch}
            className="w-full rounded-2xl px-3.5 py-2.5 flex items-center gap-2.5 text-left shizuku-glass active:scale-[0.99] transition-transform"
            style={{ border: `1px solid ${C.glow}40` }}
          >
            <MagnifyingGlass size={15} weight="bold" color={C.muted} />
            <span className="text-xs truncate flex-1" style={{ color: C.muted }}>
              {firstHotWord}
            </span>
          </button>
        </div>

        {loadError && !loading && (
          <div className="rounded-2xl p-4 shizuku-glass text-center space-y-2">
            <div className="text-xs" style={{ color: C.muted }}>{loadError}</div>
            <div className="flex items-center justify-center gap-2">
              <button
                onClick={() => void loadDiscover()}
                className="px-3.5 py-1.5 rounded-full text-xs text-white"
                style={{ background: `linear-gradient(135deg, ${C.primary}, ${C.accent})` }}
              >
                重试
              </button>
              <button
                onClick={onOpenSettings}
                className="px-3.5 py-1.5 rounded-full text-xs shizuku-glass"
                style={{ color: C.primary }}
              >
                去设置检查
              </button>
            </div>
          </div>
        )}

        {/* 每日推荐大卡片 */}
        <div
          onClick={handleOpenDailyList}
          className="rounded-2xl p-4 relative overflow-hidden cursor-pointer active:scale-[0.99] transition-transform"
          style={{
            background: `linear-gradient(135deg, ${C.primary}e6 0%, ${C.accent}d9 55%, ${C.lavender}cc 100%)`,
            boxShadow: `0 6px 24px ${C.glow}35`,
          }}
        >
          <div
            aria-hidden
            className="pointer-events-none absolute -right-6 -top-6 w-28 h-28 rounded-full opacity-30"
            style={{ background: `radial-gradient(circle, #ffffff 0%, transparent 70%)` }}
          />
          <div className="relative z-10 flex items-center gap-3">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5 text-[10px] tracking-wider text-white/80">
                <Sparkle size={8} color="#fff" delay={0} />
                <span>每日推荐 · {dateLabel}</span>
              </div>
              <div className="mt-2 text-lg font-semibold text-white leading-snug" style={{ fontFamily: `'Noto Serif','Georgia',serif` }}>
                {dailySongs.length > 0
                  ? `今天为你选了 ${dailySongs.length} 首`
                  : isLoggedIn
                    ? (loading ? '正在整理今日推荐…' : '每日推荐歌曲')
                    : '登录解锁每日推荐'}
              </div>
              <div className="mt-1 text-[11px] text-white/80 truncate">
                {firstDailyPreview}
              </div>
            </div>
            <button
              type="button"
              onClick={handlePlayDailyAll}
              className="w-11 h-11 rounded-full bg-white flex items-center justify-center shrink-0 shadow-md active:scale-90 transition-transform"
              style={{ color: C.primary }}
              title="播放今日推荐"
            >
              <Play size={18} weight="fill" className="ml-0.5" />
            </button>
          </div>
        </div>

        {/* 为你推荐的歌单 */}
        {(loading || playlists.length > 0) && (
          <section className="space-y-2.5">
            <div className="flex items-center justify-between px-0.5">
              <h2 className="text-sm font-semibold" style={{ color: C.primary }}>
                为你推荐的歌单
              </h2>
              <span className="text-[10px]" style={{ color: C.faint }}>
                点击展开歌单
              </span>
            </div>

            {loading && playlists.length === 0 ? (
              <div className="flex gap-3 overflow-hidden">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="w-28 shrink-0 space-y-1.5 animate-pulse">
                    <div className="w-28 h-28 rounded-2xl bg-white/60" />
                    <div className="h-3 w-20 rounded bg-white/60" />
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex gap-3 overflow-x-auto pb-1 -mx-4 px-4 no-scrollbar">
                {playlists.map((pl) => (
                  <button
                    key={pl.id}
                    type="button"
                    onClick={() => void openPlaylistDetail(pl.id, pl.name, pl.picUrl, pl.copywriter)}
                    className="w-28 shrink-0 text-left group active:scale-[0.97] transition-transform"
                  >
                    <div className="relative w-28 h-28 rounded-2xl overflow-hidden shadow-sm border border-white/60">
                      <CoverArt value={pl.picUrl} className="w-28 h-28 object-cover rounded-2xl" iconSize={26} />
                      {pl.playCount > 0 && (
                        <span
                          className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded-full text-[9px] font-medium text-white backdrop-blur-sm"
                          style={{ background: 'rgba(30, 35, 60, 0.55)' }}
                        >
                          ▶ {formatCompactCount(pl.playCount)}
                        </span>
                      )}
                    </div>
                    <div
                      className="mt-1.5 text-[11px] leading-snug line-clamp-2"
                      style={{ color: C.text }}
                    >
                      {pl.name}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>
        )}

        {/* 排行榜 */}
        {(loading || toplists.length > 0) && (
          <section className="space-y-2.5">
            <div className="flex items-center justify-between px-0.5">
              <h2 className="text-sm font-semibold" style={{ color: C.primary }}>
                排行榜
              </h2>
              <span className="text-[10px]" style={{ color: C.faint }}>
                每天更新
              </span>
            </div>

            {loading && toplists.length === 0 ? (
              <div className="space-y-2.5">
                {[0, 1].map((i) => (
                  <div key={i} className="h-20 rounded-2xl bg-white/50 animate-pulse" />
                ))}
              </div>
            ) : (
              <div className="space-y-2.5">
                {toplists.map((board) => (
                  <button
                    key={board.id}
                    type="button"
                    onClick={() => void openPlaylistDetail(board.id, board.name, board.coverImgUrl, board.updateFrequency)}
                    className="w-full rounded-2xl p-3 shizuku-glass flex items-center gap-3 text-left active:scale-[0.99] transition-transform"
                  >
                    <div className="shrink-0">
                      <CoverArt value={board.coverImgUrl} className="w-[62px] h-[62px] object-cover rounded-[14px]" iconSize={22} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold truncate" style={{ color: C.primary }}>
                          {board.name}
                        </span>
                        {board.updateFrequency && (
                          <span className="text-[9px] shrink-0" style={{ color: C.faint }}>
                            {board.updateFrequency}
                          </span>
                        )}
                      </div>
                      {board.tracks.length > 0 ? (
                        <div className="mt-1 space-y-0.5">
                          {board.tracks.map((tr, i) => (
                            <div key={i} className="text-[10.5px] truncate flex items-center gap-1.5">
                              <span
                                className="font-semibold tabular-nums w-3 shrink-0"
                                style={{ color: i === 0 ? C.sakura : C.accent }}
                              >
                                {i + 1}
                              </span>
                              <span className="truncate" style={{ color: C.text }}>
                                {tr.first}
                                {tr.second ? <span style={{ color: C.muted }}> - {tr.second}</span> : null}
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="mt-1 text-[10px]" style={{ color: C.muted }}>
                          点击查看完整榜单
                        </div>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>
        )}

        {/* 热搜 */}
        {(loading || hotSearches.length > 0) && (
          <section className="space-y-2.5">
            <div className="flex items-center justify-between px-0.5">
              <h2 className="text-sm font-semibold flex items-center gap-1" style={{ color: C.primary }}>
                <Fire size={14} weight="fill" color={C.sakura} />
                热搜
              </h2>
              <span className="text-[10px]" style={{ color: C.faint }}>
                实时 · 点击直搜
              </span>
            </div>

            {loading && hotSearches.length === 0 ? (
              <div className="space-y-2">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-10 rounded-xl bg-white/50 animate-pulse" />
                ))}
              </div>
            ) : (
              <div className="space-y-1.5">
                {hotSearches.map((item, idx) => (
                  <button
                    key={`${item.searchWord}-${idx}`}
                    type="button"
                    onClick={() => onSearchKeyword(item.searchWord)}
                    className="w-full rounded-xl px-3.5 py-2.5 shizuku-glass flex items-center gap-3 text-left active:scale-[0.99] transition-transform"
                  >
                    <span
                      className="text-xs font-bold tabular-nums w-5 text-center shrink-0"
                      style={{ color: idx < 3 ? C.sakura : C.faint }}
                    >
                      {idx + 1}
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-medium truncate" style={{ color: C.text }}>
                        {item.searchWord}
                      </div>
                      {item.content && (
                        <div className="text-[10px] truncate mt-0.5" style={{ color: C.faint }}>
                          {item.content}
                        </div>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>
        )}
      </div>

      {miniPlayerNode}
    </div>
  );
};

export default NeteaseDiscoverPage;
