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
import {
  IconClose,
  IconMore,
  IconPen,
  IconRedo,
  IconUndo,
} from '../components/Icons';
import { ImageLabelOverlay } from '../components/ImageBlockView';
import { UI_STRINGS } from '../i18n';
import { NotesSvg } from '../notes/NotesSvg';
import { NotesToolbar } from '../notes/NotesToolbar';
import {
  findHitStrokeIds,
  isPenEraserEvent,
  isPointerAllowed,
} from '../notes/strokeMath';
import { MARKER_WIDTH, type Stroke, type StrokeTool } from '../notes/types';
import { useNotesStore } from '../notes/useNotesStore';
import { useAppStore } from '../store/useAppStore';
import type { BookPage, ImageBlock, Language, TextBlock } from '../types/book';
import { useUiStore } from '../ui/uiStore';
import {
  computeContainedImageRect,
  computeLightboxEraserRadius,
  computeLightboxStrokeWidth,
  computeLightboxSvgViewBox,
  lightboxClientToPagePoint,
  strokeIntersectsRect,
} from './lightboxCoords';
import { READER_STRINGS } from './readerStrings';

export const LIGHTBOX_MIN_ZOOM = 1;
export const LIGHTBOX_MAX_ZOOM = 6;
export const LIGHTBOX_DOUBLE_TAP_ZOOM = 2.5;

const EMPTY_STROKES: Stroke[] = [];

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

function createStrokeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `st-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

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
  pageNumber?: number;
  block: ImageBlock;
  src: string;
  caption: string | null;
  pageAspect: number;
  lang: Language;
  translateLabels: boolean;
  onClose: () => void;
}

export function ImageLightbox({
  pageNumber = 0,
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
  const mediaCanvasRef = useRef<HTMLDivElement>(null);
  const moreAnchorRef = useRef<HTMLDivElement>(null);

  const initialAspect =
    block.bbox.h > 0 ? (block.bbox.w * (pageAspect || 0.708)) / block.bbox.h : 1;

  const [mediaAspect, setMediaAspect] = useState(initialAspect);
  const [stageSize, setStageSize] = useState({ width: 800, height: 600 });
  const [zoom, setZoom] = useState<ZoomState>(INITIAL_ZOOM_STATE);
  const [gesturing, setGesturing] = useState(false);
  const [dismissOffset, setDismissOffset] = useState(0);
  const [lightboxDrawing, setLightboxDrawing] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  const allowTouchDrawing = useAppStore((s) => s.allowTouchDrawing);
  const setAllowTouchDrawing = useAppStore((s) => s.setAllowTouchDrawing);

  const pageStrokes = useNotesStore((s) => s.strokesByPage[pageNumber] ?? EMPTY_STROKES);
  const liveStroke = useNotesStore((s) => s.liveStroke);
  const historyByPage = useNotesStore((s) => s.historyByPage);
  const ensurePageLoaded = useNotesStore((s) => s.ensurePageLoaded);
  const undo = useNotesStore((s) => s.undo);
  const redo = useNotesStore((s) => s.redo);

  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const lightboxDrawingRef = useRef(lightboxDrawing);
  lightboxDrawingRef.current = lightboxDrawing;

  // Zeichen-Zustand für S Pen / Touch in der Lupe
  const drawPointerRef = useRef<{
    pointerId: number;
    pointerType: string;
    mode: 'draw' | 'erase';
    eraseSnapshot: Stroke[] | null;
    liveStroke: Stroke | null;
  } | null>(null);

  // Gesten-Zustand (Zoom/Pan/Dismiss mit Fingern)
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
  const t = UI_STRINGS[lang];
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
    void ensurePageLoaded(pageNumber);
  }, [ensurePageLoaded, pageNumber]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (moreOpen) {
          setMoreOpen(false);
          return;
        }
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [moreOpen, onClose]);

  useEffect(() => {
    if (!moreOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (moreAnchorRef.current && !moreAnchorRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [moreOpen]);

  useEffect(() => {
    if (!lightboxDrawing) {
      setMoreOpen(false);
      if (drawPointerRef.current) {
        drawPointerRef.current = null;
        useNotesStore.getState().setLiveStroke(null);
      }
    }
  }, [lightboxDrawing]);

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

  const effectiveImageRect = useMemo(
    () => computeContainedImageRect(block.bbox, pageAspect, mediaAspect),
    [block.bbox, mediaAspect, pageAspect]
  );

  const svgViewBox = useMemo(
    () => computeLightboxSvgViewBox(effectiveImageRect, pageAspect),
    [effectiveImageRect, pageAspect]
  );

  const visibleStrokes = useMemo(() => {
    const combined =
      liveStroke && liveStroke.page === pageNumber
        ? [...pageStrokes, liveStroke.stroke]
        : pageStrokes;
    return combined.filter((st) => strokeIntersectsRect(st, effectiveImageRect, pageAspect));
  }, [effectiveImageRect, liveStroke, pageAspect, pageNumber, pageStrokes]);

  const pageHistory = historyByPage[pageNumber];
  const canUndo = (pageHistory?.past.length ?? 0) > 0;
  const canRedo = (pageHistory?.future.length ?? 0) > 0;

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

  const convertClientToPagePoint = useCallback(
    (clientX: number, clientY: number, pressure: number, pointerType: string) => {
      const stageRect = stageRef.current?.getBoundingClientRect();
      const stageCenterX = stageRect ? stageRect.left + stageRect.width / 2 : stageSize.width / 2;
      const stageCenterY = stageRect ? stageRect.top + stageRect.height / 2 : stageSize.height / 2;
      const canvasEl = mediaCanvasRef.current;
      const mediaWidth = canvasEl && canvasEl.clientWidth > 0 ? canvasEl.clientWidth : fittedSize.width;
      const mediaHeight = canvasEl && canvasEl.clientHeight > 0 ? canvasEl.clientHeight : fittedSize.height;

      return lightboxClientToPagePoint({
        clientX,
        clientY,
        pressure,
        pointerType,
        stageCenterX,
        stageCenterY,
        mediaWidth,
        mediaHeight,
        imageAspect: mediaAspect,
        zoom: zoomRef.current,
        effectiveImageRect,
      });
    },
    [effectiveImageRect, fittedSize.height, fittedSize.width, mediaAspect, stageSize.height, stageSize.width]
  );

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

  const abortActiveDraw = useCallback(() => {
    const active = drawPointerRef.current;
    if (!active) return;
    drawPointerRef.current = null;
    if (active.mode === 'draw') {
      useNotesStore.getState().setLiveStroke(null);
    } else if (active.mode === 'erase' && active.eraseSnapshot) {
      // Unvollständigen Touch-Radierversuch sauber zurückrollen
      const current = useNotesStore.getState().strokesByPage[pageNumber] ?? EMPTY_STROKES;
      if (current.length !== active.eraseSnapshot.length) {
        useNotesStore.getState().commitEraseSession(pageNumber, active.eraseSnapshot);
      }
    }
  }, [pageNumber]);

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, .notes-toolbar')) return;

    const pointerTypeStr: string = e.pointerType;
    const isPenOrEraser = pointerTypeStr === 'pen' || pointerTypeStr === 'eraser';
    const drawingActive = lightboxDrawingRef.current;

    if (drawingActive && isPointerAllowed(e.pointerType, allowTouchDrawing)) {
      const eraserActive = isPenEraserEvent(e);
      if (e.pointerType === 'mouse' && e.button !== 0 && !eraserActive) return;

      // Bei Touch mit aktiviertem Fingerzeichnen Finger für möglichen 2-Finger-Pinch vormerken
      if (!isPenOrEraser && e.pointerType === 'touch') {
        pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (pointersRef.current.size >= 2) {
          abortActiveDraw();
          const pts = [...pointersRef.current.values()];
          const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
          const mid = toStageCoords((pts[0].x + pts[1].x) / 2, (pts[0].y + pts[1].y) / 2);
          panRef.current = null;
          dismissDragRef.current = null;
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
      }

      if (drawPointerRef.current !== null) return;

      const mapped = convertClientToPagePoint(e.clientX, e.clientY, e.pressure, e.pointerType);
      if (!mapped.inside) {
        return;
      }

      e.stopPropagation();
      e.preventDefault();
      try {
        e.currentTarget.setPointerCapture?.(e.pointerId);
      } catch {
        // Synthetische Events in Tests unterstützen ggf. kein setPointerCapture
      }

      const store = useNotesStore.getState();
      store.setActivePage(pageNumber);

      if (eraserActive || store.tool === 'eraser') {
        const current = store.strokesByPage[pageNumber] ?? EMPTY_STROKES;
        const radius = computeLightboxEraserRadius(effectiveImageRect.w, zoomRef.current.scale);
        drawPointerRef.current = {
          pointerId: e.pointerId,
          pointerType: e.pointerType,
          mode: 'erase',
          eraseSnapshot: current,
          liveStroke: null,
        };
        const hits = findHitStrokeIds(
          mapped.point[0],
          mapped.point[1],
          current,
          pageAspect,
          radius
        );
        if (hits.length > 0) {
          store.eraseStrokesLive(pageNumber, hits);
        }
        return;
      }

      const tool: StrokeTool = store.tool === 'marker' ? 'marker' : 'pen';
      const baseWidth = tool === 'marker' ? MARKER_WIDTH : store.penWidth;
      const strokeWidth = computeLightboxStrokeWidth(
        baseWidth,
        effectiveImageRect.w,
        zoomRef.current.scale
      );
      const newStroke: Stroke = {
        id: createStrokeId(),
        tool,
        color: tool === 'marker' ? store.markerColor : store.penColor,
        width: strokeWidth,
        points: [mapped.point],
        createdAt: new Date().toISOString(),
      };
      drawPointerRef.current = {
        pointerId: e.pointerId,
        pointerType: e.pointerType,
        mode: 'draw',
        eraseSnapshot: null,
        liveStroke: newStroke,
      };
      store.setLiveStroke({ page: pageNumber, stroke: newStroke });
      return;
    }

    // Im Nicht-Zeichenmodus bzw. mit Fingern während S-Pen-Zeichenmodus:
    // S-Pen löst kein Zoom/Pan/Dismiss aus
    if (isPenOrEraser) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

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
      } else if (!drawingActive) {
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
    if (pointersRef.current.has(e.pointerId)) {
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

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

    const activeDraw = drawPointerRef.current;
    if (activeDraw && activeDraw.pointerId === e.pointerId) {
      e.stopPropagation();
      e.preventDefault();
      const native = e.nativeEvent;
      const coalesced =
        typeof native.getCoalescedEvents === 'function' ? native.getCoalescedEvents() : [];
      const samples = coalesced.length > 0 ? coalesced : [native];
      const store = useNotesStore.getState();

      if (activeDraw.mode === 'erase') {
        const radius = computeLightboxEraserRadius(effectiveImageRect.w, zoomRef.current.scale);
        for (const sample of samples) {
          const mapped = convertClientToPagePoint(
            sample.clientX,
            sample.clientY,
            sample.pressure,
            sample.pointerType || e.pointerType
          );
          if (!mapped.inside) continue;
          const current = useNotesStore.getState().strokesByPage[pageNumber] ?? EMPTY_STROKES;
          const hits = findHitStrokeIds(
            mapped.point[0],
            mapped.point[1],
            current,
            pageAspect,
            radius
          );
          if (hits.length > 0) {
            store.eraseStrokesLive(pageNumber, hits);
          }
        }
        return;
      }

      if (activeDraw.mode === 'draw' && activeDraw.liveStroke) {
        const nextPoints = [...activeDraw.liveStroke.points];
        let added = false;
        for (const sample of samples) {
          const mapped = convertClientToPagePoint(
            sample.clientX,
            sample.clientY,
            sample.pressure,
            sample.pointerType || e.pointerType
          );
          const last = nextPoints[nextPoints.length - 1];
          const pt = mapped.point;
          if (!last || Math.abs(pt[0] - last[0]) > 0.0001 || Math.abs(pt[1] - last[1]) > 0.0001) {
            nextPoints.push(pt);
            added = true;
          }
        }
        if (added) {
          const updated: Stroke = { ...activeDraw.liveStroke, points: nextPoints };
          activeDraw.liveStroke = updated;
          store.setLiveStroke({ page: pageNumber, stroke: updated });
        }
      }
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
    if (drawPointerRef.current?.pointerId === e.pointerId) {
      abortActiveDraw();
      try {
        if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignorieren
      }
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

    if (drawPointerRef.current && drawPointerRef.current.pointerId === e.pointerId) {
      const active = drawPointerRef.current;
      drawPointerRef.current = null;
      e.stopPropagation();
      try {
        if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignorieren
      }
      const store = useNotesStore.getState();
      if (active.mode === 'erase') {
        if (active.eraseSnapshot) {
          store.commitEraseSession(pageNumber, active.eraseSnapshot);
        }
      } else if (active.mode === 'draw') {
        if (active.liveStroke) {
          store.addStroke(pageNumber, active.liveStroke);
        } else {
          store.setLiveStroke(null);
        }
      }
      return;
    }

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
    if (suppressBackdropClickRef.current || lightboxDrawing) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('.lightbox-media-box, button, .notes-toolbar')) return;
    onClose();
  };

  const backdropFade = Math.max(0.25, 1 - dismissOffset / 360);

  const transformStyle: CSSProperties = {
    width: `${fittedSize.width}px`,
    height: `${fittedSize.height}px`,
    transform: `translate3d(${zoom.tx}px, ${zoom.ty + dismissOffset}px, 0) scale(${zoom.scale})`,
  };

  const stageClasses = [
    'image-lightbox-stage',
    zoom.scale > 1.01 ? 'image-lightbox-stage--zoomed' : '',
    lightboxDrawing ? 'image-lightbox-stage--drawing' : '',
  ]
    .filter(Boolean)
    .join(' ');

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

        <div className="image-lightbox-actions">
          {lightboxDrawing ? (
            <div className="image-lightbox-draw-bar">
              <button
                type="button"
                className="lightbox-btn"
                aria-label={t.undo}
                title={t.undo}
                disabled={!canUndo}
                onClick={() => undo(pageNumber)}
              >
                <IconUndo size={20} />
              </button>
              <button
                type="button"
                className="lightbox-btn"
                aria-label={t.redo}
                title={t.redo}
                disabled={!canRedo}
                onClick={() => redo(pageNumber)}
              >
                <IconRedo size={20} />
              </button>

              <div className="popover-anchor" ref={moreAnchorRef}>
                <button
                  type="button"
                  className={`lightbox-btn${moreOpen ? ' lightbox-btn--active' : ''}`}
                  aria-label={t.moreButton}
                  title={t.moreButton}
                  aria-expanded={moreOpen}
                  aria-haspopup="menu"
                  onClick={() => setMoreOpen((prev) => !prev)}
                >
                  <IconMore size={20} />
                </button>

                {moreOpen && (
                  <div
                    className="hig-popover hig-popover--right hig-menu notes-more-popover"
                    role="menu"
                    aria-label={t.moreButton}
                  >
                    <label className="hig-switch-row">
                      <span>{t.allowTouchDrawing}</span>
                      <span className="hig-switch">
                        <input
                          type="checkbox"
                          checked={allowTouchDrawing}
                          onChange={(e) => setAllowTouchDrawing(e.target.checked)}
                        />
                        <span className="hig-switch-track" aria-hidden="true" />
                      </span>
                    </label>
                  </div>
                )}
              </div>

              <button
                type="button"
                className="lightbox-btn lightbox-btn--done"
                aria-label={s.lightboxStopDraw}
                title={s.lightboxStopDraw}
                onClick={() => setLightboxDrawing(false)}
              >
                {t.done}
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="lightbox-btn lightbox-draw-btn"
              aria-label={s.lightboxDraw}
              title={s.lightboxDraw}
              aria-pressed={false}
              onClick={() => setLightboxDrawing(true)}
            >
              <IconPen size={20} />
            </button>
          )}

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
      </div>

      <div
        ref={stageRef}
        className={stageClasses}
        onContextMenu={lightboxDrawing ? (e) => e.preventDefault() : undefined}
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
          <div ref={mediaCanvasRef} className="lightbox-media-canvas">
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
            <div className="lightbox-notes-layer notes-layer--marker" aria-hidden="true">
              <NotesSvg
                strokes={visibleStrokes}
                kind="marker"
                pageAspect={pageAspect}
                viewBox={svgViewBox}
                clipOverflow
              />
            </div>
            <div className="lightbox-notes-layer" aria-hidden="true">
              <NotesSvg
                strokes={visibleStrokes}
                kind="pen"
                pageAspect={pageAspect}
                viewBox={svgViewBox}
                clipOverflow
              />
            </div>
          </div>
        </div>
      </div>

      {lightboxDrawing ? (
        <NotesToolbar visible className="notes-toolbar--lightbox" />
      ) : (
        caption && <div className="image-lightbox-caption">{caption}</div>
      )}
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
}
