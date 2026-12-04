import { useEffect, useMemo, useState } from 'react';
import { UI_STRINGS } from '../i18n';
import { useAppStore } from '../store/useAppStore';
import { useUiStore } from '../ui/uiStore';
import { getAvailablePages, getSpreadForPage } from '../utils/pagination';
import { MARKER_COLORS, PEN_COLORS, PEN_WIDTHS, type Stroke } from './types';
import { useNotesStore } from './useNotesStore';

const EMPTY_STROKES: Stroke[] = [];

export function NotesToolbar() {
  const drawingMode = useUiStore((s) => s.drawingMode);
  const setDrawingMode = useUiStore((s) => s.setDrawingMode);

  const lang = useAppStore((s) => s.lang);
  const manifest = useAppStore((s) => s.manifest);
  const currentPage = useAppStore((s) => s.currentPage);
  const layoutMode = useAppStore((s) => s.layoutMode);
  const allowTouchDrawing = useAppStore((s) => s.allowTouchDrawing);
  const setAllowTouchDrawing = useAppStore((s) => s.setAllowTouchDrawing);

  const tool = useNotesStore((s) => s.tool);
  const penColor = useNotesStore((s) => s.penColor);
  const penWidth = useNotesStore((s) => s.penWidth);
  const markerColor = useNotesStore((s) => s.markerColor);
  const activePage = useNotesStore((s) => s.activePage);
  const strokesByPage = useNotesStore((s) => s.strokesByPage);
  const historyByPage = useNotesStore((s) => s.historyByPage);
  const setTool = useNotesStore((s) => s.setTool);
  const setPenColor = useNotesStore((s) => s.setPenColor);
  const setPenWidth = useNotesStore((s) => s.setPenWidth);
  const setMarkerColor = useNotesStore((s) => s.setMarkerColor);
  const undo = useNotesStore((s) => s.undo);
  const redo = useNotesStore((s) => s.redo);
  const clearPage = useNotesStore((s) => s.clearPage);

  const [confirmClear, setConfirmClear] = useState(false);
  const [isLandscape, setIsLandscape] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth > window.innerHeight : false
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => setIsLandscape(window.innerWidth > window.innerHeight);
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, []);

  const availablePages = useMemo(
    () => (manifest ? getAvailablePages(manifest) : []),
    [manifest]
  );
  const isDouble = layoutMode === 'double' || (layoutMode === 'auto' && isLandscape);
  const spread = useMemo(() => {
    const base = currentPage ?? availablePages[0] ?? 0;
    return getSpreadForPage(base, availablePages, isDouble);
  }, [currentPage, availablePages, isDouble]);

  const targetPage = useMemo(() => {
    const visible = spread?.pages ?? [];
    if (activePage !== null && visible.includes(activePage)) {
      return activePage;
    }
    return visible[0] ?? currentPage ?? 0;
  }, [spread, activePage, currentPage]);

  useEffect(() => {
    setConfirmClear(false);
  }, [targetPage, drawingMode]);

  if (!drawingMode) return null;

  const t = UI_STRINGS[lang];
  const pageStrokes = strokesByPage[targetPage] ?? EMPTY_STROKES;
  const pageHistory = historyByPage[targetPage];
  const canUndo = (pageHistory?.past.length ?? 0) > 0;
  const canRedo = (pageHistory?.future.length ?? 0) > 0;
  const canClear = pageStrokes.length > 0;

  const widthLabels: Record<'thin' | 'medium' | 'thick', string> = {
    thin: t.penWidthThin,
    medium: t.penWidthMedium,
    thick: t.penWidthThick,
  };

  return (
    <div className="notes-toolbar" role="toolbar" aria-label={t.drawingMode}>
      <div className="notes-toolbar-row">
        <div className="segmented" role="group" aria-label={t.drawingMode}>
          <button
            type="button"
            className="segmented-btn"
            aria-pressed={tool === 'pen'}
            onClick={() => setTool('pen')}
          >
            {t.toolPen}
          </button>
          <button
            type="button"
            className="segmented-btn"
            aria-pressed={tool === 'marker'}
            onClick={() => setTool('marker')}
          >
            {t.toolMarker}
          </button>
          <button
            type="button"
            className="segmented-btn"
            aria-pressed={tool === 'eraser'}
            onClick={() => setTool('eraser')}
          >
            {t.toolEraser}
          </button>
        </div>

        {tool === 'pen' && (
          <>
            <div className="notes-swatches" role="group" aria-label={t.toolPen}>
              {PEN_COLORS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className="notes-swatch"
                  style={{ backgroundColor: c.hex }}
                  aria-label={t.colorNames[c.id] ?? c.id}
                  title={t.colorNames[c.id] ?? c.id}
                  aria-pressed={penColor === c.hex}
                  onClick={() => setPenColor(c.hex)}
                />
              ))}
            </div>

            <div className="notes-widths" role="group" aria-label={t.toolPen}>
              {PEN_WIDTHS.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  className="notes-width-btn"
                  aria-label={widthLabels[w.id]}
                  title={widthLabels[w.id]}
                  aria-pressed={penWidth === w.width}
                  onClick={() => setPenWidth(w.width)}
                >
                  <span className={`notes-width-dot notes-width-dot--${w.id}`} />
                </button>
              ))}
            </div>
          </>
        )}

        {tool === 'marker' && (
          <div className="notes-swatches" role="group" aria-label={t.toolMarker}>
            {MARKER_COLORS.map((c) => (
              <button
                key={c.id}
                type="button"
                className="notes-swatch notes-swatch--marker"
                style={{ backgroundColor: c.hex }}
                aria-label={t.colorNames[c.id] ?? c.id}
                title={t.colorNames[c.id] ?? c.id}
                aria-pressed={markerColor === c.hex}
                onClick={() => setMarkerColor(c.hex)}
              />
            ))}
          </div>
        )}

        <div className="notes-actions">
          <button
            type="button"
            className="icon-btn notes-action-btn"
            aria-label={t.undo}
            title={t.undo}
            disabled={!canUndo}
            onClick={() => undo(targetPage)}
          >
            ↶
          </button>
          <button
            type="button"
            className="icon-btn notes-action-btn"
            aria-label={t.redo}
            title={t.redo}
            disabled={!canRedo}
            onClick={() => redo(targetPage)}
          >
            ↷
          </button>
          <button
            type="button"
            className="ghost-btn notes-clear-btn"
            disabled={!canClear}
            onClick={() => setConfirmClear(true)}
          >
            {t.clearPage}
          </button>
        </div>

        <label className="notes-touch-toggle">
          <input
            type="checkbox"
            checked={allowTouchDrawing}
            onChange={(e) => setAllowTouchDrawing(e.target.checked)}
          />
          <span>{t.allowTouchDrawing}</span>
        </label>

        <button
          type="button"
          className="icon-btn notes-close-btn"
          aria-label={t.closeToolbar}
          title={t.closeToolbar}
          onClick={() => setDrawingMode(false)}
        >
          ✕
        </button>
      </div>

      {confirmClear && (
        <div className="notes-confirm-bar" role="alertdialog" aria-label={t.clearPage}>
          <span>{t.clearPageConfirm(targetPage)}</span>
          <div className="notes-confirm-actions">
            <button
              type="button"
              className="notes-danger-btn"
              onClick={() => {
                clearPage(targetPage);
                setConfirmClear(false);
              }}
            >
              {t.confirmDelete}
            </button>
            <button
              type="button"
              className="ghost-btn"
              onClick={() => setConfirmClear(false)}
            >
              {t.cancel}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
