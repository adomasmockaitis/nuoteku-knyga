import type { BookManifest } from '../types/book';

export interface Spread {
  left: number | null;
  right: number | null;
  pages: number[];
  isCover?: boolean;
}

export function getAvailablePages(manifest: BookManifest): number[] {
  return Object.keys(manifest.pages)
    .map((key) => Number(key))
    .filter((n) => Number.isInteger(n) && n >= 0)
    .sort((a, b) => a - b);
}

export function buildSpreads(availablePages: number[], isDouble: boolean): Spread[] {
  if (availablePages.length === 0) return [];

  if (!isDouble) {
    return availablePages.map((p) => ({
      left: p,
      right: null,
      pages: [p],
      isCover: p === 0,
    }));
  }

  const spreads: Spread[] = [];
  const paired = new Map<number, { left: number | null; right: number | null }>();
  const orderedBases: number[] = [];

  for (const p of availablePages) {
    if (p === 0) {
      spreads.push({
        left: null,
        right: 0,
        pages: [0],
        isCover: true,
      });
      continue;
    }

    const pairBase = p % 2 === 0 ? p : p - 1;
    let entry = paired.get(pairBase);
    if (!entry) {
      entry = { left: null, right: null };
      paired.set(pairBase, entry);
      orderedBases.push(pairBase);
    }
    if (p % 2 === 0) {
      entry.left = p;
    } else {
      entry.right = p;
    }
  }

  for (const base of orderedBases) {
    const entry = paired.get(base);
    if (!entry) continue;
    const pages: number[] = [];
    if (entry.left !== null) pages.push(entry.left);
    if (entry.right !== null) pages.push(entry.right);
    spreads.push({
      left: entry.left,
      right: entry.right,
      pages,
    });
  }

  return spreads;
}

export function getSpreadIndexForPage(spreads: Spread[], page: number): number {
  const idx = spreads.findIndex((s) => s.pages.includes(page));
  return idx >= 0 ? idx : 0;
}

export function getSpreadForPage(
  page: number,
  availablePages: number[],
  isDouble: boolean
): Spread | null {
  const spreads = buildSpreads(availablePages, isDouble);
  if (spreads.length === 0) return null;
  const idx = getSpreadIndexForPage(spreads, page);
  return spreads[idx] ?? null;
}

export function getAdjacentPage(
  availablePages: number[],
  currentPage: number,
  isDouble: boolean,
  direction: 'prev' | 'next'
): number | null {
  const spread = getAdjacentSpread(availablePages, currentPage, isDouble, direction);
  return spread?.pages[0] ?? null;
}

export function getAdjacentSpread(
  availablePages: number[],
  currentPage: number,
  isDouble: boolean,
  direction: 'prev' | 'next'
): Spread | null {
  const spreads = buildSpreads(availablePages, isDouble);
  if (spreads.length === 0) return null;
  const idx = getSpreadIndexForPage(spreads, currentPage);
  const nextIdx = direction === 'next' ? idx + 1 : idx - 1;
  if (nextIdx < 0 || nextIdx >= spreads.length) return null;
  return spreads[nextIdx] ?? null;
}

export function getNeighborPages(
  availablePages: number[],
  currentPage: number,
  isDouble: boolean
): number[] {
  const spreads = buildSpreads(availablePages, isDouble);
  if (spreads.length === 0) return [];
  const idx = getSpreadIndexForPage(spreads, currentPage);
  const neighbors = new Set<number>();

  if (idx > 0) {
    for (const p of spreads[idx - 1].pages) neighbors.add(p);
  }
  if (idx + 1 < spreads.length) {
    for (const p of spreads[idx + 1].pages) neighbors.add(p);
  }
  return [...neighbors];
}

export function resolveTargetPage(
  requested: number,
  availablePages: number[]
): { page: number; exact: boolean } | null {
  if (availablePages.length === 0 || !Number.isFinite(requested)) return null;
  const target = Math.trunc(requested);
  if (availablePages.includes(target)) {
    return { page: target, exact: true };
  }

  let best = availablePages[0];
  let bestDist = Math.abs(best - target);

  for (let i = 1; i < availablePages.length; i += 1) {
    const candidate = availablePages[i];
    const dist = Math.abs(candidate - target);
    if (dist < bestDist || (dist === bestDist && candidate > target && best < target)) {
      best = candidate;
      bestDist = dist;
    }
  }

  return { page: best, exact: false };
}
