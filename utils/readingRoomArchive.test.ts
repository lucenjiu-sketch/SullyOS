import { describe, it, expect } from 'vitest';
import {
  archiveSummaryApiHint,
  buildFallbackChatCardSummary,
  buildReadingArchiveBatchTranscripts,
  buildReadingArchivePrompt,
  buildReadingArchiveTranscript,
  buildReadingMultiMemoryPrompt,
  draftMemoriesToNodes,
  extractReadingCardBooks,
  formatReadingChatCardContent,
  isArchiveSummaryApiConfigured,
  parseReadingMemoryExtractionReply,
  parseReadingMemoryExtractionWithCard,
  readingArchiveFragmentId,
  wrapArchiveSummaryWithDate,
} from '../features/readingRoom/archive';
import { isVisibleChatMessage } from './chatMessageVisibility';
import { chatPreviewText } from './chatPreviewText';
import {
  hasNewMessagesSinceMemoryArchive,
  markWindowMemoryArchived,
  selectMessagesForMemoryArchive,
  setWindowArchived,
} from '../features/readingRoom/discussion';
import type {
  ReadingDiscussionMessage,
  ReadingDiscussionWindow,
  ReadingMessageReference,
} from '../features/readingRoom/types';

/**
 * 共读室 · 第三期「写进记忆」的纯逻辑。
 *
 * 真正发请求（`summarizeReadingRoomForMemory`）和真正写记忆宫殿
 * （`importExternalMemoryText`）都不在这里测——那两样要网络和向量库。
 * 这个文件锁住的是**坏了用户很难发现**的几条：
 *
 * - 心象、划线前后文不进总结输入
 * - 一个窗口多本书时书名分得开
 * - 表情标签不以原始指令的样子进总结
 * - 「没配副 LLM」和「请求失败」是两件事
 * - 撤销归档不清掉已经写进记忆的标记
 */

const reference = (patch: Partial<ReadingMessageReference> = {}): ReadingMessageReference => ({
  bookId: 'b1',
  bookTitle: '玻璃城堡',
  chapterTitle: '第三章',
  highlightId: 'h1',
  quote: '他看着窗外，没有回答。',
  ...patch,
});

let seq = 0;
const message = (patch: Partial<ReadingDiscussionMessage> = {}): ReadingDiscussionMessage => {
  seq += 1;
  return {
    id: `rm_${seq}`,
    windowId: 'rw_1',
    role: 'user',
    content: '这段写得真好',
    createdAt: 1_762_900_000_000 + seq * 1_000,
    ...patch,
  };
};

const window = (patch: Partial<ReadingDiscussionWindow> = {}): ReadingDiscussionWindow => ({
  id: 'rw_1',
  charId: 'c1',
  name: '讨论 1',
  createdAt: 1_762_900_000_000,
  updatedAt: 1_762_900_000_000,
  ...patch,
});

