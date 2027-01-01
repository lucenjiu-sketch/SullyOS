import type { CharacterProfile } from '../../types';
import { MemoryNodeDB } from './db';
import { hybridSearch } from './hybridSearch';
import { formatMemoryNodeDate } from './memoryDate';
import { filterEditableMemoryNodes } from './memoryRepair';
import {
    getRoomLabel,
    ROOM_CONFIGS,
    type EmbeddingConfig,
    type MemoryNode,
    type MemoryRoom,
    type RemoteVectorConfig,
} from './types';
import { updateStoredMemoryNode } from './vectorStore';

export type MemoryPalaceAgentSearchMaxCalls = 1 | 2 | 3;
export type MemoryPalaceSearchScope = 'all' | MemoryRoom;
export type MemoryAgentNodeKind = 'standalone' | 'summary' | 'live' | 'archived';

export const DEFAULT_MEMORY_PALACE_AGENT_SEARCH_MAX_CALLS: MemoryPalaceAgentSearchMaxCalls = 2;
export const MEMORY_PALACE_AGENT_SEARCH_MAX_CALL_OPTIONS: readonly MemoryPalaceAgentSearchMaxCalls[] = [1, 2, 3];
export const DEFAULT_MEMORY_AGENT_SEARCH_LIMIT = 8;
export const DEFAULT_MEMORY_AGENT_SEARCH_MAX_CHARS = 4200;
export const DEFAULT_MEMORY_REVISION_MAX_PROPOSALS = 5;

const MEMORY_SEARCH_TAG_RE = /\[\[SEARCH_MEMORY[:：]\s*([^\]]+?)\]\]/gi;
const MEMORY_REVISE_TAG_RE = /\[\[REVISE_MEMORY[:：]\s*([\s\S]+?)\]\]/gi;

export interface MemoryPalaceSearchRequest {
    raw: string;
    scope: MemoryPalaceSearchScope;
    query: string;
}

export interface MemoryPalaceSearchHitItem {
    refId: string;
    memoryId: string;
    room: MemoryRoom;
    roomLabel: string;
    nodeKind: MemoryAgentNodeKind;
    dateLabel: string;
    content: string;
    importance: number;
    score: number;
    matchSource: 'hybrid' | 'semantic' | 'keyword';
}

export interface MemoryPalaceSearchTraceEntry {
    query: string;
    scope: MemoryPalaceSearchScope;
    hitCount: number;
    hits: MemoryPalaceSearchHitItem[];
    searchMode: 'hybrid' | 'keyword_fallback' | 'keyword_only';
    status: 'found' | 'not_found' | 'error';
    errorMessage?: string;
}

export interface MemoryPalaceSearchResult {
    ok: boolean;
    query: string;
    scope: MemoryPalaceSearchScope;
    hitCount: number;
    hits: MemoryPalaceSearchHitItem[];
    searchMode: 'hybrid' | 'keyword_fallback' | 'keyword_only';
    formattedText: string;
    reason?: 'disabled' | 'empty_query' | 'no_results' | 'error';
    message?: string;
}

export interface MemoryRevisionRawCall {
    raw: string;
    refId: string;
    proposedContent: string;
    reason?: string;
}

export interface MemoryRevisionProposal {
    proposalId: string;
    refId: string;
    memoryId: string;
    charId: string;
    room: MemoryRoom;
    roomLabel: string;
    nodeKind: MemoryAgentNodeKind;
    dateLabel: string;
    originalContent: string;
    proposedContent: string;
    reason?: string;
    status: 'pending' | 'accepted' | 'kept_original';
    editedContent?: string;
    resolvedAt?: number;
}

export interface MemoryPalaceAgentSearchDeps {
    getNodesByCharId?: (charId: string) => Promise<MemoryNode[]>;
    runSemanticSearch?: (
        query: string,
        charId: string,
        embeddingConfig: EmbeddingConfig,
        options: { topK: number; remoteConfig?: RemoteVectorConfig; allNodes?: MemoryNode[] },
    ) => Promise<Array<{ node: MemoryNode; finalScore: number; similarity?: number }>>;
}

export interface ApplyMemoryRevisionDeps {
    getNodeById?: (nodeId: string) => Promise<MemoryNode | undefined>;
    updateNode?: (
        nodeId: string,
        updates: Partial<MemoryNode>,
        embeddingConfig?: EmbeddingConfig,
        remoteVectorConfig?: RemoteVectorConfig,
    ) => Promise<{ node: MemoryNode; reembedded: boolean }>;
}

