import { useEffect, useMemo, useRef, useState } from 'react';
import { IconMore, IconToolEraser, IconToolMarker, IconToolPen, IconTrash } from '../components/Icons';
import { UI_STRINGS } from '../i18n';
import { useAppStore } from '../store/useAppStore';
import { useUiStore } from '../ui/uiStore';
import { getAvailablePages, getSpreadForPage } from '../utils/pagination';
import { resolveNotesTargetPage } from './targetPage';
import { MARKER_COLORS, PEN_COLORS, PEN_WIDTHS, type Stroke } from './types';
import { useNotesStore } from './useNotesStore';

const EMPTY_STROKES: Stroke[] = [];

export function NotesToolbar() {
  const drawingMode = useUiStore((s) => s.drawingMode);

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
  const setTool = useNotesStore((s) => s.setTool);
  const setPenColor = useNotesStore((s) => s.setPenColor);
  const setPenWidth = useNotesStore((s) => s.setPenWidth);
  const setMarkerColor = useNotesStore((s) => s.setMarkerColor);
  const clearPage = useNotesStore((s) => s.clearPage);

  const [moreOpen, setMoreOpen] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [isLandscape, setIsLandscape] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth > window.innerHeight : false
  );
  const moreAnchorRef = useRef<HTMLDivElement>(null);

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

  const targetPage = useMemo(
    () => resolveNotesTargetPage(spread, activePage, currentPage),
    [spread, activePage, currentPage]
  );

  useEffect(() => {
    setMoreOpen(false);
    setConfirmClear(false);
  }, [targetPage, drawingMode]);

  useEffect(() => {
    if (!moreOpen && !confirmClear) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (moreOpen && moreAnchorRef.current && !moreAnchorRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMoreOpen(false);
        setConfirmClear(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [moreOpen, confirmClear]);

  if (!drawingMode) return null;

  const t = UI_STRINGS[lang];
  const pageStrokes = strokesByPage[targetPage] ?? EMPTY_STROKES;
  const canClear = pageStrokes.length > 0;

  const widthLabels: Record<'thin' | 'medium' | 'thick', string> = {
    thin: t.penWidthThin,
    medium: t.penWidthMedium,
    thick: t.penWidthThick,
  };

  return (
    <>
      <div className="notes-toolbar" role="toolbar" aria-label={t.drawingMode}>
        <div className="notes-tools-group" role="group" aria-label={t.drawingMode}>
          <button
            type="button"
            className="notes-tool-btn"
            aria-label={t.toolPen}
            title={t.toolPen}
            aria-pressed={tool === 'pen'}
            onClick={() => setTool('pen')}
          >
            <IconToolPen size={26} />
          </button>
          <button
            type="button"
            className="notes-tool-btn"
            aria-label={t.toolMarker}
            title={t.toolMarker}
            aria-pressed={tool === 'marker'}
            onClick={() => setTool('marker')}
          >
            <IconToolMarker size={26} />
          </button>
          <button
            type="button"
            className="notes-tool-btn"
            aria-label={t.toolEraser}
            title={t.toolEraser}
            aria-pressed={tool === 'eraser'}
            onClick={() => setTool('eraser')}
          >
            <IconToolEraser size={26} />
          </button>
        </div>

        {tool === 'pen' && (
          <>
            <span className="notes-palette-sep" aria-hidden="true" />
            <div className="notes-swatches" role="group" aria-label={t.toolPen}>
              {PEN_COLORS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className="notes-swatch"
                  aria-label={t.colorNames[c.id] ?? c.id}
                  title={t.colorNames[c.id] ?? c.id}
                  aria-pressed={penColor === c.hex}
                  onClick={() => setPenColor(c.hex)}
                >
                  <span className="notes-swatch-dot" style={{ backgroundColor: c.hex }} />
                </button>
              ))}
            </div>

            <span className="notes-palette-sep" aria-hidden="true" />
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
          <>
            <span className="notes-palette-sep" aria-hidden="true" />
            <div className="notes-swatches" role="group" aria-label={t.toolMarker}>
              {MARKER_COLORS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className="notes-swatch"
                  aria-label={t.colorNames[c.id] ?? c.id}
                  title={t.colorNames[c.id] ?? c.id}
                  aria-pressed={markerColor === c.hex}
                  onClick={() => setMarkerColor(c.hex)}
                >
                  <span className="notes-swatch-dot" style={{ backgroundColor: c.hex }} />
                </button>
              ))}
            </div>
          </>
        )}

        <span className="notes-palette-sep" aria-hidden="true" />
        <div className="popover-anchor" ref={moreAnchorRef}>
          <button
            type="button"
            className={`hig-icon-btn${moreOpen ? ' hig-icon-btn--active' : ''}`}
            aria-label={t.moreButton}
            title={t.moreButton}
            aria-expanded={moreOpen}
            aria-haspopup="menu"
            onClick={() => setMoreOpen((prev) => !prev)}
          >
            <IconMore size={22} />
          </button>

          {moreOpen && (
            <div
              className="hig-popover hig-popover--above-right hig-menu notes-more-popover"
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

              <div className="popover-divider" />

              <button
                type="button"
                role="menuitem"
                className="hig-menu-item hig-menu-item--destructive"
                disabled={!canClear}
                onClick={() => {
                  setMoreOpen(false);
                  setConfirmClear(true);
                }}
              >
                <span>{t.clearPage}</span>
                <IconTrash size={19} />
              </button>
            </div>
          )}
        </div>
      </div>

      {confirmClear && (
        <div
          className="feature-modal-backdrop"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setConfirmClear(false);
          }}
        >
          <div className="hig-alert" role="alertdialog" aria-modal="true" aria-label={t.clearPage}>
            <p className="hig-alert-message">{t.clearPageConfirm(targetPage)}</p>
            <div className="hig-alert-actions">
              <button
                type="button"
                className="hig-alert-btn"
                onClick={() => setConfirmClear(false)}
              >
                {t.cancel}
              </button>
              <button
                type="button"
                className="hig-alert-btn hig-alert-btn--destructive"
                onClick={() => {
                  clearPage(targetPage);
                  setConfirmClear(false);
                }}
              >
                {t.confirmDelete}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
