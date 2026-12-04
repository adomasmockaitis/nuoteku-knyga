import { type FormEvent, useState } from 'react';
import { UI_STRINGS } from '../i18n';
import { useAppStore } from '../store/useAppStore';

export function UnlockScreen() {
  const lang = useAppStore((s) => s.lang);
  const setLang = useAppStore((s) => s.setLang);
  const unlocking = useAppStore((s) => s.unlocking);
  const authError = useAppStore((s) => s.authError);
  const unlock = useAppStore((s) => s.unlock);
  const clearAuthError = useAppStore((s) => s.clearAuthError);

  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);

  const t = UI_STRINGS[lang];

  const errorMessage =
    authError === 'wrong_password'
      ? t.wrongPassword
      : authError === 'missing_book'
        ? t.missingBook
        : authError === 'unknown'
          ? t.unknownError
          : null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!password || unlocking) return;
    void unlock(password, remember);
  };

  return (
    <main className="unlock-wrap">
      <div className="unlock-lang">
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
      </div>

      <form className="unlock-card" onSubmit={handleSubmit}>
        <h1 className="unlock-title">{t.appTitle}</h1>

        <div className="field-group">
          <label className="field-label" htmlFor="book-password">
            {t.passwordLabel}
          </label>
          <input
            id="book-password"
            type="password"
            className="password-input"
            autoComplete="current-password"
            placeholder={t.passwordPlaceholder}
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              if (authError) clearAuthError();
            }}
            disabled={unlocking}
            required
          />
        </div>

        <label className="remember-row">
          <input
            type="checkbox"
            checked={remember}
            onChange={(e) => setRemember(e.target.checked)}
            disabled={unlocking}
          />
          <span>{t.rememberMe}</span>
        </label>

        {errorMessage && (
          <div className="error-box" role="alert">
            {errorMessage}
          </div>
        )}

        <button type="submit" className="primary-btn" disabled={unlocking || !password}>
          {unlocking ? (
            <>
              <span className="spinner" aria-hidden="true" />
              <span>{t.unlocking}</span>
            </>
          ) : (
            t.openButton
          )}
        </button>
      </form>
    </main>
  );
}