export type ApplyMemoryRevisionResult =
    | { ok: true; node: MemoryNode; reembedded: boolean }
    | { ok: false; reason: 'empty' | 'not_found' | 'conflict' | 'error'; message: string; latestContent?: string };

export const isMemoryPalaceAgentSearchEnabled = (
    char?: Pick<CharacterProfile, 'memoryPalaceEnabled' | 'memoryPalaceAgentSearchEnabled'> | null,
): boolean => char?.memoryPalaceEnabled === true && char?.memoryPalaceAgentSearchEnabled === true;

export const isMemoryPalaceAgentReviseEnabled = (
    char?: Pick<CharacterProfile, 'memoryPalaceEnabled' | 'memoryPalaceAgentReviseEnabled'> | null,
): boolean => char?.memoryPalaceEnabled === true && char?.memoryPalaceAgentReviseEnabled === true;

export const resolveMemoryPalaceAgentSearchMaxCalls = (
    char?: Pick<CharacterProfile, 'memoryPalaceAgentSearchMaxCalls'> | null,
): MemoryPalaceAgentSearchMaxCalls => {
    const raw = char?.memoryPalaceAgentSearchMaxCalls;
    if (raw === 1 || raw === 2 || raw === 3) return raw;
    return DEFAULT_MEMORY_PALACE_AGENT_SEARCH_MAX_CALLS;
};

export const classifyMemoryAgentNodeKind = (node: MemoryNode): MemoryAgentNodeKind => {
    if (node.isBoxSummary) return 'summary';
    if (node.archived) return 'archived';
    if (node.eventBoxId) return 'live';
    return 'standalone';
};

export const formatMemoryAgentNodeKindLabel = (kind: MemoryAgentNodeKind): string => {
    switch (kind) {
        case 'summary': return '事件盒摘要';
        case 'archived': return '已归档旧记忆';
        case 'live': return '事件盒片段';
        default: return '普通记忆';
    }
};

export const formatMemoryScopeLabel = (scope: MemoryPalaceSearchScope, userName?: string): string => {
    if (scope === 'all') return '全部房间';
    return getRoomLabel(scope, userName);
};

const parseMemoryRoomScope = (token: string): MemoryPalaceSearchScope | null => {
    const normalized = token.trim().toLowerCase();
    if (!normalized) return null;
    if (normalized === '全部' || normalized === '全部房间' || normalized === '所有' || normalized === 'all') return 'all';
    if (normalized === '客厅' || normalized === 'living_room' || normalized === 'living') return 'living_room';
    if (normalized === '卧室' || normalized === 'bedroom') return 'bedroom';
    if (normalized === '书房' || normalized === 'study') return 'study';
    if (
        normalized === '用户房'
        || normalized === '用户房间'
        || normalized === 'ta的房间'
        || normalized === 'user_room'
        || normalized === 'user'
    ) {
        return 'user_room';
    }
    if (normalized === '自我房' || normalized === '自我房间' || normalized === 'self_room' || normalized === 'self') return 'self_room';
    if (normalized === '阁楼' || normalized === 'attic') return 'attic';
    if (normalized === '窗台' || normalized === 'windowsill') return 'windowsill';
    if (Object.prototype.hasOwnProperty.call(ROOM_CONFIGS, normalized)) {
        return normalized as MemoryRoom;
    }
    return null;
};

export const parseMemoryPalaceSearchArg = (rawArg: string): { scope: MemoryPalaceSearchScope; query: string } => {
    const trimmed = (rawArg || '').trim();
    if (!trimmed) return { scope: 'all', query: '' };
    const sepIndex = trimmed.search(/[|｜]/);
    if (sepIndex > 0) {
        const prefix = trimmed.slice(0, sepIndex).trim();
        const parsedScope = parseMemoryRoomScope(prefix);
        if (parsedScope) {
            return {
                scope: parsedScope,
                query: trimmed.slice(sepIndex + 1).trim(),
            };
        }
    }
    return { scope: 'all', query: trimmed };
};

