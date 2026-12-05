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
import { findCaptionForImage, ImageLightbox } from '../reader/ImageLightbox';
import { PageTurnStage, type PageTurnStageHandle } from '../reader/PageTurnStage';
import {
  classifySwipeAxis,
  computeSwipeProgress,
  computeVelocity,
  easeInOutCubic,
  evaluateTap,
  isSwipePointerAllowed,
  resolveEdgeTapDirection,
  shouldCommitSwipe,
  type SwipeAxis,
  type SwipeDirection,
  type VelocitySample,
} from '../reader/swipeLogic';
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
import { IconChevronLeft, IconChevronRight } from './Icons';
import { type ActiveBubble, TermBubble } from './TermBubble';

const TURN_DURATION_MS = 600;
const REDUCED_MOTION_DURATION_MS = 200;
const INTERACTIVE_TAP_SELECTOR =
  '.book-term, .term, .page-image-block, .term-bubble, .stage-nav-btn, button, a, input, [role="button"]';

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

interface GestureState {
  pointerId: number;
  pointerType: string;
  startX: number;
  startY: number;
  startTime: number;
  axis: SwipeAxis;
  direction: SwipeDirection | null;
  interactiveStarted: boolean;
  captured: boolean;
  progress: number;
  dragY: number;
  samples: VelocitySample[];
  isInteractiveTarget: boolean;
  wasBubbleOpen: boolean;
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
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);

  const stageRef = useRef<HTMLElement>(null);
  const spreadWrapRef = useRef<HTMLDivElement>(null);
  const turnStageRef = useRef<PageTurnStageHandle>(null);

  const displayedPageRef = useRef(displayedPage);
  displayedPageRef.current = displayedPage;
  const pagesDataRef = useRef(pagesData);
  pagesDataRef.current = pagesData;
  const turnSessionRef = useRef(turnSession);
  turnSessionRef.current = turnSession;
  const activeBubbleRef = useRef(activeBubble);
  activeBubbleRef.current = activeBubble;

  const animCounterRef = useRef(0);
  const animRafRef = useRef<number | null>(null);
  const commitSyncTargetRef = useRef<number | null>(null);
  const gestureRef = useRef<GestureState | null>(null);
  const suppressClickRef = useRef(false);
  const suppressClickTimerRef = useRef<number | null>(null);
  const hoverOpenTimerRef = useRef<number | null>(null);
  const hoverCloseTimerRef = useRef<number | null>(null);

  const t = UI_STRINGS[lang];

  const displayedSpread = useMemo(
    () => getSpreadForPage(displayedPage, availablePages, isDouble),
    [displayedPage, availablePages, isDouble]
  );

  const activeSpread = useMemo(
    () => getSpreadForPage(activePage, availablePages, isDouble),
    [activePage, availablePages, isDouble]
  );

  const prevPage = useMemo(
    () => getAdjacentPage(availablePages, activePage, isDouble, 'prev'),
    [availablePages, activePage, isDouble]
  );

  const nextPage = useMemo(
    () => getAdjacentPage(availablePages, activePage, isDouble, 'next'),
    [availablePages, activePage, isDouble]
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

  const suppressClicksBriefly = useCallback((durationMs = 80) => {
    suppressClickRef.current = true;
    if (suppressClickTimerRef.current !== null) {
      window.clearTimeout(suppressClickTimerRef.current);
    }
    suppressClickTimerRef.current = window.setTimeout(() => {
      suppressClickRef.current = false;
      suppressClickTimerRef.current = null;
    }, durationMs);
  }, []);

  const hideChromeIfUnlocked = useCallback(() => {
    const ui = useUiStore.getState();
    if (!ui.chromeLocked && !ui.drawingMode) {
      ui.setChromeVisible(false);
    }
  }, []);

  useEffect(() => {
    return () => {
      cancelTurnAnimation();
      clearHoverTimers();
      if (suppressClickTimerRef.current !== null) {
        window.clearTimeout(suppressClickTimerRef.current);
      }
    };
  }, [cancelTurnAnimation, clearHoverTimers]);

  useEffect(() => {
    if (!pageNotice) return;
    const timer = window.setTimeout(() => setPageNotice(null), 3500);
    return () => window.clearTimeout(timer);
  }, [pageNotice, setPageNotice]);

  useEffect(() => {
    if (drawingMode || overlayActive) {
      setActiveBubble(null);
      clearHoverTimers();
      gestureRef.current = null;
    }
  }, [clearHoverTimers, drawingMode, overlayActive]);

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

  // Sync activePage changes -> preload target spread -> run turn animation
  useEffect(() => {
    if (!cryptoKey || !manifest) return;

    if (activePage === displayedPageRef.current) {
      commitSyncTargetRef.current = null;
      return;
    }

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

    const sameSpread =
      fromSpread.left === toSpread.left &&
      fromSpread.right === toSpread.right &&
      fromSpread.pages.length === toSpread.pages.length;

    setActiveBubble(null);
    clearHoverTimers();

    if (sameSpread) {
      setDisplayedPage(activePage);
      setTurnSession(null);
      return;
    }

    const direction: SwipeDirection = activePage > displayedPageRef.current ? 'next' : 'prev';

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
    runTurnTween,
  ]);

  // Aktuellen Spread laden & Nachbar-Spreads vorab entschlüsseln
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
                // Nicht-kritischer Preload-Fehler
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
        hideChromeIfUnlocked();
        setCurrentPage(target);
      }
    },
    [activePage, availablePages, hideChromeIfUnlocked, isDouble, setCurrentPage]
  );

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
        hideChromeIfUnlocked();
        setCurrentPage(availablePages[0]);
      } else if (e.key === 'End' && availablePages.length > 0) {
        e.preventDefault();
        hideChromeIfUnlocked();
        setCurrentPage(availablePages[availablePages.length - 1]);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [availablePages, hideChromeIfUnlocked, navigate, setCurrentPage]);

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
      if (
        suppressClickRef.current ||
        useUiStore.getState().drawingMode ||
        useUiStore.getState().overlayActive
      ) {
        return;
      }

      const stageRect = stageRef.current?.getBoundingClientRect();
      if (stageRect && stageRect.width > 0) {
        const relX = (event.clientX - stageRect.left) / stageRect.width;
        if (resolveEdgeTapDirection(relX) !== null) {
          return;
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

  const releaseCaptureIfNeeded = (target: HTMLElement, pointerId: number, captured: boolean) => {
    if (!captured) return;
    try {
      if (target.hasPointerCapture?.(pointerId)) {
        target.releasePointerCapture(pointerId);
      }
    } catch {
      // Ignorieren, falls Capture bereits gelöst ist
    }
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLElement>) => {
    const ui = useUiStore.getState();
    if (ui.overlayActive || ui.drawingMode) return;
    if (!isSwipePointerAllowed(e.pointerType)) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    const target = e.target as HTMLElement | null;
    if (target?.closest('.term-bubble, .stage-nav-btn')) return;
    if (gestureRef.current !== null) return;

    // Keine Pointer-Capture und kein preventDefault auf pointerdown,
    // damit normale Klicks/Taps auf Begriffe und Bilder sicher durchlaufen.
    gestureRef.current = {
      pointerId: e.pointerId,
      pointerType: e.pointerType,
      startX: e.clientX,
      startY: e.clientY,
      startTime: Date.now(),
      axis: 'pending',
      direction: null,
      interactiveStarted: false,
      captured: false,
      progress: 0,
      dragY: 0.5,
      samples: [{ x: e.clientX, t: Date.now() }],
      isInteractiveTarget: Boolean(target?.closest(INTERACTIVE_TAP_SELECTOR)),
      wasBubbleOpen: activeBubbleRef.current !== null,
    };
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLElement>) => {
    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== e.pointerId) return;

    const ui = useUiStore.getState();
    if (ui.overlayActive || ui.drawingMode) {
      releaseCaptureIfNeeded(e.currentTarget, e.pointerId, gesture.captured);
      gestureRef.current = null;
      return;
    }

    const dx = e.clientX - gesture.startX;
    const dy = e.clientY - gesture.startY;

    if (gesture.axis === 'pending') {
      const axis = classifySwipeAxis(dx, dy);
      if (axis === 'pending') return;
      if (axis === 'vertical') {
        gesture.axis = 'vertical';
        return;
      }
      const selection = window.getSelection?.();
      if (selection && !selection.isCollapsed) {
        gestureRef.current = null;
        return;
      }
      gesture.axis = 'horizontal';
      try {
        e.currentTarget.setPointerCapture?.(e.pointerId);
        gesture.captured = true;
      } catch {
        // Synthetische Events in Tests unterstützen ggf. kein setPointerCapture
      }
    }

    if (gesture.axis !== 'horizontal') return;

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

    gesture.samples.push({ x: e.clientX, t: Date.now() });
    if (gesture.samples.length > 8) {
      gesture.samples.shift();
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

    gesture.direction = dir;
    gesture.progress = progress;
    gesture.dragY = dragY;

    if (!gesture.interactiveStarted) {
      const targetReady = targetSpread.pages.every(
        (p) => pagesDataRef.current[p] !== undefined || pageCache.getCached(p) !== undefined
      );
      if (!targetReady) {
        if (cryptoKey && manifest) {
          pageCache.preload(manifest, targetSpread.pages, cryptoKey, new Set(targetSpread.pages));
        }
        return;
      }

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
      hideChromeIfUnlocked();
      animCounterRef.current += 1;
      gesture.interactiveStarted = true;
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

  const handlePointerUp = (e: ReactPointerEvent<HTMLElement>) => {
    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== e.pointerId) return;
    gestureRef.current = null;
    releaseCaptureIfNeeded(e.currentTarget, e.pointerId, gesture.captured);

    if (gesture.interactiveStarted && gesture.direction) {
      suppressClicksBriefly(80);

      const dir = gesture.direction;
      const activeTurn = turnSessionRef.current;
      const velocity = computeVelocity(gesture.samples);
      const shouldCommit =
        activeTurn !== null &&
        shouldCommitSwipe({
          progress: gesture.progress,
          velocityPxPerMs: velocity,
          direction: dir,
        });

      if (shouldCommit && activeTurn) {
        const remaining = Math.max(0, 1 - gesture.progress);
        const duration = prefersReducedMotion()
          ? REDUCED_MOTION_DURATION_MS
          : Math.max(180, remaining * TURN_DURATION_MS);
        const targetPage = activeTurn.targetPage;
        runTurnTween(gesture.progress, 1, duration, gesture.dragY, () => {
          commitSyncTargetRef.current = targetPage;
          setDisplayedPage(targetPage);
          setTurnSession(null);
          hideChromeIfUnlocked();
          setCurrentPage(targetPage);
        });
      } else {
        const duration = Math.max(160, gesture.progress * 420);
        runTurnTween(gesture.progress, 0, duration, gesture.dragY, () => {
          setTurnSession(null);
        });
      }
      return;
    }

    if (
      gesture.axis === 'horizontal' &&
      gesture.direction &&
      !useUiStore.getState().drawingMode
    ) {
      const velocity = computeVelocity(gesture.samples);
      if (
        shouldCommitSwipe({
          progress: gesture.progress,
          velocityPxPerMs: velocity,
          direction: gesture.direction,
        })
      ) {
        suppressClicksBriefly(80);
        navigate(gesture.direction);
      }
      return;
    }

    if (gesture.axis === 'pending') {
      if (gesture.wasBubbleOpen) {
        return;
      }
      const ui = useUiStore.getState();
      if (ui.drawingMode || ui.overlayActive) {
        return;
      }

      const stageRect = stageRef.current?.getBoundingClientRect();
      const width =
        (stageRect && stageRect.width > 0 ? stageRect.width : 0) ||
        stageRef.current?.clientWidth ||
        window.innerWidth ||
        800;
      const left = stageRect ? stageRect.left : 0;
      const relX = (e.clientX - left) / width;

      const action = evaluateTap({
        dx: e.clientX - gesture.startX,
        dy: e.clientY - gesture.startY,
        durationMs: Date.now() - gesture.startTime,
        relX,
        isInteractiveTarget: gesture.isInteractiveTarget,
      });

      if (action === 'prev' || action === 'next') {
        suppressClicksBriefly(80);
        navigate(action);
      } else if (action === 'toggle-chrome') {
        suppressClicksBriefly(80);
        ui.toggleChromeVisible();
      }
    }
  };

  const handlePointerCancel = (e: ReactPointerEvent<HTMLElement>) => {
    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== e.pointerId) return;
    gestureRef.current = null;
    releaseCaptureIfNeeded(e.currentTarget, e.pointerId, gesture.captured);

    if (gesture.interactiveStarted) {
      const duration = Math.max(160, gesture.progress * 420);
      runTurnTween(gesture.progress, 0, duration, gesture.dragY, () => {
        setTurnSession(null);
      });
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
      className={drawingMode ? 'reader-stage reader-stage--drawing' : 'reader-stage'}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
    >
      {pageNotice && (
        <div className="page-notice" role="status" aria-live="polite">
          {pageNotice}
        </div>
      )}

      {!drawingMode && (
        <>
          <button
            type="button"
            className="stage-nav-btn stage-nav-btn--prev"
            aria-label={t.prevPage}
            title={t.prevPage}
            disabled={prevPage === null}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              navigate('prev');
            }}
          >
            <IconChevronLeft size={22} />
          </button>
          <button
            type="button"
            className="stage-nav-btn stage-nav-btn--next"
            aria-label={t.nextPage}
            title={t.nextPage}
            disabled={nextPage === null}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              navigate('next');
            }}
          >
            <IconChevronRight size={22} />
          </button>
        </>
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
        <div ref={spreadWrapRef} className="book-spread-wrap">
          <div
            className={spreadClasses}
            style={{ '--page-aspect': String(aspect) } as CSSProperties}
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
