import { describe, expect, it } from 'vitest';
import {
  buildBackupPayload,
  formatBackupFilename,
  mergeBackupData,
  validateBackupJson,
} from '../src/features/backup/backupFormat';
import type { Stroke } from '../src/notes/types';

const SAMPLE_STROKE_A: Stroke = {
  id: 's1',
  tool: 'pen',
  color: '#00539f',
  width: 0.005,
  points: [
    [0.1, 0.2, 0.5],
    [0.3, 0.4, 0.7],
  ],
  createdAt: '2026-12-05T00:00:00.000Z',
};

const SAMPLE_STROKE_B: Stroke = {
  id: 's2',
  tool: 'marker',
  color: '#ffe600',
  width: 0.032,
  points: [
    [0.2, 0.3, 0.5],
    [0.6, 0.3, 0.5],
  ],
  createdAt: '2026-12-05T00:01:00.000Z',
};

describe('Backup format & validation', () => {
  it('erzeugt Dateinamen im Format nuoteku-knyga-backup-JJJJ-MM-TT.json', () => {
    const date = new Date(2026, 11, 5);
    expect(formatBackupFilename(date)).toBe('nuoteku-knyga-backup-2026-12-05.json');
  });

  it('erstellt Backup ohne Buchinhalt und ohne Schlüssel und validiert Roundtrip', () => {
    const payload = buildBackupPayload({
      settings: {
        lang: 'lt',
        theme: 'sepia',
        layoutMode: 'double',
        translateLabels: true,
        allowTouchDrawing: false,
      },
      bookmarks: [
        { page: 41, createdAt: '2026-12-05T00:00:00.000Z' },
        { page: 5, createdAt: '2026-12-04T00:00:00.000Z' },
      ],
      lastPage: 41,
      strokes: {
        40: [SAMPLE_STROKE_A],
        41: [],
      },
      exportedAt: '2026-12-05T00:10:00.000Z',
    });

    expect(payload.format).toBe('nk-backup');
    expect(payload.version).toBe(1);
    expect(payload.bookmarks.map((b) => b.page)).toEqual([5, 41]);
    expect(Object.keys(payload.strokes)).toEqual(['40']);
    expect('auth' in payload).toBe(false);
    expect('cryptoKey' in payload).toBe(false);

    const validated = validateBackupJson(JSON.stringify(payload));
    expect(validated.ok).toBe(true);
    if (validated.ok) {
      expect(validated.summary).toEqual({
        exportedAt: '2026-12-05T00:10:00.000Z',
        pagesWithNotes: 1,
        totalStrokes: 1,
        bookmarksCount: 2,
      });
    }
  });

  it('lehnt ungültiges JSON, falsches Format, falsche Version und defekte Strokes ab', () => {
    expect(validateBackupJson('{broken')).toEqual({ ok: false, errorCode: 'invalid_json' });
    expect(validateBackupJson('[]')).toEqual({ ok: false, errorCode: 'invalid_structure' });
    expect(validateBackupJson(JSON.stringify({ format: 'other', version: 1 }))).toEqual({
      ok: false,
      errorCode: 'invalid_format',
    });
    expect(validateBackupJson(JSON.stringify({ format: 'nk-backup', version: 2 }))).toEqual({
      ok: false,
      errorCode: 'unsupported_version',
    });
    expect(
      validateBackupJson(
        JSON.stringify({
          format: 'nk-backup',
          version: 1,
          settings: {},
          bookmarks: [{ page: -1 }],
          strokes: {},
        })
      )
    ).toEqual({ ok: false, errorCode: 'invalid_bookmarks' });
    expect(
      validateBackupJson(
        JSON.stringify({
          format: 'nk-backup',
          version: 1,
          settings: {},
          bookmarks: [],
          strokes: { '40': [{ id: 'x', tool: 'laser', color: '#000', width: 0.1, points: [[0, 0, 0.5]] }] },
        })
      )
    ).toEqual({ ok: false, errorCode: 'invalid_strokes' });
  });

  it('führt Zusammenführen (merge) und Ersetzen (replace) korrekt aus', () => {
    const current = {
      settings: { lang: 'de' as const, theme: 'white' as const },
      bookmarks: [{ page: 40, createdAt: '2026-12-01T00:00:00.000Z' }],
      lastPage: 40,
      strokes: { 40: [SAMPLE_STROKE_A] },
    };

    const incoming = buildBackupPayload({
      settings: { lang: 'lt', theme: 'dark' },
      bookmarks: [
        { page: 40, createdAt: '2026-12-05T00:00:00.000Z' },
        { page: 42, createdAt: '2026-12-05T00:00:00.000Z' },
      ],
      lastPage: 42,
      strokes: {
        40: [SAMPLE_STROKE_A, SAMPLE_STROKE_B],
        42: [SAMPLE_STROKE_B],
      },
    });

    const merged = mergeBackupData(current, incoming, 'merge');
    expect(merged.settings.lang).toBe('de');
    expect(merged.lastPage).toBe(40);
    expect(merged.bookmarks).toHaveLength(2);
    expect(merged.bookmarks[0].createdAt).toBe('2026-12-01T00:00:00.000Z');
    expect(merged.strokes[40].map((s) => s.id)).toEqual(['s1', 's2']);
    expect(merged.strokes[42].map((s) => s.id)).toEqual(['s2']);

    const replaced = mergeBackupData(current, incoming, 'replace');
    expect(replaced.settings.lang).toBe('lt');
    expect(replaced.settings.theme).toBe('dark');
    expect(replaced.lastPage).toBe(42);
    expect(replaced.bookmarks.map((b) => b.page)).toEqual([40, 42]);
    expect(replaced.strokes[40]).toHaveLength(2);
  });
});
