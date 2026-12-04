import {
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { type CachedPageData, pageCache } from '../crypto/pageCache';
import { UI_STRINGS } from '../i18n';
import { useAppStore } from '../store/useAppStore';
import type { Sentence, Term } from '../types/book';
import {
  getAdjacentPage,
  getAvailablePages,
  getNeighborPages,
  getSpreadForPage,
} from '../utils/pagination';
import { BookPageRenderer } from './BookPageRenderer';
import { type ActiveBubble, TermBubble } from './TermBubble';

function useIsLandscape(): boolean {
  const [landscape, setLandscape] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth > window.innerHeight : false
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const update = () => {
      setLandscape(window.innerWidth > window.innerHeight);
    };
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
    };
  }, []);

  return landscape;
}

function toAnchorRect(el: HTMLElement) {
  const r = el.getBoundingClientRect();
  return {
    left: r.left,
    top: r.top,
    right: r.right,
    bottom: r.bottom,
    width: r.width,
    height: r.height,
  };
}

function isFinePointer(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(pointer: fine)').matches === true;
}

export function PageView() {
  const cryptoKey = useAppStore((s) => s.cryptoKey);
  const manifest = useAppStore((s) => s.manifest);
  const lang = useAppStore((s) => s.lang);
  const currentPage = useAppStore((s) => s.currentPage);
  const layoutMode = useAppStore((s) => s.layoutMode);
  const translateLabels = useAppStore((s) => s.translateLabels);
  const glossary = useAppStore((s) => s.glossary);
  const pageNotice = useAppStore((s) => s.pageNotice);
  const setCurrentPage = useAppStore((s) => s.setCurrentPage);
  const setPageNotice = useAppStore((s) => s.setPageNotice);

  const isLandscape = useIsLandscape();
  const isDouble = layoutMode === 'double' || (layoutMode === 'auto' && isLandscape);

  const availablePages = useMemo(
    () => (manifest ? getAvailablePages(manifest) : []),
    [manifest]
  );

  const activePage = currentPage ?? availablePages[0] ?? 0;

  const spread = useMemo(
    () => getSpreadForPage(activePage, availablePages, isDouble),
    [activePage, availablePages, isDouble]
  );

  const [pagesData, setPagesData] = useState<Record<number, CachedPageData>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeBubble, setActiveBubble] = useState<ActiveBubble | null>(null);
  const [turnAnim, setTurnAnim] = useState<{ dir: 'next' | 'prev'; id: number } | null>(null);

  const prevPageRef = useRef<number>(activePage);
  const animCounterRef = useRef(0);
  const swipeStartRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const suppressClickRef = useRef(false);
  const hoverOpenTimerRef = useRef<number | null>(null);
  const hoverCloseTimerRef = useRef<number | null>(null);

  const t = UI_STRINGS[lang];

  const clearHoverTimers = useCallback(() => {
    if (hoverOpenTimerRef.current !== null) {
      window.clearTimeout(hoverOpenTimerRef.current);
      hoverOpenTimerRef.current = null;
    }
    if (hoverCloseTimerRef.current !== null) {
      window.clearTimeout(hoverCloseTimerRef.current);
      hoverCloseTimerRef.current = null;
    }
  }, []);

  useEffect(() => clearHoverTimers, [clearHoverTimers]);

  // Trigger 3D turn animation & close bubble when page changes
  useEffect(() => {
    if (prevPageRef.current !== activePage) {
      const dir = activePage > prevPageRef.current ? 'next' : 'prev';
      prevPageRef.current = activePage;
      animCounterRef.current += 1;
      setTurnAnim({ dir, id: animCounterRef.current });
      setActiveBubble(null);
      clearHoverTimers();
    }
  }, [activePage, clearHoverTimers]);

  useEffect(() => {
    if (!turnAnim) return;
    const timer = window.setTimeout(() => setTurnAnim(null), 460);
    return () => window.clearTimeout(timer);
  }, [turnAnim]);

  // Auto-dismiss gap notice
  useEffect(() => {
    if (!pageNotice) return;
    const timer = window.setTimeout(() => setPageNotice(null), 3500);
    return () => window.clearTimeout(timer);
  }, [pageNotice, setPageNotice]);

  // Load spread pages & preload neighbors
  useEffect(() => {
    if (!cryptoKey || !manifest || !spread) return;
    let cancelled = false;
    const pinned = new Set(spread.pages);

    const allCached = spread.pages.every((p) => pageCache.getCached(p) !== undefined);
    if (!allCached) {
      setLoading(true);
    }
    setError(null);

    (async () => {
      try {
        const loadedEntries = await Promise.all(
          spread.pages.map(async (p) => {
            const data = await pageCache.getOrLoad(manifest, p, cryptoKey, pinned);
            return [p, data] as const;
          })
        );
        if (cancelled) return;

        const nextMap: Record<number, CachedPageData> = {};
        for (const [p, data] of loadedEntries) {
          nextMap[p] = data;
        }
        setPagesData(nextMap);
        setLoading(false);

        const neighbors = getNeighborPages(availablePages, activePage, isDouble);
        pageCache.preload(manifest, neighbors, cryptoKey, pinned);
      } catch {
        if (!cancelled) {
          setLoading(false);
          setError(t.pageLoadError);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activePage, availablePages, cryptoKey, isDouble, manifest, spread, t.pageLoadError]);

  const navigate = useCallback(
    (direction: 'prev' | 'next') => {
      const target = getAdjacentPage(availablePages, activePage, isDouble, direction);
      if (target !== null) {
        setCurrentPage(target);
      }
    },
    [activePage, availablePages, isDouble, setCurrentPage]
  );

  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault();
        navigate('next');
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        navigate('prev');
      } else if (e.key === 'Home' && availablePages.length > 0) {
        e.preventDefault();
        setCurrentPage(availablePages[0]);
      } else if (e.key === 'End' && availablePages.length > 0) {
        e.preventDefault();
        setCurrentPage(availablePages[availablePages.length - 1]);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [availablePages, navigate, setCurrentPage]);

  const handleSelectTerm = useCallback(
    (sentence: Sentence, term: Term, anchorEl: HTMLElement, termKey: string) => {
      clearHoverTimers();
      setActiveBubble({
        sentence,
        term,
        termKey,
        anchorRect: toAnchorRect(anchorEl),
      });
    },
    [clearHoverTimers]
  );

  const handleSelectSentence = useCallback(
    (sentence: Sentence, event: ReactMouseEvent<HTMLElement>) => {
      // Allow outer 12% edge taps on the spread to turn pages instead of opening sentence bubble
      const spreadEl = event.currentTarget.closest('.book-spread');
      if (spreadEl) {
        const rect = spreadEl.getBoundingClientRect();
        if (rect.width > 0) {
          const relX = (event.clientX - rect.left) / rect.width;
          if (relX <= 0.12 || relX >= 0.88) {
            return;
          }
        }
      }

      const selection = window.getSelection?.();
      if (selection && !selection.isCollapsed) return;

      event.stopPropagation();
      clearHoverTimers();
      setActiveBubble({
        sentence,
        term: null,
        termKey: null,
        anchorRect: toAnchorRect(event.currentTarget),
      });
    },
    [clearHoverTimers]
  );

  const handleHoverTermStart = useCallback(
    (sentence: Sentence, term: Term, anchorEl: HTMLElement, termKey: string) => {
      if (!isFinePointer()) return;
      clearHoverTimers();
      hoverOpenTimerRef.current = window.setTimeout(() => {
        setActiveBubble({
          sentence,
          term,
          termKey,
          anchorRect: toAnchorRect(anchorEl),
        });
      }, 400);
    },
    [clearHoverTimers]
  );

  const handleHoverTermEnd = useCallback(() => {
    if (!isFinePointer()) return;
    if (hoverOpenTimerRef.current !== null) {
      window.clearTimeout(hoverOpenTimerRef.current);
      hoverOpenTimerRef.current = null;
    }
    hoverCloseTimerRef.current = window.setTimeout(() => {
      setActiveBubble((prev) => (prev?.term ? null : prev));
    }, 180);
  }, []);

  const handleBubbleMouseEnter = useCallback(() => {
    if (hoverCloseTimerRef.current !== null) {
      window.clearTimeout(hoverCloseTimerRef.current);
      hoverCloseTimerRef.current = null;
    }
  }, []);

  const handleBubbleMouseLeave = useCallback(() => {
    if (!isFinePointer()) return;
    hoverCloseTimerRef.current = window.setTimeout(() => {
      setActiveBubble((prev) => (prev?.term ? null : prev));
    }, 180);
  }, []);

  const handlePointerDown = (e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    swipeStartRef.current = { x: e.clientX, y: e.clientY, time: Date.now() };
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLElement>) => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start) return;

    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    const dt = Date.now() - start.time;
    if (dt > 700) return;

    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      const selection = window.getSelection?.();
      if (selection && !selection.isCollapsed) return;
      suppressClickRef.current = true;
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 50);
      navigate(dx < 0 ? 'next' : 'prev');
    }
  };

  const handleSpreadClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (suppressClickRef.current) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('.book-term, .term-bubble, button, a, input')) return;

    const selection = window.getSelection?.();
    if (selection && !selection.isCollapsed) return;

    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const relX = (e.clientX - rect.left) / rect.width;
    if (relX <= 0.12) {
      navigate('prev');
    } else if (relX >= 0.88) {
      navigate('next');
    }
  };

  if (!manifest || !spread) return null;

  if (error) {
    return (
      <main className="reader-stage">
        <div className="error-box" role="alert">
          {error}
        </div>
      </main>
    );
  }

  const aspect = manifest.pageAspect || 0.708;
  const renderAsDouble = isDouble && !spread.isCover;

  const spreadClasses = [
    'book-spread',
    renderAsDouble ? 'book-spread--double' : 'book-spread--single',
    turnAnim ? `book-spread--turn-${turnAnim.dir}` : '',
  ]
    .filter(Boolean)
    .join(' ');

  const renderSlot = (pageNum: number | null, slotSide: 'left' | 'right' | 'single') => {
    if (pageNum === null) {
      return (
        <div
          key={`empty-${slotSide}`}
          className={`page-frame page-frame--empty page-frame--${slotSide}`}
          style={{ '--page-aspect': String(aspect) } as CSSProperties}
          aria-hidden="true"
        />
      );
    }

    const data = pagesData[pageNum];
    if (!data) {
      return (
        <div
          key={`loading-${pageNum}`}
          className={`page-frame page-frame--loading page-frame--${slotSide}`}
          style={{ '--page-aspect': String(aspect) } as CSSProperties}
        >
          <div className="reader-status">{t.loadingPage}</div>
        </div>
      );
    }

    return (
      <div key={pageNum} className={`page-slot page-slot--${slotSide}`}>
        <BookPageRenderer
          pageData={data.page}
          assetUrls={data.assetUrls}
          pageAspect={aspect}
          lang={lang}
          translateLabels={translateLabels}
          activeSentenceId={activeBubble?.sentence.id ?? null}
          activeTermKey={activeBubble?.termKey ?? null}
          onSelectTerm={handleSelectTerm}
          onSelectSentence={handleSelectSentence}
          onHoverTermStart={handleHoverTermStart}
          onHoverTermEnd={handleHoverTermEnd}
        />
      </div>
    );
  };

  return (
    <main
      className="reader-stage"
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
    >
      {pageNotice && (
        <div className="page-notice" role="status" aria-live="polite">
          {pageNotice}
        </div>
      )}

      {loading && Object.keys(pagesData).length === 0 ? (
        <div className="reader-status">{t.loadingPage}</div>
      ) : (
        <div
          key={turnAnim ? `turn-${turnAnim.id}` : 'spread'}
          className={spreadClasses}
          style={{ '--page-aspect': String(aspect) } as CSSProperties}
          onClick={handleSpreadClick}
        >
          {renderAsDouble ? (
            <>
              {renderSlot(spread.left, 'left')}
              {renderSlot(spread.right, 'right')}
            </>
          ) : (
            renderSlot(spread.pages[0] ?? null, 'single')
          )}
        </div>
      )}

      <TermBubble
        active={activeBubble}
        lang={lang}
        glossary={glossary}
        onClose={() => setActiveBubble(null)}
        onMouseEnter={handleBubbleMouseEnter}
        onMouseLeave={handleBubbleMouseLeave}
      />
    </main>
  );
}