describe('共读归档 · 转写给总结模型的内容', () => {
  it('用户和角色的发言按原顺序出现', () => {
    const text = buildReadingArchiveTranscript([
      message({ role: 'user', content: '你怎么看这段' }),
      message({ role: 'assistant', content: '我觉得他在逃' }),
      message({ role: 'user', content: '我也这么想' }),
    ]);
    expect(text.indexOf('你怎么看这段')).toBeLessThan(text.indexOf('我觉得他在逃'));
    expect(text.indexOf('我觉得他在逃')).toBeLessThan(text.indexOf('我也这么想'));
  });

  it('引用卡片把书名、章节、划线原文都带上', () => {
    const text = buildReadingArchiveTranscript([
      message({ reference: reference(), content: '这句有点疼' }),
    ]);
    expect(text).toContain('玻璃城堡');
    expect(text).toContain('第三章');
    expect(text).toContain('他看着窗外，没有回答。');
    expect(text).toContain('这句有点疼');
  });

  it('只划线没说话也保留引用原文', () => {
    const text = buildReadingArchiveTranscript([
      message({ reference: reference(), content: '' }),
    ]);
    expect(text).toContain('他看着窗外，没有回答。');
    expect(text).toContain('没有另外说什么');
  });

  it('一个窗口讨论多本书时，每条引用各自的书名都在', () => {
    const text = buildReadingArchiveTranscript([
      message({ reference: reference({ bookTitle: '玻璃城堡' }), content: 'A' }),
      message({ role: 'assistant', content: '嗯' }),
      message({ reference: reference({ bookId: 'b2', bookTitle: '长夜难明', chapterTitle: '第十章' }), content: 'B' }),
    ]);
    expect(text).toContain('玻璃城堡');
    expect(text).toContain('长夜难明');
    expect(text).toContain('第十章');
  });

  it('心象不进总结输入', () => {
    const text = buildReadingArchiveTranscript([
      message({
        role: 'assistant',
        content: '我也觉得',
        thinkingChain: '她其实在说自己，不要直接点破',
      }),
    ]);
    expect(text).toContain('我也觉得');
    // 心象是角色没说出口的话，当成发言会让总结写出它从没表达过的态度。
    expect(text).not.toContain('不要直接点破');
  });

  it('划线前后文不会凭空出现在转写里', () => {
    // before / after 从第二期起就不进库，归档时也不许重新构造。
    const text = buildReadingArchiveTranscript([
      message({ reference: reference(), content: '这段' }),
    ]);
    expect(text).not.toContain('before');
    expect(text).not.toContain('after');
  });

  it('表情标签转成人话，不是原始指令', () => {
    const text = buildReadingArchiveTranscript([
      message({ role: 'assistant', content: '哈哈[[SEND_EMOJI: 开心]]' }),
    ]);
    expect(text).not.toContain('SEND_EMOJI');
    expect(text).toContain('开心');
  });

  it('没有可用消息时转写是空的（调用方据此报错，不发请求）', () => {
    expect(buildReadingArchiveTranscript([]).trim()).toBe('');
  });

  it('只有空内容的消息也算没东西可总结', () => {
    expect(buildReadingArchiveTranscript([
      message({ content: '   ' }),
      message({ role: 'assistant', content: '' }),
    ]).trim()).toBe('');
  });

  // 2026-11-24：久真机发现总结里的「我」变成了她。根因是转写只写
  // 「用户 / 角色」两个通用词，模型得自己猜「我」是哪一边。下面四条钉死真名。
  it('说话人写真名，不出现「用户」「角色」字样', () => {
    const text = buildReadingArchiveTranscript([
      message({ role: 'user', content: '你怎么看这段' }),
      message({ role: 'assistant', content: '我觉得他在逃' }),
    ], '尚州', '陆沫久');
    expect(text).toContain('陆沫久：你怎么看这段');
    expect(text).toContain('尚州：我觉得他在逃');
    expect(text).not.toContain('用户');
    expect(text).not.toContain('角色：');
  });

  it('引用那三行也用真名，不写「用户正在读」', () => {
    const text = buildReadingArchiveTranscript([
      message({ reference: reference(), content: '这句有点疼' }),
    ], '尚州', '陆沫久');
    expect(text).toContain('陆沫久正在读《玻璃城堡》');
    expect(text).toContain('陆沫久划的原文：');
    expect(text).toContain('陆沫久当时的想法：');
    expect(text).not.toContain('用户');
  });

  it('只划线没说话那句也用真名', () => {
    const text = buildReadingArchiveTranscript([
      message({ reference: reference(), content: '' }),
    ], '尚州', '陆沫久');
    expect(text).toContain('陆沫久没有另外说什么。');
    expect(text).not.toContain('用户');
  });

  it('名字缺失时退回通用词，不写出 undefined', () => {
    const text = buildReadingArchiveTranscript([
      message({ role: 'user', content: '在吗' }),
      message({ role: 'assistant', content: '在' }),
    ]);
    expect(text).not.toContain('undefined');
    expect(text).toContain('用户：在吗');
    expect(text).toContain('角色：在');
  });
});

