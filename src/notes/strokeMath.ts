import getStroke from 'perfect-freehand';
import { DEFAULT_ERASER_RADIUS, type Stroke, type StrokePoint } from './types';

export const DEFAULT_PAGE_ASPECT = 0.708;
export const SVG_VIEWBOX_WIDTH = 1000;

export function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

export function normalizePointerPoint(
  clientX: number,
  clientY: number,
  pressure: number,
  rect: { left: number; top: number; width: number; height: number },
  pointerType: string
): StrokePoint {
  const safeW = rect.width > 0 ? rect.width : 1;
  const safeH = rect.height > 0 ? rect.height : 1;
  const x = Math.round(clamp((clientX - rect.left) / safeW, 0, 1) * 100000) / 100000;
  const y = Math.round(clamp((clientY - rect.top) / safeH, 0, 1) * 100000) / 100000;
  const p =
    pointerType === 'pen' && Number.isFinite(pressure) && pressure > 0
      ? Math.round(clamp(pressure, 0.05, 1) * 1000) / 1000
      : 0.5;
  return [x, y, p];
}

export function isPointerAllowed(pointerType: string, allowTouchDrawing: boolean): boolean {
  if (pointerType === 'pen' || pointerType === 'eraser') return true;
  return allowTouchDrawing;
}

export function isPenEraserEvent(e: {
  pointerType: string;
  button: number;
  buttons: number;
}): boolean {
  if (e.pointerType === 'eraser') return true;
  if (e.pointerType !== 'pen') return false;
  return e.button === 5 || e.button === 2 || (e.buttons & 2) !== 0 || (e.buttons & 32) !== 0;
}

export function distancePointToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) {
    return Math.hypot(px - ax, py - ay);
  }
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / lenSq, 0, 1);
  const projX = ax + t * dx;
  const projY = ay + t * dy;
  return Math.hypot(px - projX, py - projY);
}

export function isPointNearStroke(
  x: number,
  y: number,
  stroke: Stroke,
  pageAspect = DEFAULT_PAGE_ASPECT,
  eraserRadius = DEFAULT_ERASER_RADIUS
): boolean {
  if (stroke.points.length === 0) return false;
  const aspect = pageAspect > 0 ? pageAspect : DEFAULT_PAGE_ASPECT;
  const px = x;
  const py = y / aspect;
  const threshold = Math.max(stroke.width * 0.6, eraserRadius);

  if (stroke.points.length === 1) {
    const [sx, sy] = stroke.points[0];
    return Math.hypot(px - sx, py - sy / aspect) <= threshold;
  }

  for (let i = 1; i < stroke.points.length; i += 1) {
    const [ax, ay] = stroke.points[i - 1];
    const [bx, by] = stroke.points[i];
    const dist = distancePointToSegment(px, py, ax, ay / aspect, bx, by / aspect);
    if (dist <= threshold) {
      return true;
    }
  }
  return false;
}

export function findHitStrokeIds(
  x: number,
  y: number,
  strokes: Stroke[],
  pageAspect = DEFAULT_PAGE_ASPECT,
  eraserRadius = DEFAULT_ERASER_RADIUS
): string[] {
  const hits: string[] = [];
  for (const stroke of strokes) {
    if (isPointNearStroke(x, y, stroke, pageAspect, eraserRadius)) {
      hits.push(stroke.id);
    }
  }
  return hits;
}

export function getSvgPathFromStroke(outline: number[][]): string {
  if (outline.length === 0) return '';
  if (outline.length === 1) {
    const [x, y] = outline[0];
    return `M ${x.toFixed(2)} ${y.toFixed(2)} Z`;
  }

  const d: string[] = [
    'M',
    outline[0][0].toFixed(2),
    outline[0][1].toFixed(2),
    'Q',
  ];

  for (let i = 0; i < outline.length; i += 1) {
    const [x0, y0] = outline[i];
    const [x1, y1] = outline[(i + 1) % outline.length];
    const mx = ((x0 + x1) / 2).toFixed(2);
    const my = ((y0 + y1) / 2).toFixed(2);
    d.push(x0.toFixed(2), y0.toFixed(2), mx, my);
  }

  d.push('Z');
  return d.join(' ');
}

export function strokeToSvgPath(stroke: Stroke, pageAspect = DEFAULT_PAGE_ASPECT): string {
  if (stroke.points.length === 0) return '';
  const aspect = pageAspect > 0 ? pageAspect : DEFAULT_PAGE_ASPECT;
  const viewBoxHeight = SVG_VIEWBOX_WIDTH / aspect;
  const scaledPoints = stroke.points.map(([x, y, p]) => [
    x * SVG_VIEWBOX_WIDTH,
    y * viewBoxHeight,
    p,
  ]);
  const size = Math.max(0.2, stroke.width * SVG_VIEWBOX_WIDTH);

  if (stroke.tool === 'marker') {
    const outline = getStroke(scaledPoints, {
      size,
      thinning: 0,
      smoothing: 0.5,
      streamline: 0.4,
      simulatePressure: false,
      start: { cap: true, taper: 0 },
      end: { cap: true, taper: 0 },
      last: true,
    });
    return getSvgPathFromStroke(outline);
  }

  const hasRealPressure = stroke.points.some((p) => Math.abs(p[2] - 0.5) > 0.01);
  const outline = getStroke(scaledPoints, {
    size,
    thinning: 0.55,
    smoothing: 0.5,
    streamline: 0.45,
    simulatePressure: !hasRealPressure,
    last: true,
  });
  return getSvgPathFromStroke(outline);
}
