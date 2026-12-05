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

function mockStageRect(el: HTMLElement, width = 800, height = 1000) {
  vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({
    left: 0,
    top: 0,
    right: width,
    bottom: height,
    width,
    height,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  });
}

beforeEach(() => {
  useUiStore.setState({
    drawingMode: false,
    overlayActive: false,
    pageOverlay: null,
    pageUnderlay: null,
    chromeVisible: true,
    chromeLocked: false,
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

describe('PageView Gesten, Touch-Taps und Lightbox', () => {
  it('unterbindet Blättern und Bild-Lupe im drawingMode', async () => {
    useUiStore.setState({ drawingMode: true });

    const { container } = render(React.createElement(PageView));
    await act(async () => {
      await Promise.resolve();
    });

    const stage = container.querySelector('main.reader-stage') as HTMLElement;
    mockStageRect(stage);

    // Wischen im Zeichenmodus blättert nicht um
    fireEvent.pointerDown(stage, { pointerId: 1, pointerType: 'touch', clientX: 600, clientY: 400 });
    fireEvent.pointerMove(stage, { pointerId: 1, pointerType: 'touch', clientX: 150, clientY: 405 });
    fireEvent.pointerUp(stage, { pointerId: 1, pointerType: 'touch', clientX: 150, clientY: 405 });
    expect(useAppStore.getState().currentPage).toBe(40);

    // Rand-Tap (touch) im Zeichenmodus blättert nicht um
    fireEvent.pointerDown(stage, { pointerId: 2, pointerType: 'touch', clientX: 760, clientY: 400 });
    fireEvent.pointerUp(stage, { pointerId: 2, pointerType: 'touch', clientX: 760, clientY: 400 });
    expect(useAppStore.getState().currentPage).toBe(40);

    // Bild antippen im Zeichenmodus öffnet keine Lupe
    const imgBlock = container.querySelector('.page-image-block') as HTMLElement;
    fireEvent.pointerDown(imgBlock, { pointerId: 3, pointerType: 'touch', clientX: 200, clientY: 300 });
    fireEvent.pointerUp(imgBlock, { pointerId: 3, pointerType: 'touch', clientX: 200, clientY: 300 });
    fireEvent.click(imgBlock);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(useUiStore.getState().overlayActive).toBe(false);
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

  it('blättert bei Touch-Tap (pointerType touch) an den rechten/linken Rand und schaltet Leiste in der Mitte um', async () => {
    const setPageSpy = vi.spyOn(useAppStore.getState(), 'setCurrentPage');
    const { container } = render(React.createElement(PageView));
    await act(async () => {
      await Promise.resolve();
    });

    const stage = container.querySelector('main.reader-stage') as HTMLElement;
    mockStageRect(stage, 1000, 800);

    // Tap in die Mitte -> blendet Leiste aus
    expect(useUiStore.getState().chromeVisible).toBe(true);
    fireEvent.pointerDown(stage, { pointerId: 10, pointerType: 'touch', clientX: 500, clientY: 400 });
    fireEvent.pointerUp(stage, { pointerId: 10, pointerType: 'touch', clientX: 502, clientY: 401 });
    expect(useUiStore.getState().chromeVisible).toBe(false);
    expect(setPageSpy).not.toHaveBeenCalled();

    // Tap auf rechten Rand (äußere 18 %) -> blättert auf Seite 41
    fireEvent.pointerDown(stage, { pointerId: 11, pointerType: 'touch', clientX: 900, clientY: 400 });
    fireEvent.pointerUp(stage, { pointerId: 11, pointerType: 'touch', clientX: 900, clientY: 400 });
    expect(setPageSpy).toHaveBeenCalledWith(41);
    expect(useAppStore.getState().currentPage).toBe(41);

    await act(async () => {
      await Promise.resolve();
    });

    // Tap auf linken Rand -> blättert zurück auf Seite 40
    fireEvent.pointerDown(stage, { pointerId: 12, pointerType: 'touch', clientX: 80, clientY: 400 });
    fireEvent.pointerUp(stage, { pointerId: 12, pointerType: 'touch', clientX: 80, clientY: 400 });
    expect(setPageSpy).toHaveBeenCalledWith(40);
    expect(useAppStore.getState().currentPage).toBe(40);
  });

  it('öffnet Bild-Lightbox per Touch-Tap ohne Bewegung (auch ohne click), setzt overlayActive und schließt per Esc', async () => {
    useAppStore.setState({ lang: 'lt', translateLabels: true });
    const { container } = render(React.createElement(PageView));
    await act(async () => {
      await Promise.resolve();
    });

    const stage = container.querySelector('main.reader-stage') as HTMLElement;
    mockStageRect(stage, 1000, 800);

    const imgBlock = container.querySelector('.page-image-block') as HTMLElement;
    expect(imgBlock.getAttribute('role')).toBe('button');

    // Touch-Tap nur per pointerDown + pointerUp (wie auf Android bei fehlendem synthetischen click)
    fireEvent.pointerDown(imgBlock, { pointerId: 21, pointerType: 'touch', clientX: 100, clientY: 300 });
    fireEvent.pointerUp(imgBlock, { pointerId: 21, pointerType: 'touch', clientX: 101, clientY: 301 });

    // Kein Umblättern ausgelöst, aber Lightbox offen
    expect(useAppStore.getState().currentPage).toBe(40);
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
    mockStageRect(spread, 500, 700);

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

  it('federt bei pointercancel während horizontalem Wischen zurück und blättert nicht um', async () => {
    let rafId = 0;
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      rafId += 1;
      cb((typeof performance !== 'undefined' ? performance.now() : Date.now()) + 10000);
      return rafId;
    });

    const { container } = render(React.createElement(PageView));
    await act(async () => {
      await Promise.resolve();
    });

    const stage = container.querySelector('main.reader-stage') as HTMLElement;
    const spread = container.querySelector('.book-spread') as HTMLElement;
    mockStageRect(spread, 500, 700);

    fireEvent.pointerDown(stage, { pointerId: 5, pointerType: 'touch', clientX: 400, clientY: 300 });
    fireEvent.pointerMove(stage, { pointerId: 5, pointerType: 'touch', clientX: 150, clientY: 302 });
    expect(container.querySelector('.page-turn-stage')).not.toBeNull();

    await act(async () => {
      fireEvent.pointerCancel(stage, { pointerId: 5, pointerType: 'touch', clientX: 150, clientY: 302 });
    });

    expect(useAppStore.getState().currentPage).toBe(40);
    expect(container.querySelector('.page-turn-stage')).toBeNull();
  });
});
