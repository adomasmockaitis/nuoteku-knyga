import { UI_STRINGS } from '../i18n';
import { useAppStore } from '../store/useAppStore';
import type { Theme } from '../types/book';

interface TopBarProps {
  pageNumber: number;
}

const THEMES: Theme[] = ['white', 'sepia', 'dark'];

export function TopBar({ pageNumber }: TopBarProps) {
  const lang = useAppStore((s) => s.lang);
  const theme = useAppStore((s) => s.theme);
  const manifest = useAppStore((s) => s.manifest);
  const setLang = useAppStore((s) => s.setLang);
  const setTheme = useAppStore((s) => s.setTheme);
  const logout = useAppStore((s) => s.logout);

  const t = UI_STRINGS[lang];

  return (
    <header className="top-bar">
      <div className="top-bar-left">
        <span className="brand-title">{manifest?.title ?? t.appTitle}</span>
        <span className="page-badge">
          {t.pageLabel} {pageNumber}
        </span>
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

        <div className="segmented" role="group" aria-label="Theme">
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

        <button type="button" className="ghost-btn" onClick={() => void logout()}>
          {t.logout}
        </button>
      </div>
    </header>
  );
}
