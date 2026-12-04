import type { BookPage, ImageBlock, Language, TextBlock } from '../types/book';

export const BOOK_MIN_ZOOM = 1;
export const BOOK_MAX_ZOOM = 4;
export const BOOK_DOUBLE_TAP_ZOOM = 2.5;
export const BOOK_ZOOM_STEP = 0.5;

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

export function clampZoom(
  scale: number,
  min = BOOK_MIN_ZOOM,
  max = BOOK_MAX_ZOOM
): number {
  if (!Number.isFinite(scale)) return min;
  return Math.min(max, Math.max(min, scale));
}

export function clampPan(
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

export function zoomAtPoint(
  current: ZoomState,
  nextScale: number,
  focalX: number,
  focalY: number,
  bounds: ZoomBounds,
  min = BOOK_MIN_ZOOM,
  max = BOOK_MAX_ZOOM
): ZoomState {
  const scale = clampZoom(nextScale, min, max);
  if (scale <= 1.001) {
    return { scale: min, tx: 0, ty: 0 };
  }
  const ratio = scale / Math.max(0.01, current.scale);
  const rawTx = focalX - (focalX - current.tx) * ratio;
  const rawTy = focalY - (focalY - current.ty) * ratio;
  const pan = clampPan(rawTx, rawTy, scale, bounds);
  return { scale, tx: pan.tx, ty: pan.ty };
}

export function zoomCenteredOnPoint(
  current: ZoomState,
  nextScale: number,
  tapX: number,
  tapY: number,
  bounds: ZoomBounds,
  min = BOOK_MIN_ZOOM,
  max = BOOK_MAX_ZOOM
): ZoomState {
  const scale = clampZoom(nextScale, min, max);
  if (scale <= 1.001) {
    return { scale: min, tx: 0, ty: 0 };
  }
  const cx = (tapX - current.tx) / Math.max(0.01, current.scale);
  const cy = (tapY - current.ty) / Math.max(0.01, current.scale);
  const pan = clampPan(-cx * scale, -cy * scale, scale, bounds);
  return { scale, tx: pan.tx, ty: pan.ty };
}

export function stepZoom(
  current: ZoomState,
  delta: number,
  bounds: ZoomBounds,
  min = BOOK_MIN_ZOOM,
  max = BOOK_MAX_ZOOM
): ZoomState {
  return zoomAtPoint(current, current.scale + delta, 0, 0, bounds, min, max);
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
