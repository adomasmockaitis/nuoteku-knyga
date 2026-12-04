import type { Language, Theme } from './types/book';

export interface UiStrings {
  appTitle: string;
  passwordLabel: string;
  passwordPlaceholder: string;
  rememberMe: string;
  openButton: string;
  unlocking: string;
  wrongPassword: string;
  missingBook: string;
  unknownError: string;
  logout: string;
  pageLabel: string;
  loadingPage: string;
  pageLoadError: string;
  themes: Record<Theme, string>;
}

export const UI_STRINGS: Record<Language, UiStrings> = {
  de: {
    appTitle: 'Kniga',
    passwordLabel: 'Passwort',
    passwordPlaceholder: 'Passwort eingeben',
    rememberMe: 'Auf diesem Gerät angemeldet bleiben',
    openButton: 'Öffnen',
    unlocking: 'Schlüssel wird abgeleitet …',
    wrongPassword: 'Falsches Passwort. Bitte erneut versuchen.',
    missingBook: 'Keine verschlüsselten Buchdaten gefunden.',
    unknownError: 'Entschlüsselung fehlgeschlagen.',
    logout: 'Abmelden',
    pageLabel: 'Seite',
    loadingPage: 'Seite wird entschlüsselt …',
    pageLoadError: 'Seite konnte nicht geladen werden.',
    themes: {
      white: 'Hell',
      sepia: 'Sepia',
      dark: 'Dunkel',
    },
  },
  lt: {
    appTitle: 'Kniga',
    passwordLabel: 'Slaptažodis',
    passwordPlaceholder: 'Įveskite slaptažodį',
    rememberMe: 'Likti prisijungus šiame įrenginyje',
    openButton: 'Atidaryti',
    unlocking: 'Raktas generuojamas …',
    wrongPassword: 'Neteisingas slaptažodis. Bandykite dar kartą.',
    missingBook: 'Šifruotų knygos duomenų nerasta.',
    unknownError: 'Nepavyko atrakinti.',
    logout: 'Atsijungti',
    pageLabel: 'Puslapis',
    loadingPage: 'Puslapis iššifruojamas …',
    pageLoadError: 'Nepavyko įkelti puslapio.',
    themes: {
      white: 'Šviesi',
      sepia: 'Sepija',
      dark: 'Tamsi',
    },
  },
};
