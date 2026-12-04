import { describe, expect, it } from 'vitest';
import {
  classifySwipeAxis,
  computeSwipeProgress,
  computeVelocity,
  easeInOutCubic,
  isSwipePointerAllowed,
  resolveEdgeTapDirection,
  shouldCommitSwipe,
} from '../src/reader/swipeLogic';
import {
  BOOK_MAX_ZOOM,
  BOOK_MIN_ZOOM,
  clampPan,
  clampZoom,
  findCaptionForImage,
  INITIAL_ZOOM_STATE,
  LIGHTBOX_MAX_ZOOM,
  LIGHTBOX_MIN_ZOOM,
  stepZoom,
  zoomAtPoint,
  zoomCenteredOnPoint,
} from '../src/reader/zoomLogic';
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

  it('klassifiziert Achsen und fängt vertikale Gesten nicht ab', () => {
    expect(classifySwipeAxis(4, 5)).toBe('pending');
    expect(classifySwipeAxis(40, 10)).toBe('horizontal');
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

  it('entscheidet Blättern über >30 % Schwelle oder schnelle Velocity', () => {
    // > 30% commits even with zero velocity
    expect(
      shouldCommitSwipe({ progress: 0.31, velocityPxPerMs: 0, direction: 'next' })
    ).toBe(true);
    expect(
      shouldCommitSwipe({ progress: 0.31, velocityPxPerMs: 0, direction: 'prev' })
    ).toBe(true);

    // <= 30% with slow velocity springs back
    expect(
      shouldCommitSwipe({ progress: 0.3, velocityPxPerMs: -0.1, direction: 'next' })
    ).toBe(false);
    expect(
      shouldCommitSwipe({ progress: 0.25, velocityPxPerMs: 0.1, direction: 'prev' })
    ).toBe(false);

    // Fast flick commits even below 30% (above 5% progress)
    expect(
      shouldCommitSwipe({ progress: 0.12, velocityPxPerMs: -0.7, direction: 'next' })
    ).toBe(true);
    expect(
      shouldCommitSwipe({ progress: 0.12, velocityPxPerMs: 0.7, direction: 'prev' })
    ).toBe(true);

    // Flick back against turn direction cancels even above 30%
    expect(
      shouldCommitSwipe({ progress: 0.45, velocityPxPerMs: 0.8, direction: 'next' })
    ).toBe(false);
  });

  it('berechnet Velocity aus Samples und erkennt 12-%-Randtipps', () => {
    const v = computeVelocity([
      { x: 300, t: 100 },
      { x: 260, t: 140 },
      { x: 200, t: 180 },
    ]);
    expect(v).toBeCloseTo(-1.25);

    expect(resolveEdgeTapDirection(0.05)).toBe('prev');
    expect(resolveEdgeTapDirection(0.12)).toBe('prev');
    expect(resolveEdgeTapDirection(0.5)).toBeNull();
    expect(resolveEdgeTapDirection(0.88)).toBe('next');
    expect(resolveEdgeTapDirection(0.99)).toBe('next');

    expect(easeInOutCubic(0)).toBe(0);
    expect(easeInOutCubic(0.5)).toBe(0.5);
    expect(easeInOutCubic(1)).toBe(1);
  });
});

describe('zoomLogic & adjacent spread helper', () => {
  const bounds = {
    contentWidth: 800,
    contentHeight: 600,
    viewportWidth: 800,
    viewportHeight: 600,
  };

  it('begrenzt Buch-Zoom (1–4x) und Lightbox-Zoom (1–6x)', () => {
    expect(clampZoom(0.4, BOOK_MIN_ZOOM, BOOK_MAX_ZOOM)).toBe(1);
    expect(clampZoom(2.5, BOOK_MIN_ZOOM, BOOK_MAX_ZOOM)).toBe(2.5);
    expect(clampZoom(9, BOOK_MIN_ZOOM, BOOK_MAX_ZOOM)).toBe(4);
    expect(clampZoom(Number.NaN, BOOK_MIN_ZOOM, BOOK_MAX_ZOOM)).toBe(1);

    expect(clampZoom(0.2, LIGHTBOX_MIN_ZOOM, LIGHTBOX_MAX_ZOOM)).toBe(1);
    expect(clampZoom(5.5, LIGHTBOX_MIN_ZOOM, LIGHTBOX_MAX_ZOOM)).toBe(5.5);
    expect(clampZoom(12, LIGHTBOX_MIN_ZOOM, LIGHTBOX_MAX_ZOOM)).toBe(6);
  });

  it('begrenzt Pan bei 1x auf 0 und bei Zoom auf die Inhaltsgrenzen', () => {
    expect(clampPan(120, -80, 1, bounds)).toEqual({ tx: 0, ty: 0 });
    expect(clampPan(999, -999, 2, bounds)).toEqual({ tx: 400, ty: -300 });
    expect(clampPan(-150, 100, 2, bounds)).toEqual({ tx: -150, ty: 100 });
  });

  it('zoomt auf einen Punkt und zentriert bei Doppeltipp', () => {
    const zoomed = zoomAtPoint(INITIAL_ZOOM_STATE, 2, 100, -50, bounds);
    expect(zoomed.scale).toBe(2);
    expect(zoomed.tx).toBe(-100);
    expect(zoomed.ty).toBe(50);

    const centered = zoomCenteredOnPoint(INITIAL_ZOOM_STATE, 2.5, 120, 80, bounds);
    expect(centered.scale).toBe(2.5);
    expect(centered.tx).toBe(-300);
    expect(centered.ty).toBe(-200);

    const stepped = stepZoom(INITIAL_ZOOM_STATE, 10, bounds, BOOK_MIN_ZOOM, BOOK_MAX_ZOOM);
    expect(stepped.scale).toBe(4);
  });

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