describe('共读归档 · 总结提示词', () => {
  it('角色名和用户名都是变量', () => {
    const prompt = buildReadingArchivePrompt('尚州', '陆沫久');
    expect(prompt).toContain('尚州');
    expect(prompt).toContain('陆沫久');
    expect(buildReadingArchivePrompt('周绪文', '小久')).toContain('小久');
  });

  it('要求第一人称，不是读书报告', () => {
    const prompt = buildReadingArchivePrompt('尚州', '陆沫久');
    expect(prompt).toContain('第一人称');
    expect(prompt).toContain('我和陆沫久');
  });

  // 2026-11-24：光说「用角色的第一人称」不够，模型会把用户当成「我」。
  // 必须点明署名谁是谁、以及「我」不许指用户。
  it('点明两边署名，并禁止用「我」指代用户', () => {
    const prompt = buildReadingArchivePrompt('尚州', '陆沫久');
    expect(prompt).toContain('署名尚州的是你自己说的话');
    expect(prompt).toContain('署名陆沫久的是对方说的话');
    expect(prompt).toContain('“我”只能指尚州');
    expect(prompt).toContain('绝不能用“我”去指陆沫久');
  });

  it('禁止编造双方没表达过的东西', () => {
    const prompt = buildReadingArchivePrompt('尚州', '陆沫久');
    expect(prompt).toContain('不许虚构');
    // 不能把书里人物的经历写成真实发生过的事。
    expect(prompt).toContain('书里人物');
  });

  it('禁止系统性词汇和 Markdown', () => {
    const prompt = buildReadingArchivePrompt('尚州', '陆沫久');
    expect(prompt).toContain('Markdown');
    expect(prompt).toContain('共读窗口');
  });

  it('用户名空着也不会出现空洞的称呼', () => {
    expect(buildReadingArchivePrompt('尚州', '  ')).toContain('我和用户');
  });
});

describe('共读归档 · 副 LLM 配置判断', () => {
  it('三样齐了才算配好', () => {
    expect(isArchiveSummaryApiConfigured({
      baseUrl: 'https://api.example.com/v1',
      apiKey: 'sk-1',
      model: 'gpt-4o-mini',
    })).toBe(true);
  });

  it('缺任意一样都算没配', () => {
    expect(isArchiveSummaryApiConfigured({ baseUrl: '', apiKey: 'sk-1', model: 'm' })).toBe(false);
    expect(isArchiveSummaryApiConfigured({ baseUrl: 'u', apiKey: '', model: 'm' })).toBe(false);
    expect(isArchiveSummaryApiConfigured({ baseUrl: 'u', apiKey: 'sk-1', model: '' })).toBe(false);
    expect(isArchiveSummaryApiConfigured(null)).toBe(false);
    expect(isArchiveSummaryApiConfigured(undefined)).toBe(false);
  });

  it('全是空白也算没配', () => {
    expect(isArchiveSummaryApiConfigured({ baseUrl: '  ', apiKey: ' ', model: ' ' })).toBe(false);
  });

  it('没配的提示告诉用户去哪里配，并给出手写这条退路', () => {
    expect(archiveSummaryApiHint()).toContain('记忆宫殿');
    expect(archiveSummaryApiHint()).toContain('神经链接');
  });
});

describe('共读归档 · 日期壳', () => {
  it('同一天只写一天', () => {
    const at = new Date(2026, 10, 12, 9, 0, 0).getTime();
    expect(wrapArchiveSummaryWithDate('我和她读了那本书', at, at))
      .toBe('【11月12日，我和她读了那本书】');
  });

  it('跨天写成区间', () => {
    const start = new Date(2026, 10, 5, 23, 0, 0).getTime();
    const end = new Date(2026, 10, 12, 1, 0, 0).getTime();
    expect(wrapArchiveSummaryWithDate('读了两次', start, end))
      .toBe('【11月5日～11月12日，读了两次】');
  });
});

