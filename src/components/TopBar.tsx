import { type ChangeEvent, type FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { exportBackupToFile } from '../features/backup/backupService';
import { UI_STRINGS } from '../i18n';
import { resolveNotesTargetPage } from '../notes/targetPage';
import { useNotesStore } from '../notes/useNotesStore';
import { useAppStore } from '../store/useAppStore';
import type { LayoutMode, Theme } from '../types/book';
import { useUiStore } from '../ui/uiStore';
import {
  getAvailablePages,
  getSpreadForPage,
  resolveTargetPage,
} from '../utils/pagination';
import {
  IconBookmark,
  IconCheck,
  IconContents,
  IconExport,
  IconImport,
  IconLogout,
  IconMore,
  IconPen,
  IconPrint,
  IconRedo,
  IconUndo,
} from './Icons';

const THEMES: Theme[] = ['white', 'sepia', 'dark'];
const AUTO_HIDE_DELAY_MS = 4000;

type OpenPopover = 'none' | 'goto' | 'bookmark' | 'appearance' | 'more';

export interface TopBarProps {
  onOpenToc?: () => void;
  tocOpen?: boolean;
  onOpenPrint?: () => void;
  onImportBackupFile?: (file: File) => void;
  backupNotice?: string | null;
}

export function TopBar({
  onOpenToc,
  tocOpen = false,
  onOpenPrint,
  onImportBackupFile,
  backupNotice,
}: TopBarProps) {
  const lang = useAppStore((s) => s.lang);
  const theme = useAppStore((s) => s.theme);
  const layoutMode = useAppStore((s) => s.layoutMode);
  const translateLabels = useAppStore((s) => s.translateLabels);
  const currentPage = useAppStore((s) => s.currentPage);
  const manifest = useAppStore((s) => s.manifest);
  const bookmarks = useAppStore((s) => s.bookmarks);
  const setLang = useAppStore((s) => s.setLang);
  const setTheme = useAppStore((s) => s.setTheme);
  const setLayoutMode = useAppStore((s) => s.setLayoutMode);
  const setTranslateLabels = useAppStore((s) => s.setTranslateLabels);
  const toggleBookmark = useAppStore((s) => s.toggleBookmark);
  const setCurrentPage = useAppStore((s) => s.setCurrentPage);
  const setPageNotice = useAppStore((s) => s.setPageNotice);
  const logout = useAppStore((s) => s.logout);

  const drawingMode = useUiStore((s) => s.drawingMode);
  const setDrawingMode = useUiStore((s) => s.setDrawingMode);
  const overlayActive = useUiStore((s) => s.overlayActive);
  const chromeVisible = useUiStore((s) => s.chromeVisible);
  const chromeLocked = useUiStore((s) => s.chromeLocked);
  const lastInteractionAt = useUiStore((s) => s.lastInteractionAt);
  const setChromeLocked = useUiStore((s) => s.setChromeLocked);
  const bumpChromeActivity = useUiStore((s) => s.bumpChromeActivity);

  const notesActivePage = useNotesStore((s) => s.activePage);
  const historyByPage = useNotesStore((s) => s.historyByPage);
  const undo = useNotesStore((s) => s.undo);
  const redo = useNotesStore((s) => s.redo);

  const [isLandscape, setIsLandscape] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth > window.innerHeight : false
  );
  const [openPopover, setOpenPopover] = useState<OpenPopover>('none');
  const [pageInput, setPageInput] = useState('');
  const [exportStatus, setExportStatus] = useState<string | null>(null);

  const headerRef = useRef<HTMLElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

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

  // Popover-Sperre an den Store melden (verhindert Auto-Hide bei geöffnetem Menü)
  useEffect(() => {
    setChromeLocked(openPopover !== 'none');
    return () => {
      useUiStore.getState().setChromeLocked(false);
    };
  }, [openPopover, setChromeLocked]);

  // Im Zeichenmodus Popovers schließen
  useEffect(() => {
    if (drawingMode) {
      setOpenPopover('none');
    }
  }, [drawingMode]);

  // Immersiver 4-Sekunden-Timer
  useEffect(() => {
    if (!chromeVisible || drawingMode || overlayActive || chromeLocked) return;
    const timer = window.setTimeout(() => {
      const ui = useUiStore.getState();
      if (!ui.drawingMode && !ui.overlayActive && !ui.chromeLocked) {
        ui.setChromeVisible(false);
      }
    }, AUTO_HIDE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [chromeVisible, drawingMode, overlayActive, chromeLocked, lastInteractionAt]);

  // Popovers bei Tap daneben oder Escape schließen
  useEffect(() => {
    if (openPopover === 'none') return;
    const handlePointerDown = (e: PointerEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setOpenPopover('none');
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenPopover('none');
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openPopover]);

  const availablePages = useMemo(
    () => (manifest ? getAvailablePages(manifest) : []),
    [manifest]
  );

  const activePage = currentPage ?? availablePages[0] ?? 0;
  const isDouble = layoutMode === 'double' || (layoutMode === 'auto' && isLandscape);
  const spread = useMemo(
    () => getSpreadForPage(activePage, availablePages, isDouble),
    [activePage, availablePages, isDouble]
  );

  const targetNotesPage = useMemo(
    () => resolveNotesTargetPage(spread, notesActivePage, currentPage),
    [spread, notesActivePage, currentPage]
  );
  const notesHistory = historyByPage[targetNotesPage];
  const canUndo = (notesHistory?.past.length ?? 0) > 0;
  const canRedo = (notesHistory?.future.length ?? 0) > 0;

  const t = UI_STRINGS[lang];

  const spreadLabel =
    spread && spread.pages.length === 2
      ? `${spread.pages[0]}–${spread.pages[1]}`
      : String(spread?.pages[0] ?? activePage);

  const visiblePages = useMemo(
    () => (spread ? spread.pages : [activePage]),
    [spread, activePage]
  );

  const bookmarkedSet = useMemo(() => new Set(bookmarks.map((b) => b.page)), [bookmarks]);
  const anyVisibleBookmarked = visiblePages.some((p) => bookmarkedSet.has(p));

  const togglePopover = (target: Exclude<OpenPopover, 'none'>) => {
    bumpChromeActivity();
    setOpenPopover((prev) => (prev === target ? 'none' : target));
  };

  const jumpToPage = (requested: number) => {
    const resolved = resolveTargetPage(requested, availablePages);
    if (!resolved) return;
    setCurrentPage(resolved.page);
    if (!resolved.exact) {
      setPageNotice(t.pageNotFoundJump(requested, resolved.page));
    }
    setPageInput('');
    setOpenPopover('none');
  };

  const handleGoToSubmit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = Number.parseInt(pageInput.trim(), 10);
    if (Number.isNaN(parsed)) return;
    jumpToPage(parsed);
  };

  const handleBookmarkClick = () => {
    bumpChromeActivity();
    if (visiblePages.length <= 1) {
      const target = visiblePages[0] ?? activePage;
      toggleBookmark(target);
      setOpenPopover('none');
    } else {
      togglePopover('bookmark');
    }
  };

  const handleExportBackup = async () => {
    bumpChromeActivity();
    await exportBackupToFile();
    setExportStatus(t.backupExportDone);
    window.setTimeout(() => setExportStatus(null), 3000);
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file && onImportBackupFile) {
      onImportBackupFile(file);
      setOpenPopover('none');
    }
  };

  const layoutOptions: Array<{ mode: LayoutMode; label: string }> = [
    { mode: 'auto', label: t.layoutAuto },
    { mode: 'single', label: t.layoutSingle },
    { mode: 'double', label: t.layoutDouble },
  ];

  const effectiveVisible = drawingMode || overlayActive || chromeLocked || chromeVisible;

  return (
    <header
      ref={headerRef}
      className={effectiveVisible ? 'top-bar' : 'top-bar top-bar--hidden'}
      aria-hidden={!effectiveVisible}
      onPointerDown={() => bumpChromeActivity()}
    >
      <div className="top-bar-leading">
        {onOpenToc && (
          <button
            type="button"
            className={`hig-icon-btn${tocOpen ? ' hig-icon-btn--active' : ''}`}
            aria-label={t.tocButton}
            title={t.tocButton}
            aria-expanded={tocOpen}
            onClick={() => {
              bumpChromeActivity();
              setOpenPopover('none');
              onOpenToc();
            }}
          >
            <IconContents size={22} />
          </button>
        )}
      </div>

      <div className="top-bar-center">
        <div className="popover-anchor">
          <button
            type="button"
            className="page-indicator-btn"
            aria-label={t.goToPage}
            title={t.goToPage}
            aria-expanded={openPopover === 'goto'}
            aria-haspopup="dialog"
            onClick={() => togglePopover('goto')}
          >
            <span aria-live="polite">
              {t.pageLabel} {spreadLabel}
            </span>
          </button>

          {openPopover === 'goto' && (
            <div className="hig-popover hig-popover--center goto-popover" role="dialog" aria-label={t.goToPage}>
              <form className="goto-popover-form" onSubmit={handleGoToSubmit}>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  className="goto-popover-input"
                  aria-label={t.goToPage}
                  placeholder={t.goToPagePlaceholder}
                  value={pageInput}
                  onChange={(e) => setPageInput(e.target.value)}
                />
                <button type="submit" className="hig-text-btn hig-text-btn--bold" disabled={!pageInput.trim()}>
                  {t.goToSubmit}
                </button>
              </form>
              {availablePages.length > 0 && (
                <ul className="goto-page-list" role="listbox" aria-label={t.goToPage}>
                  {availablePages.map((p) => {
                    const isCurrent = visiblePages.includes(p);
                    return (
                      <li key={p}>
                        <button
                          type="button"
                          className={`goto-page-row${isCurrent ? ' goto-page-row--active' : ''}`}
                          onClick={() => jumpToPage(p)}
                        >
                          <span>{p === 0 ? t.coverPage : `${t.pageLabel} ${p}`}</span>
                          {isCurrent && <IconCheck size={16} />}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="top-bar-trailing">
        {drawingMode ? (
          <>
            <button
              type="button"
              className="hig-icon-btn"
              aria-label={t.undo}
              title={t.undo}
              disabled={!canUndo}
              onClick={() => {
                bumpChromeActivity();
                undo(targetNotesPage);
              }}
            >
              <IconUndo size={22} />
            </button>
            <button
              type="button"
              className="hig-icon-btn"
              aria-label={t.redo}
              title={t.redo}
              disabled={!canRedo}
              onClick={() => {
                bumpChromeActivity();
                redo(targetNotesPage);
              }}
            >
              <IconRedo size={22} />
            </button>
            <button
              type="button"
              className="top-bar-done-btn"
              aria-label={t.closeToolbar}
              title={t.closeToolbar}
              onClick={() => {
                bumpChromeActivity();
                setDrawingMode(false);
              }}
            >
              {t.done}
            </button>
          </>
        ) : (
          <>
            <div className="hig-segmented hig-segmented--lang" role="group" aria-label="Sprache / Kalba">
              <button
                type="button"
                className="hig-segmented-btn"
                aria-pressed={lang === 'de'}
                onClick={() => {
                  bumpChromeActivity();
                  setLang('de');
                }}
              >
                DE
              </button>
              <button
                type="button"
                className="hig-segmented-btn"
                aria-pressed={lang === 'lt'}
                onClick={() => {
                  bumpChromeActivity();
                  setLang('lt');
                }}
              >
                LT
              </button>
            </div>

            <button
              type="button"
              className="hig-icon-btn"
              aria-label={t.drawingMode}
              title={t.drawingMode}
              aria-pressed={drawingMode}
              onClick={() => {
                setOpenPopover('none');
                setDrawingMode(true);
              }}
            >
              <IconPen size={22} />
            </button>

            <div className="popover-anchor">
              <button
                type="button"
                className={`hig-icon-btn${anyVisibleBookmarked ? ' hig-icon-btn--active' : ''}`}
                aria-label={anyVisibleBookmarked ? t.bookmarkRemove : t.bookmarkAdd}
                title={anyVisibleBookmarked ? t.bookmarkRemove : t.bookmarkAdd}
                aria-pressed={visiblePages.length <= 1 ? anyVisibleBookmarked : undefined}
                aria-expanded={visiblePages.length > 1 ? openPopover === 'bookmark' : undefined}
                onClick={handleBookmarkClick}
              >
                <IconBookmark size={22} filled={anyVisibleBookmarked} />
              </button>

              {openPopover === 'bookmark' && visiblePages.length > 1 && (
                <div className="hig-popover hig-popover--right bookmark-popover" role="dialog" aria-label={t.bookmarkSelectPage}>
                  <span className="popover-section-title">{t.bookmarkSelectPage}</span>
                  {visiblePages.map((p) => {
                    const marked = bookmarkedSet.has(p);
                    return (
                      <button
                        key={p}
                        type="button"
                        className="hig-menu-item"
                        aria-pressed={marked}
                        onClick={() => {
                          toggleBookmark(p);
                          setOpenPopover('none');
                        }}
                      >
                        <span>
                          {t.pageLabel} {p}
                        </span>
                        <IconBookmark size={18} filled={marked} />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="popover-anchor">
              <button
                type="button"
                className={`hig-icon-btn hig-aa-btn${openPopover === 'appearance' ? ' hig-icon-btn--active' : ''}`}
                aria-label={t.appearanceLabel}
                title={t.appearanceLabel}
                aria-expanded={openPopover === 'appearance'}
                aria-haspopup="dialog"
                onClick={() => togglePopover('appearance')}
              >
                <span aria-hidden="true">Aa</span>
              </button>

              {openPopover === 'appearance' && (
                <div className="hig-popover hig-popover--right appearance-popover" role="dialog" aria-label={t.appearanceLabel}>
                  <div className="popover-section">
                    <span className="popover-section-title">{t.themeLabel}</span>
                    <div className="hig-theme-circles" role="group" aria-label={t.themeLabel}>
                      {THEMES.map((item) => {
                        const selected = theme === item;
                        return (
                          <button
                            key={item}
                            type="button"
                            className={`hig-theme-option${selected ? ' hig-theme-option--active' : ''}`}
                            aria-label={t.themes[item]}
                            aria-pressed={selected}
                            onClick={() => setTheme(item)}
                          >
                            <span className={`hig-theme-swatch hig-theme-swatch--${item}`}>
                              {selected && <IconCheck size={16} />}
                            </span>
                            <span className="hig-theme-name">{t.themes[item]}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="popover-divider" />

                  <div className="popover-section">
                    <span className="popover-section-title">{t.layoutLabel}</span>
                    <div className="hig-segmented hig-segmented--full" role="group" aria-label={t.layoutLabel}>
                      {layoutOptions.map((opt) => (
                        <button
                          key={opt.mode}
                          type="button"
                          className="hig-segmented-btn"
                          aria-pressed={layoutMode === opt.mode}
                          onClick={() => setLayoutMode(opt.mode)}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="popover-divider" />

                  <label className="hig-switch-row">
                    <span>{t.translateLabels}</span>
                    <span className="hig-switch">
                      <input
                        type="checkbox"
                        checked={translateLabels}
                        onChange={(e) => setTranslateLabels(e.target.checked)}
                      />
                      <span className="hig-switch-track" aria-hidden="true" />
                    </span>
                  </label>
                </div>
              )}
            </div>

            <div className="popover-anchor">
              <button
                type="button"
                className={`hig-icon-btn${openPopover === 'more' ? ' hig-icon-btn--active' : ''}`}
                aria-label={t.moreButton}
                title={t.moreButton}
                aria-expanded={openPopover === 'more'}
                aria-haspopup="menu"
                onClick={() => togglePopover('more')}
              >
                <IconMore size={22} />
              </button>

              {openPopover === 'more' && (
                <div className="hig-popover hig-popover--right hig-menu" role="menu" aria-label={t.moreButton}>
                  {onOpenPrint && (
                    <button
                      type="button"
                      role="menuitem"
                      className="hig-menu-item"
                      onClick={() => {
                        setOpenPopover('none');
                        onOpenPrint();
                      }}
                    >
                      <span>{t.printButton}</span>
                      <IconPrint size={20} />
                    </button>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    className="hig-menu-item"
                    onClick={() => void handleExportBackup()}
                  >
                    <span>{t.backupExport}</span>
                    <IconExport size={20} />
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="hig-menu-item"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <span>{t.backupImport}</span>
                    <IconImport size={20} />
                  </button>
                  {(exportStatus || backupNotice) && (
                    <span className="settings-feedback" role="status">
                      {exportStatus ?? backupNotice}
                    </span>
                  )}
                  <div className="popover-divider" />
                  <button
                    type="button"
                    role="menuitem"
                    className="hig-menu-item hig-menu-item--destructive"
                    onClick={() => {
                      setOpenPopover('none');
                      void logout();
                    }}
                  >
                    <span>{t.logout}</span>
                    <IconLogout size={20} />
                  </button>
                </div>
              )}

              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                className="hidden-file-input"
                onChange={handleFileChange}
              />
            </div>
          </>
        )}
      </div>
    </header>
  );
}
