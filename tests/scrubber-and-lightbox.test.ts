// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BottomBar } from '../src/components/BottomBar';
import { pageCache } from '../src/crypto/pageCache';
import { useNotesStore } from '../src/notes/useNotesStore';
import { ImageLightbox } from '../src/reader/ImageLightbox';
import {
  computeContainedBoxSize,
  computeContainedImageRect,
  computeLightboxStrokeWidth,
  computeLightboxSvgViewBox,
  lightboxClientToImageUV,
  lightboxClientToPagePoint,
  strokeIntersectsRect,
} from '../src/reader/lightboxCoords';
import {
  findChapterForPage,
  getScrubberRange,
  pageToProgress,
  positionToPage,
} from '../src/reader/scrubberLogic';
import { useAppStore } from '../src/store/useAppStore';
import type { ImageBlock } from '../src/types/book';
import { useUiStore } from '../src/ui/uiStore';
import { SAMPLE_MANIFEST_40_42, SAMPLE_MANIFEST_GAPS, SAMPLE_PAGE_40 } from './fixtures/sampleBook';

describe('Scrubber reine Funktionen', () => {
  it('rechnet Positionen entlang des Tracks präzise in Seitenzahlen um', () => {
    expect(positionToPage(0, 0, 500, 1, 135)).toBe(1);
    expect(positionToPage(500, 0, 500, 1, 135)).toBe(135);
    expect(positionToPage(250, 0, 500, 1, 135)).toBe(68);
    expect(positionToPage(-40, 100, 400, 0, 100)).toBe(0);
    expect(positionToPage(700, 100, 400, 0, 100)).toBe(100);
    expect(positionToPage(200, 100, 0, 5, 10)).toBe(5);
    expect(positionToPage(200, 100, 400, 40, 40)).toBe(40);
  });

  it('ermittelt Scrubber-Bereich, Fortschritt und Kapitel aus Manifest/TOC', () => {
    const manifest135 = { ...SAMPLE_MANIFEST_40_42, pageCount: 135 };
    expect(getScrubberRange(manifest135)).toEqual({
      minPage: 1,
      maxPage: 135,
      totalPages: 135,
    });
    expect(getScrubberRange(SAMPLE_MANIFEST_GAPS)).toEqual({
      minPage: 0,
      maxPage: 42,
      totalPages: 42,
    });

    expect(pageToProgress(1, 1, 135)).toBe(0);
    expect(pageToProgress(135, 1, 135)).toBe(1);
    expect(pageToProgress(68, 1, 135)).toBeCloseTo(0.5, 4);

    const toc = [
      { page: 1, titleDe: 'Einleitung', titleLt: 'Įvadas', level: 0 },
      { page: 40, titleDe: 'Biologische Reinigung', titleLt: 'Biologinis valymas', level: 0 },
    ];
    expect(findChapterForPage(41, toc, undefined, 'de')).toBe('Biologische Reinigung');
    expect(findChapterForPage(41, toc, undefined, 'lt')).toBe('Biologinis valymas');
    expect(findChapterForPage(40, toc, 'Eigenes Kapitel', 'de')).toBe('Eigenes Kapitel');
  });
});

