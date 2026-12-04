import { type PointerEvent as ReactPointerEvent, useEffect, useMemo, useRef } from 'react';
import { useAppStore } from '../store/useAppStore';
import { useUiStore } from '../ui/uiStore';
import { NotesSvg } from './NotesSvg';
import {
  DEFAULT_PAGE_ASPECT,
  findHitStrokeIds,
  isPenEraserEvent,
  isPointerAllowed,
  normalizePointerPoint,
} from './strokeMath';
import { MARKER_WIDTH, type Stroke, type StrokeTool } from './types';
import { useNotesStore } from './useNotesStore';

export interface NotesLayerProps {
  page: number;
  kind: StrokeTool;
}

const EMPTY_STROKES: Stroke[] = [];

function createStrokeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `st-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

export function NotesLayer({ page, kind }: NotesLayerProps) {
  const drawingMode = useUiStore((s) => s.drawingMode);
  const pageAspect = useAppStore((s) => s.manifest?.pageAspect ?? DEFAULT_PAGE_ASPECT);
  const allowTouchDrawing = useAppStore((s) => s.allowTouchDrawing);

  const pageStrokes = useNotesStore((s) => s.strokesByPage[page] ?? EMPTY_STROKES);
  const liveStroke = useNotesStore((s) => s.liveStroke);
  const ensurePageLoaded = useNotesStore((s) => s.ensurePageLoaded);

  const activePointerIdRef = useRef<number | null>(null);
  const modeRef = useRef<'draw' | 'erase' | null>(null);
  const eraseSnapshotRef = useRef<Stroke[] | null>(null);
  const liveStrokeRef = useRef<Stroke | null>(null);

  useEffect(() => {
    void ensurePageLoaded(page);
  }, [ensurePageLoaded, page]);

  const strokesToRender = useMemo(() => {
    if (liveStroke && liveStroke.page === page && liveStroke.stroke.tool === kind) {
      return [...pageStrokes, liveStroke.stroke];
    }
    return pageStrokes;
  }, [pageStrokes, liveStroke, page, kind]);

  if (kind === 'marker') {
    return (
      <div className="notes-layer notes-layer--underlay notes-layer--marker" aria-hidden="true">
        <NotesSvg strokes={strokesToRender} kind="marker" pageAspect={pageAspect} />
      </div>
    );
  }

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!drawingMode) return;
    if (!isPointerAllowed(e.pointerType, allowTouchDrawing)) {
      return;
    }
    const eraserActive = isPenEraserEvent(e);
    if (e.pointerType === 'mouse' && e.button !== 0 && !eraserActive) {
      return;
    }
    if (activePointerIdRef.current !== null) {
      return;
    }

    e.stopPropagation();
    e.preventDefault();

    activePointerIdRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if synthetic event in tests does not support pointer capture
    }

    const store = useNotesStore.getState();
    store.setActivePage(page);

    const rect = e.currentTarget.getBoundingClientRect();
    const point = normalizePointerPoint(e.clientX, e.clientY, e.pressure, rect, e.pointerType);

    if (eraserActive || store.tool === 'eraser') {
      modeRef.current = 'erase';
      const current = store.strokesByPage[page] ?? EMPTY_STROKES;
      eraseSnapshotRef.current = current;
      const hits = findHitStrokeIds(point[0], point[1], current, pageAspect);
      if (hits.length > 0) {
        store.eraseStrokesLive(page, hits);
      }
      return;
    }

    modeRef.current = 'draw';
    const tool: StrokeTool = store.tool === 'marker' ? 'marker' : 'pen';
    const newStroke: Stroke = {
      id: createStrokeId(),
      tool,
      color: tool === 'marker' ? store.markerColor : store.penColor,
      width: tool === 'marker' ? MARKER_WIDTH : store.penWidth,
      points: [point],
      createdAt: new Date().toISOString(),
    };
    liveStrokeRef.current = newStroke;
    store.setLiveStroke({ page, stroke: newStroke });
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!drawingMode || e.pointerId !== activePointerIdRef.current) return;
    e.stopPropagation();
    e.preventDefault();

    const rect = e.currentTarget.getBoundingClientRect();
    const native = e.nativeEvent;
    const coalesced =
      typeof native.getCoalescedEvents === 'function' ? native.getCoalescedEvents() : [];
    const samples = coalesced.length > 0 ? coalesced : [native];
    const store = useNotesStore.getState();

    if (modeRef.current === 'erase') {
      for (const sample of samples) {
        const pt = normalizePointerPoint(
          sample.clientX,
          sample.clientY,
          sample.pressure,
          rect,
          sample.pointerType || e.pointerType
        );
        const current = useNotesStore.getState().strokesByPage[page] ?? EMPTY_STROKES;
        const hits = findHitStrokeIds(pt[0], pt[1], current, pageAspect);
        if (hits.length > 0) {
          store.eraseStrokesLive(page, hits);
        }
      }
      return;
    }

    if (modeRef.current === 'draw' && liveStrokeRef.current) {
      const nextPoints = [...liveStrokeRef.current.points];
      let added = false;
      for (const sample of samples) {
        const pt = normalizePointerPoint(
          sample.clientX,
          sample.clientY,
          sample.pressure,
          rect,
          sample.pointerType || e.pointerType
        );
        const last = nextPoints[nextPoints.length - 1];
        if (!last || Math.abs(pt[0] - last[0]) > 0.0002 || Math.abs(pt[1] - last[1]) > 0.0002) {
          nextPoints.push(pt);
          added = true;
        }
      }
      if (added) {
        const updated: Stroke = { ...liveStrokeRef.current, points: nextPoints };
        liveStrokeRef.current = updated;
        store.setLiveStroke({ page, stroke: updated });
      }
    }
  };

  const finishPointer = (e: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
    if (e.pointerId !== activePointerIdRef.current) return;
    e.stopPropagation();
    activePointerIdRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release errors
    }

    const store = useNotesStore.getState();
    const mode = modeRef.current;
    modeRef.current = null;

    if (mode === 'erase') {
      const snapshot = eraseSnapshotRef.current;
      eraseSnapshotRef.current = null;
      if (snapshot) {
        store.commitEraseSession(page, snapshot);
      }
      return;
    }

    if (mode === 'draw') {
      const finished = liveStrokeRef.current;
      liveStrokeRef.current = null;
      if (finished && !cancelled) {
        store.addStroke(page, finished);
      } else {
        store.setLiveStroke(null);
      }
    }
  };

  return (
    <div
      className={
        drawingMode
          ? 'notes-layer notes-layer--overlay notes-layer--drawing'
          : 'notes-layer notes-layer--overlay'
      }
      data-notes-page={page}
      onContextMenu={drawingMode ? (e) => e.preventDefault() : undefined}
      onPointerDown={drawingMode ? handlePointerDown : undefined}
      onPointerMove={drawingMode ? handlePointerMove : undefined}
      onPointerUp={drawingMode ? (e) => finishPointer(e, false) : undefined}
      onPointerCancel={drawingMode ? (e) => finishPointer(e, true) : undefined}
    >
      <NotesSvg strokes={strokesToRender} kind="pen" pageAspect={pageAspect} />
    </div>
  );
}
