import { beforeEach, describe, expect, it } from 'vitest';
import {
  findHitStrokeIds,
  isPenEraserEvent,
  isPointNearStroke,
  isPointerAllowed,
  normalizePointerPoint,
  strokeToSvgPath,
} from '../src/notes/strokeMath';
import type { Stroke } from '../src/notes/types';
import { useNotesStore } from '../src/notes/useNotesStore';

function makeStroke(id: string, points: Array<[number, number, number]>, tool: 'pen' | 'marker' = 'pen'): Stroke {
  return {
    id,
    tool,
    color: '#00539f',
    width: tool === 'marker' ? 0.032 : 0.005,
    points,
    createdAt: '2026-12-05T00:00:00.000Z',
  };
}

describe('S-Pen stroke normalization, palm rejection & hit-testing', () => {
  it('normalisiert Pointer-Koordinaten auf 0..1 und nutzt echten Stiftdruck', () => {
    const rect = { left: 100, top: 200, width: 500, height: 1000 };
    const penPt = normalizePointerPoint(350, 700, 0.82, rect, 'pen');
    expect(penPt).toEqual([0.5, 0.5, 0.82]);

    const clamped = normalizePointerPoint(50, 1500, 0.4, rect, 'pen');
    expect(clamped).toEqual([0, 1, 0.4]);

    const mousePt = normalizePointerPoint(350, 700, 0.9, rect, 'mouse');
    expect(mousePt).toEqual([0.5, 0.5, 0.5]);
  });

  it('erzwingt Palm Rejection und erkennt S-Pen-Seitentaste / Radierer', () => {
    expect(isPointerAllowed('pen', false)).toBe(true);
    expect(isPointerAllowed('eraser', false)).toBe(true);
    expect(isPointerAllowed('touch', false)).toBe(false);
    expect(isPointerAllowed('mouse', false)).toBe(false);
    expect(isPointerAllowed('touch', true)).toBe(true);
    expect(isPointerAllowed('mouse', true)).toBe(true);

    expect(isPenEraserEvent({ pointerType: 'pen', button: 0, buttons: 1 })).toBe(false);
    expect(isPenEraserEvent({ pointerType: 'pen', button: 0, buttons: 2 })).toBe(true);
    expect(isPenEraserEvent({ pointerType: 'pen', button: 5, buttons: 0 })).toBe(true);
    expect(isPenEraserEvent({ pointerType: 'eraser', button: 0, buttons: 1 })).toBe(true);
    expect(isPenEraserEvent({ pointerType: 'mouse', button: 2, buttons: 2 })).toBe(false);
  });

  it('prüft Radierer-Treffer gegen Liniensegmente und Einzelpunkte', () => {
    const lineStroke = makeStroke('line', [
      [0.2, 0.2, 0.5],
      [0.8, 0.2, 0.5],
    ]);
    const dotStroke = makeStroke('dot', [[0.5, 0.7, 0.6]]);

    expect(isPointNearStroke(0.5, 0.205, lineStroke, 0.708)).toBe(true);
    expect(isPointNearStroke(0.5, 0.35, lineStroke, 0.708)).toBe(false);
    expect(isPointNearStroke(0.505, 0.702, dotStroke, 0.708)).toBe(true);

    expect(findHitStrokeIds(0.5, 0.2, [lineStroke, dotStroke], 0.708)).toEqual(['line']);
  });

  it('generiert nicht-leere SVG-Pfade mit perfect-freehand für Stift und Marker', () => {
    const pen = makeStroke('p1', [
      [0.1, 0.1, 0.3],
      [0.2, 0.15, 0.7],
      [0.3, 0.2, 0.9],
    ]);
    const marker = makeStroke(
      'm1',
      [
        [0.1, 0.5, 0.5],
        [0.4, 0.5, 0.5],
      ],
      'marker'
    );

    expect(strokeToSvgPath(pen, 0.708).startsWith('M ')).toBe(true);
    expect(strokeToSvgPath(marker, 0.708).startsWith('M ')).toBe(true);
  });
});

describe('useNotesStore Undo/Redo/Clear pro Seite', () => {
  beforeEach(() => {
    useNotesStore.getState().resetForTests();
  });

  it('verwaltet Undo, Redo, Radieren und Seite-Leeren pro Seite getrennt', () => {
    const s1 = makeStroke('s1', [
      [0.1, 0.1, 0.5],
      [0.2, 0.2, 0.5],
    ]);
    const s2 = makeStroke('s2', [
      [0.3, 0.3, 0.5],
      [0.4, 0.4, 0.5],
    ]);
    const s41 = makeStroke('s41', [
      [0.5, 0.5, 0.5],
      [0.6, 0.6, 0.5],
    ]);

    const store = useNotesStore.getState();
    store.addStroke(40, s1);
    store.addStroke(40, s2);
    store.addStroke(41, s41);

    expect(useNotesStore.getState().strokesByPage[40]).toHaveLength(2);
    expect(useNotesStore.getState().strokesByPage[41]).toHaveLength(1);

    useNotesStore.getState().undo(40);
    expect(useNotesStore.getState().strokesByPage[40].map((s) => s.id)).toEqual(['s1']);
    expect(useNotesStore.getState().strokesByPage[41]).toHaveLength(1);

    useNotesStore.getState().redo(40);
    expect(useNotesStore.getState().strokesByPage[40].map((s) => s.id)).toEqual(['s1', 's2']);

    useNotesStore.getState().eraseStrokes(40, ['s1']);
    expect(useNotesStore.getState().strokesByPage[40].map((s) => s.id)).toEqual(['s2']);

    useNotesStore.getState().undo(40);
    expect(useNotesStore.getState().strokesByPage[40].map((s) => s.id)).toEqual(['s1', 's2']);

    useNotesStore.getState().clearPage(40);
    expect(useNotesStore.getState().strokesByPage[40]).toBeUndefined();

    useNotesStore.getState().undo(40);
    expect(useNotesStore.getState().strokesByPage[40]).toHaveLength(2);
  });
});
