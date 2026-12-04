import { create } from 'zustand';
import { deriveKey } from '../crypto/crypto';
import { fetchAndVerify, fetchParams, loadGlossary, loadManifest } from '../crypto/loader';
import { pageCache } from '../crypto/pageCache';
import type { BookManifest, GlossaryMap, Language, LayoutMode, Theme } from '../types/book';
import { getAvailablePages } from '../utils/pagination';
import { clearAuthKey, getSetting, getStoredAuthKey, saveAuthKey, setSetting } from './db';

export type AuthErrorCode = 'wrong_password' | 'missing_book' | 'unknown' | null;

interface AppState {
  initialized: boolean;
  lang: Language;
  theme: Theme;
  layoutMode: LayoutMode;
  translateLabels: boolean;
  currentPage: number | null;
  pageNotice: string | null;
  cryptoKey: CryptoKey | null;
  manifest: BookManifest | null;
  glossary: GlossaryMap | null;
  unlocking: boolean;
  authError: AuthErrorCode;
  init: () => Promise<void>;
  setLang: (lang: Language) => void;
  setTheme: (theme: Theme) => void;
  setLayoutMode: (mode: LayoutMode) => void;
  setTranslateLabels: (enabled: boolean) => void;
  setCurrentPage: (page: number) => void;
  setPageNotice: (notice: string | null) => void;
  unlock: (password: string, remember: boolean) => Promise<void>;
  logout: () => Promise<void>;
  clearAuthError: () => void;
}

function applyTheme(theme: Theme): void {
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', theme);
  }
}

function resolveInitialPage(manifest: BookManifest, savedLastPage: number | undefined): number {
  const available = getAvailablePages(manifest);
  if (savedLastPage !== undefined && available.includes(savedLastPage)) {
    return savedLastPage;
  }
  return available[0] ?? 0;
}

export const useAppStore = create<AppState>((set) => ({
  initialized: false,
  lang: 'de',
  theme: 'white',
  layoutMode: 'auto',
  translateLabels: true,
  currentPage: null,
  pageNotice: null,
  cryptoKey: null,
  manifest: null,
  glossary: null,
  unlocking: false,
  authError: null,

  init: async () => {
    try {
      const [savedLang, savedTheme, savedLayout, savedTranslateLabels, savedLastPage, storedKey] =
        await Promise.all([
          getSetting('lang'),
          getSetting('theme'),
          getSetting('layoutMode'),
          getSetting('translateLabels'),
          getSetting('lastPage'),
          getStoredAuthKey(),
        ]);

      const lang: Language = savedLang === 'lt' ? 'lt' : 'de';
      const theme: Theme =
        savedTheme === 'sepia' || savedTheme === 'dark' ? savedTheme : 'white';
      const layoutMode: LayoutMode =
        savedLayout === 'single' || savedLayout === 'double' ? savedLayout : 'auto';
      const translateLabels = savedTranslateLabels !== false;
      applyTheme(theme);
      set({ lang, theme, layoutMode, translateLabels });

      if (storedKey) {
        try {
          const valid = await fetchAndVerify(storedKey);
          if (valid) {
            const manifest = await loadManifest(storedKey);
            let glossary: GlossaryMap | null = null;
            try {
              glossary = await loadGlossary(manifest, storedKey);
            } catch {
              glossary = null;
            }
            const currentPage = resolveInitialPage(manifest, savedLastPage);
            set({
              cryptoKey: storedKey,
              manifest,
              glossary,
              currentPage,
              initialized: true,
            });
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

  setLayoutMode: (layoutMode) => {
    set({ layoutMode });
    void setSetting('layoutMode', layoutMode);
  },

  setTranslateLabels: (translateLabels) => {
    set({ translateLabels });
    void setSetting('translateLabels', translateLabels);
  },

  setCurrentPage: (page) => {
    set({ currentPage: page, pageNotice: null });
    void setSetting('lastPage', page);
  },

  setPageNotice: (pageNotice) => {
    set({ pageNotice });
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
      const [manifest, savedLastPage] = await Promise.all([
        loadManifest(key),
        getSetting('lastPage').catch(() => undefined),
      ]);
      let glossary: GlossaryMap | null = null;
      try {
        glossary = await loadGlossary(manifest, key);
      } catch {
        glossary = null;
      }
      if (remember) {
        await saveAuthKey(key);
      } else {
        await clearAuthKey();
      }
      const currentPage = resolveInitialPage(manifest, savedLastPage);
      set({
        cryptoKey: key,
        manifest,
        glossary,
        currentPage,
        pageNotice: null,
        unlocking: false,
        authError: null,
      });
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
    pageCache.clear();
    await clearAuthKey();
    set({
      cryptoKey: null,
      manifest: null,
      glossary: null,
      currentPage: null,
      pageNotice: null,
      authError: null,
    });
  },

  clearAuthError: () => set({ authError: null }),
}));
