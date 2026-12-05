import {
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

const UNIFORM_ROLES = ['body', 'list', 'caption', 'infobox'];
import { UI_STRINGS } from '../i18n';
import '../styles/reader.css';
import type { BookPage, ImageBlock, Language, Sentence, ShapeBlock, Term } from '../types/book';
import { useUiStore } from '../ui/uiStore';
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

  useEffect(() => {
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

  // Einheitliche Schriftgröße je Seite: Fließtext-Blöcke, die AutoFit verkleinert hat, geben
  // die Größe für alle Fließtext-Blöcke der Seite vor (läuft nach den AutoFits der Kinder).
  useLayoutEffect(() => {
    const el = frameRef.current;
    if (!el || containerWidth === 0) return;
    const blocks = Array.from(
      el.querySelectorAll<HTMLElement>(UNIFORM_ROLES.map((r) => `[data-role="${r}"]`).join(','))
    );
    if (blocks.length < 2) return;
    const scales = blocks.map((b) => parseFloat(b.style.getPropertyValue('--autofit-scale')) || 1);
    const min = Math.min(...scales);
    if (min >= 1) return;
    for (const b of blocks) b.style.setProperty('--autofit-scale', String(min));
  }, [containerWidth, lang, pageData]);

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
