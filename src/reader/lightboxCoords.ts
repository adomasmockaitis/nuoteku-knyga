import { clamp, DEFAULT_PAGE_ASPECT, SVG_VIEWBOX_WIDTH } from '../notes/strokeMath';
import { DEFAULT_ERASER_RADIUS, type Stroke, type StrokePoint } from '../notes/types';
import type { BBox } from '../types/book';
import type { ZoomState } from './ImageLightbox';

/**
 * Berechnet die tatsächlich vom Bild (object-fit: contain) belegte Fläche
 * innerhalb von `blockBbox` in normierten Seitenkoordinaten (0..1).
 * So werden Letterboxing-Ränder links/rechts oder oben/unten herausgerechnet.
 */
export function computeContainedImageRect(
  blockBbox: BBox,
  pageAspect: number,
  imageAspect: number
): BBox {
  const safePageAspect = pageAspect > 0 && Number.isFinite(pageAspect) ? pageAspect : DEFAULT_PAGE_ASPECT;
  if (
    blockBbox.w <= 0 ||
    blockBbox.h <= 0 ||
    !Number.isFinite(imageAspect) ||
    imageAspect <= 0
  ) {
    return blockBbox;
  }

  const boxAspect = (blockBbox.w * safePageAspect) / blockBbox.h;
  if (Math.abs(imageAspect - boxAspect) < 1e-6) {
    return blockBbox;
  }

  if (imageAspect > boxAspect) {
    // Vertikales Letterboxing: Bild nutzt volle Block-Breite, oben/unten bleibt Rand
    const h = (blockBbox.w * safePageAspect) / imageAspect;
    const y = blockBbox.y + (blockBbox.h - h) / 2;
    return { x: blockBbox.x, y, w: blockBbox.w, h };
  }

  // Horizontales Letterboxing (Pillarbox): Bild nutzt volle Block-Höhe, links/rechts bleibt Rand
  const w = (blockBbox.h * imageAspect) / safePageAspect;
  const x = blockBbox.x + (blockBbox.w - w) / 2;
  return { x, y: blockBbox.y, w, h: blockBbox.h };
}

/**
 * Berechnet die tatsächlich gerenderte Bildgröße (object-fit: contain) in Pixeln
 * innerhalb einer gegebenen Container-Box (unskaliert bei zoom = 1).
 */
export function computeContainedBoxSize(
  boxWidth: number,
  boxHeight: number,
  imageAspect: number
): { width: number; height: number } {
  const safeW = Math.max(1, boxWidth);
  const safeH = Math.max(1, boxHeight);
  if (!Number.isFinite(imageAspect) || imageAspect <= 0) {
    return { width: safeW, height: safeH };
  }
  const boxAspect = safeW / safeH;
  if (Math.abs(imageAspect - boxAspect) < 1e-6) {
    return { width: safeW, height: safeH };
  }
  if (imageAspect > boxAspect) {
    return { width: safeW, height: safeW / imageAspect };
  }
  return { width: safeH * imageAspect, height: safeH };
}

/**
 * Rechnet eine Client-Koordinate in der Lightbox unter Berücksichtigung von Zoom und Pan
 * in bildrelative Koordinaten (u, v in 0..1) um.
 */
export function lightboxClientToImageUV({
  clientX,
  clientY,
  stageCenterX,
  stageCenterY,
  mediaWidth,
  mediaHeight,
  imageAspect,
  zoom,
}: {
  clientX: number;
  clientY: number;
  stageCenterX: number;
  stageCenterY: number;
  mediaWidth: number;
  mediaHeight: number;
  imageAspect: number;
  zoom: ZoomState;
}): { u: number; v: number; inside: boolean } {
  const scale = zoom.scale > 0 && Number.isFinite(zoom.scale) ? zoom.scale : 1;
  const sx = clientX - stageCenterX;
  const sy = clientY - stageCenterY;
  const lx = (sx - zoom.tx) / scale;
  const ly = (sy - zoom.ty) / scale;

  const contained = computeContainedBoxSize(mediaWidth, mediaHeight, imageAspect);
  const u = lx / contained.width + 0.5;
  const v = ly / contained.height + 0.5;
  const inside = u >= 0 && u <= 1 && v >= 0 && v <= 1;

  return { u, v, inside };
}

/**
 * Wandelt bildrelative Koordinaten (u, v in 0..1) mit dem effektiven Bildrechteck
 * in seitenrelative Koordinaten (0..1, Ursprung oben links) um.
 */
