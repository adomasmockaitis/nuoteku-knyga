import {
  type CSSProperties,
  Fragment,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  useLayoutEffect,
  useMemo,
  useRef,
} from 'react';
import type { Language, Sentence, Term, TextBlock, TextRole } from '../types/book';
import { getCachedAutoFit, setCachedAutoFit } from '../utils/autoFitCache';
import {
  collectSentenceStyles,
  type InlineStyleKind,
  segmentSentence,
} from '../utils/textSegments';

export const COLOR_VAR: Record<string, string> = {
  ink: 'var(--ink)',
  accent: 'var(--accent)',
  accent2: 'var(--accent2)',
  muted: 'var(--muted)',
  onAccent: 'var(--on-accent)',
  none: 'transparent',
  accentLight: 'var(--accent-light)',
  accent2Light: 'var(--accent2-light)',
  grey: 'var(--grey-fill)',
};

interface RoleDefaults {
  fontSize: number;
  fontWeight: 400 | 500 | 600 | 700;
  lineHeight: number;
  letterSpacing?: number;
  align: 'left' | 'center' | 'right' | 'justify';
  hyphens: boolean;
}

const ROLE_DEFAULTS: Record<TextRole, RoleDefaults> = {
  runningHead: {
    fontSize: 1.85,
    fontWeight: 400,
    lineHeight: 1.2,
    letterSpacing: 0.04,
    align: 'left',
    hyphens: false,
  },
  pageNumber: {
    fontSize: 2.0,
    fontWeight: 700,
    lineHeight: 1.2,
    align: 'left',
    hyphens: false,
  },
  body: {
    fontSize: 2.25,
    fontWeight: 400,
    lineHeight: 1.35,
    align: 'justify',
    hyphens: true,
  },
  caption: {
    fontSize: 1.95,
    fontWeight: 700,
    lineHeight: 1.3,
    align: 'left',
    hyphens: true,
  },
  heading: {
    fontSize: 3.0,
    fontWeight: 700,
    lineHeight: 1.2,
    align: 'left',
    hyphens: false,
  },
  subheading: {
    fontSize: 2.5,
    fontWeight: 600,
    lineHeight: 1.25,
    align: 'left',
    hyphens: false,
  },
  chapterTitle: {
    fontSize: 4.2,
    fontWeight: 700,
    lineHeight: 1.15,
    align: 'left',
    hyphens: false,
  },
  list: {
    fontSize: 2.25,
    fontWeight: 400,
    lineHeight: 1.35,
    align: 'left',
    hyphens: true,
  },
  infobox: {
    fontSize: 2.1,
    fontWeight: 400,
    lineHeight: 1.35,
    align: 'left',
    hyphens: true,
  },
  footnote: {
    fontSize: 1.75,
    fontWeight: 400,
    lineHeight: 1.25,
    align: 'left',
    hyphens: true,
  },
  source: {
    fontSize: 1.75,
    fontWeight: 400,
    lineHeight: 1.25,
    align: 'left',
    hyphens: true,
  },
};

export interface TextBlockViewProps {
  block: TextBlock;
  pageNumber: number;
  lang: Language;
  containerWidth: number;
  activeSentenceId: string | null;
  activeTermKey: string | null;
  onSelectTerm: (sentence: Sentence, term: Term, anchorEl: HTMLElement, termKey: string) => void;
  onSelectSentence: (
    sentence: Sentence,
    event: ReactMouseEvent<HTMLElement>
  ) => void;
  onHoverTermStart?: (
    sentence: Sentence,
    term: Term,
    anchorEl: HTMLElement,
    termKey: string
  ) => void;
  onHoverTermEnd?: () => void;
}

function renderStyledText(text: string, styles: InlineStyleKind[], keyPrefix: string) {
  let node: React.ReactNode = text;
  for (let i = 0; i < styles.length; i += 1) {
    const style = styles[i];
    const key = `${keyPrefix}-${i}`;
    switch (style) {
      case 'bold':
        node = <strong key={key}>{node}</strong>;
        break;
      case 'italic':
        node = <em key={key}>{node}</em>;
        break;
      case 'underline':
        node = (
          <span key={key} className="inline-underline">
            {node}
          </span>
        );
        break;
      case 'sup':
        node = <sup key={key}>{node}</sup>;
        break;
      case 'sub':
        node = <sub key={key}>{node}</sub>;
        break;
      case 'accent':
        node = (
          <span key={key} className="inline-accent">
            {node}
          </span>
        );
        break;
    }
  }
  return node;
}

