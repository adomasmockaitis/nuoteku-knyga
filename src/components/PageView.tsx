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
import { ImageLightbox } from '../reader/ImageLightbox';
import { PageTurnStage, type PageTurnStageHandle } from '../reader/PageTurnStage';
import {
  classifySwipeAxis,
  computeSwipeProgress,
  computeVelocity,
  easeInOutCubic,
  isSwipePointerAllowed,
  resolveEdgeTapDirection,
  shouldCommitSwipe,
  type SwipeAxis,
  type SwipeDirection,
  type VelocitySample,
} from '../reader/swipeLogic';
import { ZoomControls } from '../reader/ZoomControls';
import {
  BOOK_DOUBLE_TAP_ZOOM,
  BOOK_MAX_ZOOM,
  BOOK_MIN_ZOOM,
  BOOK_ZOOM_STEP,
  clampPan,
  findCaptionForImage,
  INITIAL_ZOOM_STATE,
  stepZoom,
  zoomAtPoint,
  zoomCenteredOnPoint,
  type ZoomBounds,
  type ZoomState,
} from '../reader/zoomLogic';
import { useAppStore } from '../store/useAppStore';
import '../styles/reader.css';
import type { BookPage, ImageBlock, Sentence, Term } from '../types/book';
import { useUiStore } from '../ui/uiStore';
import {
  getAdjacentPage,
  getAdjacentSpread,
  getAvailablePages,
  getNeighborPages,
  getSpreadForPage,
  type Spread,
} from '../utils/pagination';
import { BookPageRenderer } from './BookPageRenderer';
import { type ActiveBubble, TermBubble } from './TermBubble';

const TURN_DURATION_MS = 600;
const REDUCED_MOTION_DURATION_MS = 200;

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

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
  );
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

interface TurnSession {
  id: number;
  fromSpread: Spread;
  toSpread: Spread;
  targetPage: number;
  direction: SwipeDirection;
  initialProgress: number;
  initialDragY: number;
}

interface LightboxState {
  block: ImageBlock;
  src: string;
  caption: string | null;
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

  const drawingMode = useUiStore((s) => s.drawingMode);
  const overlayActive = useUiStore((s) => s.overlayActive);

  const isLandscape = useIsLandscape();
  const isDouble = layoutMode === 'double' || (layoutMode === 'auto' && isLandscape);

  const availablePages = useMemo(
    () => (manifest ? getAvailablePages(manifest) : []),
    [manifest]
  );

  const activePage = currentPage ?? availablePages[0] ?? 0;

