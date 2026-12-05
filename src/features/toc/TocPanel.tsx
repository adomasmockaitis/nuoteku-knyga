import { type CSSProperties, type PointerEvent as ReactPointerEvent, useEffect, useMemo, useRef, useState } from 'react';
import { IconClose } from '../../components/Icons';
import { pageCache } from '../../crypto/pageCache';
import { UI_STRINGS } from '../../i18n';
import { useNotesStore } from '../../notes/useNotesStore';
import { isSwipePointerAllowed } from '../../reader/swipeLogic';
import { useAppStore } from '../../store/useAppStore';
import { getAvailablePages, resolveTargetPage } from '../../utils/pagination';
import { useOverlayLock } from '../common/useOverlayLock';
import { type TocEntry, loadToc } from './loadToc';

export type TocTab = 'contents' | 'bookmarks' | 'notes';

export interface TocPanelProps {
  open: boolean;
  onClose: () => void;
}

export function TocPanel({ open, onClose }: TocPanelProps) {
  const lang = useAppStore((s) => s.lang);
  const manifest = useAppStore((s) => s.manifest);
  const cryptoKey = useAppStore((s) => s.cryptoKey);
  const currentPage = useAppStore((s) => s.currentPage);
  const bookmarks = useAppStore((s) => s.bookmarks);
  const setCurrentPage = useAppStore((s) => s.setCurrentPage);
  const toggleBookmark = useAppStore((s) => s.toggleBookmark);
  const strokesByPage = useNotesStore((s) => s.strokesByPage);

  const [activeTab, setActiveTab] = useState<TocTab>('contents');
  const [tocEntries, setTocEntries] = useState<TocEntry[] | null>(null);
  const [dragX, setDragX] = useState(0);
  const swipeRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startTime: number;
    axis: 'pending' | 'horizontal' | 'vertical';
  } | null>(null);

  useOverlayLock(open);

  useEffect(() => {
    if (!open) {
      setDragX(0);
      swipeRef.current = null;
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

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

  const availablePages = useMemo(
    () => (manifest ? getAvailablePages(manifest) : []),
    [manifest]
  );

  const notedPages = useMemo(() => {
    return Object.entries(strokesByPage)
      .filter(([, list]) => Array.isArray(list) && list.length > 0)
      .map(([key, list]) => ({ page: Number(key), count: list.length }))
      .filter((item) => Number.isInteger(item.page) && item.page >= 0)
      .sort((a, b) => a.page - b.page);
  }, [strokesByPage]);

  if (!open || !manifest) return null;

  const t = UI_STRINGS[lang];

  const jumpToPage = (requestedPage: number) => {
    const resolved = resolveTargetPage(requestedPage, availablePages);
    if (resolved) {
      setCurrentPage(resolved.page);
    } else {
      setCurrentPage(requestedPage);
    }
    onClose();
  };

  const getCachedChapter = (pageNum: number): string | undefined => {
    return pageCache.getCached(pageNum)?.page.chapter?.[lang];
  };

  const formatPageTitle = (pageNum: number): string => {
    return pageNum === 0 ? t.coverPage : `${t.pageLabel} ${pageNum}`;
  };

  const handlePanelPointerDown = (e: ReactPointerEvent<HTMLElement>) => {
    if (!isSwipePointerAllowed(e.pointerType)) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    swipeRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startTime: Date.now(),
      axis: 'pending',
    };
  };

  const handlePanelPointerMove = (e: ReactPointerEvent<HTMLElement>) => {
    const swipe = swipeRef.current;
    if (!swipe || swipe.pointerId !== e.pointerId) return;
    const dx = e.clientX - swipe.startX;
    const dy = e.clientY - swipe.startY;
    if (swipe.axis === 'pending') {
      if (Math.hypot(dx, dy) < 10) return;
      if (dx < 0 && Math.abs(dx) >= Math.abs(dy) * 1.25) {
        swipe.axis = 'horizontal';
      } else {
        swipe.axis = 'vertical';
        return;
      }
    }
    if (swipe.axis === 'horizontal') {
      setDragX(Math.min(0, dx));
    }
  };

  const handlePanelPointerUpOrCancel = (e: ReactPointerEvent<HTMLElement>) => {
    const swipe = swipeRef.current;
    if (!swipe || swipe.pointerId !== e.pointerId) return;
    swipeRef.current = null;
    if (swipe.axis === 'horizontal' && e.type !== 'pointercancel') {
      const dx = e.clientX - swipe.startX;
      const dt = Math.max(1, Date.now() - swipe.startTime);
      const velocity = dx / dt;
      if (dx < -60 || velocity < -0.4) {
        setDragX(0);
        onClose();
        return;
      }
    }
    setDragX(0);
  };

  const panelStyle: CSSProperties | undefined =
    dragX < 0 ? { transform: `translateX(${dragX}px)`, transition: 'none' } : undefined;

  return (
    <div
      className="toc-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        className="toc-panel"
        role="dialog"
        aria-modal="true"
        aria-label={t.tocTitle}
        style={panelStyle}
        onPointerDown={handlePanelPointerDown}
        onPointerMove={handlePanelPointerMove}
        onPointerUp={handlePanelPointerUpOrCancel}
        onPointerCancel={handlePanelPointerUpOrCancel}
      >
        <div className="toc-header">
          <h2 className="toc-title">{t.tocTitle}</h2>
          <button
            type="button"
            className="hig-icon-btn toc-close-btn"
            aria-label={t.closePanel}
            title={t.closePanel}
            onClick={onClose}
          >
            <IconClose size={20} />
          </button>
        </div>

        <div className="toc-segmented-wrap">
          <div className="hig-segmented hig-segmented--full toc-tabs" role="tablist" aria-label={t.tocTitle}>
            <button
              type="button"
              role="tab"
              className="hig-segmented-btn toc-tab"
              aria-selected={activeTab === 'contents'}
              onClick={() => setActiveTab('contents')}
            >
              {t.tabContents}
            </button>
            <button
              type="button"
              role="tab"
              className="hig-segmented-btn toc-tab"
              aria-selected={activeTab === 'bookmarks'}
              onClick={() => setActiveTab('bookmarks')}
            >
              {t.tabBookmarks}
              {bookmarks.length > 0 ? ` (${bookmarks.length})` : ''}
            </button>
            <button
              type="button"
              role="tab"
              className="hig-segmented-btn toc-tab"
              aria-selected={activeTab === 'notes'}
              onClick={() => setActiveTab('notes')}
            >
              {t.tabNotes}
              {notedPages.length > 0 ? ` (${notedPages.length})` : ''}
            </button>
          </div>
        </div>

        <div className="toc-body" role="tabpanel">
          {activeTab === 'contents' && (
            <ul className="toc-list">
              {tocEntries
                ? tocEntries.map((entry, idx) => {
                    const isCurrent = currentPage === entry.page;
                    const label = lang === 'lt' ? entry.titleLt : entry.titleDe;
                    return (
                      <li key={`${entry.page}-${idx}`}>
                        <button
                          type="button"
                          className={`toc-item${isCurrent ? ' toc-item--active' : ''}`}
                          style={{ paddingLeft: `${0.85 + entry.level * 0.9}rem` }}
                          onClick={() => jumpToPage(entry.page)}
                        >
                          <span className="toc-item-main">{label}</span>
                          <span className="toc-item-meta">{entry.page}</span>
                        </button>
                      </li>
                    );
                  })
                : availablePages.map((pageNum) => {
                    const chapter = getCachedChapter(pageNum);
                    const isCurrent = currentPage === pageNum;
                    return (
                      <li key={pageNum}>
                        <button
                          type="button"
                          className={`toc-item${isCurrent ? ' toc-item--active' : ''}`}
                          onClick={() => jumpToPage(pageNum)}
                        >
                          <span className="toc-item-main">
                            <span className="toc-item-page">{formatPageTitle(pageNum)}</span>
                            {chapter && <span className="toc-item-sub">{chapter}</span>}
                          </span>
                        </button>
                      </li>
                    );
                  })}
            </ul>
          )}

          {activeTab === 'bookmarks' && (
            <>
              {bookmarks.length === 0 ? (
                <p className="toc-empty">{t.noBookmarks}</p>
              ) : (
                <ul className="toc-list">
                  {bookmarks.map((bm) => {
                    const chapter = getCachedChapter(bm.page);
                    const isCurrent = currentPage === bm.page;
                    return (
                      <li key={bm.page} className="toc-row">
                        <button
                          type="button"
                          className={`toc-item${isCurrent ? ' toc-item--active' : ''}`}
                          onClick={() => jumpToPage(bm.page)}
                        >
                          <span className="toc-item-main">
                            <span className="toc-item-page">{formatPageTitle(bm.page)}</span>
                            {chapter && <span className="toc-item-sub">{chapter}</span>}
                          </span>
                        </button>
                        <button
                          type="button"
                          className="hig-icon-btn toc-remove-btn"
                          aria-label={t.removeBookmark}
                          title={t.removeBookmark}
                          onClick={() => toggleBookmark(bm.page)}
                        >
                          <IconClose size={18} />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          )}

          {activeTab === 'notes' && (
            <>
              {notedPages.length === 0 ? (
                <p className="toc-empty">{t.noNotes}</p>
              ) : (
                <ul className="toc-list">
                  {notedPages.map((item) => {
                    const chapter = getCachedChapter(item.page);
                    const isCurrent = currentPage === item.page;
                    return (
                      <li key={item.page}>
                        <button
                          type="button"
                          className={`toc-item${isCurrent ? ' toc-item--active' : ''}`}
                          onClick={() => jumpToPage(item.page)}
                        >
                          <span className="toc-item-main">
                            <span className="toc-item-page">{formatPageTitle(item.page)}</span>
                            {chapter && <span className="toc-item-sub">{chapter}</span>}
                          </span>
                          <span className="toc-item-meta">{t.strokeCount(item.count)}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
