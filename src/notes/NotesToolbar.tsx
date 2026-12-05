import { useEffect, useRef, useState } from 'react';
import { IconToolEraser, IconToolMarker, IconToolPen } from '../components/Icons';
import { UI_STRINGS } from '../i18n';
import { useAppStore } from '../store/useAppStore';
import { useUiStore } from '../ui/uiStore';
import { MARKER_COLORS, PEN_COLORS, PEN_WIDTHS } from './types';
import { useNotesStore } from './useNotesStore';

export interface NotesToolbarProps {
  visible?: boolean;
  className?: string;
}

/**
 * Einzeilige PencilKit-artige Werkzeugkapsel:
 * [Stift] [Textmarker] [Radierer] | 5 Farbkreise | Strichstärke-Knopf (Popover mit 3 Stärken).
 */
export function NotesToolbar({ visible, className }: NotesToolbarProps) {
  const drawingMode = useUiStore((s) => s.drawingMode);
  const lang = useAppStore((s) => s.lang);

  const tool = useNotesStore((s) => s.tool);
  const penColor = useNotesStore((s) => s.penColor);
  const penWidth = useNotesStore((s) => s.penWidth);
  const markerColor = useNotesStore((s) => s.markerColor);
  const setTool = useNotesStore((s) => s.setTool);
  const setPenColor = useNotesStore((s) => s.setPenColor);
  const setPenWidth = useNotesStore((s) => s.setPenWidth);
  const setMarkerColor = useNotesStore((s) => s.setMarkerColor);

  const [widthPopoverOpen, setWidthPopoverOpen] = useState(false);
  const widthAnchorRef = useRef<HTMLDivElement>(null);

  const isVisible = visible ?? drawingMode;

  useEffect(() => {
    if (!isVisible || tool !== 'pen') {
      setWidthPopoverOpen(false);
    }
  }, [isVisible, tool]);

  useEffect(() => {
    if (!widthPopoverOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (widthAnchorRef.current && !widthAnchorRef.current.contains(e.target as Node)) {
        setWidthPopoverOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setWidthPopoverOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [widthPopoverOpen]);

  if (!isVisible) return null;

  const t = UI_STRINGS[lang];
  const isMarker = tool === 'marker';
  const isEraser = tool === 'eraser';
  const paletteColors = isMarker ? MARKER_COLORS : PEN_COLORS;
  const activeColor = isMarker ? markerColor : penColor;

  const widthLabels: Record<'thin' | 'medium' | 'thick', string> = {
    thin: t.penWidthThin,
    medium: t.penWidthMedium,
    thick: t.penWidthThick,
  };

  const activeWidthPreset =
    PEN_WIDTHS.find((w) => w.width === penWidth) ?? PEN_WIDTHS[1];

  const toolbarClasses = className ? `notes-toolbar ${className}` : 'notes-toolbar';

  return (
    <div
      className={toolbarClasses}
      role="toolbar"
      aria-label={t.drawingMode}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="notes-tools-group" role="group" aria-label={t.drawingMode}>
        <button
          type="button"
          className="notes-tool-btn"
          aria-label={t.toolPen}
          title={t.toolPen}
          aria-pressed={tool === 'pen'}
          onClick={() => setTool('pen')}
        >
          <IconToolPen size={22} />
        </button>
        <button
          type="button"
          className="notes-tool-btn"
          aria-label={t.toolMarker}
          title={t.toolMarker}
          aria-pressed={tool === 'marker'}
          onClick={() => setTool('marker')}
        >
          <IconToolMarker size={22} />
        </button>
        <button
          type="button"
          className="notes-tool-btn"
          aria-label={t.toolEraser}
          title={t.toolEraser}
          aria-pressed={tool === 'eraser'}
          onClick={() => setTool('eraser')}
        >
          <IconToolEraser size={22} />
        </button>
      </div>

      <span className="notes-palette-sep" aria-hidden="true" />

      <div className="notes-swatches" role="group" aria-label={t.colorPaletteLabel}>
        {paletteColors.map((c) => (
          <button
            key={c.id}
            type="button"
            className="notes-swatch"
            aria-label={t.colorNames[c.id] ?? c.id}
            title={t.colorNames[c.id] ?? c.id}
            aria-pressed={!isEraser && activeColor === c.hex}
            disabled={isEraser}
            onClick={() => {
              if (isMarker) {
                setMarkerColor(c.hex);
              } else {
                setPenColor(c.hex);
              }
            }}
          >
            <span className="notes-swatch-dot" style={{ backgroundColor: c.hex }} />
          </button>
        ))}
      </div>

      <span className="notes-palette-sep" aria-hidden="true" />

      <div className="popover-anchor" ref={widthAnchorRef}>
        <button
          type="button"
          className={`notes-width-trigger${widthPopoverOpen ? ' notes-width-trigger--active' : ''}`}
          aria-label={t.strokeWidthLabel}
          title={t.strokeWidthLabel}
          aria-expanded={widthPopoverOpen}
          aria-haspopup="dialog"
          disabled={tool !== 'pen'}
          onClick={() => setWidthPopoverOpen((prev) => !prev)}
        >
          <span className={`notes-width-dot notes-width-dot--${activeWidthPreset.id}`} />
        </button>

        {widthPopoverOpen && tool === 'pen' && (
          <div
            className="hig-popover hig-popover--above-center notes-width-popover"
            role="dialog"
            aria-label={t.strokeWidthLabel}
          >
            <div className="notes-widths" role="group" aria-label={t.strokeWidthLabel}>
              {PEN_WIDTHS.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  className="notes-width-btn"
                  aria-label={widthLabels[w.id]}
                  title={widthLabels[w.id]}
                  aria-pressed={penWidth === w.width}
                  onClick={() => {
                    setPenWidth(w.width);
                    setWidthPopoverOpen(false);
                  }}
                >
                  <span className={`notes-width-dot notes-width-dot--${w.id}`} />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