  const [displayedPage, setDisplayedPage] = useState<number>(activePage);
  const [pagesData, setPagesData] = useState<Record<number, CachedPageData>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeBubble, setActiveBubble] = useState<ActiveBubble | null>(null);
  const [turnSession, setTurnSession] = useState<TurnSession | null>(null);
  const [zoom, setZoom] = useState<ZoomState>(INITIAL_ZOOM_STATE);
  const [isZoomGesturing, setIsZoomGesturing] = useState(false);
  const [smoothZoom, setSmoothZoom] = useState(false);
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);

  const stageRef = useRef<HTMLElement>(null);
  const spreadWrapRef = useRef<HTMLDivElement>(null);
  const turnStageRef = useRef<PageTurnStageHandle>(null);

  const displayedPageRef = useRef(displayedPage);
  displayedPageRef.current = displayedPage;
  const pagesDataRef = useRef(pagesData);
  pagesDataRef.current = pagesData;
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const turnSessionRef = useRef(turnSession);
  turnSessionRef.current = turnSession;

  const animCounterRef = useRef(0);
  const animRafRef = useRef<number | null>(null);
  const commitSyncTargetRef = useRef<number | null>(null);

  const touchPointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<{
    startDist: number;
    startScale: number;
    startMidX: number;
    startMidY: number;
    startZoom: ZoomState;
  } | null>(null);
  const panRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startTx: number;
    startTy: number;
    moved: boolean;
  } | null>(null);
  const swipeRef = useRef<{
    pointerId: number;
    pointerType: string;
    startX: number;
    startY: number;
    axis: SwipeAxis;
    direction: SwipeDirection | null;
    interactiveStarted: boolean;
    progress: number;
    dragY: number;
    samples: VelocitySample[];
  } | null>(null);
  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(null);
  const suppressClickRef = useRef(false);
  const hoverOpenTimerRef = useRef<number | null>(null);
  const hoverCloseTimerRef = useRef<number | null>(null);
  const wheelEndTimerRef = useRef<number | null>(null);
  const smoothZoomTimerRef = useRef<number | null>(null);

  const t = UI_STRINGS[lang];

  const displayedSpread = useMemo(
    () => getSpreadForPage(displayedPage, availablePages, isDouble),
    [displayedPage, availablePages, isDouble]
  );

  const activeSpread = useMemo(
    () => getSpreadForPage(activePage, availablePages, isDouble),
    [activePage, availablePages, isDouble]
  );

  const cancelTurnAnimation = useCallback(() => {
    if (animRafRef.current !== null) {
      window.cancelAnimationFrame(animRafRef.current);
      animRafRef.current = null;
    }
  }, []);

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

  useEffect(() => {
    return () => {
      cancelTurnAnimation();
      clearHoverTimers();
      if (wheelEndTimerRef.current !== null) window.clearTimeout(wheelEndTimerRef.current);
      if (smoothZoomTimerRef.current !== null) window.clearTimeout(smoothZoomTimerRef.current);
    };
  }, [cancelTurnAnimation, clearHoverTimers]);

  // Auto-dismiss gap notice
  useEffect(() => {
    if (!pageNotice) return;
    const timer = window.setTimeout(() => setPageNotice(null), 3500);
    return () => window.clearTimeout(timer);
  }, [pageNotice, setPageNotice]);

  // Close bubble when entering drawingMode or opening an overlay
  useEffect(() => {
    if (drawingMode || overlayActive) {
      setActiveBubble(null);
      clearHoverTimers();
    }
  }, [clearHoverTimers, drawingMode, overlayActive]);

  // Helper to get stage & book dimensions for zoom/pan clamping
  const getBookBounds = useCallback((): ZoomBounds => {
    const stageEl = stageRef.current;
    const spreadEl = spreadWrapRef.current;
    const viewportWidth = stageEl?.clientWidth || window.innerWidth || 800;
    const viewportHeight = stageEl?.clientHeight || window.innerHeight || 600;
    const contentWidth = spreadEl?.clientWidth || viewportWidth;
    const contentHeight = spreadEl?.clientHeight || viewportHeight;
    return { contentWidth, contentHeight, viewportWidth, viewportHeight };
  }, []);

  const toStageCoords = useCallback((clientX: number, clientY: number) => {
    const stageEl = stageRef.current;
    if (!stageEl) return { x: 0, y: 0 };
    const rect = stageEl.getBoundingClientRect();
    const cx = rect.width > 0 ? rect.left + rect.width / 2 : window.innerWidth / 2;
    const cy = rect.height > 0 ? rect.top + rect.height / 2 : window.innerHeight / 2;
    return { x: clientX - cx, y: clientY - cy };
  }, []);

  const triggerSmoothZoom = useCallback(() => {
    setSmoothZoom(true);
    if (smoothZoomTimerRef.current !== null) {
      window.clearTimeout(smoothZoomTimerRef.current);
    }
    smoothZoomTimerRef.current = window.setTimeout(() => {
      setSmoothZoom(false);
    }, 240);
  }, []);

  const resetZoom = useCallback(() => {
    setZoom(INITIAL_ZOOM_STATE);
    setIsZoomGesturing(false);
    setSmoothZoom(false);
  }, []);

  // Animate turn progress from startP -> endP via rAF without React re-renders
  const runTurnTween = useCallback(
    (
      fromP: number,
      toP: number,
      durationMs: number,
      dragY: number,
      onComplete: () => void
    ) => {
      cancelTurnAnimation();
      const reduced = prefersReducedMotion();
      if (reduced && durationMs <= 0) {
        turnStageRef.current?.setProgress(toP, dragY);
        onComplete();
        return;
      }

      const effectiveDuration = reduced
        ? Math.min(durationMs, REDUCED_MOTION_DURATION_MS)
        : Math.max(120, durationMs);
      const startTime = typeof performance !== 'undefined' ? performance.now() : Date.now();

      const step = (now: number) => {
        const elapsed = Math.max(0, now - startTime);
        const rawT = Math.min(1, elapsed / effectiveDuration);
        const eased = easeInOutCubic(rawT);
        const p = fromP + (toP - fromP) * eased;
        turnStageRef.current?.setProgress(p, dragY);

        if (rawT < 1) {
          animRafRef.current = window.requestAnimationFrame(step);
        } else {
          animRafRef.current = null;
          onComplete();
        }
      };

      animRafRef.current = window.requestAnimationFrame(step);
    },
    [cancelTurnAnimation]
  );

  // Sync activePage changes -> preload target spread -> run realistic turn animation
  useEffect(() => {
    if (!cryptoKey || !manifest) return;

    if (activePage === displayedPageRef.current) {
      commitSyncTargetRef.current = null;
      return;
    }

    // Interactive swipe already finished its animation and committed this page
    if (commitSyncTargetRef.current === activePage) {
      commitSyncTargetRef.current = null;
      setDisplayedPage(activePage);
      setTurnSession(null);
      return;
    }

    const fromSpread = getSpreadForPage(displayedPageRef.current, availablePages, isDouble);
    const toSpread = activeSpread;
    if (!fromSpread || !toSpread) {
      setDisplayedPage(activePage);
      return;
    }

    // Same spread (e.g. jump between left and right page of current spread)
    const sameSpread =
      fromSpread.left === toSpread.left &&
      fromSpread.right === toSpread.right &&
      fromSpread.pages.length === toSpread.pages.length;

    setActiveBubble(null);
    clearHoverTimers();
    resetZoom();

    if (sameSpread) {
      setDisplayedPage(activePage);
      setTurnSession(null);
      return;
    }

    const direction: SwipeDirection = activePage > displayedPageRef.current ? 'next' : 'prev';

    // In drawing mode: no page-turn animation
    if (useUiStore.getState().drawingMode) {
      cancelTurnAnimation();
      setTurnSession(null);
      setDisplayedPage(activePage);
      return;
    }

    let cancelled = false;
    const pinned = new Set<number>([...fromSpread.pages, ...toSpread.pages]);

    (async () => {
      try {
        const loadedEntries = await Promise.all(
          toSpread.pages.map(async (p) => {
            const data = await pageCache.getOrLoad(manifest, p, cryptoKey, pinned);
            return [p, data] as const;
          })
        );
        if (cancelled) return;

        setPagesData((prev) => {
          const next = { ...prev };
          for (const [p, data] of loadedEntries) {
            next[p] = data;
          }
          return next;
        });

        animCounterRef.current += 1;
        const session: TurnSession = {
          id: animCounterRef.current,
          fromSpread,
          toSpread,
          targetPage: activePage,
          direction,
          initialProgress: 0,
          initialDragY: 0.5,
        };
        setTurnSession(session);

        const duration = prefersReducedMotion() ? REDUCED_MOTION_DURATION_MS : TURN_DURATION_MS;
        runTurnTween(0, 1, duration, 0.5, () => {
          if (cancelled) return;
          setDisplayedPage(activePage);
          setTurnSession(null);
        });
      } catch {
        if (!cancelled) {
          setTurnSession(null);
          setDisplayedPage(activePage);
        }
      }
    })();

    return () => {
      cancelled = true;
      cancelTurnAnimation();
    };
  }, [
    activePage,
    activeSpread,
    availablePages,
    cancelTurnAnimation,
    clearHoverTimers,
    cryptoKey,
    isDouble,
    manifest,
    resetZoom,
    runTurnTween,
  ]);

  // Load displayed spread & preload adjacent spreads (so interactive swipe has decrypted pages ready)
  useEffect(() => {
    if (!cryptoKey || !manifest || !displayedSpread) return;
    let cancelled = false;

    const neighbors = getNeighborPages(availablePages, displayedPage, isDouble);
    const pinned = new Set<number>([
      ...displayedSpread.pages,
      ...(activeSpread?.pages ?? []),
      ...neighbors,
    ]);

    const allCached = displayedSpread.pages.every((p) => pageCache.getCached(p) !== undefined);
    if (!allCached) {
      setLoading(true);
    }
    setError(null);

    (async () => {
      try {
        const loadedEntries = await Promise.all(
          displayedSpread.pages.map(async (p) => {
            const data = await pageCache.getOrLoad(manifest, p, cryptoKey, pinned);
            return [p, data] as const;
          })
        );
        if (cancelled) return;

        setPagesData((prev) => {
          const next = { ...prev };
          for (const [p, data] of loadedEntries) {
            next[p] = data;
          }
          return next;
        });
        setLoading(false);

        pageCache.preload(manifest, neighbors, cryptoKey, pinned);

        // Also sync any already-cached neighbors into state for immediate interactive curl
        const neighborEntries: Array<readonly [number, CachedPageData]> = [];
        for (const np of neighbors) {
          const cached = pageCache.getCached(np);
          if (cached) {
            neighborEntries.push([np, cached]);
          } else {
            void pageCache
              .getOrLoad(manifest, np, cryptoKey, pinned)
              .then((data) => {
                if (cancelled) return;
                setPagesData((prev) => ({ ...prev, [np]: data }));
              })
              .catch(() => {
                // Non-fatal preload error
              });
          }
        }
        if (neighborEntries.length > 0) {
          setPagesData((prev) => {
            const next = { ...prev };
            for (const [p, data] of neighborEntries) {
              next[p] = data;
            }
            return next;
          });
        }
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
  }, [
    activeSpread,
    availablePages,
    cryptoKey,
    displayedPage,
    displayedSpread,
    isDouble,
    manifest,
    t.pageLoadError,
  ]);

  const navigate = useCallback(
    (direction: 'prev' | 'next') => {
      if (useUiStore.getState().overlayActive) return;
      const target = getAdjacentPage(availablePages, activePage, isDouble, direction);
      if (target !== null) {
        setCurrentPage(target);
      }
    },
    [activePage, availablePages, isDouble, setCurrentPage]
  );

  // Keyboard navigation (disabled when overlayActive)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (useUiStore.getState().overlayActive) return;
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

  // Non-passive wheel (Ctrl+Wheel / Trackpad pinch) & multi-touch touchmove prevention
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      if (useUiStore.getState().overlayActive) return;
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();

      const cur = zoomRef.current;
      const factor = Math.exp(-e.deltaY * 0.004);
      const focal = toStageCoords(e.clientX, e.clientY);
      const next = zoomAtPoint(
        cur,
        cur.scale * factor,
        focal.x,
        focal.y,
        getBookBounds(),
        BOOK_MIN_ZOOM,
        BOOK_MAX_ZOOM
      );

      setIsZoomGesturing(true);
      setActiveBubble(null);
      setZoom(next);

      if (wheelEndTimerRef.current !== null) {
        window.clearTimeout(wheelEndTimerRef.current);
      }
      wheelEndTimerRef.current = window.setTimeout(() => {
        setIsZoomGesturing(false);
      }, 150);
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (useUiStore.getState().overlayActive) return;
      if (e.touches.length >= 2) {
        e.preventDefault();
      }
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    el.addEventListener('touchmove', handleTouchMove, { passive: false });
    return () => {
      el.removeEventListener('wheel', handleWheel);
      el.removeEventListener('touchmove', handleTouchMove);
    };
  }, [getBookBounds, toStageCoords]);

  const handleSelectTerm = useCallback(
    (sentence: Sentence, term: Term, anchorEl: HTMLElement, termKey: string) => {
      if (useUiStore.getState().drawingMode || useUiStore.getState().overlayActive) return;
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
      if (useUiStore.getState().drawingMode || useUiStore.getState().overlayActive) return;

      // Allow outer 12% edge taps on the unzoomed spread to turn pages instead of opening sentence bubble
      if (zoomRef.current.scale <= 1.01) {
        const spreadEl = event.currentTarget.closest('.book-spread');
        if (spreadEl) {
          const rect = spreadEl.getBoundingClientRect();
          if (rect.width > 0) {
            const relX = (event.clientX - rect.left) / rect.width;
            if (resolveEdgeTapDirection(relX) !== null) {
              return;
            }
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
      if (useUiStore.getState().drawingMode || useUiStore.getState().overlayActive) return;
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

  const handleOpenImage = useCallback(
    (block: ImageBlock, src: string, pageData: BookPage) => {
      if (
        useUiStore.getState().drawingMode ||
        useUiStore.getState().overlayActive ||
        suppressClickRef.current
      ) {
        return;
      }
      setActiveBubble(null);
      clearHoverTimers();
      const caption = findCaptionForImage(pageData, block, lang);
      setLightbox({ block, src, caption });
    },
    [clearHoverTimers, lang]
  );

  const handlePointerDown = (e: ReactPointerEvent<HTMLElement>) => {
    if (useUiStore.getState().overlayActive) return;
    // Never accept pen for reader swipe/zoom/pan
    if (e.pointerType === 'pen') return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    const target = e.target as HTMLElement | null;
    if (target?.closest('.zoom-controls, .term-bubble')) return;

    if (e.pointerType === 'touch') {
      touchPointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

      // 2-finger pinch-zoom is allowed even in drawingMode
      if (touchPointersRef.current.size === 2) {
        const pts = [...touchPointersRef.current.values()];
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const mid = toStageCoords((pts[0].x + pts[1].x) / 2, (pts[0].y + pts[1].y) / 2);

        // Cancel any active swipe or single-finger pan
        if (swipeRef.current?.interactiveStarted) {
          cancelTurnAnimation();
          setTurnSession(null);
        }
        swipeRef.current = null;
        panRef.current = null;
        setActiveBubble(null);
        setIsZoomGesturing(true);

        pinchRef.current = {
          startDist: Math.max(1, dist),
          startScale: zoomRef.current.scale,
          startMidX: mid.x,
          startMidY: mid.y,
          startZoom: zoomRef.current,
        };
        return;
      }
    }

    const inDrawingMode = useUiStore.getState().drawingMode;

    // 1-finger pan when zoomed (touch allowed in drawingMode too; mouse pan only when not drawing)
    if (zoomRef.current.scale > 1.01) {
      if (e.pointerType === 'touch' || !inDrawingMode) {
        panRef.current = {
          pointerId: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          startTx: zoomRef.current.tx,
          startTy: zoomRef.current.ty,
          moved: false,
        };
        setIsZoomGesturing(true);
      }
      return;
    }

    // Swipe / tap only outside drawingMode and when not on interactive UI controls
    if (inDrawingMode) return;
    if (!isSwipePointerAllowed(e.pointerType)) return;
    if (target?.closest('button, a, input')) return;

    swipeRef.current = {
      pointerId: e.pointerId,
      pointerType: e.pointerType,
      startX: e.clientX,
      startY: e.clientY,
      axis: 'pending',
      direction: null,
      interactiveStarted: false,
      progress: 0,
      dragY: 0.5,
      samples: [{ x: e.clientX, t: Date.now() }],
    };
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLElement>) => {
    if (useUiStore.getState().overlayActive || e.pointerType === 'pen') return;

    if (e.pointerType === 'touch' && touchPointersRef.current.has(e.pointerId)) {
      touchPointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (pinchRef.current && touchPointersRef.current.size >= 2) {
      const pts = [...touchPointersRef.current.values()];
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const mid = toStageCoords((pts[0].x + pts[1].x) / 2, (pts[0].y + pts[1].y) / 2);
      const ratio = dist / pinchRef.current.startDist;
      const targetScale = pinchRef.current.startScale * ratio;
      const bounds = getBookBounds();

      const anchored = zoomAtPoint(
        pinchRef.current.startZoom,
        targetScale,
        pinchRef.current.startMidX,
        pinchRef.current.startMidY,
        bounds,
        BOOK_MIN_ZOOM,
        BOOK_MAX_ZOOM
      );
      const panned = clampPan(
        anchored.tx + (mid.x - pinchRef.current.startMidX),
        anchored.ty + (mid.y - pinchRef.current.startMidY),
        anchored.scale,
        bounds
      );
      setZoom({ scale: anchored.scale, tx: panned.tx, ty: panned.ty });
      return;
    }

    if (panRef.current && panRef.current.pointerId === e.pointerId) {
      const dx = e.clientX - panRef.current.startX;
      const dy = e.clientY - panRef.current.startY;
      if (Math.hypot(dx, dy) > 6) {
        panRef.current.moved = true;
      }
      const pan = clampPan(
        panRef.current.startTx + dx,
        panRef.current.startTy + dy,
        zoomRef.current.scale,
        getBookBounds()
      );
      setZoom((prev) => ({ ...prev, tx: pan.tx, ty: pan.ty }));
      return;
    }

    const swipe = swipeRef.current;
    if (!swipe || swipe.pointerId !== e.pointerId) return;
    if (useUiStore.getState().drawingMode || zoomRef.current.scale > 1.01) {
      swipeRef.current = null;
      return;
    }

    const dx = e.clientX - swipe.startX;
    const dy = e.clientY - swipe.startY;

    if (swipe.axis === 'pending') {
      const axis = classifySwipeAxis(dx, dy);
      if (axis === 'pending') return;
      if (axis === 'vertical') {
        // Do not intercept vertical gestures
        swipeRef.current = null;
        return;
      }
      const selection = window.getSelection?.();
      if (selection && !selection.isCollapsed) {
        swipeRef.current = null;
        return;
      }
      swipe.axis = 'horizontal';
    }

    const dir: SwipeDirection = dx < 0 ? 'next' : 'prev';
    const currentFromSpread = getSpreadForPage(
      displayedPageRef.current,
      availablePages,
      isDouble
    );
    const targetSpread = getAdjacentSpread(
      availablePages,
      displayedPageRef.current,
      isDouble,
      dir
    );

    if (!currentFromSpread || !targetSpread) {
      return;
    }

    swipe.samples.push({ x: e.clientX, t: Date.now() });
    if (swipe.samples.length > 8) {
      swipe.samples.shift();
    }

    const spreadEl = spreadWrapRef.current?.querySelector('.book-spread') ?? spreadWrapRef.current;
    const spreadRect = spreadEl?.getBoundingClientRect();
    const stageRect = stageRef.current?.getBoundingClientRect();
    const containerWidth =
      (spreadRect && spreadRect.width > 0 ? spreadRect.width : 0) ||
      (stageRect && stageRect.width > 0 ? stageRect.width : 0) ||
      stageRef.current?.clientWidth ||
      window.innerWidth ||
      800;

    const progress = computeSwipeProgress(dx, containerWidth, dir);
    const dragY =
      spreadRect && spreadRect.height > 0
        ? Math.min(1, Math.max(0, (e.clientY - spreadRect.top) / spreadRect.height))
        : 0.5;

    swipe.direction = dir;
    swipe.progress = progress;
    swipe.dragY = dragY;

    if (!swipe.interactiveStarted) {
      const targetReady = targetSpread.pages.every(
        (p) => pagesDataRef.current[p] !== undefined || pageCache.getCached(p) !== undefined
      );
      if (!targetReady) {
        if (cryptoKey && manifest) {
          pageCache.preload(manifest, targetSpread.pages, cryptoKey, new Set(targetSpread.pages));
        }
        return;
      }

      // Ensure cached entries are merged into pagesData before mounting PageTurnStage
      const missingFromState = targetSpread.pages.filter((p) => !pagesDataRef.current[p]);
      if (missingFromState.length > 0) {
        setPagesData((prev) => {
          const next = { ...prev };
          for (const p of missingFromState) {
            const cached = pageCache.getCached(p);
            if (cached) next[p] = cached;
          }
          return next;
        });
      }

      cancelTurnAnimation();
      setActiveBubble(null);
      clearHoverTimers();
      animCounterRef.current += 1;
      swipe.interactiveStarted = true;
      setTurnSession({
        id: animCounterRef.current,
        fromSpread: currentFromSpread,
        toSpread: targetSpread,
        targetPage: targetSpread.pages[0] ?? displayedPageRef.current,
        direction: dir,
        initialProgress: progress,
        initialDragY: dragY,
      });
      return;
    }

    if (turnSessionRef.current && turnSessionRef.current.direction !== dir) {
      turnStageRef.current?.setProgress(0, dragY);
      return;
    }

    turnStageRef.current?.setProgress(progress, dragY);
  };

  const handlePointerUpOrCancel = (e: ReactPointerEvent<HTMLElement>) => {
    if (e.pointerType === 'touch') {
      touchPointersRef.current.delete(e.pointerId);
    }

    if (pinchRef.current && touchPointersRef.current.size < 2) {
      pinchRef.current = null;
      setIsZoomGesturing(false);
      suppressClickRef.current = true;
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 60);
    }

    if (panRef.current && panRef.current.pointerId === e.pointerId) {
      const moved = panRef.current.moved;
      panRef.current = null;
      setIsZoomGesturing(false);
      if (moved) {
        suppressClickRef.current = true;
        window.setTimeout(() => {
          suppressClickRef.current = false;
        }, 60);
        return;
      }
    }

    const swipe = swipeRef.current;
    if (swipe && swipe.pointerId === e.pointerId) {
      swipeRef.current = null;

      if (swipe.interactiveStarted && swipe.direction) {
        suppressClickRef.current = true;
        window.setTimeout(() => {
          suppressClickRef.current = false;
        }, 80);

        const dir = swipe.direction;
        const activeTurn = turnSessionRef.current;
        const velocity = computeVelocity(swipe.samples);
        const shouldCommit =
          e.type !== 'pointercancel' &&
          activeTurn !== null &&
          shouldCommitSwipe({
            progress: swipe.progress,
            velocityPxPerMs: velocity,
            direction: dir,
          });

        if (shouldCommit && activeTurn) {
          const remaining = Math.max(0, 1 - swipe.progress);
          const duration = prefersReducedMotion()
            ? REDUCED_MOTION_DURATION_MS
            : Math.max(180, remaining * TURN_DURATION_MS);
          const targetPage = activeTurn.targetPage;
          runTurnTween(swipe.progress, 1, duration, swipe.dragY, () => {
            commitSyncTargetRef.current = targetPage;
            setDisplayedPage(targetPage);
            setTurnSession(null);
            setCurrentPage(targetPage);
          });
        } else {
          const duration = Math.max(160, swipe.progress * 420);
          runTurnTween(swipe.progress, 0, duration, swipe.dragY, () => {
            setTurnSession(null);
          });
        }
        return;
      }

      // Fallback non-interactive horizontal swipe if target spread was still decrypting
      if (
        e.type !== 'pointercancel' &&
        swipe.axis === 'horizontal' &&
        swipe.direction &&
        !useUiStore.getState().drawingMode
      ) {
        const velocity = computeVelocity(swipe.samples);
        if (
          shouldCommitSwipe({
            progress: swipe.progress,
            velocityPxPerMs: velocity,
            direction: swipe.direction,
          })
        ) {
          suppressClickRef.current = true;
          window.setTimeout(() => {
            suppressClickRef.current = false;
          }, 60);
          navigate(swipe.direction);
          return;
        }
      }
    }

    // Double-tap zoom (only in reading mode, not on outer 12% edges when unzoomed, not on images/controls)
    if (
      e.type === 'pointerup' &&
      !useUiStore.getState().drawingMode &&
      !useUiStore.getState().overlayActive &&
      isSwipePointerAllowed(e.pointerType)
    ) {
      const target = e.target as HTMLElement | null;
      if (
        !target?.closest(
          '.book-term, .term-bubble, button, a, input, .zoom-controls, .page-image-block'
        )
      ) {
        const now = Date.now();
        const prevTap = lastTapRef.current;
        const spreadRect = spreadWrapRef.current?.getBoundingClientRect();
        const relX =
          spreadRect && spreadRect.width > 0
            ? (e.clientX - spreadRect.left) / spreadRect.width
            : 0.5;
        const isEdge = zoomRef.current.scale <= 1.01 && resolveEdgeTapDirection(relX) !== null;

        if (
          !isEdge &&
          prevTap &&
          now - prevTap.time <= 300 &&
          Math.hypot(e.clientX - prevTap.x, e.clientY - prevTap.y) <= 28
        ) {
          lastTapRef.current = null;
          suppressClickRef.current = true;
          window.setTimeout(() => {
            suppressClickRef.current = false;
          }, 80);

          const tapPt = toStageCoords(e.clientX, e.clientY);
          triggerSmoothZoom();
          setActiveBubble(null);
          setZoom((cur) =>
            cur.scale > 1.15
              ? INITIAL_ZOOM_STATE
              : zoomCenteredOnPoint(
                  cur,
                  BOOK_DOUBLE_TAP_ZOOM,
                  tapPt.x,
                  tapPt.y,
                  getBookBounds(),
                  BOOK_MIN_ZOOM,
                  BOOK_MAX_ZOOM
                )
          );
          return;
        }

        if (!isEdge) {
          lastTapRef.current = { time: now, x: e.clientX, y: e.clientY };
        }
      }
    }
  };

  const handleSpreadClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (
      suppressClickRef.current ||
      useUiStore.getState().drawingMode ||
      useUiStore.getState().overlayActive ||
      zoomRef.current.scale > 1.01
    ) {
      return;
    }

    const target = e.target as HTMLElement | null;
    if (target?.closest('.book-term, .term-bubble, button, a, input, .zoom-controls')) return;

    const selection = window.getSelection?.();
    if (selection && !selection.isCollapsed) return;

    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const relX = (e.clientX - rect.left) / rect.width;
    const dir = resolveEdgeTapDirection(relX);
    if (dir) {
      navigate(dir);
    }
  };

  if (!manifest || !displayedSpread) return null;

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
  const renderAsDouble = isDouble && !displayedSpread.isCover;

  const spreadClasses = [
    'book-spread',
    renderAsDouble ? 'book-spread--double' : 'book-spread--single',
  ].join(' ');

  const zoomWrapClasses = [
    'book-zoom-wrap',
    isZoomGesturing ? 'book-zoom-wrap--gesturing' : '',
    smoothZoom ? 'book-zoom-wrap--smooth' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const zoomStyle: CSSProperties =
    zoom.scale > 1.001 || zoom.tx !== 0 || zoom.ty !== 0
      ? {
          transform: `translate3d(${zoom.tx}px, ${zoom.ty}px, 0) scale(${zoom.scale})`,
        }
      : {};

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
          interactive={!drawingMode}
          onOpenImage={handleOpenImage}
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
      ref={stageRef}
      className={zoom.scale > 1.01 ? 'reader-stage reader-stage--zoomed' : 'reader-stage'}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUpOrCancel}
      onPointerCancel={handlePointerUpOrCancel}
    >
      {pageNotice && (
        <div className="page-notice" role="status" aria-live="polite">
          {pageNotice}
        </div>
      )}

      {loading && Object.keys(pagesData).length === 0 ? (
        <div className="reader-status">{t.loadingPage}</div>
      ) : turnSession ? (
        <PageTurnStage
          ref={turnStageRef}
          key={`turn-${turnSession.id}`}
          fromSpread={turnSession.fromSpread}
          toSpread={turnSession.toSpread}
          direction={turnSession.direction}
          isDouble={isDouble}
          pageAspect={aspect}
          lang={lang}
          translateLabels={translateLabels}
          pagesData={pagesData}
          reducedMotion={prefersReducedMotion()}
          initialProgress={turnSession.initialProgress}
          initialDragY={turnSession.initialDragY}
        />
      ) : (
        <div ref={spreadWrapRef} className={zoomWrapClasses} style={zoomStyle}>
          <div
            className={spreadClasses}
            style={{ '--page-aspect': String(aspect) } as CSSProperties}
            onClick={handleSpreadClick}
          >
            {renderAsDouble ? (
              <>
                {renderSlot(displayedSpread.left, 'left')}
                {renderSlot(displayedSpread.right, 'right')}
              </>
            ) : (
              renderSlot(displayedSpread.pages[0] ?? null, 'single')
            )}
          </div>
        </div>
      )}

      <ZoomControls
        scale={zoom.scale}
        lang={lang}
        onZoomIn={() => {
          triggerSmoothZoom();
          setZoom((cur) =>
            stepZoom(cur, BOOK_ZOOM_STEP, getBookBounds(), BOOK_MIN_ZOOM, BOOK_MAX_ZOOM)
          );
        }}
        onZoomOut={() => {
          triggerSmoothZoom();
          setZoom((cur) =>
            stepZoom(cur, -BOOK_ZOOM_STEP, getBookBounds(), BOOK_MIN_ZOOM, BOOK_MAX_ZOOM)
          );
        }}
        onFit={() => {
          triggerSmoothZoom();
          setZoom(INITIAL_ZOOM_STATE);
        }}
      />

      <TermBubble
        active={activeBubble}
        lang={lang}
        glossary={glossary}
        onClose={() => setActiveBubble(null)}
        onMouseEnter={handleBubbleMouseEnter}
        onMouseLeave={handleBubbleMouseLeave}
      />

      {lightbox && (
        <ImageLightbox
          block={lightbox.block}
          src={lightbox.src}
          caption={lightbox.caption}
          pageAspect={aspect}
          lang={lang}
          translateLabels={translateLabels}
          onClose={() => setLightbox(null)}
        />
      )}
    </main>
  );
}
