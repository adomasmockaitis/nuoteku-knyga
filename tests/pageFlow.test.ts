import { describe, expect, it } from 'vitest';
import { type FlowItem, layoutFlow } from '../src/utils/pageFlow';

const t = (id: string, y: number, h: number, actualH = h, x = 0.1, w = 0.8): FlowItem => ({
  id, kind: 'text', x, y, w, h, actualH,
});

describe('layoutFlow', () => {
  it('lässt passende Blöcke an ihrer Buchposition', () => {
    const r = layoutFlow([t('a', 0.1, 0.2, 0.15), t('b', 0.32, 0.1)]);
    expect(r.top).toEqual({ a: 0.1, b: 0.32 });
  });

  it('rückt Blöcke unter einen höher gewordenen Block nach', () => {
    const r = layoutFlow([t('a', 0.1, 0.2, 0.3), t('b', 0.32, 0.1)]);
    expect(r.top.b).toBeCloseTo(0.42);
    expect(r.bottom).toBeCloseTo(0.52);
  });

  it('verschiebt nebeneinanderliegende Spalten nicht gegenseitig', () => {
    const r = layoutFlow([t('l', 0.1, 0.2, 0.5, 0.1, 0.35), t('r', 0.15, 0.1, 0.1, 0.55, 0.35)]);
    expect(r.top.r).toBe(0.15);
  });

  it('löst Überlappungen aus den Daten auf', () => {
    const r = layoutFlow([t('h', 0.25, 0.05), t('s', 0.27, 0.3)]);
    expect(r.top.s).toBeGreaterThanOrEqual(0.3);
  });

  it('hält Text auf einem Bild fest und lässt Kästen mitwachsen', () => {
    const img: FlowItem = { id: 'img', kind: 'image', x: 0.1, y: 0.1, w: 0.8, h: 0.4, actualH: 0.4 };
    const box: FlowItem = { id: 'box', kind: 'shape', x: 0.1, y: 0.6, w: 0.8, h: 0.2, actualH: 0.2 };
    const r = layoutFlow([img, t('on', 0.2, 0.05, 0.05, 0.2, 0.3), box, t('in', 0.62, 0.15, 0.25, 0.12, 0.76)]);
    expect(r.top.on).toBe(0.2);
    expect(r.height.box).toBeGreaterThan(0.25);
  });
});