function listMarkerFor(
  listStyle: NonNullable<TextBlock['listStyle']>,
  index: number
): string | null {
  switch (listStyle) {
    case 'bar':
      return '▎';
    case 'bullet':
      return '•';
    case 'dash':
      return '–';
    case 'number':
      return `${index + 1}.`;
    case 'none':
      return null;
  }
}

export function TextBlockView({
  block,
  pageNumber,
  lang,
  containerWidth,
  activeSentenceId,
  activeTermKey,
  onSelectTerm,
  onSelectSentence,
  onHoverTermStart,
  onHoverTermEnd,
}: TextBlockViewProps) {
  const blockRef = useRef<HTMLDivElement>(null);
  const defaults = ROLE_DEFAULTS[block.role];
  const baseFontSize = block.fontSize ?? defaults.fontSize;
  const baseLineHeight = block.lineHeight ?? defaults.lineHeight;
  const letterSpacing = block.letterSpacing ?? defaults.letterSpacing;
  const align = block.align ?? defaults.align;
  const fontWeight = block.fontWeight ?? defaults.fontWeight;
  const minFontScale = block.minFontScale ?? 0.82;

  const paragraphOffsets = useMemo(() => {
    const offsets: number[][] = [];
    let offset = 0;
    for (const para of block.paragraphs) {
      const sentOffsets: number[] = [];
      for (const s of para.sentences) {
        sentOffsets.push(offset);
        offset += s[lang].length + 1;
      }
      offsets.push(sentOffsets);
    }
    return offsets;
  }, [block.paragraphs, lang]);

  useLayoutEffect(() => {
    const el = blockRef.current;
    if (!el || el.clientHeight === 0 || el.clientWidth === 0) return;

    const cached =
      containerWidth > 0
        ? getCachedAutoFit(pageNumber, block.id, lang, containerWidth)
        : undefined;

    if (cached) {
      el.style.setProperty('--autofit-scale', String(cached.fontScale));
      el.style.setProperty('--autofit-lh', String(cached.lineHeight));
      return;
    }

    let fontScale = 1;
    let lineHeight = baseLineHeight;
    el.style.setProperty('--autofit-scale', '1');
    el.style.setProperty('--autofit-lh', String(lineHeight));

    const hasColumns = (block.columns ?? 1) > 1;
    const isOverflowing = () =>
      el.scrollHeight > el.clientHeight + 1 ||
      (hasColumns && el.scrollWidth > el.clientWidth + 1);

    while (isOverflowing() && fontScale > minFontScale + 0.001) {
      fontScale = Math.max(minFontScale, Number((fontScale - 0.02).toFixed(2)));
      el.style.setProperty('--autofit-scale', String(fontScale));
    }

    const minLh = Math.min(baseLineHeight, 1.15);
    while (isOverflowing() && lineHeight > minLh + 0.001) {
      lineHeight = Math.max(minLh, Number((lineHeight - 0.05).toFixed(2)));
      el.style.setProperty('--autofit-lh', String(lineHeight));
    }

    if (isOverflowing() && import.meta.env.DEV) {
      console.warn(
        `[AutoFit] Überlauf trotz Minimum auf Seite ${pageNumber}, Block ${block.id} (${lang}): scroll=${el.scrollHeight}px > client=${el.clientHeight}px`
      );
    }

    if (containerWidth > 0) {
      setCachedAutoFit(pageNumber, block.id, lang, containerWidth, {
        fontScale,
        lineHeight,
      });
    }
  }, [
    baseFontSize,
    baseLineHeight,
    block.columns,
    block.id,
    block.paragraphs,
    containerWidth,
    lang,
    minFontScale,
    pageNumber,
  ]);

  const style = {
    left: `${block.bbox.x * 100}%`,
    top: `${block.bbox.y * 100}%`,
    width: `${block.bbox.w * 100}%`,
    height: `${block.bbox.h * 100}%`,
    '--autofit-scale': 1,
    '--autofit-lh': baseLineHeight,
    fontSize: `calc(${baseFontSize}cqw * var(--autofit-scale, 1))`,
    lineHeight: 'var(--autofit-lh)',
    fontWeight,
    letterSpacing: letterSpacing !== undefined ? `${letterSpacing}em` : undefined,
    textAlign: align,
    color: block.color ? COLOR_VAR[block.color] : 'var(--ink)',
    backgroundColor: block.fill && block.fill !== 'none' ? COLOR_VAR[block.fill] : undefined,
    columnCount: block.columns && block.columns > 1 ? block.columns : undefined,
    columnGap: block.columns && block.columns > 1 ? '3cqw' : undefined,
    // Kopf-/Fußzeile und Seitenzahl sind im Buch immer einzeilig.
    whiteSpace: block.role === 'runningHead' || block.role === 'pageNumber' ? 'nowrap' : undefined,
  } as CSSProperties;

  const renderSentences = (sentences: Sentence[], pIdx: number) =>
    sentences.map((sentence, sIdx) => {
      const sentenceOffset = paragraphOffsets[pIdx]?.[sIdx] ?? 0;
      const styles = collectSentenceStyles(block, sentence, sentenceOffset, lang);
      const chunks = segmentSentence(sentence[lang], sentence.terms, styles, lang);
      const isSentenceActive = activeSentenceId === sentence.id;

      return (
        <Fragment key={sentence.id}>
          {sIdx > 0 ? ' ' : null}
          <span
            className={
              isSentenceActive ? 'book-sentence book-sentence--active' : 'book-sentence'
            }
            data-sentence-id={sentence.id}
            onClick={(e) => {
              onSelectSentence(sentence, e);
            }}
          >
            {chunks.map((chunk, cIdx) => {
              const content = chunk.runs.map((run, rIdx) => (
                <Fragment key={`${cIdx}-${rIdx}`}>
                  {renderStyledText(run.text, run.styles, `${sentence.id}-${cIdx}-${rIdx}`)}
                </Fragment>
              ));

              if (!chunk.term) {
                return <Fragment key={`${sentence.id}-c-${cIdx}`}>{content}</Fragment>;
              }

              const term = chunk.term;
              const technical = term.technical !== false;
              const termKey = `${sentence.id}:${chunk.start}-${chunk.end}`;
              const isTermActive = activeTermKey === termKey;

              const handleActivate = (el: HTMLElement) => {
                onSelectTerm(sentence, term, el, termKey);
              };

              return (
                <span
                  key={`${sentence.id}-t-${cIdx}`}
                  role="button"
                  tabIndex={0}
                  className={[
                    'book-term',
                    technical ? 'book-term--technical' : 'book-term--plain',
                    isTermActive ? 'book-term--active' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  data-technical={technical ? 'true' : 'false'}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleActivate(e.currentTarget);
                  }}
                  onKeyDown={(e: ReactKeyboardEvent<HTMLSpanElement>) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      e.stopPropagation();
                      handleActivate(e.currentTarget);
                    }
                  }}
                  onMouseEnter={(e) => {
                    onHoverTermStart?.(sentence, term, e.currentTarget, termKey);
                  }}
                  onMouseLeave={() => {
                    onHoverTermEnd?.();
                  }}
                >
                  {content}
                </span>
              );
            })}
          </span>
        </Fragment>
      );
    });

  const classes = [
    'page-block',
    'page-text-block',
    `page-role--${block.role}`,
    defaults.hyphens ? 'page-text--hyphens' : 'page-text--no-hyphens',
    block.fill && block.fill !== 'none' ? 'page-text--filled' : '',
  ]
    .filter(Boolean)
    .join(' ');

  if (block.role === 'list') {
    const listStyle = block.listStyle ?? 'bar';
    const ListTag = listStyle === 'number' ? 'ol' : 'ul';

    return (
      <div
        ref={blockRef}
        className={classes}
        data-block-id={block.id}
        data-role={block.role}
        style={style}
      >
        <ListTag className="page-list" data-list-style={listStyle}>
          {block.paragraphs.map((para, pIdx) => {
            const marker = listMarkerFor(listStyle, pIdx);
            return (
              <li
                key={`${block.id}-li-${pIdx}`}
                className="page-list-item"
                style={para.indent ? { paddingLeft: `${para.indent * 2}cqw` } : undefined}
              >
                {marker !== null && (
                  <span className="page-list-marker" aria-hidden="true">
                    {marker}
                  </span>
                )}
                <span className="page-list-content">{renderSentences(para.sentences, pIdx)}</span>
              </li>
            );
          })}
        </ListTag>
      </div>
    );
  }

  return (
    <div
      ref={blockRef}
      className={classes}
      data-block-id={block.id}
      data-role={block.role}
      style={style}
    >
      {block.paragraphs.map((para, pIdx) => (
        <p
          key={`${block.id}-p-${pIdx}`}
          style={para.indent ? { textIndent: `${para.indent * 2}cqw` } : undefined}
        >
          {renderSentences(para.sentences, pIdx)}
        </p>
      ))}
    </div>
  );
}
