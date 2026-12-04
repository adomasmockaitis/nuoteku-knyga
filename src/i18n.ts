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
  prevPage: string;
  nextPage: string;
  goToPage: string;
  goToPagePlaceholder: string;
  pageNotFoundJump: (requested: number, target: number) => string;
  layoutLabel: string;
  layoutAuto: string;
  layoutSingle: string;
  layoutDouble: string;
  settings: string;
  themeLabel: string;
  translateLabels: string;
  wholeSentence: string;
  hideSentence: string;
  closeBubble: string;
  emptyPageHint: string;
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
    prevPage: 'Vorherige Seite',
    nextPage: 'Nächste Seite',
    goToPage: 'Gehe zu Seite',
    goToPagePlaceholder: 'S.',
    pageNotFoundJump: (requested, target) =>
      `Seite ${requested} nicht vorhanden – springe zu Seite ${target}.`,
    layoutLabel: 'Seitenlayout',
    layoutAuto: 'Auto',
    layoutSingle: '1 Seite',
    layoutDouble: '2 Seiten',
    settings: 'Einstellungen',
    themeLabel: 'Darstellung',
    translateLabels: 'Beschriftungen übersetzen',
    wholeSentence: 'Ganzer Satz',
    hideSentence: 'Satz ausblenden',
    closeBubble: 'Schließen',
    emptyPageHint: 'Leere Seite',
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
    prevPage: 'Ankstesnis puslapis',
    nextPage: 'Kitas puslapis',
    goToPage: 'Eiti į puslapį',
    goToPagePlaceholder: 'Psl.',
    pageNotFoundJump: (requested, target) =>
      `Puslapis ${requested} dar neįtrauktas – peršokama į ${target}.`,
    layoutLabel: 'Puslapių išdėstymas',
    layoutAuto: 'Auto',
    layoutSingle: '1 psl.',
    layoutDouble: '2 psl.',
    settings: 'Nustatymai',
    themeLabel: 'Tema',
    translateLabels: 'Versti brėžinių užrašus',
    wholeSentence: 'Visas sakinys',
    hideSentence: 'Slėpti sakinį',
    closeBubble: 'Uždaryti',
    emptyPageHint: 'Tuščias puslapis',
    themes: {
      white: 'Šviesi',
      sepia: 'Sepija',
      dark: 'Tamsi',
    },
  },
};
