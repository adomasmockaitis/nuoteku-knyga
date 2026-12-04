import { describe, expect, it } from 'vitest';
import { formatAvailableRanges, parsePageRange } from '../src/features/print/pageRange';

const AVAILABLE = [0, 1, 2, 3, 4, 5, 8, 12, 13, 14, 40, 41, 42];

describe('parsePageRange', () => {
  it('parst gemischte Einzelseiten und Bereiche inkl. Halbgeviertstrich, sortiert und dedupliziert', () => {
    const res = parsePageRange('12-14, 8, 1–3, 8, 0', AVAILABLE);
    expect(res).toEqual({
      ok: true,
      pages: [0, 1, 2, 3, 8, 12, 13, 14],
    });
  });

  it('akzeptiert Semikolon als Trennzeichen', () => {
    const res = parsePageRange('40; 41-42', AVAILABLE);
    expect(res).toEqual({
      ok: true,
      pages: [40, 41, 42],
    });
  });

  it('lehnt leere Eingaben ab', () => {
    expect(parsePageRange('   ', AVAILABLE)).toEqual({
      ok: false,
      errorCode: 'empty',
    });
  });

  it('lehnt ungültige Syntax ab', () => {
    expect(parsePageRange('1-5, abc', AVAILABLE)).toEqual({
      ok: false,
      errorCode: 'syntax',
    });
    expect(parsePageRange('1--5', AVAILABLE)).toEqual({
      ok: false,
      errorCode: 'syntax',
    });
  });

  it('lehnt umgekehrte Bereiche ab', () => {
    expect(parsePageRange('10-5', AVAILABLE)).toEqual({
      ok: false,
      errorCode: 'reversed_range',
    });
  });

  it('meldet nicht verfügbare Seiten mit fehlender Liste', () => {
    const res = parsePageRange('1-7, 99', AVAILABLE);
    expect(res).toEqual({
      ok: false,
      errorCode: 'unavailable_pages',
      missingPages: [6, 7, 99],
    });
  });
});

describe('formatAvailableRanges', () => {
  it('fasst zusammenhängende Seitenbereiche kompakt zusammen', () => {
    expect(formatAvailableRanges([0, 1, 5, 40, 41, 42])).toBe('0–1, 5, 40–42');
    expect(formatAvailableRanges([])).toBe('–');
  });
});
