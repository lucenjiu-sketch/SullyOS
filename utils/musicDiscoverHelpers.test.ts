import { describe, it, expect } from 'vitest';
import {
  buildMusicCommentSharePayload,
  formatCompactCount,
  getGreetingByHour,
  normalizeNeteaseSong,
  parseHotSearchList,
  parseNeteaseComments,
  parseRecommendPlaylists,
  parseToplistDetail,
} from '../apps/music/musicDiscoverHelpers';
import { normalizeMessageContent } from './messageFormat';

describe('musicDiscoverHelpers', () => {
  it('formats greetings and compact counts cleanly', () => {
    expect(getGreetingByHour(8)).toBe('早上好');
    expect(getGreetingByHour(12)).toBe('中午好');
    expect(getGreetingByHour(15)).toBe('下午好');
    expect(getGreetingByHour(22)).toBe('晚上好');

    expect(formatCompactCount(0)).toBe('0');
    expect(formatCompactCount(950)).toBe('950');
    expect(formatCompactCount(19000)).toBe('1.9万');
    expect(formatCompactCount(100000)).toBe('10万');
    expect(formatCompactCount(25630000000)).toBe('256.3亿');
  });

  it('normalizes NetEase songs and parses playlists, toplists, and hot searches', () => {
    const song = normalizeNeteaseSong({
      id: 12345,
      name: '海屿你',
      ar: [{ name: '马也_Crabbit' }],
      al: { name: '海屿你', picUrl: 'http://p1.music.126.net/a.jpg' },
      dt: 215000,
      fee: 1,
    });
    expect(song).toEqual({
      id: 12345,
      name: '海屿你',
      artists: '马也_Crabbit',
      album: '海屿你',
      albumPic: 'https://p1.music.126.net/a.jpg',
      duration: 215,
      fee: 1,
    });

    const fromRecommend = parseRecommendPlaylists({
      recommend: [{ id: 1, name: '私人雷达', picUrl: 'http://img/1.jpg', playcount: 25630000000 }],
    });
    expect(fromRecommend).toHaveLength(1);
    expect(fromRecommend[0].picUrl).toBe('https://img/1.jpg');

    const fromPersonalized = parseRecommendPlaylists({
      result: [{ id: 2, name: '下雨的时候', picUrl: 'https://img/2.jpg', playCount: 19000 }],
    });
    expect(fromPersonalized[0]).toMatchObject({ id: 2, playCount: 19000 });

    const boards = parseToplistDetail({
      list: [{
        id: 19723756,
        name: '飙升榜',
        coverImgUrl: 'http://img/top.jpg',
        updateFrequency: '刚刚更新',
        tracks: [{ first: '差点忘记', second: '卡力老虎' }],
      }],
    });
    expect(boards[0].name).toBe('飙升榜');
    expect(boards[0].tracks).toEqual([{ first: '差点忘记', second: '卡力老虎' }]);

    const hots = parseHotSearchList({
      data: [{ searchWord: '我不难过', content: '孙燕姿经典', score: 999999 }],
    });
    expect(hots[0].searchWord).toBe('我不难过');
  });

  it('parses NetEase song comments and builds chat share payload readable by AI', () => {
    const parsed = parseNeteaseComments({
      total: 326319,
      more: true,
      hotComments: [{
        commentId: 777,
        content: '“见一面都很难的人，居然还在幻想着有以后。”',
        user: { nickname: '子苓木蒿', avatarUrl: 'http://img/u.jpg' },
        timeStr: '2023年11月21日',
        time: 1700524800000,
        ipLocation: { location: '湖南' },
        likedCount: 101000,
      }],
      comments: [],
    });
    expect(parsed.total).toBe(326319);
    expect(parsed.hotComments).toHaveLength(1);
    expect(parsed.hotComments[0].userAvatar).toBe('https://img/u.jpg');

    const payload = buildMusicCommentSharePayload(
      { id: 12345, name: '海屿你', artists: '马也_Crabbit', albumPic: 'https://img/c.jpg' },
      parsed.hotComments[0],
      '这条评论太戳了',
    );
    expect(payload.type).toBe('music_card');
    expect(payload.metadata.intent).toBe('comment_share');
    expect(payload.metadata.comment.note).toBe('这条评论太戳了');

    const normalized = normalizeMessageContent(
      {
        id: 1,
        charId: 'c1',
        role: 'user',
        type: payload.type,
        content: payload.content,
        timestamp: Date.now(),
        metadata: payload.metadata,
      },
      '陆珂',
      '陆岑九',
    );
    expect(normalized).toContain('《海屿你》— 马也_Crabbit');
    expect(normalized).toContain('子苓木蒿');
    expect(normalized).toContain('见一面都很难的人');
    expect(normalized).toContain('这条评论太戳了');
  });
});
