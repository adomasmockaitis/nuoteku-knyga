import {
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

import { UI_STRINGS } from '../i18n';
import '../styles/reader.css';
import type { BookPage, ImageBlock, Language, Sentence, ShapeBlock, Term } from '../types/book';
import { useUiStore } from '../ui/uiStore';
import { type FlowItem, layoutFlow } from '../utils/pageFlow';
import { ImageBlockView } from './ImageBlockView';
import { SvgBlockView } from './SvgBlockView';
import { COLOR_VAR, TextBlockView } from './TextBlockView';

export interface BookPageRendererProps {
  pageData: BookPage;
  assetUrls: Record<string, string>;
  pageAspect: number;
  lang: Language;
  translateLabels: boolean;
  activeSentenceId: string | null;
  activeTermKey: string | null;
  interactive?: boolean;
  onOpenImage?: (block: ImageBlock, src: string, pageData: BookPage) => void;
  onSelectTerm: (sentence: Sentence, term: Term, anchorEl: HTMLElement, termKey: string) => void;
  onSelectSentence: (sentence: Sentence, event: ReactMouseEvent<HTMLElement>) => void;
  onHoverTermStart?: (
    sentence: Sentence,
    term: Term,
    anchorEl: HTMLElement,
    termKey: string
  ) => void;
  onHoverTermEnd?: () => void;
}

// Fertige Seitenlayouts (Seite/Sprache/Breite), damit beim Blättern nichts neu gerechnet wird.
const flowCache = new Map<
  string,
  { scale: number; top: Record<string, number>; height: Record<string, number> }
>();
let fontsLoaded = false;

function renderShape(block: ShapeBlock) {
  const baseStyle: CSSProperties = {
    left: `${block.bbox.x * 100}%`,
    top: `${block.bbox.y * 100}%`,
    width: `${block.bbox.w * 100}%`,
    height: `${block.bbox.h * 100}%`,
  };

  if (block.shape === 'line') {
    const strokeColor =
      block.stroke && block.stroke !== 'none' ? COLOR_VAR[block.stroke] : 'var(--ink)';
    const strokeWidth = `${block.strokeWidth ?? 0.2}cqw`;
    const isHorizontal = block.bbox.w >= block.bbox.h;
    const style: CSSProperties = {
      ...baseStyle,
      borderTop: isHorizontal ? `${strokeWidth} solid ${strokeColor}` : undefined,
      borderLeft: !isHorizontal ? `${strokeWidth} solid ${strokeColor}` : undefined,
    };
    return (
      <div
        key={block.id}
        className="page-block page-shape-block page-shape-line"
        data-block-id={block.id}
        style={style}
        aria-hidden="true"
      />
    );
  }

  const style: CSSProperties = {
    ...baseStyle,
    backgroundColor: block.fill ? COLOR_VAR[block.fill] : 'transparent',
    border:
      block.stroke && block.stroke !== 'none'
        ? `${block.strokeWidth ?? 0.3}cqw solid ${COLOR_VAR[block.stroke]}`
        : undefined,
    borderRadius: block.shape === 'roundedRect' ? '1.2cqw' : undefined,
  };

  return (
    <div
      key={block.id}
      className="page-block page-shape-block"
      data-block-id={block.id}
      style={style}
      aria-hidden="true"
    />
  );
}

export function BookPageRenderer({
  pageData,
  assetUrls,
  pageAspect,
  lang,
  translateLabels,
  activeSentenceId,
  activeTermKey,
  interactive = true,
  onOpenImage,
  onSelectTerm,
  onSelectSentence,
  onHoverTermStart,
  onHoverTermEnd,
}: BookPageRendererProps) {
  const frameRef = useRef<HTMLElement>(null);
  const [containerWidth, setContainerWidth] = useState(0);
  const pageUnderlay = useUiStore((s) => s.pageUnderlay);
  const pageOverlay = useUiStore((s) => s.pageOverlay);
  const drawingMode = useUiStore((s) => s.drawingMode);

  // Breite synchron vor dem ersten Zeichnen messen, sonst erscheint die Seite kurz
  // ungelayoutet (Text springt beim Blättern groß/klein).
  useLayoutEffect(() => {
    const el = frameRef.current;
    if (!el) return;

    const measure = () => {
      setContainerWidth(el.clientWidth);
    };
    measure();

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver((entries) => {
        for (const entry of entries) {
          setContainerWidth(entry.contentRect.width);
        }
      });
      observer.observe(el);
      return () => observer.disconnect();
    }

    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  const [fontsTick, setFontsTick] = useState(fontsLoaded ? 1 : 0);
  useEffect(() => {
    if (fontsLoaded) return;
    let alive = true;
    document.fonts?.ready.then(() => {
      fontsLoaded = true;
      flowCache.clear();
      if (alive) setFontsTick((n) => n + 1);
    });
    return () => {
      alive = false;
    };
  }, []);

  // Seitenlayout: Blöcke rücken nach, wenn Text höher wird als im Buch (nie Überlappung).
  // Passt die Seite dann nicht mehr über die Fußzeile, wird die Schrift der Seite einheitlich
  // verkleinert (Binärsuche), bis alles passt.
  useLayoutEffect(() => {
    const frame = frameRef.current;
    if (!frame || containerWidth === 0) return;
    const H = frame.clientHeight;
    if (!H) return;
    const cacheKey = `${pageData.page}:${lang}:${Math.round(containerWidth / 4)}:${fontsTick > 0}`;
    const isChrome = (role?: string) => role === 'runningHead' || role === 'pageNumber';
    const els = new Map<string, HTMLElement>();
    for (const el of Array.from(frame.querySelectorAll<HTMLElement>(':scope > [data-block-id]'))) {
      els.set(el.dataset.blockId!, el);
    }
    const flowBlocks = pageData.blocks.filter(
      (b) => els.has(b.id) && !(b.type === 'text' && isChrome(b.role))
    );
    if (flowBlocks.length === 0) return;
    const footTop = pageData.blocks
      .filter((b) => b.type === 'text' && isChrome(b.role) && b.bbox.y > 0.8)
      .reduce((m, b) => Math.min(m, b.bbox.y), 1);
    const dataBottom = flowBlocks.reduce((m, b) => Math.max(m, b.bbox.y + b.bbox.h), 0);
    const limit = Math.max(footTop < 1 ? footTop - 0.014 : 0.99, dataBottom);

    const measure = (scale: number) => {
      frame.style.setProperty('--page-scale', String(scale));
      const items: FlowItem[] = flowBlocks.map((b) => ({
        id: b.id,
        kind: b.type,
        x: b.bbox.x,
        y: b.bbox.y,
        w: b.bbox.w,
        h: b.bbox.h,
        actualH: b.type === 'text' ? els.get(b.id)!.offsetHeight / H : b.bbox.h,
      }));
      return layoutFlow(items);
    };

    const apply = (scale: number, top: Record<string, number>, height: Record<string, number>) => {
      frame.style.setProperty('--page-scale', String(scale));
      for (const b of flowBlocks) {
        const el = els.get(b.id)!;
        el.style.top = `${top[b.id] * 100}%`;
        if (b.type === 'shape') el.style.height = `${height[b.id] * 100}%`;
      }
    };
    const cached = flowCache.get(cacheKey);
    if (cached) {
      apply(cached.scale, cached.top, cached.height);
      return;
    }

    let scale = 1;
    let result = measure(1);
    if (result.bottom > limit + 0.001) {
      let lo = 0.5;
      let hi = 1;
      for (let i = 0; i < 8; i++) {
        const mid = (lo + hi) / 2;
        if (measure(mid).bottom > limit + 0.001) hi = mid;
        else lo = mid;
      }
      scale = lo;
      result = measure(lo);
    }
    apply(scale, result.top, result.height);
    if (flowCache.size > 600) flowCache.clear();
    flowCache.set(cacheKey, { scale, top: result.top, height: result.height });
  }, [containerWidth, lang, pageData, fontsTick]);

  const t = UI_STRINGS[lang];
  const bgClass =
    pageData.background === 'tinted' ? 'page-frame page-frame--tinted' : 'page-frame';
  const imageInteractive = interactive && !drawingMode;

  return (
    <article
      ref={frameRef}
      className={bgClass}
      lang={lang}
      data-page={pageData.page}
      style={{ '--page-aspect': String(pageAspect || 0.708) } as CSSProperties}
      aria-label={pageData.chapter?.[lang] ?? `${t.pageLabel} ${pageData.page}`}
    >
      {pageUnderlay && (
        <div
          className="page-layer page-layer--underlay"
          data-page-layer="underlay"
          data-page={pageData.page}
        >
          {pageUnderlay(pageData.page)}
        </div>
      )}
      {pageData.blocks.map((block) => {
        if (block.type === 'shape') {
          return renderShape(block);
        }
        if (block.type === 'text') {
          return (
            <TextBlockView
              key={block.id}
              block={block}
              pageNumber={pageData.page}
              lang={lang}
              containerWidth={containerWidth}
              activeSentenceId={activeSentenceId}
              activeTermKey={activeTermKey}
              onSelectTerm={onSelectTerm}
              onSelectSentence={onSelectSentence}
              onHoverTermStart={onHoverTermStart}
              onHoverTermEnd={onHoverTermEnd}
            />
          );
        }
        if (block.type === 'image') {
          return (
            <ImageBlockView
              key={block.id}
              block={block}
              src={assetUrls[block.asset]}
              lang={lang}
              translateLabels={translateLabels}
              interactive={imageInteractive}
              onOpenLightbox={
                imageInteractive && onOpenImage
                  ? (imgBlock, imgSrc) => onOpenImage(imgBlock, imgSrc, pageData)
                  : undefined
              }
            />
          );
        }
        if (block.type === 'svg') {
          return (
            <SvgBlockView
              key={block.id}
              block={block}
              lang={lang}
              translateLabels={translateLabels}
            />
          );
        }
        return null;
      })}
      {pageOverlay && (
        <div
          className={
            drawingMode
              ? 'page-layer page-layer--overlay page-layer--drawing'
              : 'page-layer page-layer--overlay'
          }
          data-page-layer="overlay"
          data-page={pageData.page}
        >
          {pageOverlay(pageData.page)}
        </div>
      )}
    </article>
  );
}
