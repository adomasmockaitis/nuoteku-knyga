import { type DBSchema, type IDBPDatabase, openDB } from 'idb';
import type { Language, LayoutMode, Theme } from '../types/book';

export interface SettingsMap {
  lang: Language;
  theme: Theme;
  lastPage: number;
  layoutMode: LayoutMode;
  translateLabels: boolean;
}

interface NkDB extends DBSchema {
  settings: {
    key: keyof SettingsMap;
    value: SettingsMap[keyof SettingsMap];
  };
  bookmarks: {
    key: number;
    value: { page: number; createdAt: string };
  };
  strokes: {
    key: number;
    value: unknown[];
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