export const extractMemoryPalaceSearchCalls = (text: string): MemoryPalaceSearchRequest[] => {
    if (!text || !/SEARCH_MEMORY/i.test(text)) return [];
    const results: MemoryPalaceSearchRequest[] = [];
    const re = new RegExp(MEMORY_SEARCH_TAG_RE.source, 'gi');
    let match: RegExpExecArray | null;
    while ((match = re.exec(text)) !== null) {
        const parsed = parseMemoryPalaceSearchArg(match[1] || '');
        if (!parsed.query) continue;
        results.push({
            raw: match[0],
            scope: parsed.scope,
            query: parsed.query,
        });
    }
    return results;
};

export const hasMemoryPalaceSearchTag = (text: string): boolean => {
    if (!text) return false;
    return /\[\[SEARCH_MEMORY[:：]\s*[^\]]+?\]\]/i.test(text);
};

export const stripMemoryPalaceSearchTags = (text: string): string => {
    if (!text) return '';
    return text.replace(MEMORY_SEARCH_TAG_RE, '').trim();
};

export const extractMemoryRevisionCalls = (text: string): MemoryRevisionRawCall[] => {
    if (!text || !/REVISE_MEMORY/i.test(text)) return [];
    const results: MemoryRevisionRawCall[] = [];
    const re = new RegExp(MEMORY_REVISE_TAG_RE.source, 'gi');
    let match: RegExpExecArray | null;
    while ((match = re.exec(text)) !== null) {
        const inner = (match[1] || '').trim();
        if (!inner) continue;
        const parts = inner.split(/[|｜]/).map(part => part.trim());
        if (parts.length < 2) continue;
        const refId = parts[0].replace(/^\[|\]$/g, '').trim().toUpperCase();
        if (!refId) continue;
        let proposedContent = '';
        let reason: string | undefined;
        if (parts.length === 2) {
            proposedContent = parts[1];
        } else {
            reason = parts[parts.length - 1] || undefined;
            proposedContent = parts.slice(1, -1).join('｜').trim();
        }
        if (!proposedContent) continue;
        results.push({
            raw: match[0],
            refId,
            proposedContent,
            reason,
        });
    }
    return results;
};

export const stripMemoryRevisionTags = (text: string): string => {
    if (!text) return '';
    return text.replace(MEMORY_REVISE_TAG_RE, '').trim();
};

export const stripMemoryPalaceAgentTags = (text: string): string =>
    stripMemoryRevisionTags(stripMemoryPalaceSearchTags(text));

export const stripDisabledMemoryPalaceAgentTags = (
    text: string,
    char?: Pick<CharacterProfile, 'memoryPalaceEnabled' | 'memoryPalaceAgentSearchEnabled' | 'memoryPalaceAgentReviseEnabled'> | null,
): string => {
    let result = text;
    if (!isMemoryPalaceAgentSearchEnabled(char)) {
        result = stripMemoryPalaceSearchTags(result);
    }
    if (!isMemoryPalaceAgentReviseEnabled(char)) {
        result = stripMemoryRevisionTags(result);
    }
    return result;
};

export const buildMemoryPalaceSearchPromptInstruction = (
    maxCalls: MemoryPalaceAgentSearchMaxCalls,
): string =>
    `   - **查阅记忆宫殿**: \`[[SEARCH_MEMORY: 关键词或语义描述]]\`（也可按房间筛选，如 \`[[SEARCH_MEMORY: 卧室 | 关键词]]\`、\`[[SEARCH_MEMORY: 用户房 | 关键词]]\`、\`[[SEARCH_MEMORY: 书房 | 关键词]]\`、\`[[SEARCH_MEMORY: 客厅 | 关键词]]\`，可带日期如 \`2026-03\`；同时能查到活跃记忆、事件盒摘要与已归档旧记忆）。**克制使用**：只有当当前对话与已浮现的记忆里缺关键旧事，或你想核对某条具体记忆是否存在/记错时才查；已经看得到的无需重复查。本轮回复最多查阅 ${maxCalls} 次，查完或次数用完请直接回复。\n`;

export const buildMemoryPalaceRevisePromptInstruction = (
    searchEnabled: boolean,
): string =>
    `   - **提议修正记忆宫殿**: \`[[REVISE_MEMORY: 编号 | 修改后的完整记忆正文 | 简短修改理由]]\`（正文与理由里不要写竖线 \`|\`）。当你确认记忆宫殿中某条已有记忆存在事实错误、信息过时或被对方明确纠正时使用。编号**必须**来自下方「本轮可引用记忆编号」（如 \`R1\`）${searchEnabled ? '或你刚用 `SEARCH_MEMORY` 查到的编号（如 `M1`）' : ''}，严禁编造编号。修改后的正文请写成完整、自然的一条记忆（保持原有叙事视角，不要只写差量说明）。这只是提交给用户确认的修正卡片，不会擅自改动记忆库；没把握、开玩笑或反话时不要乱提。\n`;

