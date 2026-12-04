import type { Language } from '../types/book';
import { READER_STRINGS } from './readerStrings';
import { BOOK_MAX_ZOOM, BOOK_MIN_ZOOM } from './zoomLogic';

export interface ZoomControlsProps {
  scale: number;
  lang: Language;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFit: () => void;
}

export function ZoomControls({
  scale,
  lang,
  onZoomIn,
  onZoomOut,
  onFit,
}: ZoomControlsProps) {
  if (scale <= 1.01) return null;

  const s = READER_STRINGS[lang];
  const canZoomOut = scale > BOOK_MIN_ZOOM + 0.01;
  const canZoomIn = scale < BOOK_MAX_ZOOM - 0.01;

  return (
    <div
      className="zoom-controls"
      role="group"
      aria-label={s.zoomControlsLabel}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        className="zoom-btn"
        aria-label={s.zoomOut}
        disabled={!canZoomOut}
        onClick={onZoomOut}
      >
        −
      </button>
      <button
        type="button"
        className="zoom-btn zoom-btn--fit"
        onClick={onFit}
      >
        {s.fitPage}
      </button>
      <button
        type="button"
        className="zoom-btn"
        aria-label={s.zoomIn}
        disabled={!canZoomIn}
        onClick={onZoomIn}
      >
        +
      </button>
    </div>
  );
}
