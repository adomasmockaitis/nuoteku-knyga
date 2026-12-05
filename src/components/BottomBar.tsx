import {
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { type CachedPageData, pageCache } from '../crypto/pageCache';
import { type TocEntry, loadToc } from '../features/toc/loadToc';
import { UI_STRINGS } from '../i18n';
import {
  findChapterForPage,
  getScrubberRange,
  pageToProgress,
  positionToPage,
} from '../reader/scrubberLogic';
import { useAppStore } from '../store/useAppStore';
import { useUiStore } from '../ui/uiStore';
import { getAvailablePages, getSpreadForPage, resolveTargetPage } from '../utils/pagination';
import { BookPageRenderer } from './BookPageRenderer';

const SCRUB_LOAD_DEBOUNCE_MS = 120;
const PREVIEW_CARD_WIDTH = 204;
const PREVIEW_THUMB_WIDTH = 180;
const PREVIEW_INNER_WIDTH = 360;

const noopSelectTerm = () => {};
const noopSelectSentence = () => {};

export function BottomBar() {
  const lang = useAppStore((s) => s.lang);
  const manifest = useAppStore((s) => s.manifest);
  const cryptoKey = useAppStore((s) => s.cryptoKey);
  const currentPage = useAppStore((s) => s.currentPage);
  const layoutMode = useAppStore((s) => s.layoutMode);
  const translateLabels = useAppStore((s) => s.translateLabels);
  const setCurrentPage = useAppStore((s) => s.setCurrentPage);
  const setPageNotice = useAppStore((s) => s.setPageNotice);

  const drawingMode = useUiStore((s) => s.drawingMode);

  const [isLandscape, setIsLandscape] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth > window.innerHeight : false
  );
  const [tocEntries, setTocEntries] = useState<TocEntry[] | null>(null);
  const [scrubbing, setScrubbing] = useState(false);
  const [scrubPage, setScrubPage] = useState<number>(0);
  const [previewData, setPreviewData] = useState<CachedPageData | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [trackWidth, setTrackWidth] = useState(320);

  const trackRef = useRef<HTMLDivElement>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const debounceTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => setIsLandscape(window.innerWidth > window.innerHeight);
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, []);

  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    const measure = () => {
      if (el.clientWidth > 0) setTrackWidth(el.clientWidth);
    };
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const obs = new ResizeObserver(measure);
      obs.observe(el);
      return () => obs.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  useEffect(() => {
    if (!manifest || !cryptoKey || !manifest.toc) {
      setTocEntries(null);
      return;
    }
    let cancelled = false;
    void loadToc(manifest, cryptoKey)
      .then((entries) => {
        if (!cancelled) setTocEntries(entries);
      })
      .catch(() => {
        if (!cancelled) setTocEntries(null);
      });
    return () => {
      cancelled = true;
    };
  }, [manifest, cryptoKey]);

  // Im Zeichenmodus aktiven Scrubber sauber beenden
  useEffect(() => {
    if (drawingMode) {
      activePointerIdRef.current = null;
      setScrubbing(false);
    }
  }, [drawingMode]);

  const availablePages = useMemo(
    () => (manifest ? getAvailablePages(manifest) : []),
    [manifest]
  );

  const range = useMemo(
    () => (manifest ? getScrubberRange(manifest) : { minPage: 0, maxPage: 0, totalPages: 0 }),
    [manifest]
  );

  const activePage = currentPage ?? availablePages[0] ?? range.minPage;
  const isDouble = layoutMode === 'double' || (layoutMode === 'auto' && isLandscape);
  const spread = useMemo(
    () => getSpreadForPage(activePage, availablePages, isDouble),
    [activePage, availablePages, isDouble]
  );

  // Miniatur-Daten für die aktuelle Vorschauseite entprellt (120 ms) laden
  useEffect(() => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    if (!scrubbing || !manifest) {
      setPreviewLoading(false);
      return;
    }

    const cached = pageCache.getCached(scrubPage);
    if (cached) {
      setPreviewData(cached);
      setPreviewLoading(false);
      return;
    }

    const hasPageData = manifest.pages[String(scrubPage)] !== undefined;
    if (!hasPageData || !cryptoKey) {
      setPreviewData(null);
      setPreviewLoading(false);
      return;
    }

    let cancelled = false;
    setPreviewData(null);
    setPreviewLoading(true);

    debounceTimerRef.current = window.setTimeout(() => {
      debounceTimerRef.current = null;
      const pinned = new Set<number>([scrubPage, activePage]);
      void pageCache
        .getOrLoad(manifest, scrubPage, cryptoKey, pinned)
        .then((data) => {
          if (cancelled) return;
          setPreviewData(data);
          setPreviewLoading(false);
        })
        .catch(() => {
          if (cancelled) return;
          setPreviewData(null);
          setPreviewLoading(false);
        });
    }, SCRUB_LOAD_DEBOUNCE_MS);

    return () => {
      cancelled = true;
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, [scrubbing, scrubPage, manifest, cryptoKey, activePage]);

  const t = UI_STRINGS[lang];

  const commitPage = useCallback(
    (requestedPage: number) => {
      const resolved = resolveTargetPage(requestedPage, availablePages);
      if (!resolved) return;
      if (resolved.page !== currentPage) {
        useUiStore.getState().setNextPageTransition('fade');
        setCurrentPage(resolved.page);
      }
      if (!resolved.exact) {
        setPageNotice(t.pageNotFoundJump(requestedPage, resolved.page));
      }
    },
    [availablePages, currentPage, setCurrentPage, setPageNotice, t]
  );

  if (!manifest) return null;

  const displayPage = scrubbing ? scrubPage : activePage;
  const progress = pageToProgress(displayPage, range.minPage, range.maxPage);
  const progressPercent = `${(progress * 100).toFixed(3)}%`;

  const footerLabel =
    spread && spread.pages.length === 2
      ? t.pagesOfTotal(spread.pages[0], spread.pages[1], range.totalPages)
      : t.pageOfTotal(spread?.pages[0] ?? activePage, range.totalPages);

  const updateScrubFromClientX = (clientX: number) => {
    const rect = trackRef.current?.getBoundingClientRect();
    const left = rect?.left ?? 0;
    const width = rect && rect.width > 0 ? rect.width : trackWidth;
    if (width > 0 && width !== trackWidth) {
      setTrackWidth(width);
    }
    const next = positionToPage(clientX, left, width, range.minPage, range.maxPage);
    setScrubPage(next);
    return next;
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (drawingMode) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();

    activePointerIdRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // Synthetische Events in Tests unterstützen ggf. kein setPointerCapture
    }
    updateScrubFromClientX(e.clientX);
    setScrubbing(true);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!scrubbing || activePointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    updateScrubFromClientX(e.clientX);
  };

  const finishScrub = (e: ReactPointerEvent<HTMLDivElement>, shouldCommit: boolean) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    activePointerIdRef.current = null;
    e.stopPropagation();
    try {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignorieren, falls Capture bereits gelöst ist
    }

    const finalPage = shouldCommit ? updateScrubFromClientX(e.clientX) : scrubPage;
    setScrubbing(false);
    if (shouldCommit) {
      commitPage(finalPage);
    }
  };

  const handleKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (drawingMode) return;
    let target: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      target = Math.min(range.maxPage, activePage + 1);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      target = Math.max(range.minPage, activePage - 1);
    } else if (e.key === 'Home') {
      target = range.minPage;
    } else if (e.key === 'End') {
      target = range.maxPage;
    }
    if (target !== null) {
      e.preventDefault();
      e.stopPropagation();
      commitPage(target);
    }
  };

  // Position der Vorschau-Karte so klemmen, dass sie nicht über den Track-Rand hinausragt
  const safeTrackWidth = Math.max(PREVIEW_CARD_WIDTH, trackWidth);
  const rawCenterPx = progress * safeTrackWidth;
  const halfCard = PREVIEW_CARD_WIDTH / 2;
  const clampedCenterPx = Math.min(
    safeTrackWidth - halfCard,
    Math.max(halfCard, rawCenterPx)
  );

  const pageAspect = manifest.pageAspect || 0.708;
  const thumbHeight = Math.round(PREVIEW_THUMB_WIDTH / pageAspect);
  const innerScale = PREVIEW_THUMB_WIDTH / PREVIEW_INNER_WIDTH;
  const previewChapter = findChapterForPage(
    scrubPage,
    tocEntries,
    previewData?.page.chapter?.[lang],
    lang
  );
  const previewPageTitle = scrubPage === 0 ? t.coverPage : `${t.pageLabel} ${scrubPage}`;

  return (
    <footer
      className={drawingMode ? 'bottom-bar bottom-bar--disabled' : 'bottom-bar'}
      aria-label={t.pageScrubberLabel}
    >
      <div
        ref={trackRef}
        className={`bottom-scrubber-hit${scrubbing ? ' bottom-scrubber-hit--active' : ''}`}
        role="slider"
        tabIndex={drawingMode ? -1 : 0}
        aria-label={t.pageScrubberLabel}
        aria-disabled={drawingMode}
        aria-valuemin={range.minPage}
        aria-valuemax={range.maxPage}
        aria-valuenow={displayPage}
        aria-valuetext={footerLabel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(e) => finishScrub(e, true)}
        onPointerCancel={(e) => finishScrub(e, false)}
        onKeyDown={handleKeyDown}
      >
        {scrubbing && (
          <div
            className="scrubber-preview-card"
            style={{ left: `${clampedCenterPx}px` }}
            aria-hidden="true"
          >
            <div
              className="scrubber-preview-thumb"
              style={
                {
                  width: `${PREVIEW_THUMB_WIDTH}px`,
                  height: `${thumbHeight}px`,
                  '--page-aspect': String(pageAspect),
                } as CSSProperties
              }
            >
              {previewData ? (
                <div
                  className="scrubber-preview-scaled"
                  style={{
                    width: `${PREVIEW_INNER_WIDTH}px`,
                    transform: `scale(${innerScale})`,
                  }}
                >
                  <BookPageRenderer
                    pageData={previewData.page}
                    assetUrls={previewData.assetUrls}
                    pageAspect={pageAspect}
                    lang={lang}
                    translateLabels={translateLabels}
                    activeSentenceId={null}
                    activeTermKey={null}
                    interactive={false}
                    onSelectTerm={noopSelectTerm}
                    onSelectSentence={noopSelectSentence}
                  />
                </div>
              ) : (
                <div className="scrubber-preview-placeholder">
                  <span className="scrubber-preview-placeholder-num">{scrubPage}</span>
                  <span className="scrubber-preview-placeholder-hint">
                    {previewLoading ? t.loadingPage : t.pageUnavailableShort}
                  </span>
                </div>
              )}
            </div>
            <div className="scrubber-preview-meta">
              <span className="scrubber-preview-page">{previewPageTitle}</span>
              {previewChapter && (
                <span className="scrubber-preview-chapter">{previewChapter}</span>
              )}
            </div>
          </div>
        )}

        <div className="bottom-scrubber-track" aria-hidden="true">
          <div className="bottom-scrubber-fill" style={{ width: progressPercent }} />
          <div className="bottom-scrubber-thumb" style={{ left: progressPercent }} />
        </div>
      </div>

      <div className="bottom-bar-label" aria-live="polite">
        {footerLabel}
      </div>
    </footer>
  );
}
