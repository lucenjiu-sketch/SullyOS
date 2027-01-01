import type { APIConfig } from '../../types';
import { extractContent, safeFetchJson } from '../../utils/safeApi';
import { taskMaxTokens } from '../../utils/outputLimit';
import type { LightLLMConfig } from '../../utils/memoryPalace/pipeline';
import type {
  EmbeddingConfig,
  MemoryNode,
  MemoryRoom,
  RemoteVectorConfig,
} from '../../utils/memoryPalace/types';
import type { ReadingDiscussionMessage } from './types';

/**
 * 共读室 · 把一个讨论窗口整理成一条可以写进记忆的第一人称经历。
 *
 * ## 为什么总结用副 LLM，不用角色的对话 API
 *
 * 归档的口径不该跟着角色换模型而变。久的角色可能挂 Claude、Gemini 或别的渠道，
 * 但「替自己写一条长期记忆」这件事她要交给记忆宫殿那个单独挑的副 API
 * （`memoryPalaceConfig.lightLLM`）。所以这里**不碰** `resolveDialogueApi` /
 * `char.dialogueApi` / 全局 `apiConfig`——那三样是讨论用的（见 `engine.ts`），
 * 跟归档是两条路。
 *
 * ## 「没配」和「报错」是两件事
 *
 * - **没配**：`baseUrl` / `apiKey` / `model` 缺一个就根本不发请求，
 *   让调用方提示去记忆宫殿设置页填。判断函数是 `isArchiveSummaryApiConfigured`。
 * - **报错**：请求发出去了，网断了或渠道返回错误。这时候抛错，
 *   调用方显示原因 + 留一个重试，**窗口状态一个字都不改**。
 *
 * 久明确问过这件事：网卡一下不能被说成「没配置」。
 *
 * ## 转写进总结的东西，和不进的东西
 *
 * 进：用户说的话、角色说的话、每条消息自己 `reference` 里的书名 / 章节 / 划线原文。
 *
 * 不进（每条都有理由，别为了「信息更全」加回来）：
 * - **`thinkingChain`**（心象）。那是角色没说出口的内部思考，
 *   当成它的发言会让总结写出它从没表达过的态度。
 * - **划线前后文**（`buildHighlightContext` 的 before / after）。那两段从第二期
 *   起就故意不进库，归档时也不许重新构造——书的正文不能因为归档进长期记忆。
 * - **别的窗口、别的角色、日常私聊**。调用方只传当前窗口的消息进来。
 *
 * 表情标签 `[[SEND_EMOJI: 名字]]` 是内部控制指令，不是角色说的话，
 * 转写成「（发了一张表情：名字）」，免得模型把方括号当成台词照抄。
 */

/** 转写文本的总长上限。超了留最后这些字——越近的讨论越该被记住。 */
const MAX_TRANSCRIPT_CHARS = 60_000;

/** 单条划线原文在转写里的上限。划线可以跨段，太长会把别的轮次挤掉。 */
const MAX_QUOTE_CHARS = 600;

/** 总结正文上限。协同是 500，这里对齐。 */
const MAX_SUMMARY_CHARS = 500;

export interface ReadingArchiveSummaryInput {
  /** 记忆宫殿配的副 LLM。缺字段时不要调用本模块，先用 `isArchiveSummaryApiConfigured` 判断。 */
  lightLLM: LightLLMConfig;
  characterName: string;
  userName: string;
  windowName: string;
  /** **只能是当前这个窗口的消息**，按 createdAt 正序。 */
  messages: ReadingDiscussionMessage[];
  signal?: AbortSignal;
}

/**
 * 副 LLM 配齐了没有。
 *
 * 三样都要：接口地址、密钥、模型名。记忆宫殿的提取环节本来就要带
 * `Authorization`，所以 apiKey 也算必填，不像对话 API 那样可以空着。
 */
export const isArchiveSummaryApiConfigured = (
  config: LightLLMConfig | null | undefined,
): boolean => (
  !!config?.baseUrl?.trim() && !!config?.apiKey?.trim() && !!config?.model?.trim()
);

export const archiveSummaryApiHint = (): string => (
  '记忆宫殿的副 LLM 还没配好（需要接口地址、密钥和模型名）。'
  + '可以去设置 → 记忆宫殿里配好，或者自己手写一段总结直接存进神经链接。'
);

/** 把表情标签换成人话。保留表情名，没名字的就整段丢掉。 */
const describeEmojiTags = (content: string): string => content.replace(
  /\[\[SEND_EMOJI\s*[:：]\s*([^\]\r\n]*?)\s*\]\]/gi,
  (_match, name: string) => {
    const label = String(name || '').trim();
    return label ? `（发了一张表情：${label}）` : '';
  },
);

/** 压掉多余空白，但保留段落换行——模型靠换行分得清这是两段话。 */
const tidyContent = (content: string): string => describeEmojiTags(content)
  .replace(/[ \t]+/g, ' ')
  .replace(/\n{3,}/g, '\n\n')
  .trim();

