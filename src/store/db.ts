import { type DBSchema, type IDBPDatabase, openDB } from 'idb';
import type { Stroke } from '../notes/types';
import type { Language, LayoutMode, Theme } from '../types/book';

export interface SettingsMap {
  lang: Language;
  theme: Theme;
  lastPage: number;
  layoutMode: LayoutMode;
  translateLabels: boolean;
  allowTouchDrawing: boolean;
}

export interface BookmarkEntry {
  page: number;
  createdAt: string;
}

interface NkDB extends DBSchema {
  settings: {
    key: keyof SettingsMap;
    value: SettingsMap[keyof SettingsMap];
  };
  bookmarks: {
    key: number;
    value: BookmarkEntry;
  };
  strokes: {
    key: number;
    value: Stroke[];
  };
  auth: {
    key: string;
    value: CryptoKey;
  };
}

const DB_NAME = 'nk';
const DB_VERSION = 1;
const AUTH_KEY_ID = 'bookKey';

let dbPromise: Promise<IDBPDatabase<NkDB>> | null = null;

function getDb(): Promise<IDBPDatabase<NkDB>> {
  if (!dbPromise) {
    dbPromise = openDB<NkDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings');
        }
        if (!db.objectStoreNames.contains('bookmarks')) {
          db.createObjectStore('bookmarks');
        }
        if (!db.objectStoreNames.contains('strokes')) {
          db.createObjectStore('strokes');
        }
        if (!db.objectStoreNames.contains('auth')) {
          db.createObjectStore('auth');
        }
      },
    });
  }
  return dbPromise;
}

export async function getSetting<K extends keyof SettingsMap>(
  key: K
): Promise<SettingsMap[K] | undefined> {
  const db = await getDb();
  return (await db.get('settings', key)) as SettingsMap[K] | undefined;
}

export async function setSetting<K extends keyof SettingsMap>(
  key: K,
  value: SettingsMap[K]
): Promise<void> {
  const db = await getDb();
  await db.put('settings', value, key);
}

export async function getStoredAuthKey(): Promise<CryptoKey | undefined> {
  const db = await getDb();
  return db.get('auth', AUTH_KEY_ID);
}

export async function saveAuthKey(key: CryptoKey): Promise<void> {
  const db = await getDb();
  await db.put('auth', key, AUTH_KEY_ID);
}

export async function clearAuthKey(): Promise<void> {
  const db = await getDb();
  await db.delete('auth', AUTH_KEY_ID);
}

const VALID_SETTING_KEYS: ReadonlyArray<keyof SettingsMap> = [
  'lang',
  'theme',
  'lastPage',
  'layoutMode',
  'translateLabels',
  'allowTouchDrawing',
];

export async function getAllSettings(): Promise<Partial<SettingsMap>> {
  const db = await getDb();
  const result: Partial<SettingsMap> = {};
  const tx = db.transaction('settings', 'readonly');
  for (const key of VALID_SETTING_KEYS) {
    const val = await tx.store.get(key);
    if (val !== undefined) {
      (result as Record<string, unknown>)[key] = val;
    }
  }
  await tx.done;
  return result;
}

export async function replaceSettings(settings: Partial<SettingsMap>): Promise<void> {
  const db = await getDb();
  const tx = db.transaction('settings', 'readwrite');
  await tx.store.clear();
  for (const key of VALID_SETTING_KEYS) {
    const val = settings[key];
    if (val !== undefined) {
      await tx.store.put(val, key);
    }
  }
  await tx.done;
}

export async function getAllBookmarks(): Promise<BookmarkEntry[]> {
  const db = await getDb();
  const entries = await db.getAll('bookmarks');
  return entries.sort((a, b) => a.page - b.page);
}

export async function putBookmark(entry: BookmarkEntry): Promise<void> {
  const db = await getDb();
  await db.put('bookmarks', entry, entry.page);
}

export async function deleteBookmark(page: number): Promise<void> {
  const db = await getDb();
  await db.delete('bookmarks', page);
}

export async function replaceAllBookmarks(entries: BookmarkEntry[]): Promise<void> {
  const db = await getDb();
  const tx = db.transaction('bookmarks', 'readwrite');
  await tx.store.clear();
  for (const entry of entries) {
    await tx.store.put(entry, entry.page);
  }
  await tx.done;
}

export async function getPageStrokes(page: number): Promise<Stroke[]> {
  const db = await getDb();
  const strokes = await db.get('strokes', page);
  return Array.isArray(strokes) ? strokes : [];
}

export async function putPageStrokes(page: number, strokes: Stroke[]): Promise<void> {
  const db = await getDb();
  if (strokes.length === 0) {
    await db.delete('strokes', page);
  } else {
    await db.put('strokes', strokes, page);
  }
}

export async function getAllStrokes(): Promise<Record<number, Stroke[]>> {
  const db = await getDb();
  const result: Record<number, Stroke[]> = {};
  const tx = db.transaction('strokes', 'readonly');
  let cursor = await tx.store.openCursor();
  while (cursor) {
    if (Array.isArray(cursor.value) && cursor.value.length > 0) {
      result[Number(cursor.key)] = cursor.value;
    }
    cursor = await cursor.continue();
  }
  await tx.done;
  return result;
}

export async function replaceAllStrokes(strokesByPage: Record<number, Stroke[]>): Promise<void> {
  const db = await getDb();
  const tx = db.transaction('strokes', 'readwrite');
  await tx.store.clear();
  for (const [pageKey, strokes] of Object.entries(strokesByPage)) {
    const pageNum = Number(pageKey);
    if (Number.isInteger(pageNum) && pageNum >= 0 && Array.isArray(strokes) && strokes.length > 0) {
      await tx.store.put(strokes, pageNum);
    }
  }
  await tx.done;
}
