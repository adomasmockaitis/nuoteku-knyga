import type { GlossaryMap, InlineStyle, Language, Sentence, Term, TextBlock } from '../types/book';

export type InlineStyleKind = InlineStyle['style'];

export interface StyledRun {
  text: string;
  styles: InlineStyleKind[];
}

export interface TermChunk {
  text: string;
  start: number;
  end: number;
  term: Term | null;
  runs: StyledRun[];
}

export function collectSentenceStyles(
  block: TextBlock,
  sentence: Sentence,
  sentenceOffsetInBlock: number,
  lang: Language
): InlineStyle[] {
  const blockStyles = block.styles ?? [];
  const totalSentences = block.paragraphs.reduce((acc, p) => acc + p.sentences.length, 0);
  const sentenceLen = sentence[lang].length;
  const result: InlineStyle[] = [];

  for (const s of blockStyles) {
    if (s.lang !== lang) continue;
    if (s.sentenceId) {
      if (s.sentenceId === sentence.id) {
        result.push(s);
      }
      continue;
    }

    // No sentenceId: either single-sentence block or block-wide offset
    if (totalSentences === 1) {
      result.push(s);
    } else {
      const localStart = s.span[0] - sentenceOffsetInBlock;
      const localEnd = s.span[1] - sentenceOffsetInBlock;
      if (localEnd > 0 && localStart < sentenceLen) {
        result.push({
          ...s,
          span: [Math.max(0, localStart), Math.min(sentenceLen, localEnd)],
        });
      }
    }
  }

  return result;
}

function buildStyledRuns(
  text: string,
  chunkStart: number,
  chunkEnd: number,
  styles: InlineStyle[]
): StyledRun[] {
  const applicable: Array<{ start: number; end: number; style: InlineStyleKind }> = [];
  const boundaries = new Set<number>([chunkStart, chunkEnd]);

  for (const s of styles) {
    const start = Math.max(chunkStart, Math.min(chunkEnd, s.span[0]));
    const end = Math.max(chunkStart, Math.min(chunkEnd, s.span[1]));
    if (end > start) {
      applicable.push({ start, end, style: s.style });
      boundaries.add(start);
      boundaries.add(end);
    }
  }

  if (applicable.length === 0) {
    return [{ text: text.slice(chunkStart, chunkEnd), styles: [] }];
  }

  const points = [...boundaries].sort((a, b) => a - b);
  const runs: StyledRun[] = [];

  for (let i = 0; i < points.length - 1; i += 1) {
    const a = points[i];
    const b = points[i + 1];
    if (b <= a) continue;
    const activeStyles: InlineStyleKind[] = [];
    for (const item of applicable) {
      if (item.start <= a && item.end >= b && !activeStyles.includes(item.style)) {
        activeStyles.push(item.style);
      }
    }
    runs.push({
      text: text.slice(a, b),
      styles: activeStyles,
    });
  }

  return runs;
}

export function segmentSentence(
  text: string,
  terms: Term[] | undefined,
  styles: InlineStyle[],
  lang: Language
): TermChunk[] {
  const len = text.length;
  if (len === 0) return [];

  const normalizedTerms: Array<{ start: number; end: number; term: Term }> = [];
  for (const term of terms ?? []) {
    const rawSpan = term[lang];
    if (!rawSpan) continue;
    const start = Math.max(0, Math.min(len, rawSpan[0]));
    const end = Math.max(0, Math.min(len, rawSpan[1]));
    if (end > start) {
      normalizedTerms.push({ start, end, term });
    }
  }

  normalizedTerms.sort((a, b) => {
    if (a.start !== b.start) return a.start - b.start;
    const aTech = a.term.technical !== false ? 1 : 0;
    const bTech = b.term.technical !== false ? 1 : 0;
    if (aTech !== bTech) return bTech - aTech;
    return b.end - a.end;
  });

  const chunks: TermChunk[] = [];
  let cursor = 0;

  for (const item of normalizedTerms) {
    // Resolve overlap safely without losing text
    if (item.end <= cursor) continue;
    const start = Math.max(item.start, cursor);
    if (start >= item.end) continue;

    if (start > cursor) {
      chunks.push({
        text: text.slice(cursor, start),
        start: cursor,
        end: start,
        term: null,
        runs: buildStyledRuns(text, cursor, start, styles),
      });
    }

    chunks.push({
      text: text.slice(start, item.end),
      start,
      end: item.end,
      term: item.term,
      runs: buildStyledRuns(text, start, item.end, styles),
    });

    cursor = item.end;
  }

  if (cursor < len) {
    chunks.push({
      text: text.slice(cursor, len),
      start: cursor,
      end: len,
      term: null,
      runs: buildStyledRuns(text, cursor, len, styles),
    });
  }

  return chunks;
}

export function resolveTermTranslation(
  term: Term,
  sentence: Sentence,
  lang: Language,
  glossary: GlossaryMap | null
): { sourceText: string; translation: string; hint: string | null } {
  const [srcStart, srcEnd] = term[lang];
  const sourceText = sentence[lang].slice(srcStart, srcEnd);
  const glossEntry = term.glossaryId && glossary ? glossary[term.glossaryId] : undefined;

  let translation: string;
  if (lang === 'de') {
    const [ltStart, ltEnd] = term.lt;
    translation = term.ltGloss || glossEntry?.lt || sentence.lt.slice(ltStart, ltEnd);
  } else {
    const [deStart, deEnd] = term.de;
    translation = term.deGloss || glossEntry?.de || sentence.de.slice(deStart, deEnd);
  }

  let hint: string | null = null;
  if (term.hint?.[lang]) {
    hint = term.hint[lang];
  } else if (glossEntry?.hint) {
    hint = typeof glossEntry.hint === 'string' ? glossEntry.hint : (glossEntry.hint[lang] ?? null);
  }

  return { sourceText, translation, hint };
}
