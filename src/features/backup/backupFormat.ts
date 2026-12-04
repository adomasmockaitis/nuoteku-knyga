import type { Stroke } from '../../notes/types';
import type { BookmarkEntry, SettingsMap } from '../../store/db';

export type BackupSettings = Partial<
  Pick<SettingsMap, 'lang' | 'theme' | 'layoutMode' | 'translateLabels' | 'allowTouchDrawing'>
>;

export interface NkBackupV1 {
  format: 'nk-backup';
  version: 1;
  exportedAt: string;
  settings: BackupSettings;
  bookmarks: BookmarkEntry[];
  lastPage: number | null;
  strokes: Record<string, Stroke[]>;
}

export interface BackupSummary {
  exportedAt: string;
  pagesWithNotes: number;
  totalStrokes: number;
  bookmarksCount: number;
}

export type BackupErrorCode =
  | 'invalid_json'
  | 'invalid_structure'
  | 'invalid_format'
  | 'unsupported_version'
  | 'invalid_bookmarks'
  | 'invalid_strokes'
  | 'invalid_settings'
  | 'read_failed';

export type BackupValidationResult =
  | { ok: true; data: NkBackupV1; summary: BackupSummary }
  | { ok: false; errorCode: BackupErrorCode };

export function formatBackupFilename(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `nuoteku-knyga-backup-${year}-${month}-${day}.json`;
}

function sanitizeSettings(raw: Partial<SettingsMap>): BackupSettings {
  const clean: BackupSettings = {};
  if (raw.lang === 'de' || raw.lang === 'lt') {
    clean.lang = raw.lang;
  }
  if (raw.theme === 'white' || raw.theme === 'sepia' || raw.theme === 'dark') {
    clean.theme = raw.theme;
  }
  if (raw.layoutMode === 'auto' || raw.layoutMode === 'single' || raw.layoutMode === 'double') {
    clean.layoutMode = raw.layoutMode;
  }
  if (typeof raw.translateLabels === 'boolean') {
    clean.translateLabels = raw.translateLabels;
  }
  if (typeof raw.allowTouchDrawing === 'boolean') {
    clean.allowTouchDrawing = raw.allowTouchDrawing;
  }
  return clean;
}

export function buildBackupPayload(input: {
  settings: Partial<SettingsMap>;
  bookmarks: BookmarkEntry[];
  lastPage: number | null;
  strokes: Record<number, Stroke[]>;
  exportedAt?: string;
}): NkBackupV1 {
  const cleanStrokes: Record<string, Stroke[]> = {};
  for (const [pageKey, list] of Object.entries(input.strokes)) {
    const pageNum = Number(pageKey);
    if (Number.isInteger(pageNum) && pageNum >= 0 && Array.isArray(list) && list.length > 0) {
      cleanStrokes[String(pageNum)] = list.map((s) => ({
        id: s.id,
        tool: s.tool,
        color: s.color,
        width: s.width,
        points: s.points.map((p) => [p[0], p[1], p[2]]),
        createdAt: s.createdAt,
      }));
    }
  }

  const cleanBookmarks = [...input.bookmarks]
    .filter((b) => Number.isInteger(b.page) && b.page >= 0)
    .sort((a, b) => a.page - b.page)
    .map((b) => ({ page: b.page, createdAt: b.createdAt }));

  return {
    format: 'nk-backup',
    version: 1,
    exportedAt: input.exportedAt ?? new Date().toISOString(),
    settings: sanitizeSettings(input.settings),
    bookmarks: cleanBookmarks,
    lastPage:
      typeof input.lastPage === 'number' && Number.isInteger(input.lastPage) && input.lastPage >= 0
        ? input.lastPage
        : null,
    strokes: cleanStrokes,
  };
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function isValidStroke(raw: unknown): raw is Stroke {
  if (!isPlainObject(raw)) return false;
  if (typeof raw.id !== 'string' || raw.id.length === 0) return false;
  if (raw.tool !== 'pen' && raw.tool !== 'marker') return false;
  if (typeof raw.color !== 'string' || raw.color.length === 0) return false;
  if (typeof raw.width !== 'number' || !Number.isFinite(raw.width) || raw.width <= 0) return false;
  if (!Array.isArray(raw.points) || raw.points.length === 0) return false;

  for (const pt of raw.points) {
    if (!Array.isArray(pt) || pt.length < 2 || pt.length > 3) return false;
    if (typeof pt[0] !== 'number' || !Number.isFinite(pt[0])) return false;
    if (typeof pt[1] !== 'number' || !Number.isFinite(pt[1])) return false;
    if (pt.length === 3 && (typeof pt[2] !== 'number' || !Number.isFinite(pt[2]))) return false;
  }

  return typeof raw.createdAt === 'string' || raw.createdAt === undefined;
}

export function validateBackupData(raw: unknown): BackupValidationResult {
  if (!isPlainObject(raw)) {
    return { ok: false, errorCode: 'invalid_structure' };
  }

  if (raw.format !== 'nk-backup') {
    return { ok: false, errorCode: 'invalid_format' };
  }

  if (raw.version !== 1) {
    return { ok: false, errorCode: 'unsupported_version' };
  }

  if (!isPlainObject(raw.settings)) {
    return { ok: false, errorCode: 'invalid_settings' };
  }
  const settings = sanitizeSettings(raw.settings as Partial<SettingsMap>);

  if (!Array.isArray(raw.bookmarks)) {
    return { ok: false, errorCode: 'invalid_bookmarks' };
  }
  const bookmarksMap = new Map<number, BookmarkEntry>();
  for (const item of raw.bookmarks) {
    if (!isPlainObject(item) || typeof item.page !== 'number' || !Number.isInteger(item.page) || item.page < 0) {
      return { ok: false, errorCode: 'invalid_bookmarks' };
    }
    const createdAt = typeof item.createdAt === 'string' ? item.createdAt : new Date().toISOString();
    bookmarksMap.set(item.page, { page: item.page, createdAt });
  }
  const bookmarks = [...bookmarksMap.values()].sort((a, b) => a.page - b.page);

  if (!isPlainObject(raw.strokes)) {
    return { ok: false, errorCode: 'invalid_strokes' };
  }
  const strokes: Record<string, Stroke[]> = {};
  let pagesWithNotes = 0;
  let totalStrokes = 0;

  for (const [key, list] of Object.entries(raw.strokes)) {
    const pageNum = Number(key);
    if (!Number.isInteger(pageNum) || pageNum < 0 || String(pageNum) !== key.trim()) {
      return { ok: false, errorCode: 'invalid_strokes' };
    }
    if (!Array.isArray(list)) {
      return { ok: false, errorCode: 'invalid_strokes' };
    }
    const normalizedList: Stroke[] = [];
    for (const item of list) {
      if (!isValidStroke(item)) {
        return { ok: false, errorCode: 'invalid_strokes' };
      }
      normalizedList.push({
        id: item.id,
        tool: item.tool,
        color: item.color,
        width: item.width,
        points: item.points.map((p) => [p[0], p[1], p[2] ?? 0.5]),
        createdAt: typeof item.createdAt === 'string' ? item.createdAt : new Date().toISOString(),
      });
    }
    if (normalizedList.length > 0) {
      strokes[String(pageNum)] = normalizedList;
      pagesWithNotes += 1;
      totalStrokes += normalizedList.length;
    }
  }

  let lastPage: number | null = null;
  if (raw.lastPage !== null && raw.lastPage !== undefined) {
    if (typeof raw.lastPage !== 'number' || !Number.isInteger(raw.lastPage) || raw.lastPage < 0) {
      return { ok: false, errorCode: 'invalid_settings' };
    }
    lastPage = raw.lastPage;
  }

  const exportedAt =
    typeof raw.exportedAt === 'string' && raw.exportedAt.length > 0
      ? raw.exportedAt
      : new Date().toISOString();

  return {
    ok: true,
    data: {
      format: 'nk-backup',
      version: 1,
      exportedAt,
      settings,
      bookmarks,
      lastPage,
      strokes,
    },
    summary: {
      exportedAt,
      pagesWithNotes,
      totalStrokes,
      bookmarksCount: bookmarks.length,
    },
  };
}

export function validateBackupJson(text: string): BackupValidationResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, errorCode: 'invalid_json' };
  }
  return validateBackupData(parsed);
}