describe('共读归档 · 归档 id', () => {
  it('按窗口固定，同一个窗口两次拿到同一个 id', () => {
    expect(readingArchiveFragmentId('rw_1')).toBe(readingArchiveFragmentId('rw_1'));
    expect(readingArchiveFragmentId('rw_1')).toBe('reading_room_archive_rw_1');
  });

  it('不同窗口不会撞', () => {
    expect(readingArchiveFragmentId('rw_1')).not.toBe(readingArchiveFragmentId('rw_2'));
  });
});

describe('共读归档 · 窗口状态', () => {
  it('写进记忆后记下时间和那段总结', () => {
    const updated = markWindowMemoryArchived(window(), '【11月12日，我和她读了书】', 1_762_999_000_000);
    expect(updated.memoryArchivedAt).toBe(1_762_999_000_000);
    expect(updated.memoryArchiveSummary).toBe('【11月12日，我和她读了书】');
  });

  it('没归档过的窗口写进记忆时顺手归档，已归档的保留原来的归档时间', () => {
    expect(markWindowMemoryArchived(window(), 's', 1_762_999_000_000).archivedAt)
      .toBe(1_762_999_000_000);
    expect(markWindowMemoryArchived(window({ archivedAt: 111 }), 's', 1_762_999_000_000).archivedAt)
      .toBe(111);
  });

  it('撤销归档不清掉已经写进记忆的标记', () => {
    // 记忆写进去就撤不回来。清掉这两个字段只会让界面谎称没写过，
    // 然后在记忆宫殿里重复写出几条很像的记忆。
    const archived = markWindowMemoryArchived(window(), '那段总结', 1_762_999_000_000);
    const reverted = setWindowArchived(archived, false, 1_763_000_000_000);
    expect(reverted.archivedAt).toBeUndefined();
    expect(reverted.memoryArchivedAt).toBe(1_762_999_000_000);
    expect(reverted.memoryArchiveSummary).toBe('那段总结');
  });

  it('普通归档不会凭空标记成写过记忆', () => {
    const archived = setWindowArchived(window(), true);
    expect(archived.memoryArchivedAt).toBeUndefined();
    expect(archived.memoryArchiveSummary).toBeUndefined();
  });

  it('旧窗口只有 archivedAt 时，不算写过记忆', () => {
    // 第二期之前归档过的窗口没有 memoryArchivedAt，别把它们当成已写入。
    expect(window({ archivedAt: 1 }).memoryArchivedAt).toBeUndefined();
  });

  it('写进记忆不碰窗口里的消息预览和名字', () => {
    const base = window({ name: '聊玻璃城堡', lastMessagePreview: '他看着窗外', lastMessageAt: 123 });
    const updated = markWindowMemoryArchived(base, 's');
    expect(updated.name).toBe('聊玻璃城堡');
    expect(updated.lastMessagePreview).toBe('他看着窗外');
    expect(updated.lastMessageAt).toBe(123);
  });

  it('传入最后消息时会记录游标，撤销归档不会清掉游标', () => {
    const updated = markWindowMemoryArchived(
      window(),
      '- 记忆1',
      1_762_999_000_000,
      { id: 'rm_8', createdAt: 1_762_998_000_000 },
    );
    expect(updated.memoryArchivedLastMessageId).toBe('rm_8');
    expect(updated.memoryArchivedLastMessageAt).toBe(1_762_998_000_000);
    const reverted = setWindowArchived(updated, false, 1_763_000_000_000);
    expect(reverted.memoryArchivedLastMessageId).toBe('rm_8');
    expect(reverted.memoryArchivedLastMessageAt).toBe(1_762_998_000_000);
  });
});

