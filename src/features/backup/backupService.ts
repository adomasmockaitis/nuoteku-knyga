import { useNotesStore } from '../../notes/useNotesStore';
import {
  getAllBookmarks,
  getAllSettings,
  getAllStrokes,
  replaceAllBookmarks,
  replaceAllStrokes,
  replaceSettings,
} from '../../store/db';
import { useAppStore } from '../../store/useAppStore';
import {
  type BackupValidationResult,
  type NkBackupV1,
  buildBackupPayload,
  formatBackupFilename,
  mergeBackupData,
  validateBackupJson,
} from './backupFormat';

export async function exportBackupToFile(): Promise<void> {
  await useNotesStore.getState().flushPendingSaves();

  const [settings, bookmarks, strokes] = await Promise.all([
    getAllSettings(),
    getAllBookmarks(),
    getAllStrokes(),
  ]);

  const lastPage = settings.lastPage ?? useAppStore.getState().currentPage ?? null;
  const payload = buildBackupPayload({
    settings,
    bookmarks,
    lastPage,
    strokes,
  });

  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = formatBackupFilename();
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

export async function readAndValidateBackupFile(file: File): Promise<BackupValidationResult> {
  try {
    const text = await file.text();
    return validateBackupJson(text);
  } catch {
    return { ok: false, errorCode: 'read_failed' };
  }
}

export async function applyBackupImport(
  incoming: NkBackupV1,
  mode: 'merge' | 'replace'
): Promise<void> {
  await useNotesStore.getState().flushPendingSaves();

  const [settings, bookmarks, strokes] = await Promise.all([
    getAllSettings(),
    getAllBookmarks(),
    getAllStrokes(),
  ]);

  const next = mergeBackupData(
    {
      settings,
      bookmarks,
      lastPage: settings.lastPage ?? useAppStore.getState().currentPage ?? null,
      strokes,
    },
    incoming,
    mode
  );

  await Promise.all([
    replaceSettings(next.settings),
    replaceAllBookmarks(next.bookmarks),
    replaceAllStrokes(next.strokes),
  ]);

  await Promise.all([
    useAppStore.getState().reloadFromDb(),
    useNotesStore.getState().loadAllStrokes(),
  ]);
}
