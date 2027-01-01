import { describe, expect, it, vi } from 'vitest';
import type { CharacterProfile } from '../../types';
import { cleanBubbleText } from '../sanitize';
import { computeStreamPreviewBubbles } from '../streamPreview';
import type { EmbeddingConfig, MemoryNode } from './types';
import {
    applyMemoryRevisionProposal,
    buildRecalledMemoryReferenceBlock,
    extractMemoryPalaceSearchCalls,
    extractMemoryRevisionCalls,
    formatMemoryPalaceSearchFeedback,
    formatMemorySearchPillSummary,
    hasMemoryPalaceSearchTag,
    isMemoryPalaceAgentReviseEnabled,
    isMemoryPalaceAgentSearchEnabled,
    parseMemoryPalaceSearchArg,
    resolveMemoryPalaceAgentSearchMaxCalls,
    resolveMemoryRevisionProposals,
    runMemoryPalaceAgentSearch,
    stripDisabledMemoryPalaceAgentTags,
    stripMemoryPalaceAgentTags,
} from './memoryAgentTools';

const makeNode = (overrides: Partial<MemoryNode> & { id: string; content: string }): MemoryNode => ({
    charId: 'char-1',
    room: 'living_room',
    tags: [],
    importance: 6,
    mood: 'neutral',
    embedded: true,
    createdAt: new Date('2026-03-20T12:00:00Z').getTime(),
    lastAccessedAt: new Date('2026-03-20T12:00:00Z').getTime(),
    accessCount: 1,
    ...overrides,
});

const EMBEDDING_CFG: EmbeddingConfig = {
    baseUrl: 'https://api.example.com/v1',
    apiKey: 'sk-test',
    model: 'BAAI/bge-m3',
    dimensions: 1024,
};

describe('memoryAgentTools settings & tag parsing', () => {
    it('requires memoryPalaceEnabled to activate agent search or revision', () => {
        expect(isMemoryPalaceAgentSearchEnabled({} as CharacterProfile)).toBe(false);
        expect(isMemoryPalaceAgentSearchEnabled({
            memoryPalaceEnabled: false,
            memoryPalaceAgentSearchEnabled: true,
        } as CharacterProfile)).toBe(false);
        expect(isMemoryPalaceAgentSearchEnabled({
            memoryPalaceEnabled: true,
            memoryPalaceAgentSearchEnabled: true,
        } as CharacterProfile)).toBe(true);

        expect(isMemoryPalaceAgentReviseEnabled({
            memoryPalaceEnabled: false,
            memoryPalaceAgentReviseEnabled: true,
        } as CharacterProfile)).toBe(false);
        expect(isMemoryPalaceAgentReviseEnabled({
            memoryPalaceEnabled: true,
            memoryPalaceAgentReviseEnabled: true,
        } as CharacterProfile)).toBe(true);

        expect(resolveMemoryPalaceAgentSearchMaxCalls({} as CharacterProfile)).toBe(2);
        expect(resolveMemoryPalaceAgentSearchMaxCalls({ memoryPalaceAgentSearchMaxCalls: 1 } as CharacterProfile)).toBe(1);
        expect(resolveMemoryPalaceAgentSearchMaxCalls({ memoryPalaceAgentSearchMaxCalls: 3 } as CharacterProfile)).toBe(3);
        expect(resolveMemoryPalaceAgentSearchMaxCalls({ memoryPalaceAgentSearchMaxCalls: 9 as any } as CharacterProfile)).toBe(2);
    });

    it('parses room scope and extracts SEARCH_MEMORY / REVISE_MEMORY tags cleanly', () => {
        expect(parseMemoryPalaceSearchArg('搬家')).toEqual({ scope: 'all', query: '搬家' });
        expect(parseMemoryPalaceSearchArg('卧室 | 约定')).toEqual({ scope: 'bedroom', query: '约定' });
        expect(parseMemoryPalaceSearchArg('用户房｜猫过敏')).toEqual({ scope: 'user_room', query: '猫过敏' });
        expect(parseMemoryPalaceSearchArg('随便前缀 | 关键词')).toEqual({ scope: 'all', query: '随便前缀 | 关键词' });

        const raw = [
            '我想起来了。',
            '[[SEARCH_MEMORY: 卧室 | 周年礼物]]',
            '[[SEARCH_MEMORY：书房｜工作]]',
            '[[REVISE_MEMORY: R1 | TA已经从朝阳搬到了海淀，不再住原来的小区。 | 对方刚说已经搬家]]',
            '[[REVISE_MEMORY：M2 | TA现在改喝美式咖啡，不再只喝拿铁。]]',
        ].join('\n');

        expect(hasMemoryPalaceSearchTag(raw)).toBe(true);
        expect(extractMemoryPalaceSearchCalls(raw)).toHaveLength(2);
        expect(extractMemoryRevisionCalls(raw)).toEqual([
            {
                raw: '[[REVISE_MEMORY: R1 | TA已经从朝阳搬到了海淀，不再住原来的小区。 | 对方刚说已经搬家]]',
                refId: 'R1',
                proposedContent: 'TA已经从朝阳搬到了海淀，不再住原来的小区。',
                reason: '对方刚说已经搬家',
            },
            {
                raw: '[[REVISE_MEMORY：M2 | TA现在改喝美式咖啡，不再只喝拿铁。]]',
                refId: 'M2',
                proposedContent: 'TA现在改喝美式咖啡，不再只喝拿铁。',
                reason: undefined,
            },
        ]);
        expect(stripMemoryPalaceAgentTags(raw)).toBe('我想起来了。');
        expect(cleanBubbleText(raw)).toBe('我想起来了。');
    });

    it('strips disabled tags selectively and hides multiline REVISE_MEMORY in stream preview', () => {
        const text = '好的。\n[[SEARCH_MEMORY: 搬家]]\n[[REVISE_MEMORY: R1 | 第一行\n第二行 | 理由]]';
        const onlySearchChar = {
            memoryPalaceEnabled: true,
            memoryPalaceAgentSearchEnabled: true,
            memoryPalaceAgentReviseEnabled: false,
        } as CharacterProfile;
        const stripped = stripDisabledMemoryPalaceAgentTags(text, onlySearchChar);
        expect(stripped).toContain('[[SEARCH_MEMORY: 搬家]]');
        expect(stripped).not.toContain('REVISE_MEMORY');

        const preview = computeStreamPreviewBubbles('好的。\n[[REVISE_MEMORY: R1 | 第一行\n第二行 | 理由]]\n后续正文');
        expect(preview.join('\n')).toContain('好的。');
        expect(preview.join('\n')).not.toContain('第一行');
        expect(preview.join('\n')).not.toContain('第二行');
    });
});

