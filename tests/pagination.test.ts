import { describe, expect, it } from 'vitest';
import {
  buildSpreads,
  getAdjacentPage,
  getAvailablePages,
  getNeighborPages,
  resolveTargetPage,
} from '../src/utils/pagination';
import { segmentSentence } from '../src/utils/textSegments';
import { SAMPLE_MANIFEST_40_42, SAMPLE_MANIFEST_GAPS, SAMPLE_PAGE_40 } from './fixtures/sampleBook';

describe('pagination & spread calculation', () => {
  it('ordnet gerade Seiten links und ungerade Seiten rechts im Doppelseiten-Modus', () => {
    const pages = getAvailablePages(SAMPLE_MANIFEST_40_42);
    expect(pages).toEqual([40, 41, 42]);

    const doubleSpreads = buildSpreads(pages, true);
    expect(doubleSpreads).toEqual([
      { left: 40, right: 41, pages: [40, 41] },
      { left: 42, right: null, pages: [42] },
    ]);

    const singleSpreads = buildSpreads(pages, false);
    expect(singleSpreads).toEqual([
      { left: 40, right: null, pages: [40], isCover: false },
      { left: 41, right: null, pages: [41], isCover: false },
      { left: 42, right: null, pages: [42], isCover: false },
    ]);
  });

  it('behandelt Cover (Seite 0) allein und überspringt Lücken beim Blättern', () => {
    const pages = getAvailablePages(SAMPLE_MANIFEST_GAPS);
    expect(pages).toEqual([0, 1, 5, 40, 41, 42]);

    const spreads = buildSpreads(pages, true);
    expect(spreads).toEqual([
      { left: null, right: 0, pages: [0], isCover: true },
      { left: null, right: 1, pages: [1] },
      { left: null, right: 5, pages: [5] },
      { left: 40, right: 41, pages: [40, 41] },
      { left: 42, right: null, pages: [42] },
    ]);

    expect(getAdjacentPage(pages, 5, true, 'next')).toBe(40);
    expect(getAdjacentPage(pages, 40, true, 'prev')).toBe(5);
    expect(getAdjacentPage(pages, 41, true, 'next')).toBe(42);
    expect(getAdjacentPage(pages, 42, true, 'next')).toBeNull();
    expect(getNeighborPages(pages, 40, true)).toEqual([5, 42]);
  });

  it('findet bei "Gehe zu Seite" exakte Treffer und nächste Seite bei Lücken', () => {
    const pages = getAvailablePages(SAMPLE_MANIFEST_GAPS);

    expect(resolveTargetPage(41, pages)).toEqual({ page: 41, exact: true });
    expect(resolveTargetPage(3, pages)).toEqual({ page: 5, exact: false });
    expect(resolveTargetPage(20, pages)).toEqual({ page: 5, exact: false });
    expect(resolveTargetPage(38, pages)).toEqual({ page: 40, exact: false });
    expect(resolveTargetPage(99, pages)).toEqual({ page: 42, exact: false });
    expect(resolveTargetPage(40, [])).toBeNull();
  });
});

describe('text segmentation with inline styles and terms', () => {
  it('segmentiert Terms und Inline-Styles verlustfrei', () => {
    const body = SAMPLE_PAGE_40.blocks.find((b) => b.id === 'b3');
    if (!body || body.type !== 'text') throw new Error('b3 missing');
    const sentence = body.paragraphs[0].sentences[0];
    const deStyles = (body.styles ?? []).filter((s) => s.lang === 'de');

    const chunks = segmentSentence(sentence.de, sentence.terms, deStyles, 'de');
    const reconstructed = chunks.flatMap((c) => c.runs.map((r) => r.text)).join('');
    expect(reconstructed).toBe(sentence.de);

    const filterChunk = chunks.find((c) => c.text === 'Sandfilter');
    expect(filterChunk?.term?.glossaryId).toBe('demo_filter');
    expect(filterChunk?.runs[0].styles).toContain('bold');
  });
});
