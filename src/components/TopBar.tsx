import { type ChangeEvent, type FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { exportBackupToFile } from '../features/backup/backupService';
import { UI_STRINGS } from '../i18n';
import { NotesToolbar } from '../notes/NotesToolbar';
import { useAppStore } from '../store/useAppStore';
import type { LayoutMode, Theme } from '../types/book';
import { useUiStore } from '../ui/uiStore';
import {
  getAdjacentPage,
  getAvailablePages,
  getSpreadForPage,
  resolveTargetPage,
} from '../utils/pagination';

const THEMES: Theme[] = ['white', 'sepia', 'dark'];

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

  const [isLandscape, setIsLandscape] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth > window.innerHeight : false
  );
  const [pageInput, setPageInput] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [bookmarkMenuOpen, setBookmarkMenuOpen] = useState(false);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const settingsRef = useRef<HTMLDivElement>(null);
  const bookmarkRef = useRef<HTMLDivElement>(null);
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

  useEffect(() => {
    if (!settingsOpen && !bookmarkMenuOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (settingsOpen && settingsRef.current && !settingsRef.current.contains(e.target as Node)) {
        setSettingsOpen(false);
      }
      if (
        bookmarkMenuOpen &&
        bookmarkRef.current &&
        !bookmarkRef.current.contains(e.target as Node)
      ) {
        setBookmarkMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSettingsOpen(false);
        setBookmarkMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKey);
    };
  }, [settingsOpen, bookmarkMenuOpen]);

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

  const prevPage = getAdjacentPage(availablePages, activePage, isDouble, 'prev');
  const nextPage = getAdjacentPage(availablePages, activePage, isDouble, 'next');

  const t = UI_STRINGS[lang];

  const spreadLabel =
    spread && spread.pages.length === 2
      ? `${spread.pages[0]}–${spread.pages[1]}`
      : String(spread?.pages[0] ?? activePage);

  const handleGoToSubmit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = Number.parseInt(pageInput.trim(), 10);
    if (Number.isNaN(parsed)) return;
    const resolved = resolveTargetPage(parsed, availablePages);
    if (!resolved) return;
    setCurrentPage(resolved.page);
    if (!resolved.exact) {
      setPageNotice(t.pageNotFoundJump(parsed, resolved.page));
    }
    setPageInput('');
  };

  const visiblePages = useMemo(
    () => (spread ? spread.pages : [activePage]),
    [spread, activePage]
  );

  const bookmarkedSet = useMemo(() => new Set(bookmarks.map((b) => b.page)), [bookmarks]);
  const anyVisibleBookmarked = visiblePages.some((p) => bookmarkedSet.has(p));

  const handleBookmarkClick = () => {
    if (visiblePages.length <= 1) {
      const target = visiblePages[0] ?? activePage;
      toggleBookmark(target);
      setBookmarkMenuOpen(false);
    } else {
      setBookmarkMenuOpen((prev) => !prev);
    }
  };

  const handleExportBackup = async () => {
    await exportBackupToFile();
    setExportStatus(t.backupExportDone);
    window.setTimeout(() => setExportStatus(null), 3000);
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file && onImportBackupFile) {
      onImportBackupFile(file);
      setSettingsOpen(false);
    }
  };

  const layoutOptions: Array<{ mode: LayoutMode; label: string }> = [
    { mode: 'auto', label: t.layoutAuto },
    { mode: 'single', label: t.layoutSingle },
    { mode: 'double', label: t.layoutDouble },
  ];

  return (
    <header className="top-bar">
      <div className="top-bar-left">
        {onOpenToc && (
          <button
            type="button"
            className={`icon-btn${tocOpen ? ' icon-btn--active' : ''}`}
            aria-label={t.tocButton}
            title={t.tocButton}
            aria-expanded={tocOpen}
            onClick={onOpenToc}
          >
            <svg className="top-bar-icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <line x1="4" y1="6" x2="20" y2="6" />
              <line x1="4" y1="12" x2="20" y2="12" />
              <line x1="4" y1="18" x2="14" y2="18" />
            </svg>
          </button>
        )}

        <span className="brand-title">{manifest?.title ?? t.appTitle}</span>

        <div className="nav-group">
          <button
            type="button"
            className="icon-btn"
            aria-label={t.prevPage}
            title={t.prevPage}
            disabled={prevPage === null}
            onClick={() => prevPage !== null && setCurrentPage(prevPage)}
          >
            ‹
          </button>

          <form className="goto-form" onSubmit={handleGoToSubmit}>
            <span className="page-badge" aria-live="polite">
              {t.pageLabel} {spreadLabel}
            </span>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              className="goto-input"
              aria-label={t.goToPage}
              placeholder={t.goToPagePlaceholder}
              value={pageInput}
              onChange={(e) => setPageInput(e.target.value)}
            />
            <button type="submit" className="goto-btn" disabled={!pageInput.trim()}>
              →
            </button>
          </form>

          <button
            type="button"
            className="icon-btn"
            aria-label={t.nextPage}
            title={t.nextPage}
            disabled={nextPage === null}
            onClick={() => nextPage !== null && setCurrentPage(nextPage)}
          >
            ›
          </button>
        </div>
      </div>

      <div className="top-bar-right">
        <button
          type="button"
          className={`icon-btn${drawingMode ? ' icon-btn--active' : ''}`}
          aria-label={t.drawingMode}
          title={t.drawingMode}
          aria-pressed={drawingMode}
          onClick={() => setDrawingMode(!drawingMode)}
        >
          <svg className="top-bar-icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 20h9" />
            <path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4 12.5-12.5z" />
          </svg>
        </button>

        <div className="bookmark-wrap" ref={bookmarkRef}>
          <button
            type="button"
            className={`icon-btn${anyVisibleBookmarked ? ' icon-btn--active' : ''}`}
            aria-label={anyVisibleBookmarked ? t.bookmarkRemove : t.bookmarkAdd}
            title={anyVisibleBookmarked ? t.bookmarkRemove : t.bookmarkAdd}
            aria-pressed={visiblePages.length <= 1 ? anyVisibleBookmarked : undefined}
            aria-expanded={visiblePages.length > 1 ? bookmarkMenuOpen : undefined}
            onClick={handleBookmarkClick}
          >
            <svg
              className="top-bar-icon-svg"
              viewBox="0 0 24 24"
              fill={anyVisibleBookmarked ? 'currentColor' : 'none'}
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
            </svg>
          </button>

          {bookmarkMenuOpen && visiblePages.length > 1 && (
            <div className="bookmark-popover" role="dialog" aria-label={t.bookmarkSelectPage}>
              <span className="bookmark-popover-title">{t.bookmarkSelectPage}</span>
              {visiblePages.map((p) => {
                const marked = bookmarkedSet.has(p);
                return (
                  <button
                    key={p}
                    type="button"
                    className="ghost-btn bookmark-popover-btn"
                    aria-pressed={marked}
                    onClick={() => {
                      toggleBookmark(p);
                      setBookmarkMenuOpen(false);
                    }}
                  >
                    <span>
                      {t.pageLabel} {p}
                    </span>
                    <span>{marked ? '★' : '☆'}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {onOpenPrint && (
          <button
            type="button"
            className="icon-btn"
            aria-label={t.printButton}
            title={t.printButton}
            onClick={onOpenPrint}
          >
            <svg className="top-bar-icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polyline points="6 9 6 2 18 2 18 9" />
              <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
              <rect x="6" y="14" width="12" height="8" />
            </svg>
          </button>
        )}

        <div className="segmented" role="group" aria-label="Sprache / Kalba">
          <button
            type="button"
            className="segmented-btn"
            aria-pressed={lang === 'de'}
            onClick={() => setLang('de')}
          >
            DE
          </button>
          <button
            type="button"
            className="segmented-btn"
            aria-pressed={lang === 'lt'}
            onClick={() => setLang('lt')}
          >
            LT
          </button>
        </div>

        <div className="segmented" role="group" aria-label={t.layoutLabel}>
          {layoutOptions.map((opt) => (
            <button
              key={opt.mode}
              type="button"
              className="segmented-btn"
              aria-pressed={layoutMode === opt.mode}
              onClick={() => setLayoutMode(opt.mode)}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="settings-wrap" ref={settingsRef}>
          <button
            type="button"
            className="ghost-btn"
            aria-expanded={settingsOpen}
            aria-haspopup="dialog"
            onClick={() => setSettingsOpen((prev) => !prev)}
          >
            ⚙ {t.settings}
          </button>

          {settingsOpen && (
            <div className="settings-popover" role="dialog" aria-label={t.settings}>
              <div className="settings-section">
                <span className="settings-label">{t.themeLabel}</span>
                <div className="segmented" role="group" aria-label={t.themeLabel}>
                  {THEMES.map((item) => (
                    <button
                      key={item}
                      type="button"
                      className="segmented-btn"
                      aria-pressed={theme === item}
                      onClick={() => setTheme(item)}
                    >
                      {t.themes[item]}
                    </button>
                  ))}
                </div>
              </div>

              <label className="settings-toggle">
                <input
                  type="checkbox"
                  checked={translateLabels}
                  onChange={(e) => setTranslateLabels(e.target.checked)}
                />
                <span>{t.translateLabels}</span>
              </label>

              <div className="settings-section">
                <span className="settings-label">{t.backupSection}</span>
                <div className="settings-backup-actions">
                  <button
                    type="button"
                    className="ghost-btn"
                    onClick={() => void handleExportBackup()}
                  >
                    {t.backupExport}
                  </button>
                  <button
                    type="button"
                    className="ghost-btn"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    {t.backupImport}
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".json,application/json"
                    className="hidden-file-input"
                    onChange={handleFileChange}
                  />
                </div>
                {(exportStatus || backupNotice) && (
                  <span className="settings-feedback" role="status">
                    {exportStatus ?? backupNotice}
                  </span>
                )}
              </div>

              <button
                type="button"
                className="ghost-btn settings-logout"
                onClick={() => void logout()}
              >
                {t.logout}
              </button>
            </div>
          )}
        </div>
      </div>

      <NotesToolbar />
    </header>
  );
}
