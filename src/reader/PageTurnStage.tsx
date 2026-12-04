import {
  type CSSProperties,
  forwardRef,
  type MouseEvent as ReactMouseEvent,
  useCallback,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
} from 'react';
import { BookPageRenderer } from '../components/BookPageRenderer';
import type { CachedPageData } from '../crypto/pageCache';
import { UI_STRINGS } from '../i18n';
import type { Language, Sentence, Term } from '../types/book';
import type { Spread } from '../utils/pagination';
import type { SwipeDirection } from './swipeLogic';

export interface PageTurnStageHandle {
  setProgress: (progress: number, dragY?: number) => void;
}

export interface PageTurnStageProps {
  fromSpread: Spread;
  toSpread: Spread;
  direction: SwipeDirection;
  isDouble: boolean;
  pageAspect: number;
  lang: Language;
  translateLabels: boolean;
  pagesData: Record<number, CachedPageData>;
  reducedMotion: boolean;
  initialProgress?: number;
  initialDragY?: number;
}

const noopSelectTerm = (
  _sentence: Sentence,
  _term: Term,
  _anchorEl: HTMLElement,
  _termKey: string
) => {};

const noopSelectSentence = (
  _sentence: Sentence,
  _event: ReactMouseEvent<HTMLElement>
) => {};

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function renderFacePage(
  pageNum: number | null,
  slotSide: 'left' | 'right' | 'single',
  pagesData: Record<number, CachedPageData>,
  pageAspect: number,
  lang: Language,
  translateLabels: boolean,
  loadingLabel: string
) {
  if (pageNum === null) {
    return (
      <div
        className={`page-frame page-frame--empty page-frame--${slotSide}`}
        style={{ '--page-aspect': String(pageAspect) } as CSSProperties}
        aria-hidden="true"
      />
    );
  }

  const data = pagesData[pageNum];
  if (!data) {
    return (
      <div
        className={`page-frame page-frame--loading page-frame--${slotSide}`}
        style={{ '--page-aspect': String(pageAspect) } as CSSProperties}
      >
        <div className="reader-status">{loadingLabel}</div>
      </div>
    );
  }

  return (
    <BookPageRenderer
      pageData={data.page}
      assetUrls={data.assetUrls}
      pageAspect={pageAspect}
      lang={lang}
      translateLabels={translateLabels}
      activeSentenceId={null}
      activeTermKey={null}
      interactive={false}
      onSelectTerm={noopSelectTerm}
      onSelectSentence={noopSelectSentence}
    />
  );
}