/**
 * 把窗口消息转写成给总结模型看的文本。
 *
 * **纯函数，不发请求。** 测试直接断言它的输出里有什么、没有什么。
 *
 * 一个窗口会堆好几本书的讨论（久定的「窗口不分书」的直接后果），
 * 所以书名和章节**从每条消息自己的 `reference` 读**，不在外面猜一本。
 *
 * **说话人一律写真名，不写「用户」「角色」。** 2026-11-24 久真机发现人称反了：
 * 总结里的「我」变成了她。原因是记录里只有「用户 / 角色」这两个通用词，
 * 而提示词说「用${characterName}的第一人称写」，模型得自己猜「我」是哪一边
 * —— 共读室每条引用要写三行「用户正在读 / 用户划的原文 / 用户当时的想法」，
 * 「用户」密度高，就被当成了第一人称主角。写真名后这个歧义不存在。
 * 顺带也不再和提示词里「不要出现『用户』这类词」那条自相矛盾。
 *
 * 名字留空时退回「用户 / 角色」—— 只为兜住脏数据，正常路径一定传真名。
 */
export function buildReadingArchiveTranscript(
  messages: ReadingDiscussionMessage[],
  characterName?: string,
  userName?: string,
): string {
  const charLabel = characterName?.trim() || '角色';
  const userLabel = userName?.trim() || '用户';
  const rows = messages
    .filter(message => message.role === 'user' || message.role === 'assistant')
    .map(message => {
      const speaker = message.role === 'user' ? userLabel : charLabel;
      const body = tidyContent(message.content);
      if (message.role !== 'user' || !message.reference) {
        return body ? `${speaker}：${body}` : '';
      }
      const reference = message.reference;
      const quote = reference.quote.replace(/\s+/g, ' ').trim().slice(0, MAX_QUOTE_CHARS);
      const lines = [
        `${userLabel}正在读《${reference.bookTitle}》${reference.chapterTitle ? ` · ${reference.chapterTitle}` : ''}`,
      ];
      if (quote) lines.push(`${userLabel}划的原文：${quote}`);
      // 只划线没说话也要留着引用：那也是「她在这句上停了一下」。
      lines.push(body ? `${userLabel}当时的想法：${body}` : `${userLabel}没有另外说什么。`);
      return lines.join('\n');
    })
    .filter(Boolean);
  const transcript = rows.join('\n\n');
  return transcript.length > MAX_TRANSCRIPT_CHARS
    ? transcript.slice(-MAX_TRANSCRIPT_CHARS)
    : transcript;
}

/**
 * 总结用的系统提示词。
 *
 * 口径照协同的 `summarizeCollaborationForMemory` 改写（久说参考协同）。
 * **角色名和用户名都是变量**，不写「你是角色本人」——久特意要求过这件事，
 * 第二期的说明里也是这么做的。
 */
export function buildReadingArchivePrompt(characterName: string, userName: string): string {
  const user = userName?.trim() || '用户';
  return [
    `你正在为${characterName}整理一条长期记忆：${characterName}和${user}一起读书、讨论书里某些段落的经历。`,
    // 人称这一句必须写死。记录里两边都是真名，不点明「我」是谁的话，
    // 模型会按行文密度猜 —— 久 2026-11-24 真机撞到过，总结里的「我」变成了她。
    `下面的记录里，署名${characterName}的是你自己说的话，署名${user}的是对方说的话。`,
    `“我”只能指${characterName}，绝不能用“我”去指${user}。`,
    `只输出一段 60～180 字的中文，用${characterName}的第一人称写（“我和${user}……”）。`,
    '不要标题、不要日期、不要列表、不要引号、不要 Markdown。',
    `写清楚我和${user}读了哪本书、聊到了什么具体的内容或人物、${user}说过什么想法、我当时怎么回应的。`,
    '如果这次聊了好几本书，每本都要点到，不要混成一本。',
    '有明确的感受、偏好或者对我们之间理解有意义的地方，也要保留。',
    '不许把书里人物的经历写成我和她真实发生过的事。',
    `不许虚构${user}没说过的想法，也不许虚构我没表达过的感受。`,
    '不要出现“用户”“助手”“AI”“模型”“共读窗口”“会话记录”“讨论记录”这类词。',
    '不要为了好看堆空洞的修饰语，也不要把同一个意思重复两遍。',
  ].join('\n');
}