describe('Lupen-Koordinaten-Umrechnung (Zoom, Pan & Letterboxing)', () => {
  it('berechnet die effektive Bildfläche bei vertikalem und horizontalem Letterboxing', () => {
    const block = { x: 0.1, y: 0.2, w: 0.5, h: 0.5 };
    // pageAspect = 0.708 -> boxAspect = (0.5 * 0.708) / 0.5 = 0.708
    const exact = computeContainedImageRect(block, 0.708, 0.708);
    expect(exact).toEqual(block);

    // Breiteres Bild (imageAspect = 1.416 = 2 * 0.708) -> vertikales Letterboxing
    const wide = computeContainedImageRect(block, 0.708, 1.416);
    expect(wide.x).toBeCloseTo(0.1);
    expect(wide.w).toBeCloseTo(0.5);
    expect(wide.h).toBeCloseTo(0.25);
    expect(wide.y).toBeCloseTo(0.325);

    // Höheres Bild (imageAspect = 0.354 = 0.5 * 0.708) -> horizontales Pillarbox
    const tall = computeContainedImageRect(block, 0.708, 0.354);
    expect(tall.y).toBeCloseTo(0.2);
    expect(tall.h).toBeCloseTo(0.5);
    expect(tall.w).toBeCloseTo(0.25);
    expect(tall.x).toBeCloseTo(0.225);

    expect(computeContainedBoxSize(400, 400, 2)).toEqual({ width: 400, height: 200 });
  });

  it('rechnet Lupen-Punkte inkl. Zoom, Pan und Letterboxing präzise in Seitenkoordinaten um', () => {
    const block = { x: 0.1, y: 0.2, w: 0.5, h: 0.5 };
    const effective = computeContainedImageRect(block, 0.708, 1.416); // x:0.1..0.6, y:0.325..0.575

    // Ohne Zoom/Pan, genau in der Mitte der Stage
    const centerUv = lightboxClientToImageUV({
      clientX: 400,
      clientY: 300,
      stageCenterX: 400,
      stageCenterY: 300,
      mediaWidth: 400,
      mediaHeight: 400,
      imageAspect: 1.416,
      zoom: { scale: 1, tx: 0, ty: 0 },
    });
    expect(centerUv.inside).toBe(true);
    expect(centerUv.u).toBeCloseTo(0.5);
    expect(centerUv.v).toBeCloseTo(0.5);

    // Mit Zoom = 2 und Pan tx = 40, ty = -20:
    // Punkt bei stageCenter + (40, -20) liegt exakt in der Bildmitte (u=0.5, v=0.5)
    const zoomedCenter = lightboxClientToPagePoint({
      clientX: 440,
      clientY: 280,
      pressure: 0.75,
      pointerType: 'pen',
      stageCenterX: 400,
      stageCenterY: 300,
      mediaWidth: 400,
      mediaHeight: 282.485,
      imageAspect: 1.416,
      zoom: { scale: 2, tx: 40, ty: -20 },
      effectiveImageRect: effective,
    });
    expect(zoomedCenter.inside).toBe(true);
    expect(zoomedCenter.point[0]).toBeCloseTo(0.35, 4);
    expect(zoomedCenter.point[1]).toBeCloseTo(0.45, 4);
    expect(zoomedCenter.point[2]).toBe(0.75);

    // Oben-links Ecke des gezoomten Bildes bei scale = 2, tx = 40, ty = -20:
    // contained = 400 x (400/1.416 = 282.4858) -> halbe Größe = 200, 141.2429
    // Bei scale=2: clientX = 400 + 40 - 200*2 = 40, clientY = 300 - 20 - 141.2429*2 = -2.4858
    const topLeft = lightboxClientToPagePoint({
      clientX: 40,
      clientY: 300 - 20 - (400 / 1.416),
      pressure: 0.5,
      pointerType: 'pen',
      stageCenterX: 400,
      stageCenterY: 300,
      mediaWidth: 400,
      mediaHeight: 400 / 1.416,
      imageAspect: 1.416,
      zoom: { scale: 2, tx: 40, ty: -20 },
      effectiveImageRect: effective,
    });
    expect(topLeft.inside).toBe(true);
    expect(topLeft.point[0]).toBeCloseTo(0.1, 3);
    expect(topLeft.point[1]).toBeCloseTo(0.325, 3);
  });

  it('skaliert Strichbreite proportional zur Bildgröße und zum Zoom, und berechnet viewBox/Schnittmenge', () => {
    const w1 = computeLightboxStrokeWidth(0.005, 0.5, 1);
    const w2 = computeLightboxStrokeWidth(0.005, 0.5, 2);
    expect(w1).toBeCloseTo(0.0025);
    expect(w2).toBeCloseTo(0.00125);

    const vb = computeLightboxSvgViewBox({ x: 0.1, y: 0.2, w: 0.5, h: 0.25 }, 0.5);
    expect(vb).toBe('100.000 400.000 500.000 500.000');

    expect(
      strokeIntersectsRect(
        {
          id: 'in',
          tool: 'pen',
          color: '#000',
          width: 0.005,
          points: [[0.2, 0.3, 0.5]],
          createdAt: '',
        },
        { x: 0.1, y: 0.2, w: 0.4, h: 0.4 }
      )
    ).toBe(true);
    expect(
      strokeIntersectsRect(
        {
          id: 'out',
          tool: 'pen',
          color: '#000',
          width: 0.005,
          points: [[0.9, 0.9, 0.5]],
          createdAt: '',
        },
        { x: 0.1, y: 0.2, w: 0.4, h: 0.4 }
      )
    ).toBe(false);
  });
});