export const PageTurnStage = forwardRef<PageTurnStageHandle, PageTurnStageProps>(
  function PageTurnStage(
    {
      fromSpread,
      toSpread,
      direction,
      isDouble,
      pageAspect,
      lang,
      translateLabels,
      pagesData,
      reducedMotion,
      initialProgress = 0,
      initialDragY = 0.5,
    },
    ref
  ) {
    const rootRef = useRef<HTMLDivElement>(null);
    const loadingLabel = UI_STRINGS[lang].loadingPage;
    const aspect = pageAspect || 0.708;

    const fromDouble = isDouble && !fromSpread.isCover;
    const toDouble = isDouble && !toSpread.isCover;
    const useDoubleCurl = !reducedMotion && fromDouble && toDouble;
    const useSingleCurl = !reducedMotion && !fromDouble && !toDouble;

    const applyProgressVars = useCallback(
      (rawProgress: number, dragY = 0.5) => {
        const el = rootRef.current;
        if (!el) return;
        const p = clamp01(rawProgress);
        const arc = Math.sin(Math.PI * p);

        el.style.setProperty('--turn-p', p.toFixed(4));
        el.style.setProperty('--turn-arc', arc.toFixed(4));

        if (useSingleCurl) {
          const visualP = direction === 'next' ? p : 1 - p;
          const visualArc = Math.sin(Math.PI * visualP);
          const cx = (1 - visualP) * 100;
          const slantDir = dragY < 0.45 ? -1 : 1;
          const slant = slantDir * 9.5 * visualArc;
          const topX = Math.min(100, Math.max(0, cx + slant));
          const botX = Math.min(100, Math.max(0, cx - slant));
          const angleRad = Math.atan(((topX - botX) / 100) * aspect);
          const angleDeg = (angleRad * 180) / Math.PI;
          const flapWidth = Math.min(26, (100 - cx) * 0.48 + 4) * visualArc;

          el.style.setProperty('--single-cx', `${cx.toFixed(3)}%`);
          el.style.setProperty('--single-top-x', `${topX.toFixed(3)}%`);
          el.style.setProperty('--single-bot-x', `${botX.toFixed(3)}%`);
          el.style.setProperty('--single-angle', `${angleDeg.toFixed(3)}deg`);
          el.style.setProperty('--single-flap-w', `${flapWidth.toFixed(3)}%`);
        }
      },
      [aspect, direction, useSingleCurl]
    );

    useImperativeHandle(
      ref,
      () => ({
        setProgress: applyProgressVars,
      }),
      [applyProgressVars]
    );

    useLayoutEffect(() => {
      applyProgressVars(initialProgress, initialDragY);
    }, [applyProgressVars, initialDragY, initialProgress]);

    if (reducedMotion || (!useDoubleCurl && !useSingleCurl)) {
      const renderSpreadContent = (spread: Spread, doubleView: boolean) => {
        if (doubleView) {
          return (
            <>
              <div className="page-slot page-slot--left">
                {renderFacePage(
                  spread.left,
                  'left',
                  pagesData,
                  aspect,
                  lang,
                  translateLabels,
                  loadingLabel
                )}
              </div>
              <div className="page-slot page-slot--right">
                {renderFacePage(
                  spread.right,
                  'right',
                  pagesData,
                  aspect,
                  lang,
                  translateLabels,
                  loadingLabel
                )}
              </div>
            </>
          );
        }
        return (
          <div className="page-slot page-slot--single">
            {renderFacePage(
              spread.pages[0] ?? null,
              'single',
              pagesData,
              aspect,
              lang,
              translateLabels,
              loadingLabel
            )}
          </div>
        );
      };

      const baseClass = fromDouble
        ? 'book-spread book-spread--double'
        : 'book-spread book-spread--single';
      const targetClass = toDouble
        ? 'book-spread book-spread--double'
        : 'book-spread book-spread--single';

      return (
        <div
          ref={rootRef}
          className="page-turn-stage page-turn-stage--fade"
          data-turn-mode="fade"
          data-turn-dir={direction}
          style={{ '--page-aspect': String(aspect) } as CSSProperties}
        >
          <div className={`${baseClass} page-turn-fade-from`} aria-hidden="true">
            {renderSpreadContent(fromSpread, fromDouble)}
          </div>
          <div className={`${targetClass} page-turn-fade-to`}>
            {renderSpreadContent(toSpread, toDouble)}
          </div>
        </div>
      );
    }

    if (useDoubleCurl) {
      const isNext = direction === 'next';
      const baseLeft = isNext ? fromSpread.left : toSpread.left;
      const baseRight = isNext ? toSpread.right : fromSpread.right;
      const frontPage = isNext ? fromSpread.right : fromSpread.left;
      const backPage = isNext ? toSpread.left : toSpread.right;

      return (
        <div
          ref={rootRef}
          className={`page-turn-stage page-turn-stage--double page-turn-stage--${direction}`}
          data-turn-mode="double"
          data-turn-dir={direction}
          style={{ '--page-aspect': String(aspect) } as CSSProperties}
        >
          <div className="book-spread book-spread--double page-turn-base">
            <div className="page-slot page-slot--left">
              {renderFacePage(
                baseLeft,
                'left',
                pagesData,
                aspect,
                lang,
                translateLabels,
                loadingLabel
              )}
            </div>
            <div className="page-slot page-slot--right">
              {renderFacePage(
                baseRight,
                'right',
                pagesData,
                aspect,
                lang,
                translateLabels,
                loadingLabel
              )}
            </div>
          </div>

          <div className="page-turn-cast-track" aria-hidden="true">
            <div className="page-turn-cast-mover">
              <div className="page-turn-cast-shadow" />
            </div>
          </div>

          <div className="page-turn-front-leaf" aria-hidden="true">
            {renderFacePage(
              frontPage,
              isNext ? 'right' : 'left',
              pagesData,
              aspect,
              lang,
              translateLabels,
              loadingLabel
            )}
            <div className="page-turn-front-shade" />
          </div>

          <div className="page-turn-tip-track" aria-hidden="true">
            <div className="page-turn-tip-mover">
              <div className="page-turn-tip-shadow" />
            </div>
          </div>

          <div className="page-turn-back-leaf">
            {renderFacePage(
              backPage,
              isNext ? 'left' : 'right',
              pagesData,
              aspect,
              lang,
              translateLabels,
              loadingLabel
            )}
            <div className="page-turn-curl-overlay" aria-hidden="true">
              <div className="page-turn-curl-band" />
            </div>
          </div>
        </div>
      );
    }

    const isNext = direction === 'next';
    const underPage = isNext ? (toSpread.pages[0] ?? null) : (fromSpread.pages[0] ?? null);
    const overPage = isNext ? (fromSpread.pages[0] ?? null) : (toSpread.pages[0] ?? null);

    return (
      <div
        ref={rootRef}
        className={`page-turn-stage page-turn-stage--single page-turn-stage--${direction}`}
        data-turn-mode="single"
        data-turn-dir={direction}
        style={{ '--page-aspect': String(aspect) } as CSSProperties}
      >
        <div className="book-spread book-spread--single page-turn-single-under">
          <div className="page-slot page-slot--single">
            {renderFacePage(
              underPage,
              'single',
              pagesData,
              aspect,
              lang,
              translateLabels,
              loadingLabel
            )}
          </div>
        </div>

        <div className="page-turn-single-under-shadow-track" aria-hidden="true">
          <div className="page-turn-single-crease-mover">
            <div className="page-turn-single-cast-shadow" />
          </div>
        </div>

        <div className="book-spread book-spread--single page-turn-single-over">
          <div className="page-slot page-slot--single">
            {renderFacePage(
              overPage,
              'single',
              pagesData,
              aspect,
              lang,
              translateLabels,
              loadingLabel
            )}
          </div>
        </div>

        <div className="page-turn-single-flap-track" aria-hidden="true">
          <div className="page-turn-single-crease-mover">
            <div className="page-turn-single-flap">
              <div className="page-turn-single-flap-shadow" />
              <div className="page-turn-single-flap-paper" />
            </div>
          </div>
        </div>
      </div>
    );
  }
);