/** 去掉模型爱加的代码围栏和整段包边的引号。 */
const tidySummary = (raw: string): string => raw
  .replace(/^```[^\n]*\n?|```$/g, '')
  .replace(/^[“”"'【]|[“”"'】]$/g, '')
  .replace(/\s+/g, ' ')
  .trim();

/**
 * 月日。协同用的就是这个口径（`collaborationDateRange`），这里对齐。
 */
const monthDay = (value: number): string => {
  const date = new Date(value);
  return `${date.getMonth() + 1}月${date.getDate()}日`;
};

/**
 * 日期壳：`【11月12日，正文】`，跨天就写成 `【11月5日～11月12日，正文】`。
 *
 * **日期取窗口里真实消息的时间**，不让总结模型自己编日期。
 * 久选了「跟着协同来」，所以包这层壳——她翻神经链接时能看出是哪天的事。
 */
export function wrapArchiveSummaryWithDate(
  summary: string,
  firstAt: number,
  lastAt: number,
): string {
  const start = monthDay(firstAt);
  const end = monthDay(lastAt);
  return `【${start === end ? start : `${start}～${end}`}，${summary}】`;
}

/**
 * 跑一次总结。
 *
 * 抛错的三种情况，调用方都该原样显示给用户：
 * - 副 LLM 没配齐（`isArchiveSummaryApiConfigured` 为假）
 * - 这个窗口没有可总结的内容
 * - 请求失败或者模型没给出可用文本
 *
 * **抛错时不要动窗口状态。** 失败了还能重试，重试就是再调一次这个函数。
 */
export const summarizeReadingRoomForMemory = async (
  input: ReadingArchiveSummaryInput,
): Promise<string> => {
  const { lightLLM, characterName, userName, windowName, messages, signal } = input;
  if (!isArchiveSummaryApiConfigured(lightLLM)) throw new Error(archiveSummaryApiHint());
  const transcript = buildReadingArchiveTranscript(messages, characterName, userName);
  if (!transcript.trim()) throw new Error('这个窗口还没有可以总结的讨论');
  const baseUrl = lightLLM.baseUrl.trim().replace(/\/+$/, '');
  const data = await safeFetchJson(
    `${baseUrl}/chat/completions`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${lightLLM.apiKey.trim()}`,
      },
      signal,
      body: JSON.stringify({
        model: lightLLM.model.trim(),
        stream: false,
        // 低温：这是在替角色记事，不是创作。协同那边也是 0.25。
        temperature: 0.25,
        messages: [
          { role: 'system', content: buildReadingArchivePrompt(characterName, userName) },
          {
            role: 'user',
            content: `这次共读的窗口叫「${windowName}」。\n\n请把下面这段一起读书的经历，写成一条我真正会记住的事情：\n\n${transcript}`,
          },
        ],
      }),
    },
    0,
    120_000,
    { appId: 'reading_room', purpose: '共读归档记忆总结' },
  );
  const summary = tidySummary(extractContent(data));
  if (!summary) throw new Error('副 LLM 没有生成可用的总结，可以再试一次');
  return summary.slice(0, MAX_SUMMARY_CHARS);
};

/**
 * 神经链接里那条归档记忆的 id。
 *
 * **按窗口固定**，所以同一个窗口重复写不会在神经链接里多出一条
 * （调用方靠这个 id 判重，照 `Chat.tsx` 的协同归档那套）。
 *
 * 注意：记忆宫殿里的向量记忆**不认这个 id**，它去重看内容像不像。
 * 所以反复归档同一个窗口，宫殿里仍可能多出几条相近的记忆——久知道这件事，
 * 界面上靠「已写进记忆」的状态和二次确认来防。
 */
export const readingArchiveFragmentId = (windowId: string): string => (
  `reading_room_archive_${windowId}`
);

// ─── 第四期：直接从共读讨论原文一次性拆成多条记忆卡片 + 直写记忆宫殿 ──────────

/** 每批提取的最大字符数（与日常聊天宫殿提取同口径）。 */
export const READING_ARCHIVE_BATCH_CHARS = 24_000;

export const READING_ARCHIVE_ROOMS: readonly { value: MemoryRoom; label: string }[] = [
  { value: 'bedroom', label: '卧室' },
  { value: 'study', label: '书房' },
  { value: 'living_room', label: '客厅' },
  { value: 'user_room', label: '用户房' },
  { value: 'self_room', label: '自我房' },
  { value: 'attic', label: '阁楼' },
  { value: 'windowsill', label: '窗台' },
];

const VALID_ROOMS = new Set<MemoryRoom>(READING_ARCHIVE_ROOMS.map(item => item.value));

const VALID_MOODS = new Set([
  'happy', 'sad', 'angry', 'anxious', 'tender', 'excited',
  'peaceful', 'confused', 'hurt', 'grateful', 'nostalgic', 'neutral',
]);

/** 预览页里一条可编辑的记忆卡片。 */
export interface ReadingArchiveDraftMemory {
  localId: string;
  content: string;
  room: MemoryRoom;
  /** YYYY-MM-DD */
  date: string;
  importance: number;
  mood: string;
  valence?: number;
  arousal?: number;
  tags: string[];
}

const pad2 = (value: number): string => String(value).padStart(2, '0');

export const formatReadingDateKey = (timestamp: number): string => {
  const date = new Date(timestamp);
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
};

const formatReadingStamp = (timestamp: number): string => {
  const date = new Date(timestamp);
  return `[${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}]`;
};

const normalizeDateKey = (value: unknown, fallbackDate: string): string => {
  if (typeof value !== 'string') return fallbackDate;
  const trimmed = value.trim()
    .replace(/[年/.]/g, '-')
    .replace(/月/g, '-')
    .replace(/日/g, '')
    .replace(/-+/g, '-');
  const match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(trimmed);
  if (!match) return fallbackDate;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const probe = new Date(year, month - 1, day, 12, 0, 0, 0);
  if (
    probe.getFullYear() !== year
    || probe.getMonth() !== month - 1
    || probe.getDate() !== day
  ) {
    return fallbackDate;
  }
  return `${year}-${pad2(month)}-${pad2(day)}`;
};

const parseDateKeyToTimestamp = (
  dateKey: string,
  fallbackMs: number,
  minuteOffset: number,
): number => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey.trim());
  if (!match) return fallbackMs + minuteOffset * 60_000;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day, 12, 0, 0, 0);
  if (
    date.getFullYear() !== year
    || date.getMonth() !== month - 1
    || date.getDate() !== day
  ) {
    return fallbackMs + minuteOffset * 60_000;
  }
  return date.getTime() + minuteOffset * 60_000;
};

const clampVA = (value: unknown): number | undefined => {
  if (typeof value !== 'number' || Number.isNaN(value)) return undefined;
  return Math.max(-1, Math.min(1, value));
};

const nextDraftLocalId = (index: number): string => (
  `rr_draft_${Date.now()}_${index}_${Math.random().toString(36).slice(2, 7)}`
);

/** 创建一条空白手写卡片（副 LLM 未配置，或用户点「+ 手动加一条」时使用）。 */
export function createBlankReadingArchiveDraft(
  fallbackDate: string = formatReadingDateKey(Date.now()),
  index = 0,
): ReadingArchiveDraftMemory {
  return {
    localId: nextDraftLocalId(index),
    content: '',
    room: 'bedroom',
    date: fallbackDate,
    importance: 6,
    mood: 'neutral',
    tags: [],
  };
}

/**
 * 把共读讨论消息转成带时间戳的分批文本，用于一次性多记忆提取。
 *
 * - 保留每条消息的 `[YYYY-MM-DD HH:MM]` 时间戳，跨天讨论能标出各自日期
 * - 说话人一律写真名，防人称反转
 * - 不含心象（`thinkingChain`），不含划线前后文（`before`/`after`）
 * - 单条消息永不从中间截断
 */
export function buildReadingArchiveBatchTranscripts(
  messages: ReadingDiscussionMessage[],
  characterName?: string,
  userName?: string,
  maxBatchChars: number = READING_ARCHIVE_BATCH_CHARS,
): string[] {
  const charLabel = characterName?.trim() || '角色';
  const userLabel = userName?.trim() || '用户';
  const rows = messages
    .filter(message => message.role === 'user' || message.role === 'assistant')
    .map(message => {
      const speaker = message.role === 'user' ? userLabel : charLabel;
      const body = tidyContent(message.content);
      const stamp = message.createdAt > 0 ? `${formatReadingStamp(message.createdAt)} ` : '';
      if (message.role !== 'user' || !message.reference) {
        return body ? `${stamp}${speaker}：${body}` : '';
      }
      const reference = message.reference;
      const quote = reference.quote.replace(/\s+/g, ' ').trim().slice(0, MAX_QUOTE_CHARS);
      const lines = [
        `${stamp}${userLabel}正在读《${reference.bookTitle}》${reference.chapterTitle ? ` · ${reference.chapterTitle}` : ''}`,
      ];
      if (quote) lines.push(`${userLabel}划的原文：${quote}`);
      lines.push(body ? `${userLabel}当时的想法：${body}` : `${userLabel}没有另外说什么。`);
      return lines.join('\n');
    })
    .filter(Boolean);

  if (rows.length === 0) return [];
  const limit = Math.max(1000, maxBatchChars);
  const batches: string[] = [];
  let current: string[] = [];
  let currentLen = 0;

  for (const row of rows) {
    const added = row.length + (current.length > 0 ? 2 : 0);
    if (current.length > 0 && currentLen + added > limit) {
      batches.push(current.join('\n\n'));
      current = [row];
      currentLen = row.length;
    } else {
      current.push(row);
      currentLen += added;
    }
  }
  if (current.length > 0) batches.push(current.join('\n\n'));
  return batches;
}

export interface ReadingChatCardPayload {
  /** 本次共读涉及的书名（按出现顺序去重，最多 3 本）。 */
  bookTitles: string[];
  /** 讨论窗口名（没读具体书时作为卡片主标题兜底）。 */
  windowName: string;
  /** 发进私聊的极简一句话概括（约 20～80 字，用户可改）。 */
  summary: string;
  /** 日期（YYYY-MM-DD）。 */
  date: string;
  /** 本次写进记忆的条数。 */
  memoryCount: number;
  /** 若本次讨论最后一条引用带章节名，顺手留作精致小副标。 */
  chapterHint?: string;
}

export interface ReadingArchiveExtractionBundle {
  drafts: ReadingArchiveDraftMemory[];
  /** 副 LLM 顺带生成的极简私聊卡片一句话；没生成出来时由前端/兜底函数补齐。 */
  chatCardSummary?: string;
}

/** 私聊共读卡片一句话的字符上限，保持轻巧不刷屏。 */
const MAX_CHAT_CARD_SUMMARY_CHARS = 120;

const tidyChatCardSummary = (raw: unknown): string | undefined => {
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw
    .replace(/\r\n/g, '\n')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_CHAT_CARD_SUMMARY_CHARS);
  return cleaned || undefined;
};

/** 从本次参与整理的共读消息里提取涉及的书名（去重最多 3 本）及最后章节名。 */
export function extractReadingCardBooks(
  messages: ReadingDiscussionMessage[],
): { bookTitles: string[]; lastChapter?: string } {
  const seen = new Set<string>();
  const bookTitles: string[] = [];
  let lastChapter: string | undefined;
  for (const message of messages) {
    const title = message.reference?.bookTitle?.trim();
    if (title && !seen.has(title)) {
      seen.add(title);
      if (bookTitles.length < 3) bookTitles.push(title);
    }
    const chapter = message.reference?.chapterTitle?.trim();
    if (chapter) lastChapter = chapter;
  }
  return { bookTitles, lastChapter };
}

/** 副 LLM 未返回卡片简介或纯手写模式时的简洁兜底文案。 */
export function buildFallbackChatCardSummary(
  drafts: ReadingArchiveDraftMemory[],
  bookTitles: string[],
  windowName: string,
): string {
  const firstContent = drafts.find(item => item.content.trim())?.content.trim() || '';
  if (firstContent) {
    const firstSentence = firstContent.split(/[。！？\n]/).map(s => s.trim()).find(Boolean) || firstContent;
    const clipped = firstSentence.length > 56 ? `${firstSentence.slice(0, 56)}…` : firstSentence;
    return clipped;
  }
  if (bookTitles.length > 0) {
    return `一起读了${bookTitles.map(title => `《${title}》`).join('、')}，聊了读后的想法。`;
  }
  return `一起在「${windowName}」共读并交流了想法。`;
}

/**
 * 生成写进私聊消息 `content` 的极简纯文本。
 * 既供模型上下文直读（省 token），也在无卡片渲染器时自然降级为一行可读文字。
 */
export function formatReadingChatCardContent(card: ReadingChatCardPayload): string {
  const summary = card.summary.replace(/\s+/g, ' ').trim();
  const titlePart = card.bookTitles.length > 0
    ? `一起读了${card.bookTitles.map(title => `《${title}》`).join('、')}`
    : `共读「${card.windowName}」`;
  return summary
    ? `[共读记录] ${titlePart}：${summary}`
    : `[共读记录] ${titlePart}`;
}

/**
 * 共读室多条记忆提取的系统提示词。
 *
 * 直接从原始共读讨论拆成 1～N 条带房间的长期记忆，跳过「先压成一段 180 字再硬拆」，
 * 并顺带生成一句极简的私聊纪念卡概括（零额外 API 请求）。
 */
export function buildReadingMultiMemoryPrompt(characterName: string, userName: string): string {
  const user = userName?.trim() || '用户';
  return [
    `你正在为${characterName}从与${user}一起读书的讨论记录中，整理出真正值得记住的长期记忆。`,
    `下面的记录里，署名${characterName}的是你自己说的话，署名${user}的是对方说的话。`,
    `“我”只能指${characterName}，绝不能用“我”去指${user}。`,
    '',
    '## 拆分与写作规则',
    '1. **按话题或书籍自然拆分**：',
    '   - 讨论很短、只围绕一件事时，输出 1 条即可；',
    '   - 讨论较长、聊了多本书、或者同时包含不同维度的内容（例如：对某本书情节/观点的探讨、用户聊到的个人经历或偏好、两人之间的情感共鸣、未来约定等），请拆成 2～6 条各自独立的记忆，每条聚焦一个主题或一本书，不要把完全不同的话题硬塞进一段。',
    '2. **每条内容具体完整**：每条 50～220 字，用第一人称（“我和' + user + '……”），写清读了哪本书、聊到什么具体内容或人物、' + user + '的想法以及我的回应与感受。',
    '3. **严格区分书里与现实**：绝不把书里人物的经历写成我和' + user + '真实发生过的事。',
    `4. **绝不虚构**：不许编造${user}没说过的想法，也不许编造我没表达过的感受。`,
    '5. **禁用元词汇**：不要出现“用户”“助手”“AI”“模型”“共读窗口”“会话记录”“讨论记录”这类词；正文不要用 Markdown 或项目符号。',
    '6. **日期标注（date）**：每条记录开头带 `[YYYY-MM-DD HH:MM]` 时间戳，填该话题实际发生的那一天（`YYYY-MM-DD`）。',
    '7. **房间分类（room）**：按每条记忆的主体与用途选择最合适的房间：',
    `   - bedroom：我和${user}的共同读书互动、亲密情感、感动与共鸣`,
    '   - study：对书里知识、观点、文学/专业内容的深度讨论与思考',
    '   - living_room：轻松闲聊、随口吐槽等日常小事',
    `   - user_room：${user}在讨论中流露的个人经历、习惯、喜好、观念、家人朋友等个人信息`,
    '   - self_room：我自身在共读中产生的认同变化、领悟或自我反思',
    '   - attic：明确仍未解决的矛盾、困惑或持续困扰',
    '   - windowsill：两人聊到的期盼、想一起做的事或未来愿望',
    '8. **其他字段**：importance 为 1–10 的整数；mood 从 happy, sad, angry, anxious, tender, excited, peaceful, confused, hurt, grateful, nostalgic, neutral 中选；valence 与 arousal 为 -1 到 1 的数字；tags 为 2–5 个关键词（建议含书名、人物或主题词）。',
    '9. **私聊卡片一句话（chatCardSummary）**：另外写一句很简洁的话（20～55 字），概括这次一起读了哪部分内容或聊了什么主题，风格轻盈克制，不要堆砌长篇细节，用于放进私聊里的共读纪念小卡片。',
    '',
    '## 输出格式（严格要求）',
    '- 只输出一个完整的 JSON 对象（包含 `chatCardSummary` 和 `memories`），不要有任何解释文字或多余内容。',
    '- 示例：',
    '{',
    '  "chatCardSummary": "一起读了《书名》第三章，聊了主人公面对选择时的纠结与彼此的想法。",',
    '  "memories": [',
    '    {',
    '      "date": "2026-11-12",',
    '      "content": "第一人称的完整记忆正文",',
    '      "room": "bedroom",',
    '      "importance": 7,',
    '      "mood": "tender",',
    '      "valence": 0.6,',
    '      "arousal": 0.1,',
    '      "tags": ["书名", "关键词"]',
    '    }',
    '  ]',
    '}',
  ].join('\n');
}

/**
 * 严格解析多记忆提取返回（兼容 `{ chatCardSummary, memories: [...] }` 与旧版裸数组 `[...]`）。
 * 格式坏了直接抛错，不静默丢数据。
 */
export function parseReadingMemoryExtractionWithCard(
  raw: string,
  fallbackDate: string,
): ReadingArchiveExtractionBundle {
  const cleaned = raw.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, '$1').trim();
  const looksLikeArray = cleaned.startsWith('[') && cleaned.endsWith(']');
  const looksLikeObject = cleaned.startsWith('{') && cleaned.endsWith('}');
  if (!looksLikeArray && !looksLikeObject) {
    throw new Error('副 LLM 没有返回有效的记忆列表，请点「重新生成」再试一次');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    throw new Error('副 LLM 返回的记忆格式解析失败，请点「重新生成」再试一次');
  }

  let rawList: unknown;
  let chatCardSummary: string | undefined;
  if (Array.isArray(parsed)) {
    rawList = parsed;
  } else if (parsed && typeof parsed === 'object' && Array.isArray((parsed as any).memories)) {
    rawList = (parsed as any).memories;
    chatCardSummary = tidyChatCardSummary((parsed as any).chatCardSummary);
  } else {
    throw new Error('副 LLM 返回的记忆格式不是列表，请点「重新生成」再试一次');
  }

  const drafts: ReadingArchiveDraftMemory[] = [];
  (rawList as unknown[]).forEach((item, index) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return;
    const rawContent = typeof (item as any).content === 'string'
      ? tidySummary((item as any).content)
      : '';
    if (!rawContent) return;
    const rawRoom = (item as any).room as MemoryRoom;
    const room: MemoryRoom = VALID_ROOMS.has(rawRoom) ? rawRoom : 'bedroom';
    const rawMood = typeof (item as any).mood === 'string' ? (item as any).mood.trim() : '';
    const mood = VALID_MOODS.has(rawMood) ? rawMood : 'neutral';
    const rawImp = Number((item as any).importance);
    const importance = Number.isFinite(rawImp)
      ? Math.max(1, Math.min(10, Math.round(rawImp)))
      : 6;
    const tags = Array.isArray((item as any).tags)
      ? (item as any).tags.map((tag: unknown) => String(tag || '').trim()).filter(Boolean).slice(0, 6)
      : [];

    drafts.push({
      localId: nextDraftLocalId(index),
      content: rawContent,
      room,
      date: normalizeDateKey((item as any).date, fallbackDate),
      importance,
      mood,
      valence: clampVA((item as any).valence),
      arousal: clampVA((item as any).arousal),
      tags,
    });
  });

  if (drafts.length === 0) {
    throw new Error('副 LLM 没有从这段讨论里提取出可保存的记忆，可以点「重新生成」再试一次');
  }
  return { drafts, chatCardSummary };
}

/** 严格解析多记忆提取返回的记忆列表（兼容既有调用方与单测）。 */
export function parseReadingMemoryExtractionReply(
  raw: string,
  fallbackDate: string,
): ReadingArchiveDraftMemory[] {
  return parseReadingMemoryExtractionWithCard(raw, fallbackDate).drafts;
}

/** 一次性从共读讨论原文提取 1～N 条待确认记忆卡片 + 私聊小卡片极简概括。 */
export const extractReadingRoomArchiveBundle = async (
  input: ReadingArchiveSummaryInput,
): Promise<ReadingArchiveExtractionBundle> => {
  const { lightLLM, characterName, userName, windowName, messages, signal } = input;
  if (!isArchiveSummaryApiConfigured(lightLLM)) throw new Error(archiveSummaryApiHint());
  const batches = buildReadingArchiveBatchTranscripts(messages, characterName, userName);
  if (batches.length === 0) throw new Error('这段讨论里没有可以总结的内容');

  const lastMessage = messages[messages.length - 1];
  const fallbackDate = formatReadingDateKey(lastMessage?.createdAt || Date.now());
  const baseUrl = lightLLM.baseUrl.trim().replace(/\/+$/, '');
  const systemPrompt = buildReadingMultiMemoryPrompt(characterName, userName);
  const allDrafts: ReadingArchiveDraftMemory[] = [];
  const cardSummaries: string[] = [];

  for (let index = 0; index < batches.length; index++) {
    const batchHeader = batches.length > 1
      ? `（第 ${index + 1}/${batches.length} 批，只整理本批实际出现的内容）`
      : '';
    const data = await safeFetchJson(
      `${baseUrl}/chat/completions`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${lightLLM.apiKey.trim()}`,
        },
        signal,
        body: JSON.stringify({
          model: lightLLM.model.trim(),
          stream: false,
          temperature: 0.25,
          max_tokens: taskMaxTokens(lightLLM, 4096),
          messages: [
            { role: 'system', content: systemPrompt },
            {
              role: 'user',
              content: `这次共读的窗口叫「${windowName}」${batchHeader}。\n\n请把下面这段一起读书的经历，整理成 1 条或多条我会记住的长期记忆，并附带一句简洁的私聊卡片概括：\n\n${batches[index]}`,
            },
          ],
        }),
      },
      0,
      120_000,
      { appId: 'reading_room', purpose: '共读归档记忆提取' },
    );
    if (['length', 'max_tokens'].includes(data.choices?.[0]?.finish_reason)) {
      throw new Error('副 LLM 输出达到长度上限被截断了，请点「重新生成」再试一次');
    }
    const reply = extractContent(data);
    const parsed = parseReadingMemoryExtractionWithCard(reply, fallbackDate);
    allDrafts.push(...parsed.drafts);
    if (parsed.chatCardSummary) cardSummaries.push(parsed.chatCardSummary);
  }

  const mergedCardSummary = cardSummaries.length > 0
    ? tidyChatCardSummary(cardSummaries.join(' '))
    : undefined;

  return {
    drafts: allDrafts,
    chatCardSummary: mergedCardSummary,
  };
};

