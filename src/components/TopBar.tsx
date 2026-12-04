import { type FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { UI_STRINGS } from '../i18n';
import { useAppStore } from '../store/useAppStore';
import type { LayoutMode, Theme } from '../types/book';
import {
  getAdjacentPage,
  getAvailablePages,
  getSpreadForPage,
  resolveTargetPage,
} from '../utils/pagination';

const THEMES: Theme[] = ['white', 'sepia', 'dark'];

export function TopBar() {
  const lang = useAppStore((s) => s.lang);
  const theme = useAppStore((s) => s.theme);
  const layoutMode = useAppStore((s) => s.layoutMode);
  const translateLabels = useAppStore((s) => s.translateLabels);
  const currentPage = useAppStore((s) => s.currentPage);
  const manifest = useAppStore((s) => s.manifest);
  const setLang = useAppStore((s) => s.setLang);
  const setTheme = useAppStore((s) => s.setTheme);
  const setLayoutMode = useAppStore((s) => s.setLayoutMode);
  const setTranslateLabels = useAppStore((s) => s.setTranslateLabels);
  const setCurrentPage = useAppStore((s) => s.setCurrentPage);
  const setPageNotice = useAppStore((s) => s.setPageNotice);
  const logout = useAppStore((s) => s.logout);

  const [isLandscape, setIsLandscape] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth > window.innerHeight : false
  );
  const [pageInput, setPageInput] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const settingsRef = useRef<HTMLDivElement>(null);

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
    if (!settingsOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (settingsRef.current && !settingsRef.current.contains(e.target as Node)) {
        setSettingsOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSettingsOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKey);
    };
  }, [settingsOpen]);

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

  const layoutOptions: Array<{ mode: LayoutMode; label: string }> = [
    { mode: 'auto', label: t.layoutAuto },
    { mode: 'single', label: t.layoutSingle },
    { mode: 'double', label: t.layoutDouble },
  ];

  return (
    <header className="top-bar">
      <div className="top-bar-left">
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
    </header>
  );
}
