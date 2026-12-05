import { describe, expect, it } from 'vitest';
import { findCaptionForImage } from '../src/reader/ImageLightbox';
import {
  classifySwipeAxis,
  computeSwipeProgress,
  computeVelocity,
  easeInOutCubic,
  evaluateTap,
  isSwipePointerAllowed,
  isTapGesture,
  resolveEdgeTapDirection,
  resolveTapZone,
  shouldCommitSwipe,
} from '../src/reader/swipeLogic';
import type { ImageBlock } from '../src/types/book';
import { getAdjacentSpread, getAvailablePages } from '../src/utils/pagination';
import { SAMPLE_MANIFEST_40_42, SAMPLE_PAGE_40 } from './fixtures/sampleBook';

describe('swipeLogic (pure gesture & threshold logic)', () => {
  it('erlaubt nur touch und mouse, niemals pen', () => {
    expect(isSwipePointerAllowed('touch')).toBe(true);
    expect(isSwipePointerAllowed('mouse')).toBe(true);
    expect(isSwipePointerAllowed('pen')).toBe(false);
    expect(isSwipePointerAllowed('')).toBe(false);
  });

  it('klassifiziert Achsen erst ab 10 px und fängt vertikale Gesten nicht ab', () => {
    expect(classifySwipeAxis(4, 5)).toBe('pending');
    expect(classifySwipeAxis(6, 7)).toBe('pending');
    expect(classifySwipeAxis(12, 2)).toBe('horizontal');
    expect(classifySwipeAxis(-45, 15)).toBe('horizontal');
    expect(classifySwipeAxis(10, 45)).toBe('vertical');
    expect(classifySwipeAxis(20, 20)).toBe('vertical');
  });

  it('berechnet den Fortschritt 0..1 je Richtung', () => {
    expect(computeSwipeProgress(-150, 500, 'next')).toBeCloseTo(0.3);
    expect(computeSwipeProgress(-600, 500, 'next')).toBe(1);
    expect(computeSwipeProgress(100, 500, 'next')).toBe(0);
    expect(computeSwipeProgress(200, 500, 'prev')).toBeCloseTo(0.4);
    expect(computeSwipeProgress(-50, 500, 'prev')).toBe(0);
  });

  it('entscheidet Blättern über >30 % Schwelle, >0,4 px/ms Velocity und pointercancel', () => {
    expect(
      shouldCommitSwipe({ progress: 0.31, velocityPxPerMs: 0, direction: 'next' })
    ).toBe(true);
    expect(
      shouldCommitSwipe({ progress: 0.31, velocityPxPerMs: 0, direction: 'prev' })
    ).toBe(true);

    expect(
      shouldCommitSwipe({ progress: 0.3, velocityPxPerMs: -0.1, direction: 'next' })
    ).toBe(false);
    expect(
      shouldCommitSwipe({ progress: 0.25, velocityPxPerMs: 0.1, direction: 'prev' })
    ).toBe(false);

    // Schneller Wisch (> 0,4 px/ms) blättert auch unter 30 % um
    expect(
      shouldCommitSwipe({ progress: 0.12, velocityPxPerMs: -0.45, direction: 'next' })
    ).toBe(true);
    expect(
      shouldCommitSwipe({ progress: 0.12, velocityPxPerMs: 0.45, direction: 'prev' })
    ).toBe(true);

    // Gegen-Flick bricht ab
    expect(
      shouldCommitSwipe({ progress: 0.45, velocityPxPerMs: 0.8, direction: 'next' })
    ).toBe(false);

    // pointercancel federt immer zurück
    expect(
      shouldCommitSwipe({
        progress: 0.8,
        velocityPxPerMs: -1.5,
        direction: 'next',
        cancelled: true,
      })
    ).toBe(false);
  });

  it('wertet Taps sofort aus: äußere 18 % links/rechts, Mitte = Chrome, Bild/Begriff = ignore', () => {
    expect(isTapGesture(3, 4, 120)).toBe(true);
    expect(isTapGesture(10, 0, 120)).toBe(false);
    expect(isTapGesture(2, 2, 350)).toBe(false);

    expect(resolveTapZone(0.05)).toBe('prev');
    expect(resolveTapZone(0.18)).toBe('prev');
    expect(resolveTapZone(0.5)).toBe('center');
    expect(resolveTapZone(0.82)).toBe('next');
    expect(resolveTapZone(0.99)).toBe('next');

    expect(
      evaluateTap({ dx: 2, dy: 1, durationMs: 120, relX: 0.1, isInteractiveTarget: false })
    ).toBe('prev');
    expect(
      evaluateTap({ dx: -2, dy: 2, durationMs: 120, relX: 0.9, isInteractiveTarget: false })
    ).toBe('next');
    expect(
      evaluateTap({ dx: 0, dy: 0, durationMs: 80, relX: 0.5, isInteractiveTarget: false })
    ).toBe('toggle-chrome');

    // Tippen auf Bild oder Begriff im Randbereich darf nicht blättern
    expect(
      evaluateTap({ dx: 0, dy: 0, durationMs: 80, relX: 0.08, isInteractiveTarget: true })
    ).toBe('ignore');
    expect(
      evaluateTap({ dx: 0, dy: 0, durationMs: 80, relX: 0.5, isInteractiveTarget: true })
    ).toBe('ignore');

    // Zu lange Bewegung oder Dauer -> kein Tap
    expect(
      evaluateTap({ dx: 12, dy: 0, durationMs: 80, relX: 0.9, isInteractiveTarget: false })
    ).toBe('ignore');
    expect(
      evaluateTap({ dx: 0, dy: 0, durationMs: 400, relX: 0.5, isInteractiveTarget: false })
    ).toBe('ignore');
  });

  it('berechnet Velocity aus Samples und erkennt 18-%-Randtipps', () => {
    const v = computeVelocity([
      { x: 300, t: 100 },
      { x: 260, t: 140 },
      { x: 200, t: 180 },
    ]);
    expect(v).toBeCloseTo(-1.25);

    expect(resolveEdgeTapDirection(0.05)).toBe('prev');
    expect(resolveEdgeTapDirection(0.18)).toBe('prev');
    expect(resolveEdgeTapDirection(0.5)).toBeNull();
    expect(resolveEdgeTapDirection(0.82)).toBe('next');
    expect(resolveEdgeTapDirection(0.99)).toBe('next');

    expect(easeInOutCubic(0)).toBe(0);
    expect(easeInOutCubic(0.5)).toBe(0.5);
    expect(easeInOutCubic(1)).toBe(1);
  });
});

describe('Bildunterschrift & angrenzende Spreads', () => {
  it('findet die zugehörige Bildunterschrift und angrenzende Spreads', () => {
    const imgBlock = SAMPLE_PAGE_40.blocks.find((b): b is ImageBlock => b.type === 'image');
    expect(imgBlock).toBeDefined();
    expect(findCaptionForImage(SAMPLE_PAGE_40, imgBlock!, 'de')).toBe(
      'Bild 99: Fiktives Testschema'
    );
    expect(findCaptionForImage(SAMPLE_PAGE_40, imgBlock!, 'lt')).toBe(
      '99 pav.: Fiktyvi testinė schema'
    );

    const pages = getAvailablePages(SAMPLE_MANIFEST_40_42);
    expect(getAdjacentSpread(pages, 40, true, 'next')).toEqual({
      left: 42,
      right: null,
      pages: [42],
    });
    expect(getAdjacentSpread(pages, 40, true, 'prev')).toBeNull();
    expect(getAdjacentSpread(pages, 40, false, 'next')).toEqual({
      left: 41,
      right: null,
      pages: [41],
      isCover: false,
    });
  });
});
