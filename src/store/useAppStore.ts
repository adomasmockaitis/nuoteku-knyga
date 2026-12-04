import { create } from 'zustand';
import { deriveKey } from '../crypto/crypto';
import { fetchAndVerify, fetchParams, loadManifest } from '../crypto/loader';
import type { BookManifest, Language, Theme } from '../types/book';
import { clearAuthKey, getSetting, getStoredAuthKey, saveAuthKey, setSetting } from './db';

export type AuthErrorCode = 'wrong_password' | 'missing_book' | 'unknown' | null;

interface AppState {
  initialized: boolean;
  lang: Language;
  theme: Theme;
  cryptoKey: CryptoKey | null;
  manifest: BookManifest | null;
  unlocking: boolean;
  authError: AuthErrorCode;
  init: () => Promise<void>;
  setLang: (lang: Language) => void;
  setTheme: (theme: Theme) => void;
  unlock: (password: string, remember: boolean) => Promise<void>;
  logout: () => Promise<void>;
  clearAuthError: () => void;
}

function applyTheme(theme: Theme): void {
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', theme);
  }
}

export const useAppStore = create<AppState>((set) => ({
  initialized: false,
  lang: 'de',
  theme: 'white',
  cryptoKey: null,
  manifest: null,
  unlocking: false,
  authError: null,

  init: async () => {
    try {
      const [savedLang, savedTheme, storedKey] = await Promise.all([
        getSetting('lang'),
        getSetting('theme'),
        getStoredAuthKey(),
      ]);

      const lang: Language = savedLang === 'lt' ? 'lt' : 'de';
      const theme: Theme =
        savedTheme === 'sepia' || savedTheme === 'dark' ? savedTheme : 'white';
      applyTheme(theme);
      set({ lang, theme });

      if (storedKey) {
        try {
          const valid = await fetchAndVerify(storedKey);
          if (valid) {
            const manifest = await loadManifest(storedKey);
            set({ cryptoKey: storedKey, manifest, initialized: true });
            return;
          }
          await clearAuthKey();
        } catch {
          await clearAuthKey();
        }
      }
    } catch {
      applyTheme('white');
    }
    set({ initialized: true });
  },

  setLang: (lang) => {
    set({ lang });
    void setSetting('lang', lang);
  },

  setTheme: (theme) => {
    applyTheme(theme);
    set({ theme });
    void setSetting('theme', theme);
  },

  unlock: async (password, remember) => {
    set({ unlocking: true, authError: null });
    try {
      const params = await fetchParams();
      const key = await deriveKey(password, params);
      const valid = await fetchAndVerify(key);
      if (!valid) {
        set({ unlocking: false, authError: 'wrong_password' });
        return;
      }
      const manifest = await loadManifest(key);
      if (remember) {
        await saveAuthKey(key);
      } else {
        await clearAuthKey();
      }
      set({ cryptoKey: key, manifest, unlocking: false, authError: null });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      const isMissing = msg.includes('404') || msg.includes('nicht gefunden');
      set({
        unlocking: false,
        authError: isMissing ? 'missing_book' : 'unknown',
      });
    }
  },

  logout: async () => {
    await clearAuthKey();
    set({ cryptoKey: null, manifest: null, authError: null });
  },

  clearAuthError: () => set({ authError: null }),
}));