describe('runMemoryPalaceAgentSearch dual-track & fallback', () => {
    it('fuses semantic + keyword hits, verifies authoritative ownership, and includes archived/summary kinds', async () => {
        const nodes: MemoryNode[] = [
            makeNode({ id: 'n1', room: 'user_room', content: 'TA 住在朝阳区，养了一只橘猫。', importance: 8 }),
            makeNode({ id: 'n2', room: 'bedroom', content: '去年海边看烟花的总结。', isBoxSummary: true, eventBoxId: 'box-1', importance: 9 }),
            makeNode({ id: 'n3', room: 'user_room', content: '旧记录：TA 曾经在朝阳工作过。', archived: true, eventBoxId: 'box-2', importance: 5 }),
            makeNode({ id: 'other', charId: 'char-2', room: 'user_room', content: '别的角色关于朝阳的隐私记录。' }),
        ];

        let seq = 0;
        const refMap = new Map<string, string>();
        const assignRefId = (node: MemoryNode) => {
            const existing = refMap.get(node.id);
            if (existing) return existing;
            seq += 1;
            const next = `M${seq}`;
            refMap.set(node.id, next);
            return next;
        };

        const res = await runMemoryPalaceAgentSearch(
            { query: '朝阳', scope: 'user_room' },
            {
                charId: 'char-1',
                userName: '久',
                enabled: true,
                embeddingConfig: EMBEDDING_CFG,
                assignRefId,
            },
            {
                getNodesByCharId: async () => nodes,
                runSemanticSearch: async () => [
                    { node: nodes[0], finalScore: 0.88, similarity: 0.88 },
                    // 跨角色节点 & 别的房间节点必须被主库核对拦掉
                    { node: nodes[3], finalScore: 0.99, similarity: 0.99 },
                    { node: nodes[1], finalScore: 0.95, similarity: 0.95 },
                ],
            },
        );

        expect(res.ok).toBe(true);
        expect(res.searchMode).toBe('hybrid');
        expect(res.hits.map(h => h.memoryId)).toEqual(['n1', 'n3']);
        expect(res.hits[0]).toMatchObject({
            refId: 'M1',
            roomLabel: '久的房间',
            nodeKind: 'standalone',
            matchSource: 'hybrid',
        });
        expect(res.hits[1]).toMatchObject({
            refId: 'M2',
            nodeKind: 'archived',
            matchSource: 'keyword',
        });

        const feedback = formatMemoryPalaceSearchFeedback({
            result: res,
            remainingCalls: 1,
            maxCalls: 2,
            reviseEnabled: true,
            userName: '久',
        });
        expect(feedback).toContain('[M1]');
        expect(feedback).toContain('[[REVISE_MEMORY:');
        expect(formatMemorySearchPillSummary([{
            query: res.query,
            scope: res.scope,
            hitCount: res.hitCount,
            hits: res.hits,
            searchMode: res.searchMode,
            status: 'found',
        }])).toBe('查阅了记忆宫殿「朝阳」· 命中 2 条');
    });

    it('falls back gracefully to local keyword search when semantic search throws', async () => {
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const nodes = [makeNode({ id: 'n1', room: 'study', content: 'TA 最近在学弹钢琴。', tags: ['钢琴'] })];

        const res = await runMemoryPalaceAgentSearch(
            { query: '钢琴', scope: 'all' },
            {
                charId: 'char-1',
                enabled: true,
                embeddingConfig: EMBEDDING_CFG,
                assignRefId: () => 'M1',
            },
            {
                getNodesByCharId: async () => nodes,
                runSemanticSearch: async () => { throw new Error('Embedding timeout'); },
            },
        );

        expect(res.ok).toBe(true);
        expect(res.searchMode).toBe('keyword_fallback');
        expect(res.hits).toHaveLength(1);
        expect(warnSpy).toHaveBeenCalled();
        warnSpy.mockRestore();
    });
});