export interface BackupAppSnapshot {
  settings: Partial<SettingsMap>;
  bookmarks: BookmarkEntry[];
  lastPage: number | null;
  strokes: Record<number, Stroke[]>;
}

export function mergeBackupData(
  current: BackupAppSnapshot,
  incoming: NkBackupV1,
  mode: 'merge' | 'replace'
): BackupAppSnapshot {
  if (mode === 'replace') {
    const replacedStrokes: Record<number, Stroke[]> = {};
    for (const [key, list] of Object.entries(incoming.strokes)) {
      const pageNum = Number(key);
      if (Number.isInteger(pageNum) && pageNum >= 0 && list.length > 0) {
        replacedStrokes[pageNum] = list;
      }
    }
    const nextSettings: Partial<SettingsMap> = { ...incoming.settings };
    if (incoming.lastPage !== null) {
      nextSettings.lastPage = incoming.lastPage;
    }
    return {
      settings: nextSettings,
      bookmarks: [...incoming.bookmarks].sort((a, b) => a.page - b.page),
      lastPage: incoming.lastPage,
      strokes: replacedStrokes,
    };
  }

  const mergedBookmarksMap = new Map<number, BookmarkEntry>();
  for (const b of current.bookmarks) {
    mergedBookmarksMap.set(b.page, b);
  }
  for (const b of incoming.bookmarks) {
    if (!mergedBookmarksMap.has(b.page)) {
      mergedBookmarksMap.set(b.page, b);
    }
  }
  const mergedBookmarks = [...mergedBookmarksMap.values()].sort((a, b) => a.page - b.page);

  const mergedStrokes: Record<number, Stroke[]> = {};
  for (const [key, list] of Object.entries(current.strokes)) {
    const pageNum = Number(key);
    if (Number.isInteger(pageNum) && pageNum >= 0 && list.length > 0) {
      mergedStrokes[pageNum] = [...list];
    }
  }
  for (const [key, list] of Object.entries(incoming.strokes)) {
    const pageNum = Number(key);
    if (!Number.isInteger(pageNum) || pageNum < 0 || list.length === 0) continue;
    const existing = mergedStrokes[pageNum] ?? [];
    const seenIds = new Set(existing.map((s) => s.id));
    const additions = list.filter((s) => !seenIds.has(s.id));
    if (existing.length > 0 || additions.length > 0) {
      mergedStrokes[pageNum] = [...existing, ...additions];
    }
  }

  const mergedLastPage = current.lastPage ?? incoming.lastPage;
  const mergedSettings: Partial<SettingsMap> = {
    ...incoming.settings,
    ...current.settings,
  };
  if (mergedLastPage !== null) {
    mergedSettings.lastPage = mergedLastPage;
  }

  return {
    settings: mergedSettings,
    bookmarks: mergedBookmarks,
    lastPage: mergedLastPage,
    strokes: mergedStrokes,
  };
}