const clipPreview = (text: string, maxChars = 42): string => {
    const clean = text.replace(/\s+/g, ' ').trim();
    if (clean.length <= maxChars) return clean;
    return `${clean.slice(0, maxChars).trimEnd()}…`;
};

export async function buildRecalledMemoryReferenceBlock(
    charId: string,
    recalledIds: readonly string[],
    userName?: string,
    deps?: { getNodesByCharId?: (charId: string) => Promise<MemoryNode[]> },
): Promise<{ promptBlock: string; refMap: Record<string, string> }> {
    const uniqueIds = [...new Set(recalledIds.filter(Boolean))];
    if (!charId || uniqueIds.length === 0) {
        return { promptBlock: '', refMap: {} };
    }
    try {
        const allNodes = await (deps?.getNodesByCharId ? deps.getNodesByCharId(charId) : MemoryNodeDB.getByCharId(charId));
        const byId = new Map(allNodes.filter(n => n.charId === charId).map(n => [n.id, n]));
        const now = Date.now();
        const lines: string[] = [];
        const refMap: Record<string, string> = {};
        let index = 0;
        for (const id of uniqueIds) {
            const node = byId.get(id);
            if (!node) continue;
            index += 1;
            const refId = `R${index}`;
            refMap[refId] = node.id;
            const roomLabel = getRoomLabel(node.room, userName);
            const kindLabel = formatMemoryAgentNodeKindLabel(classifyMemoryAgentNodeKind(node));
            const dateLabel = formatMemoryNodeDate(node, now) || '日期未知';
            lines.push(`- [${refId}] ${roomLabel} · ${dateLabel} · ${kindLabel}：${clipPreview(node.content)}`);
        }
        if (lines.length === 0) return { promptBlock: '', refMap: {} };
        return {
            promptBlock: `\n### 本轮可引用记忆编号（仅用于 [[REVISE_MEMORY: ...]] 核对，勿在正常聊天中念出编号）\n${lines.join('\n')}\n`,
            refMap,
        };
    } catch (error) {
        console.warn('[MemoryAgentTools] 构建本轮可引用记忆编号失败', { charId, error });
        return { promptBlock: '', refMap: {} };
    }
}