describe('共读归档 · 增量游标筛选', () => {
  const m1 = message({ id: 'm1', role: 'user', content: '第一句', createdAt: 1000 });
  const m2 = message({ id: 'm2', role: 'assistant', content: '第二句', createdAt: 2000 });
  const m3 = message({ id: 'm3', role: 'user', content: '第三句', createdAt: 3000 });
  const m4 = message({ id: 'm4', role: 'assistant', content: '第四句', createdAt: 4000 });

  it('有游标时默认只取游标之后的新消息', () => {
    const w = window({
      memoryArchivedAt: 2500,
      memoryArchivedLastMessageId: 'm2',
      memoryArchivedLastMessageAt: 2000,
    });
    const res = selectMessagesForMemoryArchive([m1, m2, m3, m4], w, 'incremental');
    expect(res.effectiveScope).toBe('incremental');
    expect(res.hasCursor).toBe(true);
    expect(res.totalCount).toBe(4);
    expect(res.messages.map(item => item.id)).toEqual(['m3', 'm4']);
  });

  it('游标指向的消息被用户单条删掉后，按该消息原本的时间兜底，不把旧消息翻出来', () => {
    const w = window({
      memoryArchivedAt: 2500,
      memoryArchivedLastMessageId: 'm2',
      memoryArchivedLastMessageAt: 2000,
    });
    // m2 已被删除，列表里只剩 m1, m3, m4
    const res = selectMessagesForMemoryArchive([m1, m3, m4], w, 'incremental');
    expect(res.effectiveScope).toBe('incremental');
    expect(res.messages.map(item => item.id)).toEqual(['m3', 'm4']);
  });

  it('游标之后没有新消息时返回空数组但保留 totalCount', () => {
    const w = window({
      memoryArchivedAt: 4500,
      memoryArchivedLastMessageId: 'm4',
      memoryArchivedLastMessageAt: 4000,
    });
    const res = selectMessagesForMemoryArchive([m1, m2, m3, m4], w, 'incremental');
    expect(res.messages).toEqual([]);
    expect(res.totalCount).toBe(4);
  });

  it('切到 full 范围时忽略游标，返回全部消息', () => {
    const w = window({
      memoryArchivedAt: 2500,
      memoryArchivedLastMessageId: 'm2',
      memoryArchivedLastMessageAt: 2000,
    });
    const res = selectMessagesForMemoryArchive([m1, m2, m3, m4], w, 'full');
    expect(res.effectiveScope).toBe('full');
    expect(res.messages.map(item => item.id)).toEqual(['m1', 'm2', 'm3', 'm4']);
  });

  it('旧版本已归档但没有游标的窗口退回 full', () => {
    const w = window({ memoryArchivedAt: 2500 });
    const res = selectMessagesForMemoryArchive([m1, m2], w, 'incremental');
    expect(res.hasCursor).toBe(false);
    expect(res.effectiveScope).toBe('full');
    expect(res.messages.map(item => item.id)).toEqual(['m1', 'm2']);
  });

  it('hasNewMessagesSinceMemoryArchive 正确识别是否有新讨论', () => {
    expect(hasNewMessagesSinceMemoryArchive(window({
      memoryArchivedAt: 2500,
      memoryArchivedLastMessageAt: 2000,
      lastMessageAt: 3000,
    }))).toBe(true);
    expect(hasNewMessagesSinceMemoryArchive(window({
      memoryArchivedAt: 2500,
      memoryArchivedLastMessageAt: 2000,
      lastMessageAt: 2000,
    }))).toBe(false);
    expect(hasNewMessagesSinceMemoryArchive(window({
      memoryArchivedAt: 2500,
      lastMessageAt: 3000,
    }))).toBe(false);
  });
});