describe('revision grounding, conflict check, and guarded apply', () => {
    it('builds recalled reference block and rejects hallucinated/no-op revision proposals', async () => {
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const n1 = makeNode({ id: 'n1', room: 'user_room', content: 'TA 住在朝阳。' });
        const foreign = makeNode({ id: 'n2', charId: 'char-2', room: 'user_room', content: '其他角色记忆。' });

        const refResult = await buildRecalledMemoryReferenceBlock(
            'char-1',
            ['n1', 'n2', 'missing'],
            '久',
            { getNodesByCharId: async () => [n1, foreign] },
        );
        expect(refResult.refMap).toEqual({ R1: 'n1' });
        expect(refResult.promptBlock).toContain('[R1]');
        expect(refResult.promptBlock).not.toContain('其他角色');

        const grounded = new Map<string, MemoryNode>([['R1', n1]]);
        const proposals = resolveMemoryRevisionProposals(
            [
                { raw: '', refId: 'R99', proposedContent: '编造编号的修改' },
                { raw: '', refId: 'R1', proposedContent: 'TA 住在朝阳。' }, // 与原文一致，跳过
                { raw: '', refId: 'r1', proposedContent: 'TA 已经搬到海淀。', reason: '刚搬家' },
            ],
            { charId: 'char-1', userName: '久', groundedNodesByRefId: grounded, now: 1700000000000 },
        );

        expect(proposals).toHaveLength(1);
        expect(proposals[0]).toMatchObject({
            refId: 'R1',
            memoryId: 'n1',
            originalContent: 'TA 住在朝阳。',
            proposedContent: 'TA 已经搬到海淀。',
            reason: '刚搬家',
            status: 'pending',
        });
        expect(warnSpy).toHaveBeenCalled();
        warnSpy.mockRestore();
    });

    it('detects deletion, concurrent manual edit conflict, and logs error on write failure', async () => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const baseNode = makeNode({ id: 'n1', content: 'TA 住在朝阳。' });
        const proposal = {
            proposalId: 'p1',
            refId: 'R1',
            memoryId: 'n1',
            charId: 'char-1',
            room: 'living_room' as const,
            roomLabel: '客厅',
            nodeKind: 'standalone' as const,
            dateLabel: '2026年3月20日',
            originalContent: 'TA 住在朝阳。',
            proposedContent: 'TA 住在海淀。',
            status: 'pending' as const,
        };

        // 1. 已被删除
        const deletedRes = await applyMemoryRevisionProposal(
            proposal,
            { finalContent: 'TA 住在海淀。' },
            { getNodeById: async () => undefined },
        );
        expect(deletedRes).toMatchObject({ ok: false, reason: 'not_found' });

        // 2. 期间被用户手动修改 → 报 conflict 并返回最新版本，不覆盖
        const updateSpy = vi.fn();
        const conflictRes = await applyMemoryRevisionProposal(
            proposal,
            { finalContent: 'TA 住在海淀。' },
            {
                getNodeById: async () => ({ ...baseNode, content: '用户刚手动改过的内容。' }),
                updateNode: updateSpy,
            },
        );
        expect(conflictRes).toMatchObject({
            ok: false,
            reason: 'conflict',
            latestContent: '用户刚手动改过的内容。',
        });
        expect(updateSpy).not.toHaveBeenCalled();

        // 3. 明确 forceOverwrite=true 时允许写入用户编辑后的最终稿
        updateSpy.mockResolvedValueOnce({ node: { ...baseNode, content: '用户编辑后的最终版。' }, reembedded: true });
        const forcedRes = await applyMemoryRevisionProposal(
            proposal,
            { finalContent: '用户编辑后的最终版。', forceOverwrite: true, embeddingConfig: EMBEDDING_CFG },
            {
                getNodeById: async () => ({ ...baseNode, content: '用户刚手动改过的内容。' }),
                updateNode: updateSpy,
            },
        );
        expect(forcedRes).toMatchObject({ ok: true, reembedded: true });
        expect(updateSpy).toHaveBeenCalledWith('n1', { content: '用户编辑后的最终版。' }, EMBEDDING_CFG, undefined);

        // 4. 向量化/写库失败时把原因回传且记 console.error
        const failRes = await applyMemoryRevisionProposal(
            proposal,
            { finalContent: 'TA 住在海淀。' },
            {
                getNodeById: async () => baseNode,
                updateNode: async () => { throw new Error('请先配置 Embedding API'); },
            },
        );
        expect(failRes).toMatchObject({
            ok: false,
            reason: 'error',
            message: '请先配置 Embedding API',
        });
        expect(errorSpy).toHaveBeenCalled();
        errorSpy.mockRestore();
    });
});
