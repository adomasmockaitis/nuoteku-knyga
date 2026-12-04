// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BookPageRenderer } from '../src/components/BookPageRenderer';
import { PageView } from '../src/components/PageView';
import { pageCache } from '../src/crypto/pageCache';
import { useAppStore } from '../src/store/useAppStore';
import type { BookPage } from '../src/types/book';
import { useUiStore } from '../src/ui/uiStore';
import { SAMPLE_GLOSSARY, SAMPLE_MANIFEST_40_42, SAMPLE_PAGE_40 } from './fixtures/sampleBook';

const SAMPLE_PAGE_41: BookPage = {
  ...SAMPLE_PAGE_40,
  page: 41,
  printedNumber: '41',
  side: 'right',
  blocks: [
    {
      id: 'b1-41',
      type: 'text',
      role: 'heading',
      bbox: { x: 0.08, y: 0.1, w: 0.84, h: 0.06 },
      paragraphs: [
        {
          sentences: [
            {
              id: 'p041-b1-s1',
              de: 'Seite 41 Testinhalt',
              lt: '41 puslapio testas',
            },
          ],
        },
      ],
    },
  ],
};

const SAMPLE_PAGE_42: BookPage = {
  ...SAMPLE_PAGE_40,
  page: 42,
  printedNumber: '42',
  side: 'left',
  blocks: [
    {
      id: 'b1-42',
      type: 'text',
      role: 'heading',
      bbox: { x: 0.08, y: 0.1, w: 0.84, h: 0.06 },
      paragraphs: [
        {
          sentences: [
            {
              id: 'p042-b1-s1',
              de: 'Seite 42 Testinhalt',
              lt: '42 puslapio testas',
            },
          ],
        },
      ],
    },
  ],
};

const MOCK_PAGES: Record<number, { page: BookPage; assetUrls: Record<string, string> }> = {
  40: { page: SAMPLE_PAGE_40, assetUrls: { 'img/p040_schema.png': 'blob:mock-p040' } },
  41: { page: SAMPLE_PAGE_41, assetUrls: {} },
  42: { page: SAMPLE_PAGE_42, assetUrls: {} },
};