export async function runMemoryPalaceAgentSearch(
    request: { query: string; scope?: MemoryPalaceSearchScope },
    options: {
        charId: string;
        userName?: string;
        enabled: boolean;
        embeddingConfig?: EmbeddingConfig;
        remoteVectorConfig?: RemoteVectorConfig;
        limit?: number;
        maxChars?: number;
        assignRefId: (node: MemoryNode) => string;
    },
    deps: MemoryPalaceAgentSearchDeps = {},
): Promise<MemoryPalaceSearchResult> {
    const scope: MemoryPalaceSearchScope = request.scope || 'all';
    const query = (request.query || '').trim();
    if (!options.enabled) {
        return {
            ok: false,
            query,
            scope,
            hitCount: 0,
            hits: [],
            searchMode: 'keyword_only',
            formattedText: '',
            reason: 'disabled',
            message: '当前角色未开启自主查阅记忆宫殿。',
        };
    }
    if (!query) {
        return {
            ok: false,
            query,
            scope,
            hitCount: 0,
            hits: [],
            searchMode: 'keyword_only',
            formattedText: '',
            reason: 'empty_query',
            message: '查询词不能为空。',
        };
    }

    const limit = Math.max(1, options.limit ?? DEFAULT_MEMORY_AGENT_SEARCH_LIMIT);
    const maxChars = Math.max(600, options.maxChars ?? DEFAULT_MEMORY_AGENT_SEARCH_MAX_CHARS);
    const now = Date.now();

    try {
        const allNodes = await (deps.getNodesByCharId
            ? deps.getNodesByCharId(options.charId)
            : MemoryNodeDB.getByCharId(options.charId));
        const scopedNodes = allNodes.filter(node =>
            node.charId === options.charId
            && (scope === 'all' || node.room === scope),
        );
        const authoritativeMap = new Map(scopedNodes.map(node => [node.id, node]));

        // 1. 始终先跑零费用、百分百可用的本地模糊/关键词检索（含活跃、事件盒摘要、已归档）
        const keywordMatches = filterEditableMemoryNodes(scopedNodes, query);
        const keywordRank = new Map<string, number>();
        keywordMatches.forEach((item, idx) => {
            keywordRank.set(item.node.id, idx);
        });

        // 2. 配了 Embedding 时并行补充语义检索；失败时自动降级为本地关键词（借鉴 moraine-index 双轨降级）
        const hasEmbedding = Boolean(
            options.embeddingConfig?.baseUrl
            && options.embeddingConfig?.apiKey
            && options.embeddingConfig?.model,
        );
        let searchMode: 'hybrid' | 'keyword_fallback' | 'keyword_only' = hasEmbedding ? 'hybrid' : 'keyword_only';
        const semanticScores = new Map<string, number>();
        if (hasEmbedding && options.embeddingConfig) {
            try {
                const topK = Math.max(limit + 8, 16);
                const semanticHits = deps.runSemanticSearch
                    ? await deps.runSemanticSearch(query, options.charId, options.embeddingConfig, {
                        topK,
                        remoteConfig: options.remoteVectorConfig,
                        allNodes,
                    })
                    : await hybridSearch(
                        query,
                        options.charId,
                        options.embeddingConfig,
                        topK,
                        options.remoteVectorConfig,
                        { allNodes },
                    );
                for (const hit of semanticHits) {
                    const id = hit?.node?.id;
                    // 强校验：只接收仍存在于本机主库且归属当前角色与筛选房间的节点
                    if (!id || !authoritativeMap.has(id)) continue;
                    const score = Number.isFinite(hit.finalScore) ? hit.finalScore : (hit.similarity ?? Number.NaN);
                    if (!Number.isFinite(score)) continue;
                    const prev = semanticScores.get(id);
                    if (prev === undefined || score > prev) {
                        semanticScores.set(id, score);
                    }
                }
            } catch (semanticError) {
                searchMode = 'keyword_fallback';
                console.warn('[MemoryAgentSearch] 语义检索失败，已降级为本地关键词搜索', {
                    charId: options.charId,
                    scope,
                    error: semanticError,
                });
            }
        }

        // 3. 确定性融合排序：语义 + 关键词双命中最高，再按各自相关性与重要度/时间排序
        const candidateIds = new Set<string>();
        keywordMatches.slice(0, limit * 2).forEach(item => candidateIds.add(item.node.id));
        for (const [id, score] of semanticScores.entries()) {
            // 仅语义命中时过滤明显噪声；若关键词一无所获则放宽到 0.25 兜底
            const minSemantic = keywordMatches.length > 0 ? 0.32 : 0.25;
            if (score >= minSemantic) candidateIds.add(id);
        }

        const fused: Array<{
            node: MemoryNode;
            fusedScore: number;
            matchSource: 'hybrid' | 'semantic' | 'keyword';
        }> = [];
        for (const id of candidateIds) {
            const node = authoritativeMap.get(id);
            if (!node) continue;
            const kIdx = keywordRank.get(id);
            const sScore = semanticScores.get(id);
            const hasK = kIdx !== undefined;
            const hasS = sScore !== undefined;
            const keywordPart = hasK ? Math.max(0.2, 1 - kIdx * 0.06) : 0;
            const semanticPart = hasS ? Math.max(0, Math.min(1, sScore)) : 0;
            const dualBonus = hasK && hasS ? 0.45 : 0;
            const fusedScore = dualBonus + semanticPart * 0.72 + keywordPart * 0.58 + (node.importance / 100);
            const matchSource: 'hybrid' | 'semantic' | 'keyword' = hasK && hasS
                ? 'hybrid'
                : hasS
                    ? 'semantic'
                    : 'keyword';
            fused.push({ node, fusedScore, matchSource });
        }

        fused.sort((a, b) =>
            b.fusedScore - a.fusedScore
            || b.node.importance - a.node.importance
            || b.node.createdAt - a.node.createdAt,
        );

        const totalHitCount = fused.length;
        if (totalHitCount === 0) {
            return {
                ok: false,
                query,
                scope,
                hitCount: 0,
                hits: [],
                searchMode,
                formattedText: '',
                reason: 'no_results',
            };
        }

        const hits: MemoryPalaceSearchHitItem[] = [];
        const lines: string[] = [];
        let usedChars = 0;

        for (const item of fused.slice(0, limit)) {
            const node = item.node;
            const refId = options.assignRefId(node);
            const roomLabel = getRoomLabel(node.room, options.userName);
            const nodeKind = classifyMemoryAgentNodeKind(node);
            const kindLabel = formatMemoryAgentNodeKindLabel(nodeKind);
            const dateLabel = formatMemoryNodeDate(node, now) || '日期未知';
            const content = node.content.trim();
            const entryLine = `[${refId}] ${roomLabel} · ${dateLabel} · ${kindLabel} · 重要性 ${node.importance}\n${content}`;
            if (hits.length > 0 && usedChars + entryLine.length > maxChars) break;
            usedChars += entryLine.length;
            lines.push(entryLine);
            hits.push({
                refId,
                memoryId: node.id,
                room: node.room,
                roomLabel,
                nodeKind,
                dateLabel,
                content,
                importance: node.importance,
                score: Number(item.fusedScore.toFixed(3)),
                matchSource: item.matchSource,
            });
        }

        return {
            ok: true,
            query,
            scope,
            hitCount: totalHitCount,
            hits,
            searchMode,
            formattedText: lines.join('\n\n'),
        };
    } catch (error) {
        console.warn('[MemoryAgentSearch] 查阅记忆宫殿失败', { charId: options.charId, scope, error });
        return {
            ok: false,
            query,
            scope,
            hitCount: 0,
            hits: [],
            searchMode: 'keyword_only',
            formattedText: '',
            reason: 'error',
            message: error instanceof Error ? error.message : '读取记忆宫殿失败',
        };
    }
}

