import {
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { IconClose } from '../components/Icons';
import { ImageLabelOverlay } from '../components/ImageBlockView';
import type { BookPage, ImageBlock, Language, TextBlock } from '../types/book';
import { useUiStore } from '../ui/uiStore';
import { READER_STRINGS } from './readerStrings';

export const LIGHTBOX_MIN_ZOOM = 1;
export const LIGHTBOX_MAX_ZOOM = 6;
export const LIGHTBOX_DOUBLE_TAP_ZOOM = 2.5;

export interface ZoomState {
  scale: number;
  tx: number;
  ty: number;
}

export interface ZoomBounds {
  contentWidth: number;
  contentHeight: number;
  viewportWidth: number;
  viewportHeight: number;
}

export const INITIAL_ZOOM_STATE: ZoomState = {
  scale: 1,
  tx: 0,
  ty: 0,
};

function clampZoom(scale: number, min = LIGHTBOX_MIN_ZOOM, max = LIGHTBOX_MAX_ZOOM): number {
  if (!Number.isFinite(scale)) return min;
  return Math.min(max, Math.max(min, scale));
}

function clampPan(
  tx: number,
  ty: number,
  scale: number,
  bounds: ZoomBounds
): { tx: number; ty: number } {
  if (!Number.isFinite(scale) || scale <= 1.001) {
    return { tx: 0, ty: 0 };
  }
  const maxTx = Math.max(0, (bounds.contentWidth * scale - bounds.viewportWidth) / 2);
  const maxTy = Math.max(0, (bounds.contentHeight * scale - bounds.viewportHeight) / 2);
  const safeTx = Number.isFinite(tx) ? Math.min(maxTx, Math.max(-maxTx, tx)) : 0;
  const safeTy = Number.isFinite(ty) ? Math.min(maxTy, Math.max(-maxTy, ty)) : 0;
  return { tx: safeTx, ty: safeTy };
}

function zoomAtPoint(
  current: ZoomState,
  nextScale: number,
  focalX: number,
  focalY: number,
  bounds: ZoomBounds
): ZoomState {
  const scale = clampZoom(nextScale);
  if (scale <= 1.001) {
    return INITIAL_ZOOM_STATE;
  }
  const ratio = scale / Math.max(0.01, current.scale);
  const rawTx = focalX - (focalX - current.tx) * ratio;
  const rawTy = focalY - (focalY - current.ty) * ratio;
  const pan = clampPan(rawTx, rawTy, scale, bounds);
  return { scale, tx: pan.tx, ty: pan.ty };
}

function zoomCenteredOnPoint(
  current: ZoomState,
  nextScale: number,
  tapX: number,
  tapY: number,
  bounds: ZoomBounds
): ZoomState {
  const scale = clampZoom(nextScale);
  if (scale <= 1.001) {
    return INITIAL_ZOOM_STATE;
  }
  const cx = (tapX - current.tx) / Math.max(0.01, current.scale);
  const cy = (tapY - current.ty) / Math.max(0.01, current.scale);
  const pan = clampPan(-cx * scale, -cy * scale, scale, bounds);
  return { scale, tx: pan.tx, ty: pan.ty };
}

function stepZoom(current: ZoomState, delta: number, bounds: ZoomBounds): ZoomState {
  return zoomAtPoint(current, current.scale + delta, 0, 0, bounds);
}

function joinCaptionSentences(block: TextBlock, lang: Language): string {
  return block.paragraphs
    .flatMap((p) => p.sentences.map((s) => s[lang].trim()))
    .filter(Boolean)
    .join(' ');
}

export function findCaptionForImage(
  pageData: BookPage,
  imageBlock: ImageBlock,
  lang: Language
): string | null {
  const captions = pageData.blocks.filter(
    (b): b is TextBlock => b.type === 'text' && b.role === 'caption'
  );
  if (captions.length === 0) {
    return imageBlock.alt?.[lang] ?? null;
  }

  const imgLeft = imageBlock.bbox.x;
  const imgRight = imageBlock.bbox.x + imageBlock.bbox.w;
  const imgBottom = imageBlock.bbox.y + imageBlock.bbox.h;

  const belowClose = captions
    .map((cap) => {
      const capLeft = cap.bbox.x;
      const capRight = cap.bbox.x + cap.bbox.w;
      const overlapX = Math.min(imgRight, capRight) - Math.max(imgLeft, capLeft);
      const dy = cap.bbox.y - imgBottom;
      return { cap, overlapX, dy };
    })
    .filter((entry) => entry.overlapX > 0.05 && entry.dy >= -0.02 && entry.dy <= 0.18)
    .sort((a, b) => a.dy - b.dy);

  if (belowClose.length > 0) {
    const text = joinCaptionSentences(belowClose[0].cap, lang);
    if (text) return text;
  }

  const imgCenterX = imageBlock.bbox.x + imageBlock.bbox.w / 2;
  const imgCenterY = imageBlock.bbox.y + imageBlock.bbox.h / 2;
  const nearest = [...captions].sort((a, b) => {
    const da = Math.hypot(
      a.bbox.x + a.bbox.w / 2 - imgCenterX,
      a.bbox.y + a.bbox.h / 2 - imgCenterY
    );
    const db = Math.hypot(
      b.bbox.x + b.bbox.w / 2 - imgCenterX,
      b.bbox.y + b.bbox.h / 2 - imgCenterY
    );
    return da - db;
  })[0];

  const nearestText = nearest ? joinCaptionSentences(nearest, lang) : '';
  return nearestText || imageBlock.alt?.[lang] || null;
}

export interface ImageLightboxProps {
  block: ImageBlock;
  src: string;
  caption: string | null;
  pageAspect: number;
  lang: Language;
  translateLabels: boolean;
  onClose: () => void;
}

export function ImageLightbox({
  block,
  src,
  caption,
  pageAspect,
  lang,
  translateLabels,
  onClose,
}: ImageLightboxProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const mediaBoxRef = useRef<HTMLDivElement>(null);

  const initialAspect =
    block.bbox.h > 0 ? (block.bbox.w * (pageAspect || 0.708)) / block.bbox.h : 1;

  const [mediaAspect, setMediaAspect] = useState(initialAspect);
  const [stageSize, setStageSize] = useState({ width: 800, height: 600 });
  const [zoom, setZoom] = useState<ZoomState>(INITIAL_ZOOM_STATE);
  const [gesturing, setGesturing] = useState(false);
  const [dismissOffset, setDismissOffset] = useState(0);

  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;

  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<{
    startDist: number;
    startScale: number;
    startMidX: number;
    startMidY: number;
    startZoom: ZoomState;
  } | null>(null);
  const panRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startTx: number;
    startTy: number;
    moved: boolean;
  } | null>(null);
  const dismissDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    active: boolean;
    moved: boolean;
  } | null>(null);
  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(null);
  const suppressBackdropClickRef = useRef(false);
  const wheelTimerRef = useRef<number | null>(null);

  const s = READER_STRINGS[lang];
  const darkMode = block.darkMode ?? 'keep';
  const showOverlays =
    lang === 'lt' && translateLabels && Array.isArray(block.labels) && block.labels.length > 0;

  useEffect(() => {
    useUiStore.getState().setOverlayActive(true);
    return () => {
      useUiStore.getState().setOverlayActive(false);
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = () => {
      setStageSize({
        width: el.clientWidth || window.innerWidth,
        height: el.clientHeight || window.innerHeight,
      });
    };
    update();
    if (typeof ResizeObserver !== 'undefined') {
      const obs = new ResizeObserver(update);
      obs.observe(el);
      return () => obs.disconnect();
    }
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  useEffect(() => {
    return () => {
      if (wheelTimerRef.current !== null) {
        window.clearTimeout(wheelTimerRef.current);
      }
    };
  }, []);

  const fittedSize = useMemo(() => {
    const padX = 32;
    const padY = 32;
    const availW = Math.max(160, stageSize.width - padX);
    const availH = Math.max(160, stageSize.height - padY);
    const ratio = mediaAspect > 0 ? mediaAspect : 1;
    let w = availW;
    let h = w / ratio;
    if (h > availH) {
      h = availH;
      w = h * ratio;
    }
    return { width: Math.round(w), height: Math.round(h) };
  }, [mediaAspect, stageSize.height, stageSize.width]);

  const getBounds = useCallback((): ZoomBounds => {
    return {
      contentWidth: fittedSize.width,
      contentHeight: fittedSize.height,
      viewportWidth: stageSize.width,
      viewportHeight: stageSize.height,
    };
  }, [fittedSize.height, fittedSize.width, stageSize.height, stageSize.width]);

  const toStageCoords = useCallback((clientX: number, clientY: number) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: clientX - (rect.left + rect.width / 2),
      y: clientY - (rect.top + rect.height / 2),
    };
  }, []);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = Math.exp(-e.deltaY * 0.003);
      const cur = zoomRef.current;
      const focal = toStageCoords(e.clientX, e.clientY);
      const next = zoomAtPoint(cur, cur.scale * factor, focal.x, focal.y, getBounds());
      setGesturing(true);
      setZoom(next);
      if (wheelTimerRef.current !== null) {
        window.clearTimeout(wheelTimerRef.current);
      }
      wheelTimerRef.current = window.setTimeout(() => {
        setGesturing(false);
      }, 160);
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (e.touches.length >= 2) {
        e.preventDefault();
      }
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    el.addEventListener('touchmove', handleTouchMove, { passive: false });
    return () => {
      el.removeEventListener('wheel', handleWheel);
      el.removeEventListener('touchmove', handleTouchMove);
    };
  }, [getBounds, toStageCoords]);

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'pen') return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button')) return;

    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 2) {
      const pts = [...pointersRef.current.values()];
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const mid = toStageCoords((pts[0].x + pts[1].x) / 2, (pts[0].y + pts[1].y) / 2);
      panRef.current = null;
      dismissDragRef.current = null;
      setDismissOffset(0);
      setGesturing(true);
      pinchRef.current = {
        startDist: Math.max(1, dist),
        startScale: zoomRef.current.scale,
        startMidX: mid.x,
        startMidY: mid.y,
        startZoom: zoomRef.current,
      };
      return;
    }

    if (pointersRef.current.size === 1) {
      if (zoomRef.current.scale > 1.01) {
        setGesturing(true);
        panRef.current = {
          pointerId: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          startTx: zoomRef.current.tx,
          startTy: zoomRef.current.ty,
          moved: false,
        };
      } else {
        dismissDragRef.current = {
          pointerId: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          active: false,
          moved: false,
        };
      }
    }
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pinchRef.current && pointersRef.current.size >= 2) {
      const pts = [...pointersRef.current.values()];
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const mid = toStageCoords((pts[0].x + pts[1].x) / 2, (pts[0].y + pts[1].y) / 2);
      const ratio = dist / pinchRef.current.startDist;
      const targetScale = pinchRef.current.startScale * ratio;

      const anchored = zoomAtPoint(
        pinchRef.current.startZoom,
        targetScale,
        pinchRef.current.startMidX,
        pinchRef.current.startMidY,
        getBounds()
      );
      const panned = clampPan(
        anchored.tx + (mid.x - pinchRef.current.startMidX),
        anchored.ty + (mid.y - pinchRef.current.startMidY),
        anchored.scale,
        getBounds()
      );
      setZoom({ scale: anchored.scale, tx: panned.tx, ty: panned.ty });
      return;
    }

    if (panRef.current && panRef.current.pointerId === e.pointerId) {
      const dx = e.clientX - panRef.current.startX;
      const dy = e.clientY - panRef.current.startY;
      if (Math.hypot(dx, dy) > 6) {
        panRef.current.moved = true;
      }
      const pan = clampPan(
        panRef.current.startTx + dx,
        panRef.current.startTy + dy,
        zoomRef.current.scale,
        getBounds()
      );
      setZoom((prev) => ({ ...prev, tx: pan.tx, ty: pan.ty }));
      return;
    }

    if (dismissDragRef.current && dismissDragRef.current.pointerId === e.pointerId) {
      const dx = e.clientX - dismissDragRef.current.startX;
      const dy = e.clientY - dismissDragRef.current.startY;
      if (Math.hypot(dx, dy) > 8) {
        dismissDragRef.current.moved = true;
      }
      if (!dismissDragRef.current.active && dy > 14 && Math.abs(dy) > Math.abs(dx) * 1.4) {
        dismissDragRef.current.active = true;
        setGesturing(true);
      }
      if (dismissDragRef.current.active) {
        setDismissOffset(Math.max(0, dy));
      }
    }
  };

  const handlePointerCancel = (e: ReactPointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) {
      pinchRef.current = null;
    }
    if (panRef.current?.pointerId === e.pointerId) {
      panRef.current = null;
    }
    if (dismissDragRef.current?.pointerId === e.pointerId) {
      dismissDragRef.current = null;
    }
    setDismissOffset(0);
    setGesturing(false);
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(e.pointerId);

    if (pinchRef.current && pointersRef.current.size < 2) {
      pinchRef.current = null;
      setGesturing(false);
      suppressBackdropClickRef.current = true;
      window.setTimeout(() => {
        suppressBackdropClickRef.current = false;
      }, 60);
    }

    if (panRef.current && panRef.current.pointerId === e.pointerId) {
      const moved = panRef.current.moved;
      panRef.current = null;
      setGesturing(false);
      if (moved) {
        suppressBackdropClickRef.current = true;
        window.setTimeout(() => {
          suppressBackdropClickRef.current = false;
        }, 60);
        return;
      }
    }

    if (dismissDragRef.current && dismissDragRef.current.pointerId === e.pointerId) {
      const drag = dismissDragRef.current;
      dismissDragRef.current = null;
      setGesturing(false);

      if (drag.active) {
        const dy = e.clientY - drag.startY;
        if (dy > 80) {
          onClose();
          return;
        }
        setDismissOffset(0);
        suppressBackdropClickRef.current = true;
        window.setTimeout(() => {
          suppressBackdropClickRef.current = false;
        }, 60);
        return;
      }

      const target = e.target as HTMLElement | null;
      if (!drag.moved && target?.closest('.lightbox-media-box')) {
        const now = Date.now();
        const prevTap = lastTapRef.current;
        if (
          prevTap &&
          now - prevTap.time <= 300 &&
          Math.hypot(e.clientX - prevTap.x, e.clientY - prevTap.y) <= 28
        ) {
          lastTapRef.current = null;
          const pt = toStageCoords(e.clientX, e.clientY);
          setZoom((cur) =>
            cur.scale > 1.15
              ? INITIAL_ZOOM_STATE
              : zoomCenteredOnPoint(cur, LIGHTBOX_DOUBLE_TAP_ZOOM, pt.x, pt.y, getBounds())
          );
          return;
        }
        lastTapRef.current = { time: now, x: e.clientX, y: e.clientY };
      }
    }
  };

  const handleStageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (suppressBackdropClickRef.current) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('.lightbox-media-box, button')) return;
    onClose();
  };

  const backdropFade = Math.max(0.25, 1 - dismissOffset / 360);

  const transformStyle: CSSProperties = {
    width: `${fittedSize.width}px`,
    height: `${fittedSize.height}px`,
    transform: `translate3d(${zoom.tx}px, ${zoom.ty + dismissOffset}px, 0) scale(${zoom.scale})`,
  };

  const content = (
    <div
      className="image-lightbox"
      role="dialog"
      aria-modal="true"
      aria-label={s.lightboxLabel}
      style={{ '--lightbox-backdrop-alpha': String(backdropFade) } as CSSProperties}
    >
      <div className="image-lightbox-topbar">
        <div className="image-lightbox-zoom-bar">
          <button
            type="button"
            className="lightbox-btn"
            aria-label={s.zoomOut}
            title={s.zoomOut}
            disabled={zoom.scale <= LIGHTBOX_MIN_ZOOM + 0.01}
            onClick={() => setZoom((cur) => stepZoom(cur, -0.5, getBounds()))}
          >
            −
          </button>
          <button
            type="button"
            className="lightbox-btn lightbox-btn--reset"
            onClick={() => setZoom(INITIAL_ZOOM_STATE)}
          >
            {Math.round(zoom.scale * 100)} %
          </button>
          <button
            type="button"
            className="lightbox-btn"
            aria-label={s.zoomIn}
            title={s.zoomIn}
            disabled={zoom.scale >= LIGHTBOX_MAX_ZOOM - 0.01}
            onClick={() => setZoom((cur) => stepZoom(cur, 0.5, getBounds()))}
          >
            +
          </button>
        </div>
        <button
          type="button"
          className="lightbox-btn lightbox-close-btn"
          aria-label={s.closeLightbox}
          title={s.closeLightbox}
          onClick={onClose}
        >
          <IconClose size={20} />
        </button>
      </div>

      <div
        ref={stageRef}
        className={
          zoom.scale > 1.01
            ? 'image-lightbox-stage image-lightbox-stage--zoomed'
            : 'image-lightbox-stage'
        }
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onClick={handleStageClick}
      >
        <div
          ref={mediaBoxRef}
          className={
            gesturing
              ? 'lightbox-media-box lightbox-media-box--gesturing'
              : 'lightbox-media-box'
          }
          data-kind={block.kind}
          data-dark-mode={darkMode}
          style={transformStyle}
        >
          <img
            src={src}
            alt={block.alt?.[lang] ?? ''}
            draggable={false}
            onLoad={(e) => {
              const img = e.currentTarget;
              if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                setMediaAspect(img.naturalWidth / img.naturalHeight);
              }
            }}
          />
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
      </div>

      {caption && <div className="image-lightbox-caption">{caption}</div>}
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
}
