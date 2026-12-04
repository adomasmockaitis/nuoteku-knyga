import type { Language } from '../types/book';

export interface AutoFitResult {
  fontScale: number;
  lineHeight: number;
}

const MAX_CACHE_ENTRIES = 1000;
const cache = new Map<string, AutoFitResult>();

export function autoFitCacheKey(
  pageNumber: number,
  blockId: string,
  lang: Language,
  containerWidth: number
): string {
  const bucketedWidth = Math.round(containerWidth / 4) * 4;
  return `${pageNumber}:${blockId}:${lang}:${bucketedWidth}`;
}

export function getCachedAutoFit(
  pageNumber: number,
  blockId: string,
  lang: Language,
  containerWidth: number
): AutoFitResult | undefined {
  const key = autoFitCacheKey(pageNumber, blockId, lang, containerWidth);
  const hit = cache.get(key);
  if (hit) {
    cache.delete(key);
    cache.set(key, hit);
  }
  return hit;
}

export function setCachedAutoFit(
  pageNumber: number,
  blockId: string,
  lang: Language,
  containerWidth: number,
  result: AutoFitResult
): void {
  const key = autoFitCacheKey(pageNumber, blockId, lang, containerWidth);
  if (cache.has(key)) {
    cache.delete(key);
  } else if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) {
      cache.delete(oldest);
    }
  }
  cache.set(key, result);
}

export function clearAutoFitCache(): void {
  cache.clear();
}