describe('BottomBar & ImageLightbox Zeichenmodus (jsdom)', () => {
  beforeEach(() => {
    useNotesStore.getState().resetForTests();
    useUiStore.setState({
      drawingMode: false,
      overlayActive: false,
      nextPageTransition: 'turn',
    });
    useAppStore.setState({
      initialized: true,
      lang: 'de',
      theme: 'white',
      layoutMode: 'single',
      translateLabels: true,
      allowTouchDrawing: false,
      currentPage: 41,
      pageNotice: null,
      manifest: { ...SAMPLE_MANIFEST_40_42, pageCount: 135 },
      cryptoKey: null,
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('zeigt Seitentext in DE/LT, Doppelseite, wird im Zeichenmodus gedimmt und springt per Scrubber mit Crossfade', () => {
    const { container, rerender } = render(React.createElement(BottomBar));
    expect(screen.getByText('Seite 41 von 135')).toBeDefined();

    useAppStore.setState({ lang: 'lt' });
    rerender(React.createElement(BottomBar));
    expect(screen.getByText('41 psl. iš 135')).toBeDefined();

    useAppStore.setState({ lang: 'de', layoutMode: 'double', currentPage: 40 });
    rerender(React.createElement(BottomBar));
    expect(screen.getByText('Seiten 40–41 von 135')).toBeDefined();

    // Im Zeichenmodus sichtbar, aber gedimmt/deaktiviert
    useUiStore.getState().setDrawingMode(true);
    rerender(React.createElement(BottomBar));
    const footer = container.querySelector('footer.bottom-bar');
    expect(footer?.classList.contains('bottom-bar--disabled')).toBe(true);
    useUiStore.getState().setDrawingMode(false);
    useAppStore.setState({ layoutMode: 'single', currentPage: 42 });
    rerender(React.createElement(BottomBar));

    // Scrubben auf Track -> zeigt Vorschau-Karte und springt beim Loslassen von 42 auf 40 mit fade
    const transitionSpy = vi.spyOn(useUiStore.getState(), 'setNextPageTransition');
    vi.spyOn(pageCache, 'getCached').mockImplementation((p) =>
      p === 40 ? { page: SAMPLE_PAGE_40, assetUrls: {} } : undefined
    );
    const slider = screen.getByRole('slider', { name: 'Seitenauswahl' });
    vi.spyOn(slider, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      right: 500,
      bottom: 44,
      width: 500,
      height: 44,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    // 40 / 134 -> ca. 146 px auf 500 px Track -> Ziel Seite 40
    const targetX = ((40 - 1) / (135 - 1)) * 500;
    fireEvent.pointerDown(slider, { pointerId: 1, pointerType: 'touch', clientX: targetX, clientY: 22 });
    expect(container.querySelector('.scrubber-preview-card')).not.toBeNull();
    expect(screen.getByText('Fiktives Testkapitel')).toBeDefined();

    fireEvent.pointerUp(slider, { pointerId: 1, pointerType: 'touch', clientX: targetX, clientY: 22 });
    expect(container.querySelector('.scrubber-preview-card')).toBeNull();
    expect(useAppStore.getState().currentPage).toBe(40);
    expect(transitionSpy).toHaveBeenCalledWith('fade');
    expect(useUiStore.getState().nextPageTransition).toBe('fade');
  });

  it('ermöglicht S-Pen-Zeichnen in der ImageLightbox mit Palm Rejection, Rückgängig und Seitenkoordinaten-Speicherung', () => {
    const imgBlock = SAMPLE_PAGE_40.blocks.find((b): b is ImageBlock => b.type === 'image')!;
    render(
      React.createElement(ImageLightbox, {
        pageNumber: 40,
        block: imgBlock,
        src: 'blob:mock-p040',
        caption: 'Bild 99',
        pageAspect: 0.708,
        lang: 'de',
        translateLabels: true,
        onClose: () => {},
      })
    );

    // Zeichenmodus in der Lupe aktivieren
    fireEvent.click(screen.getByRole('button', { name: 'Zeichnen' }));
    expect(screen.getByRole('toolbar')).toBeDefined();

    const stage = document.querySelector('.image-lightbox-stage') as HTMLElement;
    vi.spyOn(stage, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      right: 800,
      bottom: 600,
      width: 800,
      height: 600,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    // Finger-Touch bei allowTouchDrawing=false malt nicht
    fireEvent.pointerDown(stage, { pointerId: 1, pointerType: 'touch', clientX: 400, clientY: 300 });
    fireEvent.pointerMove(stage, { pointerId: 1, pointerType: 'touch', clientX: 420, clientY: 320 });
    fireEvent.pointerUp(stage, { pointerId: 1, pointerType: 'touch', clientX: 420, clientY: 320 });
    expect(useNotesStore.getState().strokesByPage[40]).toBeUndefined();

    // S Pen malt genau auf dem vergrößerten Bild und speichert in Seitenkoordinaten auf Seite 40
    fireEvent.pointerDown(stage, {
      pointerId: 2,
      pointerType: 'pen',
      pressure: 0.7,
      clientX: 400,
      clientY: 300,
    });
    fireEvent.pointerMove(stage, {
      pointerId: 2,
      pointerType: 'pen',
      pressure: 0.8,
      clientX: 440,
      clientY: 320,
    });
    fireEvent.pointerUp(stage, {
      pointerId: 2,
      pointerType: 'pen',
      pressure: 0.8,
      clientX: 440,
      clientY: 320,
    });

    const saved = useNotesStore.getState().strokesByPage[40];
    expect(saved).toHaveLength(1);
    const centerExpectedX = imgBlock.bbox.x + imgBlock.bbox.w / 2;
    const centerExpectedY = imgBlock.bbox.y + imgBlock.bbox.h / 2;
    expect(saved[0].points[0][0]).toBeCloseTo(centerExpectedX, 3);
    expect(saved[0].points[0][1]).toBeCloseTo(centerExpectedY, 3);
    // Strichbreite proportional dünner als auf der ganzen Seite
    expect(saved[0].width).toBeLessThan(0.005);

    // Rückgängig in der Lupe entfernt den Strich
    fireEvent.click(screen.getByRole('button', { name: 'Rückgängig' }));
    expect(useNotesStore.getState().strokesByPage[40]).toBeUndefined();
  });
});