/** 一次性从共读讨论原文提取 1～N 条待确认的记忆卡片。 */
export const extractReadingRoomMemories = async (
  input: ReadingArchiveSummaryInput,
): Promise<ReadingArchiveDraftMemory[]> => {
  const bundle = await extractReadingRoomArchiveBundle(input);
  return bundle.drafts;
};

/** 把用户确认过的卡片转成记忆宫殿节点（纯函数，不碰网络与数据库）。 */
export function draftMemoriesToNodes(
  drafts: ReadingArchiveDraftMemory[],
  charId: string,
  now: number = Date.now(),
): MemoryNode[] {
  return drafts
    .map(draft => ({ ...draft, content: draft.content.trim() }))
    .filter(draft => draft.content.length > 0)
    .map((draft, index): MemoryNode => {
      const createdAt = parseDateKeyToTimestamp(draft.date, now, index);
      const room: MemoryRoom = VALID_ROOMS.has(draft.room) ? draft.room : 'bedroom';
      return {
        id: `mn_rr_${now}_${index}_${Math.random().toString(36).slice(2, 8)}`,
        charId,
        content: draft.content,
        room,
        tags: draft.tags.map(tag => tag.trim()).filter(Boolean),
        importance: Math.max(1, Math.min(10, Math.round(Number(draft.importance) || 6))),
        mood: VALID_MOODS.has(draft.mood) ? draft.mood : 'neutral',
        valence: clampVA(draft.valence),
        arousal: clampVA(draft.arousal),
        embedded: false,
        createdAt,
        lastAccessedAt: createdAt,
        accessCount: 0,
        pinnedUntil: null,
        eventBoxId: null,
        origin: 'extraction',
      };
    });
}

