import {
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  useLayoutEffect,
  useRef,
} from 'react';
import { READER_STRINGS } from '../reader/readerStrings';
import { isSwipePointerAllowed, isTapGesture } from '../reader/swipeLogic';
import type { DrawingLabel, ImageBlock, Language } from '../types/book';

export interface ImageLabelOverlayProps {
  label: DrawingLabel;
  lang: Language;
  darkMode: NonNullable<ImageBlock['darkMode']>;
}

export function ImageLabelOverlay({ label, lang, darkMode }: ImageLabelOverlayProps) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || el.clientWidth === 0 || el.clientHeight === 0) return;

    let scale = 1;
    el.style.setProperty('--label-scale', '1');
    while (
      (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1) &&
      scale > 0.45
    ) {
      scale = Math.max(0.45, Number((scale - 0.05).toFixed(2)));
      el.style.setProperty('--label-scale', String(scale));
    }
  }, [label.bbox, label.fontSize, label.lt, label.de, lang]);

  // Schriftgröße aus der gemessenen Höhe der gedruckten Beschriftung (cqh = % der Bildhöhe),
  // damit alle Labels einheitlich so groß wirken wie im Buch. Die Fläche wird etwas größer
  // als das deutsche Wort angelegt (Padding), damit es sicher verdeckt ist; längerer LT-Text
  // darf nach rechts wachsen (bis 1,8-fache Breite) und wird erst dann verkleinert.
  const pad = 0.12; // relativ zur Label-Höhe
  const style = {
    left: `calc(${label.bbox.x * 100}% - ${label.bbox.h * pad * 100}cqh)`,
    top: `calc(${label.bbox.y * 100}% - ${label.bbox.h * pad * 100}cqh)`,
    minWidth: `calc(${label.bbox.w * 100}% + ${label.bbox.h * pad * 200}cqh)`,
    maxWidth: `calc(${label.bbox.w * 180}% + ${label.bbox.h * pad * 200}cqh)`,
    width: 'max-content',
    height: `calc(${label.bbox.h * 100}% + ${label.bbox.h * pad * 200}cqh)`,
    whiteSpace: 'nowrap',
    fontSize: `calc(${label.bbox.h * 82}cqh * var(--label-scale, 1))`,
    textAlign: label.align ?? 'left',
    justifyContent:
      label.align === 'center'
        ? 'center'
        : label.align === 'right'
          ? 'flex-end'
          : 'flex-start',
    transform: label.rotate ? `rotate(${label.rotate}deg)` : undefined,
  } as CSSProperties;

  return (
    <div
      ref={ref}
      className={
        darkMode === 'plate' ? 'image-label-overlay image-label-overlay--plate' : 'image-label-overlay'
      }
      data-label-id={label.id}
      style={style}
    >
      <span>{lang === 'lt' ? label.lt : label.de}</span>
    </div>
  );
}

export interface ImageBlockViewProps {
  block: ImageBlock;
  src?: string;
  lang: Language;
  translateLabels: boolean;
  interactive?: boolean;
  onOpenLightbox?: (block: ImageBlock, src: string) => void;
}

export function ImageBlockView({
  block,
  src,
  lang,
  translateLabels,
  interactive = true,
  onOpenLightbox,
}: ImageBlockViewProps) {
  const tapStartRef = useRef<{ pointerId: number; x: number; y: number; time: number } | null>(null);
  const suppressClickUntilRef = useRef(0);

  if (!src) return null;

  const darkMode = block.darkMode ?? 'keep';
  const showOverlays =
    lang === 'lt' && translateLabels && Array.isArray(block.labels) && block.labels.length > 0;
  const canZoom = interactive && typeof onOpenLightbox === 'function';

  const style: CSSProperties = {
    left: `${block.bbox.x * 100}%`,
    top: `${block.bbox.y * 100}%`,
    width: `${block.bbox.w * 100}%`,
    height: `${block.bbox.h * 100}%`,
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!canZoom) return;
    if (!isSwipePointerAllowed(e.pointerType)) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    tapStartRef.current = {
      pointerId: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      time: Date.now(),
    };
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const start = tapStartRef.current;
    if (!start || start.pointerId !== e.pointerId) return;
    tapStartRef.current = null;
    if (!canZoom) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    const dt = Date.now() - start.time;
    if (isTapGesture(dx, dy, dt)) {
      suppressClickUntilRef.current = Date.now() + 200;
      onOpenLightbox(block, src);
    }
  };

  const handlePointerCancel = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (tapStartRef.current?.pointerId === e.pointerId) {
      tapStartRef.current = null;
    }
  };

  return (
    <div
      className={
        canZoom ? 'page-block page-image-block page-image-block--zoomable' : 'page-block page-image-block'
      }
      data-block-id={block.id}
      data-kind={block.kind}
      data-dark-mode={darkMode}
      style={style}
      role={canZoom ? 'button' : undefined}
      tabIndex={canZoom ? 0 : undefined}
      aria-label={canZoom ? (block.alt?.[lang] || READER_STRINGS[lang].openImage) : undefined}
      onPointerDown={canZoom ? handlePointerDown : undefined}
      onPointerUp={canZoom ? handlePointerUp : undefined}
      onPointerCancel={canZoom ? handlePointerCancel : undefined}
      onClick={
        canZoom
          ? (e) => {
              e.stopPropagation();
              if (Date.now() < suppressClickUntilRef.current) return;
              onOpenLightbox(block, src);
            }
          : undefined
      }
      onKeyDown={
        canZoom
          ? (e: ReactKeyboardEvent<HTMLDivElement>) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                e.stopPropagation();
                onOpenLightbox(block, src);
              }
            }
          : undefined
      }
    >
      <img src={src} alt={block.alt?.[lang] ?? ''} draggable={false} />
      {showOverlays && (
        <div className="image-labels-layer">
          {block.labels!.map((label) => (
            <ImageLabelOverlay
              key={label.id}
              label={label}
              lang={lang}
              darkMode={darkMode}
            />
          ))}
        </div>
      )}
    </div>
  );
}
