import { decryptJson } from '../../crypto/crypto';
import { fetchPacket } from '../../crypto/loader';
import type { BookManifest } from '../../types/book';

export interface TocEntry {
  page: number;
  titleDe: string;
  titleLt: string;
  level: number;
}

function extractTitle(item: Record<string, unknown>): { titleDe: string; titleLt: string } {
  const title = item.title;
  if (typeof title === 'string') {
    return { titleDe: title, titleLt: title };
  }
  if (title && typeof title === 'object') {
    const tObj = title as Record<string, unknown>;
    const de = typeof tObj.de === 'string' ? tObj.de : '';
    const lt = typeof tObj.lt === 'string' ? tObj.lt : '';
    return { titleDe: de || lt, titleLt: lt || de };
  }
  const de = typeof item.de === 'string' ? item.de : typeof item.label === 'string' ? item.label : '';
  const lt = typeof item.lt === 'string' ? item.lt : de;
  return { titleDe: de || lt, titleLt: lt || de };
}

function collectEntries(rawList: unknown, level: number, out: TocEntry[]): void {
  if (!Array.isArray(rawList)) return;
  for (const rawItem of rawList) {
    if (!rawItem || typeof rawItem !== 'object') continue;
    const item = rawItem as Record<string, unknown>;
    const page = typeof item.page === 'number' && Number.isInteger(item.page) ? item.page : null;
    const { titleDe, titleLt } = extractTitle(item);
    if (page !== null && (titleDe || titleLt)) {
      out.push({ page, titleDe, titleLt, level });
    }
    if (Array.isArray(item.children)) {
      collectEntries(item.children, level + 1, out);
    }
  }
}

// Rein im Arbeitsspeicher gehaltener TOC-Cache pro CryptoKey (nie in Storage/IDB schreiben)
const tocCacheByKey = new WeakMap<CryptoKey, Map<string, Promise<TocEntry[] | null>>>();

export async function loadToc(manifest: BookManifest, key: CryptoKey): Promise<TocEntry[] | null> {
  if (!manifest.toc) return null;

  let keyCache = tocCacheByKey.get(key);
  if (!keyCache) {
    keyCache = new Map();
    tocCacheByKey.set(key, keyCache);
  }

  const cached = keyCache.get(manifest.toc);
  if (cached) return cached;

  const task = (async () => {
    const packet = await fetchPacket(manifest.toc!);
    const raw = await decryptJson<unknown>(packet, key);
    if (!raw) return null;

    const entries: TocEntry[] = [];
    if (Array.isArray(raw)) {
      collectEntries(raw, 0, entries);
    } else if (typeof raw === 'object') {
      const obj = raw as Record<string, unknown>;
      const list = obj.entries ?? obj.items ?? obj.chapters ?? obj.toc;
      collectEntries(list, 0, entries);
    }

    return entries.length > 0 ? entries : null;
  })().catch((err) => {
    keyCache?.delete(manifest.toc!);
    throw err;
  });

  keyCache.set(manifest.toc, task);
  return task;
}