export function imageUVToPageCoords(
  u: number,
  v: number,
  effectiveImageRect: BBox
): { x: number; y: number } {
  const cu = clamp(u, 0, 1);
  const cv = clamp(v, 0, 1);
  const x = Math.round(clamp(effectiveImageRect.x + cu * effectiveImageRect.w, 0, 1) * 100000) / 100000;
  const y = Math.round(clamp(effectiveImageRect.y + cv * effectiveImageRect.h, 0, 1) * 100000) / 100000;
  return { x, y };
}

/**
 * Komplette Umrechnung eines Pointer-Events in der Lupe zu einem seitenrelativen StrokePoint.
 */
export function lightboxClientToPagePoint(params: {
  clientX: number;
  clientY: number;
  pressure: number;
  pointerType: string;
  stageCenterX: number;
  stageCenterY: number;
  mediaWidth: number;
  mediaHeight: number;
  imageAspect: number;
  zoom: ZoomState;
  effectiveImageRect: BBox;
}): { point: StrokePoint; inside: boolean } {
  const { u, v, inside } = lightboxClientToImageUV(params);
  const { x, y } = imageUVToPageCoords(u, v, params.effectiveImageRect);
  const p =
    params.pointerType === 'pen' && Number.isFinite(params.pressure) && params.pressure > 0
      ? Math.round(clamp(params.pressure, 0.05, 1) * 1000) / 1000
      : 0.5;
  return { point: [x, y, p], inside };
}

/**
 * Skaliert die Strichstärke für die Buchseite proportional zur effektiven Bildbreite
 * und zum aktuellen Lupen-Zoom, damit Striche auf der kleinen Buchseite feiner bleiben.
 */
export function computeLightboxStrokeWidth(
  baseWidth: number,
  effectiveImageWidth: number,
  zoomScale: number
): number {
  const safeImgW = clamp(effectiveImageWidth > 0 ? effectiveImageWidth : 1, 0.05, 1);
  const safeZoom = Math.max(0.1, Number.isFinite(zoomScale) ? zoomScale : 1);
  return Math.max(0.0003, (baseWidth * safeImgW) / safeZoom);
}

/**
 * Passender Radierer-Radius in Seitenkoordinaten beim Radieren in der Lupe.
 */
export function computeLightboxEraserRadius(
  effectiveImageWidth: number,
  zoomScale: number
): number {
  const safeImgW = clamp(effectiveImageWidth > 0 ? effectiveImageWidth : 1, 0.05, 1);
  const safeZoom = Math.max(0.1, Number.isFinite(zoomScale) ? zoomScale : 1);
  return Math.max(0.002, (DEFAULT_ERASER_RADIUS * safeImgW) / safeZoom);
}

/**
 * Berechnet die SVG-viewBox für NotesSvg innerhalb der Lupe, sodass vorhandene Seitennotizen
 * exakt im Bildausschnitt (und geclippt auf dessen Fläche) vergrößert dargestellt werden.
 */
export function computeLightboxSvgViewBox(effectiveImageRect: BBox, pageAspect: number): string {
  const safePageAspect = pageAspect > 0 && Number.isFinite(pageAspect) ? pageAspect : DEFAULT_PAGE_ASPECT;
  const vbHeightPage = SVG_VIEWBOX_WIDTH / safePageAspect;
  const vx = effectiveImageRect.x * SVG_VIEWBOX_WIDTH;
  const vy = effectiveImageRect.y * vbHeightPage;
  const vw = Math.max(1, effectiveImageRect.w * SVG_VIEWBOX_WIDTH);
  const vh = Math.max(1, effectiveImageRect.h * vbHeightPage);
  return `${vx.toFixed(3)} ${vy.toFixed(3)} ${vw.toFixed(3)} ${vh.toFixed(3)}`;
}

/**
 * Prüft, ob ein Strich zumindest teilweise im angegebenen Seitenbereich (z. B. Bildfläche) liegt.
 */
export function strokeIntersectsRect(
  stroke: Stroke,
  rect: BBox,
  pageAspect = DEFAULT_PAGE_ASPECT
): boolean {
  if (stroke.points.length === 0) return false;
  const aspect = pageAspect > 0 && Number.isFinite(pageAspect) ? pageAspect : DEFAULT_PAGE_ASPECT;
  const padX = Math.max(0.002, stroke.width * 0.6);
  const padY = padX * aspect;
  const minX = rect.x - padX;
  const maxX = rect.x + rect.w + padX;
  const minY = rect.y - padY;
  const maxY = rect.y + rect.h + padY;

  for (const [px, py] of stroke.points) {
    if (px >= minX && px <= maxX && py >= minY && py <= maxY) {
      return true;
    }
  }
  return false;
}
