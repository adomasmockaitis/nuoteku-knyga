export const TAP_MAX_DISTANCE = 10;
export const TAP_MAX_DURATION_MS = 350;
export const SWIPE_LOCK_DISTANCE = 10;
export const SWIPE_AXIS_RATIO = 1.25;
export const SWIPE_COMMIT_PROGRESS = 0.3;
export const SWIPE_COMMIT_VELOCITY = 0.4;
export const EDGE_TAP_RATIO = 0.18;

export type SwipeDirection = 'next' | 'prev';
export type SwipeAxis = 'pending' | 'horizontal' | 'vertical';
export type TapZone = 'prev' | 'next' | 'center';
export type TapAction = 'prev' | 'next' | 'toggle-chrome' | 'ignore';

export interface VelocitySample {
  x: number;
  t: number;
}

export function isSwipePointerAllowed(pointerType: string): boolean {
  return pointerType === 'touch' || pointerType === 'mouse';
}

export function classifySwipeAxis(
  dx: number,
  dy: number,
  lockDistance = SWIPE_LOCK_DISTANCE
): SwipeAxis {
  if (Math.hypot(dx, dy) < lockDistance) {
    return 'pending';
  }
  if (Math.abs(dx) >= Math.abs(dy) * SWIPE_AXIS_RATIO) {
    return 'horizontal';
  }
  return 'vertical';
}

export function computeSwipeProgress(
  dx: number,
  containerWidth: number,
  direction: SwipeDirection
): number {
  const width = Math.max(1, containerWidth);
  const raw = direction === 'next' ? -dx / width : dx / width;
  if (!Number.isFinite(raw)) return 0;
  return Math.min(1, Math.max(0, raw));
}

export function shouldCommitSwipe({
  progress,
  velocityPxPerMs,
  direction,
  cancelled = false,
}: {
  progress: number;
  velocityPxPerMs: number;
  direction: SwipeDirection;
  cancelled?: boolean;
}): boolean {
  if (cancelled) {
    return false;
  }
  const directedVelocity = direction === 'next' ? -velocityPxPerMs : velocityPxPerMs;
  if (directedVelocity < -0.5) {
    return false;
  }
  if (progress > SWIPE_COMMIT_PROGRESS) {
    return true;
  }
  if (directedVelocity > SWIPE_COMMIT_VELOCITY && progress >= 0.05) {
    return true;
  }
  return false;
}

export function computeVelocity(samples: VelocitySample[]): number {
  if (samples.length < 2) return 0;
  const newest = samples[samples.length - 1];
  let oldest = samples[0];
  for (let i = samples.length - 2; i >= 0; i -= 1) {
    oldest = samples[i];
    if (newest.t - oldest.t >= 80) {
      break;
    }
  }
  const dt = newest.t - oldest.t;
  if (dt <= 0) return 0;
  return (newest.x - oldest.x) / dt;
}

export function isTapGesture(dx: number, dy: number, durationMs: number): boolean {
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || !Number.isFinite(durationMs)) {
    return false;
  }
  return Math.hypot(dx, dy) < TAP_MAX_DISTANCE && durationMs >= 0 && durationMs < TAP_MAX_DURATION_MS;
}

export function resolveTapZone(relX: number): TapZone {
  if (!Number.isFinite(relX)) return 'center';
  const eps = 1e-9;
  if (relX <= EDGE_TAP_RATIO + eps) return 'prev';
  if (relX >= 1 - EDGE_TAP_RATIO - eps) return 'next';
  return 'center';
}

export function resolveEdgeTapDirection(relX: number): SwipeDirection | null {
  const zone = resolveTapZone(relX);
  return zone === 'center' ? null : zone;
}

export function evaluateTap({
  dx,
  dy,
  durationMs,
  relX,
  isInteractiveTarget,
}: {
  dx: number;
  dy: number;
  durationMs: number;
  relX: number;
  isInteractiveTarget: boolean;
}): TapAction {
  if (!isTapGesture(dx, dy, durationMs)) {
    return 'ignore';
  }
  if (isInteractiveTarget) {
    return 'ignore';
  }
  const zone = resolveTapZone(relX);
  return zone === 'center' ? 'toggle-chrome' : zone;
}

export function easeInOutCubic(t: number): number {
  const clamped = Math.min(1, Math.max(0, t));
  return clamped < 0.5
    ? 4 * clamped * clamped * clamped
    : 1 - Math.pow(-2 * clamped + 2, 3) / 2;
}
