export type PageRangeErrorCode =
  | 'empty'
  | 'syntax'
  | 'reversed_range'
  | 'unavailable_pages'
  | 'no_matching_pages';

export type PageRangeResult =
  | { ok: true; pages: number[] }
  | { ok: false; errorCode: PageRangeErrorCode; missingPages?: number[] };

export function parsePageRange(input: string, availablePages: number[]): PageRangeResult {
  const trimmed = input.trim();
  if (!trimmed) {
    return { ok: false, errorCode: 'empty' };
  }

  const availableSet = new Set(availablePages);
  const parts = trimmed
    .split(/[,;]+/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);

  if (parts.length === 0) {
    return { ok: false, errorCode: 'empty' };
  }

  const requestedPages = new Set<number>();

  for (const part of parts) {
    const singleMatch = /^(\d+)$/.exec(part);
    if (singleMatch) {
      const pageNum = Number(singleMatch[1]);
      if (!Number.isSafeInteger(pageNum)) {
        return { ok: false, errorCode: 'syntax' };
      }
      requestedPages.add(pageNum);
      continue;
    }

    const rangeMatch = /^(\d+)\s*[-–]\s*(\d+)$/.exec(part);
    if (rangeMatch) {
      const start = Number(rangeMatch[1]);
      const end = Number(rangeMatch[2]);
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end)) {
        return { ok: false, errorCode: 'syntax' };
      }
      if (start > end) {
        return { ok: false, errorCode: 'reversed_range' };
      }
      for (let p = start; p <= end; p += 1) {
        requestedPages.add(p);
      }
      continue;
    }

    return { ok: false, errorCode: 'syntax' };
  }

  if (requestedPages.size === 0) {
    return { ok: false, errorCode: 'no_matching_pages' };
  }

  const missingPages: number[] = [];
  const validPages: number[] = [];
  for (const p of [...requestedPages].sort((a, b) => a - b)) {
    if (availableSet.has(p)) {
      validPages.push(p);
    } else {
      missingPages.push(p);
    }
  }

  if (missingPages.length > 0) {
    return { ok: false, errorCode: 'unavailable_pages', missingPages };
  }

  if (validPages.length === 0) {
    return { ok: false, errorCode: 'no_matching_pages' };
  }

  return { ok: true, pages: validPages };
}

export function formatAvailableRanges(availablePages: number[]): string {
  if (availablePages.length === 0) return '–';
  const sorted = [...new Set(availablePages)].sort((a, b) => a - b);
  const ranges: string[] = [];
  let start = sorted[0];
  let end = sorted[0];

  for (let i = 1; i < sorted.length; i += 1) {
    if (sorted[i] === end + 1) {
      end = sorted[i];
    } else {
      ranges.push(start === end ? String(start) : `${start}–${end}`);
      start = sorted[i];
      end = sorted[i];
    }
  }
  ranges.push(start === end ? String(start) : `${start}–${end}`);
  return ranges.join(', ');
}
