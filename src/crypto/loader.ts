import type { BookManifest, BookPage, GlossaryEntry, GlossaryMap } from '../types/book';
import { type BookParams, decryptJson, decryptPacket, verifyKey } from './crypto';

export function bookUrl(name: string): string {
  const base = import.meta.env.BASE_URL;
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}book/${name}`;
}

export async function fetchParams(): Promise<BookParams> {
  const res = await fetch(bookUrl('params.json'), { cache: 'no-cache' });
  if (!res.ok) {
    throw new Error(`Parameter nicht gefunden (${res.status}).`);
  }
  return (await res.json()) as BookParams;
}

export async function fetchPacket(name: string): Promise<ArrayBuffer> {
  const res = await fetch(bookUrl(name), { cache: 'no-cache' }); // immer beim Server nachfragen (ETag), offline greift der Service Worker
  if (!res.ok) {
    throw new Error(`Paket "${name}" konnte nicht geladen werden (${res.status}).`);
  }
  return res.arrayBuffer();
}

export async function fetchAndVerify(key: CryptoKey): Promise<boolean> {
  const packet = await fetchPacket('verify.bin');
  return verifyKey(packet, key);
}

export async function loadManifest(key: CryptoKey): Promise<BookManifest> {
  const packet = await fetchPacket('manifest.bin');
  return decryptJson<BookManifest>(packet, key);
}

export async function loadPage(
  manifest: BookManifest,
  pageNumber: number,
  key: CryptoKey
): Promise<BookPage> {
  const packetName = manifest.pages[String(pageNumber)];
  if (!packetName) {
    throw new Error(`Seite ${pageNumber} ist im Manifest nicht enthalten.`);
  }
  const packet = await fetchPacket(packetName);
  return decryptJson<BookPage>(packet, key);
}

export async function loadAssetUrl(
  manifest: BookManifest,
  assetPath: string,
  key: CryptoKey
): Promise<string> {
  const entry = manifest.assets[assetPath];
  if (!entry) {
    throw new Error(`Asset "${assetPath}" ist im Manifest nicht enthalten.`);
  }
  const packet = await fetchPacket(entry.file);
  const plain = await decryptPacket(packet, key);
  const blob = new Blob([plain], { type: entry.type });
  return URL.createObjectURL(blob);
}

export async function loadGlossary(
  manifest: BookManifest,
  key: CryptoKey
): Promise<GlossaryMap | null> {
  if (!manifest.glossary) return null;
  const packet = await fetchPacket(manifest.glossary);
  const raw = await decryptJson<unknown>(packet, key);
  if (!raw || typeof raw !== 'object') return null;

  const rawObj = raw as Record<string, unknown>;
  const source =
    rawObj.entries && typeof rawObj.entries === 'object' && !Array.isArray(rawObj.entries)
      ? (rawObj.entries as Record<string, unknown>)
      : rawObj;

  const map: GlossaryMap = {};
  for (const [id, val] of Object.entries(source)) {
    if (val && typeof val === 'object') {
      const entry = val as Partial<GlossaryEntry>;
      if (typeof entry.de === 'string' && typeof entry.lt === 'string') {
        map[id] = entry as GlossaryEntry;
      }
    }
  }
  return map;
}