describe('共读归档 · 多条记忆提取与解析', () => {
  it('分批转写带时间戳、真名，排除心象，并按上限分批且不截断单条消息', () => {
    const longText = '这是一段很长的讨论内容。'.repeat(60);
    const batches = buildReadingArchiveBatchTranscripts(
      [
        message({
          role: 'user',
          content: longText,
          reference: reference({ bookTitle: '玻璃城堡' }),
          createdAt: new Date(2026, 10, 12, 20, 30).getTime(),
        }),
        message({
          role: 'assistant',
          content: longText,
          thinkingChain: '这是绝对不能进总结的心象',
          createdAt: new Date(2026, 10, 12, 20, 35).getTime(),
        }),
      ],
      '尚州',
      '陆沫久',
      1000,
    );
    expect(batches.length).toBe(2);
    expect(batches[0]).toContain('[2026-11-12 20:30]');
    expect(batches[0]).toContain('陆沫久正在读《玻璃城堡》');
    expect(batches[1]).toContain('[2026-11-12 20:35]');
    expect(batches[1]).toContain('尚州：');
    expect(batches.join('\n')).not.toContain('绝对不能进总结的心象');
  });

  it('多记忆提示词锁死人称、区分书里与现实、列齐七个房间', () => {
    const prompt = buildReadingMultiMemoryPrompt('尚州', '陆沫久');
    expect(prompt).toContain('“我”只能指尚州');
    expect(prompt).toContain('绝不能用“我”去指陆沫久');
    expect(prompt).toContain('书里人物');
    expect(prompt).toContain('bedroom');
    expect(prompt).toContain('study');
    expect(prompt).toContain('user_room');
    expect(prompt).toContain('windowsill');
  });

  it('严格解析 JSON 数组并规范化房间/情绪/日期/重要性', () => {
    const raw = '```json\n' + JSON.stringify([
      {
        date: '2026-11-12',
        content: '我和陆沫久一起读了《玻璃城堡》，聊到主人公的父亲时她很有共鸣。',
        room: 'bedroom',
        importance: 8,
        mood: 'tender',
        valence: 0.5,
        arousal: 0.1,
        tags: ['玻璃城堡', '共读'],
      },
      {
        date: '坏日期',
        content: '陆沫久提到她小时候也很讨厌被敷衍。',
        room: 'invalid_room',
        importance: 99,
        mood: 'unknown_mood',
        tags: ['成长经历'],
      },
    ]) + '\n```';

    const drafts = parseReadingMemoryExtractionReply(raw, '2026-11-15');
    expect(drafts).toHaveLength(2);
    expect(drafts[0].room).toBe('bedroom');
    expect(drafts[0].date).toBe('2026-11-12');
    expect(drafts[0].importance).toBe(8);
    expect(drafts[1].room).toBe('bedroom');
    expect(drafts[1].date).toBe('2026-11-15');
    expect(drafts[1].importance).toBe(10);
    expect(drafts[1].mood).toBe('neutral');
  });

  it('格式损坏或空数组时抛错，不静默丢数据', () => {
    expect(() => parseReadingMemoryExtractionReply('不是 json', '2026-11-12')).toThrow();
    expect(() => parseReadingMemoryExtractionReply('[]', '2026-11-12')).toThrow();
    expect(() => parseReadingMemoryExtractionReply('{}', '2026-11-12')).toThrow();
  });

  it('draftMemoriesToNodes 按卡片转出独立 MemoryNode，跳过空卡片并保留顺序', () => {
    const nodes = draftMemoriesToNodes(
      [
        {
          localId: 'd1',
          content: '第一条记忆',
          room: 'study',
          date: '2026-11-12',
          importance: 7,
          mood: 'peaceful',
          tags: ['玻璃城堡'],
        },
        {
          localId: 'd2',
          content: '   ',
          room: 'bedroom',
          date: '2026-11-12',
          importance: 5,
          mood: 'neutral',
          tags: [],
        },
        {
          localId: 'd3',
          content: '第二条记忆',
          room: 'user_room',
          date: '2026-11-12',
          importance: 8,
          mood: 'tender',
          tags: ['陆沫久'],
        },
      ],
      'char_1',
      1_762_900_000_000,
    );
    expect(nodes).toHaveLength(2);
    expect(nodes[0].charId).toBe('char_1');
    expect(nodes[0].room).toBe('study');
    expect(nodes[1].room).toBe('user_room');
    expect(nodes[1].createdAt).toBeGreaterThan(nodes[0].createdAt);
  });
});

