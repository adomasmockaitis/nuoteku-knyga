import type { TocEntry } from '../features/toc/loadToc';
import type { BookManifest, Language } from '../types/book';
import { getAvailablePages } from '../utils/pagination';

export interface ScrubberRange {
  minPage: number;
  maxPage: number;
  totalPages: number;
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

/**
 * Ermittelt den Seitenbereich für den Scrubber aus dem Manifest.
 * Nutzt pageCount (z. B. 135) und berücksichtigt ein vorhandenes Cover (Seite 0).
 */
export function getScrubberRange(manifest: BookManifest): ScrubberRange {
  const available = getAvailablePages(manifest);
  const hasCover = available.includes(0);
  const maxAvailable = available.length > 0 ? available[available.length - 1] : 0;
  const totalPages = Math.max(manifest.pageCount || 0, maxAvailable);
  const minPage = hasCover ? 0 : totalPages > 0 ? 1 : 0;
  const maxPage = Math.max(minPage, totalPages);
  return { minPage, maxPage, totalPages };
}

/**
 * Rechnet eine horizontale Pointer-Position auf dem Scrubber-Balken in eine Seitenzahl um.
 */
export function positionToPage(
  clientX: number,
  trackLeft: number,
  trackWidth: number,
  minPage: number,
  maxPage: number
): number {
  if (maxPage <= minPage || !Number.isFinite(trackWidth) || trackWidth <= 0) {
    return minPage;
  }
  const ratio = clamp((clientX - trackLeft) / trackWidth, 0, 1);
  return Math.round(minPage + ratio * (maxPage - minPage));
}

/**
 * Berechnet den normierten Fortschritt (0..1) für eine Seitenzahl im Scrubber-Bereich.
 */
export function pageToProgress(page: number, minPage: number, maxPage: number): number {
  if (maxPage <= minPage) return 1;
  return clamp((page - minPage) / (maxPage - minPage), 0, 1);
}

/**
 * Bestimmt den passenden Kapitelnamen für eine Vorschauseite aus geladenen Seitendaten oder dem TOC.
 */
export function findChapterForPage(
  page: number,
  tocEntries: TocEntry[] | null,
  cachedChapter: string | undefined,
  lang: Language
): string | null {
  if (cachedChapter && cachedChapter.trim().length > 0) {
    return cachedChapter.trim();
  }
  if (!tocEntries || tocEntries.length === 0) {
    return null;
  }
  const sorted = [...tocEntries].sort((a, b) => a.page - b.page);
  let matched: TocEntry | null = null;
  for (const entry of sorted) {
    if (entry.page <= page) {
      matched = entry;
    } else {
      break;
    }
  }
  if (!matched) return null;
  const title = lang === 'lt' ? matched.titleLt : matched.titleDe;
  return title.trim().length > 0 ? title.trim() : null;
}
