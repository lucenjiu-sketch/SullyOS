import { toHttps, type Song } from '../../context/MusicContext';

export interface DiscoverPlaylistItem {
  id: number;
  name: string;
  picUrl: string;
  playCount: number;
  trackCount?: number;
  copywriter?: string;
}

export interface DiscoverToplistTrack {
  first: string;
  second: string;
}

export interface DiscoverToplistItem {
  id: number;
  name: string;
  coverImgUrl: string;
  updateFrequency: string;
  tracks: DiscoverToplistTrack[];
}

export interface DiscoverHotSearchItem {
  searchWord: string;
  content?: string;
  score?: number;
  iconType?: number;
}

export interface MusicCommentItem {
  commentId: number;
  content: string;
  userName: string;
  userAvatar: string;
  timeStr: string;
  time: number;
  ipLocation: string;
  likedCount: number;
  isHot?: boolean;
}

export interface MusicCommentShareMeta {
  commentId: number;
  content: string;
  userName: string;
  userAvatar?: string;
  likedCount: number;
  timeStr?: string;
  ipLocation?: string;
  note?: string;
}

export const getGreetingByHour = (hour: number): string => {
  if (hour >= 5 && hour < 11) return '早上好';
  if (hour >= 11 && hour < 14) return '中午好';
  if (hour >= 14 && hour < 18) return '下午好';
  return '晚上好';
};

export const formatCompactCount = (n: number): string => {
  if (!Number.isFinite(n) || n < 0) return '0';
  if (n >= 100_000_000) return `${(n / 100_000_000).toFixed(1).replace(/\.0$/, '')}亿`;
  if (n >= 10_000) return `${(n / 10_000).toFixed(1).replace(/\.0$/, '')}万`;
  return String(Math.floor(n));
};

export const normalizeNeteaseSong = (raw: any): Song => ({
  id: Number(raw?.id || 0),
  name: String(raw?.name || '未命名'),
  artists: (raw?.ar || raw?.artists || []).map((a: any) => a?.name).filter(Boolean).join(' / ') || '未知歌手',
  album: raw?.al?.name || raw?.album?.name || '',
  albumPic: toHttps(raw?.al?.picUrl || raw?.album?.picUrl || raw?.picUrl || ''),
  duration: Number(raw?.dt || raw?.duration || 0) / 1000,
  fee: raw?.fee ?? 0,
});

export const parseRecommendPlaylists = (raw: any): DiscoverPlaylistItem[] => {
  const list = raw?.recommend || raw?.result || [];
  if (!Array.isArray(list)) return [];
  return list
    .filter((item: any) => item && item.id && item.name)
    .map((item: any) => ({
      id: Number(item.id),
      name: String(item.name),
      picUrl: toHttps(item.picUrl || item.coverImgUrl || ''),
      playCount: Number(item.playcount ?? item.playCount ?? 0),
      trackCount: typeof item.trackCount === 'number' ? item.trackCount : undefined,
      copywriter: typeof item.copywriter === 'string' ? item.copywriter : undefined,
    }));
};

export const parseToplistDetail = (raw: any): DiscoverToplistItem[] => {
  const list = raw?.list || [];
  if (!Array.isArray(list)) return [];
  return list
    .filter((item: any) => item && item.id && item.name)
    .map((item: any) => ({
      id: Number(item.id),
      name: String(item.name),
      coverImgUrl: toHttps(item.coverImgUrl || ''),
      updateFrequency: String(item.updateFrequency || ''),
      tracks: Array.isArray(item.tracks)
        ? item.tracks
            .filter((t: any) => t && t.first)
            .slice(0, 3)
            .map((t: any) => ({
              first: String(t.first || ''),
              second: String(t.second || ''),
            }))
        : [],
    }));
};

export const parseHotSearchList = (raw: any): DiscoverHotSearchItem[] => {
  const data = raw?.data || raw?.result?.hots || [];
  if (!Array.isArray(data)) return [];
  return data
    .map((item: any) => ({
      searchWord: String(item?.searchWord || item?.first || '').trim(),
      content: typeof item?.content === 'string' ? item.content : undefined,
      score: typeof item?.score === 'number' ? item.score : undefined,
      iconType: typeof item?.iconType === 'number' ? item.iconType : undefined,
    }))
    .filter((item) => item.searchWord.length > 0);
};

const formatFallbackTime = (ts: number): string => {
  if (!ts || !Number.isFinite(ts)) return '';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
};

const mapRawComment = (c: any, isHot: boolean): MusicCommentItem | null => {
  if (!c || typeof c.content !== 'string') return null;
  const content = c.content.trim();
  if (!content) return null;
  const ts = Number(c.time || 0);
  return {
    commentId: Number(c.commentId || 0),
    content,
    userName: String(c.user?.nickname || '网易云用户'),
    userAvatar: toHttps(c.user?.avatarUrl || ''),
    timeStr: String(c.timeStr || '') || formatFallbackTime(ts),
    time: ts,
    ipLocation: String(c.ipLocation?.location || '').trim(),
    likedCount: Number(c.likedCount || 0),
    isHot,
  };
};

export const parseNeteaseComments = (raw: any): {
  total: number;
  more: boolean;
  hotComments: MusicCommentItem[];
  comments: MusicCommentItem[];
} => {
  const hotRaw = Array.isArray(raw?.hotComments) ? raw.hotComments : [];
  const latestRaw = Array.isArray(raw?.comments) ? raw.comments : [];
  const hotComments = hotRaw.map((c: any) => mapRawComment(c, true)).filter((x: MusicCommentItem | null): x is MusicCommentItem => !!x);
  const comments = latestRaw.map((c: any) => mapRawComment(c, false)).filter((x: MusicCommentItem | null): x is MusicCommentItem => !!x);
  return {
    total: Number(raw?.total || 0),
    more: Boolean(raw?.more),
    hotComments,
    comments,
  };
};

export const buildMusicCommentSharePayload = (
  song: Pick<Song, 'id' | 'name' | 'artists' | 'albumPic'>,
  comment: MusicCommentItem,
  note?: string,
): {
  type: 'music_card';
  content: string;
  metadata: {
    intent: 'comment_share';
    song: { songId: number; name: string; artists: string; albumPic: string };
    comment: MusicCommentShareMeta;
  };
} => {
  const cleanNote = (note || '').trim();
  const songLabel = song.artists ? `《${song.name}》— ${song.artists}` : `《${song.name}》`;
  const likeLabel = comment.likedCount > 0 ? `（${formatCompactCount(comment.likedCount)}赞）` : '';
  const content =
    `[音乐评论卡片] 分享了 ${songLabel} 的一条网易云评论` +
    `（来自「${comment.userName}」${likeLabel}）：「${comment.content}」` +
    (cleanNote ? `\n附言：${cleanNote}` : '');

  return {
    type: 'music_card',
    content,
    metadata: {
      intent: 'comment_share',
      song: {
        songId: song.id,
        name: song.name,
        artists: song.artists,
        albumPic: song.albumPic || '',
      },
      comment: {
        commentId: comment.commentId,
        content: comment.content,
        userName: comment.userName,
        userAvatar: comment.userAvatar || undefined,
        likedCount: comment.likedCount,
        timeStr: comment.timeStr || undefined,
        ipLocation: comment.ipLocation || undefined,
        ...(cleanNote ? { note: cleanNote } : {}),
      },
    },
  };
};