export const formatMemoryPalaceSearchFeedback = (payload: {
    result: MemoryPalaceSearchResult;
    remainingCalls: number;
    maxCalls: number;
    reviseEnabled: boolean;
    userName?: string;
}): string => {
    const { result, remainingCalls, maxCalls, reviseEnabled, userName } = payload;
    const scopeLabel = formatMemoryScopeLabel(result.scope, userName);
    const limitTail = remainingCalls > 0
        ? `（本轮还可再查阅 ${remainingCalls} 次，共上限 ${maxCalls} 次；已有足够信息时请直接自然回复。）`
        : `（本轮查阅次数已达上限 ${maxCalls} 次，请直接基于现有记忆自然回复，不要再输出 [[SEARCH_MEMORY:...]]。）`;
    const reviseHint = reviseEnabled
        ? '如果你确认其中某条存在事实错误或已被对方纠正，可在回复末尾附带 [[REVISE_MEMORY: 编号 | 修改后的完整正文 | 简短理由]] 交给用户确认。'
        : '';

    if (result.ok && result.formattedText) {
        const modeNote = result.searchMode === 'keyword_fallback'
            ? '（向量检索暂不可用，已自动改用本地关键词查得）'
            : '';
        return `[系统查阅结果：记忆宫殿「${result.query}」（范围：${scopeLabel}，共找到 ${result.hitCount} 条，展示前 ${result.hits.length} 条）${modeNote}]\n${result.formattedText}\n\n以上是记忆宫殿里的真实记录，请自然融入回应，不要生硬背诵编号。${reviseHint}${limitTail}`;
    }

    if (result.reason === 'error') {
        return `[系统查阅结果：记忆宫殿「${result.query}」（范围：${scopeLabel}）读取失败：${result.message || '未知错误'}]\n请直接基于当前上下文与已有记忆自然回复。${limitTail}`;
    }

    return `[系统查阅结果：记忆宫殿「${result.query}」（范围：${scopeLabel}）未找到匹配记忆]\n${remainingCalls > 0 ? '如有需要可换更简短的核心词或放宽到全部房间再查一次，否则请自然坦诚回应。' : '请直接自然坦诚回应。'}${limitTail}`;
};

