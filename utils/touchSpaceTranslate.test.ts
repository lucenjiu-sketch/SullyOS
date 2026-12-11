import { describe, it, expect } from 'vitest';
import {
  buildTouchMessage,
  countTouchStrokes,
  describeTouchBatch,
  mergeTouchPackets,
  splitTouchMessage,
  touchPlace,
  type TouchStroke,
} from './touchSpaceTranslate';

const FRAME = { w: 400, h: 800 };

describe('touchSpaceTranslate', () => {
  it('maps screen, body (mirrored), and lower coordinates', () => {
    expect(touchPlace({ x: 200, y: 400 }, FRAME, 'screen')).toBe('你的正中间');
    expect(touchPlace({ x: 200, y: 120 }, FRAME, 'body')).toBe('你的额头');
    expect(touchPlace({ x: 60, y: 200 }, FRAME, 'body')).toBe('你的右脸颊');
    expect(touchPlace({ x: 340, y: 200 }, FRAME, 'body')).toBe('你的左脸颊');
    expect(touchPlace({ x: 200, y: 120 }, FRAME, 'lower')).toBe('你的肚子');
  });

  it('describes tap, hold, and slide strokes into a <touch> packet', () => {
    const strokes: TouchStroke[] = [
      {
        samples: [{ x: 200, y: 120, t: 1.0, p: 0.3 }],
        start: 1.0,
        end: 1.15,
        ended: true,
      },
      {
        samples: [
          { x: 60, y: 450, t: 3.0, p: 0.3 },
          { x: 340, y: 450, t: 4.2, p: 0.3 },
        ],
        start: 3.0,
        end: 4.2,
        ended: true,
      },
    ];
    const packet = describeTouchBatch(strokes, FRAME, 'body');
    expect(packet).toMatch(/^<touch strokes="2" span="3\.2s">/);
    expect(packet).toContain('（她在摸你。）');
    expect(packet).toContain('额头');
    expect(packet).toContain('停了一会儿，');
    expect(packet).toContain('右肩');
    expect(packet).toContain('左肩');
  });

  it('builds and splits combined touch + text messages cleanly', () => {
    const packet = '<touch strokes="3" span="4.5s">\n（她在摸你。）\n指尖轻轻地碰了一下你的额头。\n</touch>';
    const combined = buildTouchMessage('晚安呀', packet);
    expect(combined).toBe(`${packet}\n\n晚安呀`);

    const parsed = splitTouchMessage(combined);
    expect(parsed.strokes).toBe(3);
    expect(parsed.span).toBe('4.5s');
    expect(parsed.touch).toContain('指尖轻轻地碰了一下你的额头');
    expect(parsed.rest).toBe('晚安呀');
    expect(countTouchStrokes(packet)).toBe(3);
  });

  it('handles touch-only messages and normal text messages', () => {
    const packet = '<touch strokes="1" span="0.2s">\n（她在摸你。）\n指尖轻轻地落在你的正中间。\n</touch>';
    const onlyTouch = buildTouchMessage('   ', packet);
    const parsedTouch = splitTouchMessage(onlyTouch);
    expect(parsedTouch.strokes).toBe(1);
    expect(parsedTouch.rest).toBe('');

    const plain = splitTouchMessage('普通消息');
    expect(plain.touch).toBeNull();
    expect(plain.strokes).toBe(0);
    expect(plain.rest).toBe('普通消息');
  });

  it('merges queued touch packets into a single <touch> block', () => {
    const a = '<touch strokes="2" span="1.5s">\n（她在摸你。）\n第一段。\n</touch>';
    const b = '<touch strokes="3" span="2.0s">\n（她在摸你。）\n第二段。\n</touch>';
    const merged = mergeTouchPackets([a, b]);
    const parsed = splitTouchMessage(merged);
    expect(parsed.strokes).toBe(5);
    expect(parsed.span).toBe('3.5s');
    expect(parsed.touch).toBe('（她在摸你。）\n第一段。\n第二段。');
    expect(parsed.rest).toBe('');
  });

  it('uses subtle euphemistic wording for lower map when subtle option is enabled', () => {
    expect(touchPlace({ x: 200, y: 400 }, FRAME, 'lower', true)).toBe('你的顶端');
    expect(touchPlace({ x: 200, y: 500 }, FRAME, 'lower', true)).toBe('你最敏感的地方');
    expect(touchPlace({ x: 200, y: 620 }, FRAME, 'lower', true)).toBe('那处下方');

    const verticalStroke: TouchStroke[] = [
      {
        samples: [
          { x: 200, y: 600, t: 1.0, p: 0.4 },
          { x: 200, y: 400, t: 1.5, p: 0.4 },
        ],
        start: 1.0,
        end: 1.5,
        ended: true,
      },
    ];
    const packet = describeTouchBatch(verticalStroke, FRAME, 'lower', { subtle: true });
    expect(packet).toContain('掌心贴着你');
    expect(packet).toContain('顶端');
    expect(packet).not.toMatch(/龟头|鸡巴|囊袋|撸/);
  });
});