beforeEach(() => {
  useUiStore.setState({
    drawingMode: false,
    overlayActive: false,
    pageOverlay: null,
    pageUnderlay: null,
  });

  useAppStore.setState({
    initialized: true,
    lang: 'de',
    theme: 'white',
    layoutMode: 'single',
    translateLabels: true,
    currentPage: 40,
    pageNotice: null,
    cryptoKey: {} as CryptoKey,
    manifest: SAMPLE_MANIFEST_40_42,
    glossary: SAMPLE_GLOSSARY,
  });

  vi.spyOn(pageCache, 'getCached').mockImplementation((p) => MOCK_PAGES[p]);
  vi.spyOn(pageCache, 'getOrLoad').mockImplementation(async (_m, p) => {
    const entry = MOCK_PAGES[p];
    if (!entry) throw new Error(`Missing mock page ${p}`);
    return entry;
  });
  vi.spyOn(pageCache, 'preload').mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('BookPageRenderer pageUnderlay & pageOverlay', () => {
  it('ruft pageUnderlay(page) unter dem Inhalt und pageOverlay(page) über dem Inhalt auf', () => {
    const underlaySpy = vi.fn((page: number) =>
      React.createElement('div', { 'data-testid': `underlay-${page}` }, `U-${page}`)
    );
    const overlaySpy = vi.fn((page: number) =>
      React.createElement('div', { 'data-testid': `overlay-${page}` }, `O-${page}`)
    );

    useUiStore.getState().setPageLayers({ underlay: underlaySpy, overlay: overlaySpy });

    const { container } = render(
      React.createElement(BookPageRenderer, {
        pageData: SAMPLE_PAGE_40,
        assetUrls: { 'img/p040_schema.png': 'blob:mock-p040' },
        pageAspect: 0.708,
        lang: 'de',
        translateLabels: true,
        activeSentenceId: null,
        activeTermKey: null,
        onSelectTerm: () => {},
        onSelectSentence: () => {},
      })
    );

    expect(underlaySpy).toHaveBeenCalledWith(40);
    expect(overlaySpy).toHaveBeenCalledWith(40);

    const article = container.querySelector('article.page-frame');
    expect(article).not.toBeNull();

    const children = [...article!.children];
    expect(children[0].classList.contains('page-layer--underlay')).toBe(true);
    expect(children[children.length - 1].classList.contains('page-layer--overlay')).toBe(true);
    expect(screen.getByTestId('underlay-40').textContent).toBe('U-40');
    expect(screen.getByTestId('overlay-40').textContent).toBe('O-40');
  });
});

describe('PageView Schnittstelle, Blättern, Zoom und Lightbox', () => {
  it('unterbindet Blättern, Bild-Lupe und Doppeltipp-Zoom im drawingMode', async () => {
    useUiStore.setState({ drawingMode: true });

    const { container } = render(React.createElement(PageView));
    await act(async () => {
      await Promise.resolve();
    });

    const stage = container.querySelector('main.reader-stage') as HTMLElement;
    const spread = container.querySelector('.book-spread') as HTMLElement;
    vi.spyOn(stage, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      right: 800,
      bottom: 1000,
      width: 800,
      height: 1000,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    vi.spyOn(spread, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      right: 800,
      bottom: 1000,
      width: 800,
      height: 1000,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    // Horizontal swipe in drawingMode must NOT turn page
    fireEvent.pointerDown(stage, { pointerId: 1, pointerType: 'touch', clientX: 600, clientY: 400 });
    fireEvent.pointerMove(stage, { pointerId: 1, pointerType: 'touch', clientX: 150, clientY: 405 });
    fireEvent.pointerUp(stage, { pointerId: 1, pointerType: 'touch', clientX: 150, clientY: 405 });
    expect(useAppStore.getState().currentPage).toBe(40);

    // Outer 12% edge tap in drawingMode must NOT turn page
    fireEvent.click(spread, { clientX: 760, clientY: 400 });
    expect(useAppStore.getState().currentPage).toBe(40);

    // Clicking image in drawingMode must NOT open lightbox
    const imgBlock = container.querySelector('.page-image-block') as HTMLElement;
    fireEvent.click(imgBlock);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(useUiStore.getState().overlayActive).toBe(false);

    // Double tap in drawingMode must NOT zoom
    fireEvent.pointerUp(stage, { pointerId: 2, pointerType: 'touch', clientX: 400, clientY: 400 });
    fireEvent.pointerUp(stage, { pointerId: 2, pointerType: 'touch', clientX: 400, clientY: 400 });
    expect(container.querySelector('.zoom-controls')).toBeNull();
  });

  it('ignoriert Tastatur-Blättern wenn overlayActive true ist', async () => {
    useUiStore.setState({ overlayActive: true });
    render(React.createElement(PageView));
    await act(async () => {
      await Promise.resolve();
    });

    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(useAppStore.getState().currentPage).toBe(40);
  });

  it('öffnet Bild-Lightbox mit DE/LT Labels & Caption, setzt overlayActive und schließt per Esc', async () => {
    useAppStore.setState({ lang: 'lt', translateLabels: true });
    const { container } = render(React.createElement(PageView));
    await act(async () => {
      await Promise.resolve();
    });

    const imgBlock = container.querySelector('.page-image-block') as HTMLElement;
    expect(imgBlock.getAttribute('role')).toBe('button');

    fireEvent.click(imgBlock);

    expect(useUiStore.getState().overlayActive).toBe(true);
    const dialog = screen.getByRole('dialog');
    expect(dialog.classList.contains('image-lightbox')).toBe(true);
    expect(dialog.querySelector('.image-label-overlay')?.textContent).toBe('Įtekėjimas');
    expect(dialog.querySelector('.image-lightbox-caption')?.textContent).toBe(
      '99 pav.: Fiktyvi testinė schema'
    );

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(useUiStore.getState().overlayActive).toBe(false);
  });

  it('zeigt Zoom-Buttons beim Zoomen (Strg+Mausrad) und setzt per Einpassen zurück', async () => {
    const { container } = render(React.createElement(PageView));
    await act(async () => {
      await Promise.resolve();
    });

    const stage = container.querySelector('main.reader-stage') as HTMLElement;
    expect(container.querySelector('.zoom-controls')).toBeNull();

    // Ctrl + Wheel zoom in
    fireEvent.wheel(stage, { deltaY: -180, ctrlKey: true, clientX: 400, clientY: 300 });
    expect(container.querySelector('.zoom-controls')).not.toBeNull();

    const fitBtn = screen.getByRole('button', { name: 'Einpassen' });
    fireEvent.click(fitBtn);
    expect(container.querySelector('.zoom-controls')).toBeNull();
  });

  it('blättert bei horizontalem Wischen >30% und ruft Page-Layer in der Animation auf', async () => {
    let rafId = 0;
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      rafId += 1;
      cb((typeof performance !== 'undefined' ? performance.now() : Date.now()) + 10000);
      return rafId;
    });

    const underlaySpy = vi.fn((page: number) =>
      React.createElement('div', null, `U-${page}`)
    );
    const overlaySpy = vi.fn((page: number) =>
      React.createElement('div', null, `O-${page}`)
    );
    useUiStore.getState().setPageLayers({ underlay: underlaySpy, overlay: overlaySpy });

    const { container } = render(React.createElement(PageView));
    await act(async () => {
      await Promise.resolve();
    });

    const stage = container.querySelector('main.reader-stage') as HTMLElement;
    const spread = container.querySelector('.book-spread') as HTMLElement;
    vi.spyOn(spread, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      right: 500,
      bottom: 700,
      width: 500,
      height: 700,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    // Swipe left 200px on 500px width -> 40% (> 30% threshold) -> advances to page 41
    fireEvent.pointerDown(stage, { pointerId: 1, pointerType: 'touch', clientX: 400, clientY: 300 });
    fireEvent.pointerMove(stage, { pointerId: 1, pointerType: 'touch', clientX: 200, clientY: 302 });
    expect(container.querySelector('.page-turn-stage')).not.toBeNull();

    await act(async () => {
      fireEvent.pointerUp(stage, { pointerId: 1, pointerType: 'touch', clientX: 200, clientY: 302 });
    });

    expect(useAppStore.getState().currentPage).toBe(41);
    expect(underlaySpy).toHaveBeenCalledWith(40);
    expect(underlaySpy).toHaveBeenCalledWith(41);
    expect(overlaySpy).toHaveBeenCalledWith(40);
    expect(overlaySpy).toHaveBeenCalledWith(41);
  });
});