export const resolveMemoryRevisionProposals = (
    rawCalls: readonly MemoryRevisionRawCall[],
    options: {
        charId: string;
        userName?: string;
        groundedNodesByRefId: ReadonlyMap<string, MemoryNode>;
        maxProposals?: number;
        now?: number;
    },
): MemoryRevisionProposal[] => {
    if (!rawCalls.length) return [];
    const maxProposals = Math.max(1, options.maxProposals ?? DEFAULT_MEMORY_REVISION_MAX_PROPOSALS);
    const now = options.now ?? Date.now();
    const byMemoryId = new Map<string, MemoryRevisionProposal>();

    for (let i = 0; i < rawCalls.length; i++) {
        const call = rawCalls[i];
        const normalizedRef = call.refId.trim().toUpperCase();
        const node = options.groundedNodesByRefId.get(normalizedRef);
        if (!node || node.charId !== options.charId) {
            console.warn('[MemoryAgentRevise] 忽略未命中真实记录的记忆修正编号', {
                charId: options.charId,
                refId: normalizedRef,
            });
            continue;
        }
        const proposedContent = call.proposedContent.trim();
        const originalContent = node.content.trim();
        if (!proposedContent || proposedContent === originalContent) continue;

        const proposal: MemoryRevisionProposal = {
            proposalId: `mrev_${now}_${i}_${node.id}`,
            refId: normalizedRef,
            memoryId: node.id,
            charId: options.charId,
            room: node.room,
            roomLabel: getRoomLabel(node.room, options.userName),
            nodeKind: classifyMemoryAgentNodeKind(node),
            dateLabel: formatMemoryNodeDate(node, now) || '日期未知',
            originalContent: node.content,
            proposedContent,
            ...(call.reason?.trim() ? { reason: call.reason.trim() } : {}),
            status: 'pending',
        };
        byMemoryId.set(node.id, proposal);
        if (byMemoryId.size >= maxProposals) break;
    }

    return [...byMemoryId.values()];
};

export async function applyMemoryRevisionProposal(
    proposal: MemoryRevisionProposal,
    options: {
        finalContent: string;
        forceOverwrite?: boolean;
        embeddingConfig?: EmbeddingConfig;
        remoteVectorConfig?: RemoteVectorConfig;
    },
    deps: ApplyMemoryRevisionDeps = {},
): Promise<ApplyMemoryRevisionResult> {
    const trimmed = (options.finalContent || '').trim();
    if (!trimmed) {
        return { ok: false, reason: 'empty', message: '修改后的记忆正文不能为空。' };
    }

    try {
        const current = await (deps.getNodeById
            ? deps.getNodeById(proposal.memoryId)
            : MemoryNodeDB.getById(proposal.memoryId));
        if (!current || current.charId !== proposal.charId) {
            return {
                ok: false,
                reason: 'not_found',
                message: '这条记忆已不存在（可能已在记忆宫殿被删除），无法应用修改。',
            };
        }
        if (current.content !== proposal.originalContent && !options.forceOverwrite) {
            return {
                ok: false,
                reason: 'conflict',
                latestContent: current.content,
                message: '这条记忆在提出建议后已被你手动修改过，请先核对当前最新版本再决定是否覆盖。',
            };
        }

        const updater = deps.updateNode ?? updateStoredMemoryNode;
        const result = await updater(
            proposal.memoryId,
            { content: trimmed },
            options.embeddingConfig,
            options.remoteVectorConfig,
        );
        return { ok: true, node: result.node, reembedded: result.reembedded };
    } catch (error) {
        console.error('[MemoryAgentRevise] 确认写入记忆修改失败', {
            charId: proposal.charId,
            memoryId: proposal.memoryId,
            error,
        });
        return {
            ok: false,
            reason: 'error',
            message: error instanceof Error ? error.message : '保存修改失败，原记忆未受影响。',
        };
    }
}

export const formatMemorySearchPillSummary = (
    entries: readonly MemoryPalaceSearchTraceEntry[],
): string => {
    if (!entries || entries.length === 0) return '';
    const totalHits = entries.reduce((sum, entry) => sum + (entry.hits?.length || 0), 0);
    if (entries.length === 1) {
        const only = entries[0];
        const q = only.query.length > 12 ? `${only.query.slice(0, 12)}…` : only.query;
        return totalHits > 0
            ? `查阅了记忆宫殿「${q}」· 命中 ${totalHits} 条`
            : `查阅了记忆宫殿「${q}」· 未找到`;
    }
    return totalHits > 0
        ? `查阅了记忆宫殿（${entries.length} 次）· 命中 ${totalHits} 条`
        : `查阅了记忆宫殿（${entries.length} 次）· 未找到`;
};