/** 生成存在窗口 `memoryArchiveSummary` 里的简短留档文本。 */
export function formatArchiveSummaryPreview(drafts: ReadingArchiveDraftMemory[]): string {
  return drafts
    .map(draft => draft.content.trim())
    .filter(Boolean)
    .map(text => `- ${text}`)
    .join('\n')
    .slice(0, 1200);
}

const readRemoteVectorConfig = (): RemoteVectorConfig | undefined => {
  try {
    const raw = localStorage.getItem('os_remote_vector_config');
    if (!raw) return undefined;
    const config = JSON.parse(raw) as RemoteVectorConfig;
    return (config.enabled && config.initialized) ? config : undefined;
  } catch {
    return undefined;
  }
};

export interface ReadingPalaceCommitResult {
  stored: number;
  skipped: number;
  archiveFragments: {
    id: string;
    date: string;
    summary: string;
    mood: string;
    palaceMemoryId?: string;
  }[];
  error?: string;
}

/**
 * 把用户确认过的记忆卡片直接写入记忆宫殿（零额外副 LLM 调用）：
 * 向量化去重入库 → 建时间/情绪（及可选决策模型）关联 → 巩固 → 生成带 palaceMemoryId 的神经链接条目。
 */
export async function commitReadingMemoriesToPalace(input: {
  drafts: ReadingArchiveDraftMemory[];
  charId: string;
  charName: string;
  embeddingConfig: EmbeddingConfig;
  decisionApi?: Pick<APIConfig, 'baseUrl' | 'decisionApi'>;
}): Promise<ReadingPalaceCommitResult> {
  const { drafts, charId, charName, embeddingConfig, decisionApi } = input;
  const nodes = draftMemoriesToNodes(drafts, charId);
  if (nodes.length === 0) {
    return { stored: 0, skipped: 0, archiveFragments: [], error: '没有可写入的记忆内容' };
  }

  const [
    { lockMemoryForTurnRevision, buildAutoArchiveFragments },
    { MemoryNodeDB },
    { vectorizeAndStore, checkModelConsistency, rebuildAllVectors },
    { buildLinks },
    { runConsolidation },
  ] = await Promise.all([
    import('../../utils/memoryPalace/pipeline'),
    import('../../utils/memoryPalace/db'),
    import('../../utils/memoryPalace/vectorStore'),
    import('../../utils/memoryPalace/links'),
    import('../../utils/memoryPalace/consolidation'),
  ]);

  const releaseLock = lockMemoryForTurnRevision(charId);
  if (!releaseLock) {
    return { stored: 0, skipped: 0, archiveFragments: [], error: 'lock' };
  }

  try {
    const remoteConfig = readRemoteVectorConfig();
    const existingBefore = await MemoryNodeDB.getByCharId(charId);

    try {
      const consistency = await checkModelConsistency(charId, embeddingConfig.model);
      if (consistency === 'mismatch') {
        await rebuildAllVectors(charId, embeddingConfig, remoteConfig);
      }
    } catch (error: any) {
      console.warn(`[ReadingRoom] ${charName} 向量模型一致性检查失败（继续写入）:`, error?.message || error);
    }

    const vectorResult = await vectorizeAndStore(
      nodes,
      embeddingConfig,
      remoteConfig,
      { skipDedup: false },
    );

    const candidateIds = new Set(nodes.map(node => node.id));
    const allAfter = await MemoryNodeDB.getByCharId(charId);
    const justStored = allAfter.filter(node => candidateIds.has(node.id));
    const archiveFragments = buildAutoArchiveFragments(justStored, 0, true)?.fragments || [];

    if (justStored.length > 0) {
      try {
        await buildLinks(justStored, existingBefore, null, decisionApi);
      } catch (error: any) {
        console.warn(`[ReadingRoom] ${charName} 记忆关联建立失败（已写入记忆不受影响）:`, error?.message || error);
      }
      try {
        await runConsolidation(charId, remoteConfig);
      } catch (error: any) {
        console.warn(`[ReadingRoom] ${charName} 记忆巩固失败（已写入记忆不受影响）:`, error?.message || error);
      }
    }

    return {
      stored: vectorResult.stored,
      skipped: vectorResult.skipped,
      archiveFragments,
    };
  } catch (error: any) {
    return {
      stored: 0,
      skipped: 0,
      archiveFragments: [],
      error: error?.message || String(error),
    };
  } finally {
    releaseLock();
  }
}
