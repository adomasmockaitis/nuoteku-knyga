import type { BookManifest, BookPage } from '../types/book';
import { type BookParams, decryptJson, decryptPacket, verifyKey } from './crypto';

export function bookUrl(name: string): string {
  const base = import.meta.env.BASE_URL;
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}book/${name}`;
}

export async function fetchParams(): Promise<BookParams> {
  const res = await fetch(bookUrl('params.json'));
  if (!res.ok) {
    throw new Error(`Parameter nicht gefunden (${res.status}).`);
  }
  return (await res.json()) as BookParams;
}

export async function fetchPacket(name: string): Promise<ArrayBuffer> {
  const res = await fetch(bookUrl(name));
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
