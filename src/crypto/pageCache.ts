import type { BookManifest, BookPage } from '../types/book';
import { loadAssetUrl, loadPage } from './loader';

export interface CachedPageData {
  page: BookPage;
  assetUrls: Record<string, string>;
}

export class PageCache {
  private readonly maxEntries: number;
  private readonly cache = new Map<number, CachedPageData>();
  private readonly pending = new Map<number, Promise<CachedPageData>>();

  constructor(maxEntries = 8) {
    this.maxEntries = maxEntries;
  }

  getCached(pageNumber: number): CachedPageData | undefined {
    const entry = this.cache.get(pageNumber);
    if (entry) {
      this.cache.delete(pageNumber);
      this.cache.set(pageNumber, entry);
    }
    return entry;
  }

  async getOrLoad(
    manifest: BookManifest,
    pageNumber: number,
    key: CryptoKey,
    pinnedPages?: Set<number>
  ): Promise<CachedPageData> {
    const hit = this.getCached(pageNumber);
    if (hit) return hit;

    const inflight = this.pending.get(pageNumber);
    if (inflight) return inflight;

    const task = (async () => {
      const page = await loadPage(manifest, pageNumber, key);
      const imageAssets = new Set<string>();
      for (const block of page.blocks) {
        if (block.type === 'image') {
          imageAssets.add(block.asset);
        }
      }

      const assetUrls: Record<string, string> = {};
      try {
        await Promise.all(
          [...imageAssets].map(async (assetPath) => {
            assetUrls[assetPath] = await loadAssetUrl(manifest, assetPath, key);
          })
        );
      } catch (err) {
        for (const url of Object.values(assetUrls)) {
          URL.revokeObjectURL(url);
        }
        throw err;
      }

      const data: CachedPageData = { page, assetUrls };
      this.cache.set(pageNumber, data);
      this.evict(pinnedPages);
      return data;
    })().finally(() => {
      this.pending.delete(pageNumber);
    });

    this.pending.set(pageNumber, task);
    return task;
  }

  preload(
    manifest: BookManifest,
    pageNumbers: number[],
    key: CryptoKey,
    pinnedPages?: Set<number>
  ): void {
    for (const p of pageNumbers) {
      if (manifest.pages[String(p)] === undefined) continue;
      if (this.cache.has(p) || this.pending.has(p)) continue;
      void this.getOrLoad(manifest, p, key, pinnedPages).catch(() => {
        // Preloading errors are non-fatal
      });
    }
  }

  private evict(pinnedPages?: Set<number>): void {
    if (this.cache.size <= this.maxEntries) return;
    for (const key of this.cache.keys()) {
      if (this.cache.size <= this.maxEntries) break;
      if (pinnedPages?.has(key)) continue;
      const entry = this.cache.get(key);
      this.cache.delete(key);
      if (entry) {
        for (const url of Object.values(entry.assetUrls)) {
          URL.revokeObjectURL(url);
        }
      }
    }
  }

  clear(): void {
    for (const entry of this.cache.values()) {
      for (const url of Object.values(entry.assetUrls)) {
        URL.revokeObjectURL(url);
      }
    }
    this.cache.clear();
    this.pending.clear();
  }
}

export const pageCache = new PageCache(8);
