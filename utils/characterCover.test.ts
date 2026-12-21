import { beforeEach, describe, expect, it, vi } from 'vitest';
import { normalizeHaimianCookie } from '../features/characterCover/cookie';
import {
  buildCharacterVocalMood,
  buildHaimianCoverPrompt,
  buildHaimianOriginalPrompt,
  cleanHaimianLyrics,
  extractHaimianReferenceItem,
  normalizeLyricSectionTags,
} from '../features/characterCover/lyrics';
import { audioExtensionFor, crc32Hex } from '../features/characterCover/audioUtils';
import {
  describeHaimianFailure,
  normalizeWorkerUrl,
  readHaimianSourceVid,
  readHaimianTaskLyrics,
  testHaimianConnection,
  uploadHaimianAudio,
} from '../features/characterCover/haimianClient';
import {
  buildCoverShareCardPayload,
  buildCoverWorkSong,
  deleteCoverWork,
  extractLyricsFromSongSheet,
  listCoverWorks,
  readCoverWorkFile,
  resetCoverDBCacheForTest,
  saveCoverWork,
} from '../features/characterCover/store';
import { HAIMIAN_COVER_WORKER_SOURCE } from '../features/characterCover/workerSource';
import {
  extractNeteaseSongIdFromText,
  parseNeteaseShareHint,
  pickBestNeteaseCandidate,
} from '../features/characterCover/neteaseLink';
import { categoryOfDatabase } from './storageStats';
import { normalizeMessageContent } from './messageFormat';
import type { SongSheet } from '../types';

describe('characterCover cookie normalization', () => {
  it('normalizes raw Cookie header and deduplicates keys', () => {
    expect(normalizeHaimianCookie('Cookie: a=1; b=2; a=3')).toBe('a=3; b=2');
  });

  it('filters JSON cookie export to haimian.com domain only', () => {
    const json = JSON.stringify([
      { name: 'sessionid', value: 'ok123', domain: '.haimian.com' },
      { name: 'other', value: 'skip', domain: '.example.com' },
    ]);
    expect(normalizeHaimianCookie(json)).toBe('sessionid=ok123');
  });

  it('parses Netscape cookies.txt and keeps haimian.com entries', () => {
    const txt = [
      '# Netscape HTTP Cookie File',
      '.haimian.com\tTRUE\t/\tTRUE\t1999999999\ttoken\tabc',
      '.other.com\tTRUE\t/\tTRUE\t1999999999\tbad\txyz',
    ].join('\n');
    expect(normalizeHaimianCookie(txt)).toBe('token=abc');
  });
});

describe('characterCover lyrics and prompts', () => {
  it('cleans LRC timestamps, strips credits, inserts section tags and anchors', () => {
    const lrc = [
      '[ti:测试曲]',
      '[00:01.00]作词：张三',
      '[00:02.00]作曲：李四',
      '[00:10.00]第一句主歌',
      '[00:15.00]重复副歌句',
      '[00:30.00]重复副歌句',
    ].join('\n');
    const cleaned = cleanHaimianLyrics(lrc, { durationSec: 45 });
    expect(cleaned.lyrics).toContain('[intro]');
    expect(cleaned.lyrics).toContain('[verse]');
    expect(cleaned.lyrics).toContain('[chorus]');
    expect(cleaned.lyrics).toContain('[interlude]');
    expect(cleaned.lyrics).toContain('[outro]');
    expect(cleaned.lyrics).not.toContain('作词');
    expect(cleaned.anchors.length).toBeGreaterThanOrEqual(1);
    expect(cleaned.timedLineCount).toBe(3);
  });

  it('normalizes Chinese/bracket section tags for original lyrics', () => {
    const text = '【主歌】\n微风吹过\n(副歌)\n一起唱歌';
    expect(normalizeLyricSectionTags(text)).toBe('[verse]\n微风吹过\n[chorus]\n一起唱歌');
  });

  it('builds cover prompt with pitch shift and anchors', () => {
    const prompt = buildHaimianCoverPrompt({
      styleText: 'warm gentle vocal',
      moodText: buildCharacterVocalMood({ description: '温柔体贴' }),
      pitchShift: 5,
      originalVoice: 'female',
      anchors: ['第1句约10.0秒'],
    });
    expect(prompt).toContain('第1句约10.0秒');
    expect(prompt).toContain('降低5个半音（纯四度）');
    expect(prompt).toContain('原曲为女声演唱');
    expect(prompt).toContain('warm restrained vocal tone');
  });

  it('builds original prompt and extracts manual reference item JSON', () => {
    const prompt = buildHaimianOriginalPrompt({ styleText: 'indie folk', moodText: 'calm' });
    expect(prompt).toContain('indie folk');
    const ref = extractHaimianReferenceItem('{"data":{"item":{"import_id":123456,"vid":"v01","duration":180}}}');
    expect(ref).toEqual({ itemId: '123456', vid: 'v01', duration: '180' });
  });
});