describe('共读归档 · 私聊纪念小卡片', () => {
  it('解析新版对象返回时同时拿到 chatCardSummary 与记忆卡片', () => {
    const raw = JSON.stringify({
      chatCardSummary: '一起读了《玻璃城堡》第三章，聊了主人公父亲让人又气又无奈的执念。',
      memories: [
        {
          date: '2026-12-13',
          content: '我和陆沫久一起读了《玻璃城堡》第三章，她觉得主角父亲既荒唐又令人心酸。',
          room: 'bedroom',
          importance: 7,
          mood: 'tender',
          tags: ['玻璃城堡'],
        },
      ],
    });
    const parsed = parseReadingMemoryExtractionWithCard(raw, '2026-12-13');
    expect(parsed.drafts).toHaveLength(1);
    expect(parsed.chatCardSummary).toBe('一起读了《玻璃城堡》第三章，聊了主人公父亲让人又气又无奈的执念。');
  });

  it('兼容旧版裸数组返回，chatCardSummary 为空时可由兜底函数生成', () => {
    const raw = JSON.stringify([
      {
        date: '2026-12-13',
        content: '我和陆沫久聊了《玻璃城堡》第三章。后面她又讲了自己的想法。',
        room: 'study',
        importance: 6,
        mood: 'peaceful',
      },
    ]);
    const parsed = parseReadingMemoryExtractionWithCard(raw, '2026-12-13');
    expect(parsed.drafts).toHaveLength(1);
    expect(parsed.chatCardSummary).toBeUndefined();
    const fallback = buildFallbackChatCardSummary(parsed.drafts, ['玻璃城堡'], '讨论 1');
    expect(fallback).toBe('我和陆沫久聊了《玻璃城堡》第三章');
  });

  it('extractReadingCardBooks 去重提取最多 3 本书名并取最后章节名', () => {
    const extracted = extractReadingCardBooks([
      message({ reference: reference({ bookTitle: '玻璃城堡', chapterTitle: '第一章' }) }),
      message({ reference: reference({ bookTitle: '玻璃城堡', chapterTitle: '第三章' }) }),
      message({ reference: reference({ bookTitle: '悉达多', chapterTitle: '河边' }) }),
      message({ reference: reference({ bookTitle: '小王子', chapterTitle: 'B612' }) }),
      message({ reference: reference({ bookTitle: '第四本书', chapterTitle: '尾声' }) }),
    ]);
    expect(extracted.bookTitles).toEqual(['玻璃城堡', '悉达多', '小王子']);
    expect(extracted.lastChapter).toBe('尾声');
  });

  it('formatReadingChatCardContent 分别处理有书名与无书名场景', () => {
    expect(formatReadingChatCardContent({
      bookTitles: ['玻璃城堡'],
      windowName: '夜读',
      summary: '聊了主角的童年选择。',
      date: '2026-12-13',
      memoryCount: 2,
    })).toBe('[共读记录] 一起读了《玻璃城堡》：聊了主角的童年选择。');

    expect(formatReadingChatCardContent({
      bookTitles: [],
      windowName: '夜读',
      summary: '随便聊了几句最近的书单。',
      date: '2026-12-13',
      memoryCount: 1,
    })).toBe('[共读记录] 共读「夜读」：随便聊了几句最近的书单。');
  });

  it('私聊隐藏系统日志开启时，共读小卡片仍然可见且有正确预览文本', () => {
    const readingMsg: any = {
      id: 1,
      charId: 'c1',
      role: 'system',
      type: 'reading_card',
      content: '[共读记录] 一起读了《玻璃城堡》：聊了主角的童年选择。',
      timestamp: Date.now(),
      metadata: { source: 'reading_room' },
    };
    expect(isVisibleChatMessage(readingMsg, true)).toBe(true);
    expect(chatPreviewText(readingMsg)).toBe('[共读记录]');
  });
});