describe('characterCover audio & client helpers', () => {
  it('computes standard IEEE CRC32 hex', () => {
    const bytes = new TextEncoder().encode('123456789');
    expect(crc32Hex(bytes)).toBe('cbf43926');
  });

  it('maps audio extensions and normalizes worker URLs', () => {
    expect(audioExtensionFor('audio/mp4', '')).toBe('.m4a');
    expect(audioExtensionFor('audio/wav', '')).toBe('.wav');
    expect(normalizeWorkerUrl('my-cover.workers.dev/')).toBe('https://my-cover.workers.dev');
  });

  it('extracts source_vid, timed lyrics, and friendly failure message', () => {
    const task = {
      status: 3,
      payload: JSON.stringify({
        vid: 'v_out',
        source_vid: 'v_ref',
        utterances: [{ start_time: 1200, text: 'hello' }],
      }),
    };
    expect(readHaimianSourceVid(task)).toBe('v_ref');
    expect(readHaimianTaskLyrics(task)).toContain('[00:01.20]hello');
    expect(describeHaimianFailure({ err_message: '触发版权限制' })).toContain('版权');
  });

  it('verifies two-stage connection test and binary upload headers', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/health')) {
        return new Response(JSON.stringify({ ok: true, service: 'sullyos-haimian-cover-worker', version: 1 }), {
          status: 200,
        });
      }
      if (url.endsWith('/haimian')) {
        return new Response(
          JSON.stringify({
            ok: true,
            data: { voices: [{ id: 1001, title: '角色声', status: 2, source: 2 }] },
          }),
          { status: 200 },
        );
      }
      if (url.endsWith('/haimian/upload')) {
        const headers = init?.headers as Record<string, string>;
        expect(headers['X-Haimian-Cookie']).toBe('sid=1');
        expect(headers['X-Audio-CRC32']).toBe('cbf43926');
        return new Response(JSON.stringify({ ok: true, data: { vid: 'v_uploaded' } }), { status: 200 });
      }
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      const conn = await testHaimianConnection({ workerUrl: 'https://demo.workers.dev/', cookie: 'sid=1' });
      expect(conn.workerOk).toBe(true);
      expect(conn.voiceCount).toBe(1);
      expect(conn.myVoiceCount).toBe(1);

      const uploaded = await uploadHaimianAudio(
        { workerUrl: 'https://demo.workers.dev', cookie: 'sid=1' },
        new Blob(['123456789'], { type: 'audio/wav' }),
      );
      expect(uploaded.vid).toBe('v_uploaded');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('characterCover store, Songwriting import, chat card, and storage stats', () => {
  beforeEach(() => {
    resetCoverDBCacheForTest();
  });

  it('saves, lists, reads, and deletes cover works in independent DB', async () => {
    const saved = await saveCoverWork(
      {
        kind: 'cover',
        title: '晴天',
        characterId: 'c1',
        characterName: '小久',
        note: '原唱：周杰伦',
        lyrics: '[verse]\n故事的小黄花',
        durationSec: 120,
      },
      new Blob(['audio-data'], { type: 'audio/mp4' }),
      'https://cdn.example/song.m4a',
    );
    const list = await listCoverWorks();
    expect(list.some((w) => w.id === saved.id)).toBe(true);

    const file = await readCoverWorkFile(saved.id);
    expect(file?.size).toBe(10);

    const songObj = buildCoverWorkSong(saved);
    expect(songObj.id).toBeLessThan(0);
    expect(songObj.coverWorkId).toBe(saved.id);
    expect(songObj.local).toBe(true);

    const sharePayload = buildCoverShareCardPayload(saved, '唱得太温柔啦');
    expect(sharePayload.type).toBe('music_card');
    const formatted = normalizeMessageContent(
      {
        id: 1,
        charId: 'c1',
        role: 'user',
        type: 'music_card',
        content: sharePayload.content,
        metadata: sharePayload.metadata,
        timestamp: Date.now(),
      },
      { userName: '用户', charName: '小久' },
    );
    expect(formatted).toContain('翻唱室分享卡片');
    expect(formatted).toContain('《晴天》');
    expect(formatted).toContain('唱得太温柔啦');

    await deleteCoverWork(saved.id);
    expect(await readCoverWorkFile(saved.id)).toBeNull();
  });

  it('extracts section-tagged lyrics from Songwriting SongSheet', () => {
    const sheet = {
      id: 's1',
      title: '夏夜风',
      lines: [
        { id: '1', content: '路灯亮起的时候', section: 'verse' },
        { id: '2', content: '风吹过你的肩头', section: 'chorus' },
      ],
    } as unknown as SongSheet;
    expect(extractLyricsFromSongSheet(sheet)).toBe('[verse]\n路灯亮起的时候\n[chorus]\n风吹过你的肩头');
  });

  it('registers independent DB under music category and bundles raw Worker source', () => {
    expect(categoryOfDatabase('sully-character-cover')).toBe('music');
    expect(HAIMIAN_COVER_WORKER_SOURCE).toContain('sullyos-haimian-cover-worker');
    expect(HAIMIAN_COVER_WORKER_SOURCE).toContain('AWS4-HMAC-SHA256');
  });

  it('extracts Netease IDs, parses share hints, and picks closest candidate by title/artist/duration', () => {
    expect(extractNeteaseSongIdFromText('https://music.163.com/#/song?id=186016&userid=1')).toBe(186016);
    expect(extractNeteaseSongIdFromText('https://y.music.163.com/m/song/186016/')).toBe(186016);
    expect(extractNeteaseSongIdFromText('分享周杰伦的单曲《晴天》https://163cn.tv/abc123 (@网易云音乐)')).toBeNull();
    expect(parseNeteaseShareHint('分享周杰伦的单曲《晴天》https://163cn.tv/abc123 (@网易云音乐)')).toEqual({
      artist: '周杰伦',
      title: '晴天',
    });
    const best = pickBestNeteaseCandidate(
      [
        { id: 1, name: '晴天 (DJ版)', artists: '某翻唱', durationMs: 180_000 },
        { id: 2, name: '晴天', artists: '周杰伦', durationMs: 269_000 },
      ],
      { title: '晴天', artist: '周杰伦', durationSec: 270 },
    );
    expect(best?.id).toBe(2);
  });
});
