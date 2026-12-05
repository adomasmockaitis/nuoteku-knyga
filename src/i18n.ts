import type { BackupErrorCode } from './features/backup/backupFormat';
import type { PageRangeErrorCode } from './features/print/pageRange';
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
  pageShort: string;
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
  appearanceLabel: string;
  moreButton: string;
  done: string;
  goToSubmit: string;
  themeLabel: string;
  translateLabels: string;
  wholeSentence: string;
  hideSentence: string;
  closeBubble: string;
  emptyPageHint: string;
  themes: Record<Theme, string>;
  // TopBar actions
  tocButton: string;
  drawingMode: string;
  bookmarkAdd: string;
  bookmarkRemove: string;
  bookmarkSelectPage: string;
  printButton: string;
  // BottomBar / Scrubber
  pageOfTotal: (page: number, total: number) => string;
  pagesOfTotal: (left: number, right: number, total: number) => string;
  pageScrubberLabel: string;
  pageUnavailableShort: string;
  // Notes toolbar
  toolPen: string;
  toolMarker: string;
  toolEraser: string;
  penWidthThin: string;
  penWidthMedium: string;
  penWidthThick: string;
  strokeWidthLabel: string;
  colorPaletteLabel: string;
  undo: string;
  redo: string;
  clearPage: string;
  clearPageConfirm: (page: number) => string;
  confirmDelete: string;
  cancel: string;
  allowTouchDrawing: string;
  closeToolbar: string;
  colorNames: Record<string, string>;
  // TOC panel
  tocTitle: string;
  tabContents: string;
  tabBookmarks: string;
  tabNotes: string;
  coverPage: string;
  noBookmarks: string;
  noNotes: string;
  strokeCount: (count: number) => string;
  removeBookmark: string;
  closePanel: string;
  // Backup
  backupSection: string;
  backupExport: string;
  backupImport: string;
  backupExportDone: string;
  backupPreviewTitle: string;
  backupExportedAt: string;
  backupPagesWithNotes: string;
  backupTotalStrokes: string;
  backupBookmarksCount: string;
  backupMerge: string;
  backupReplace: string;
  backupImportDone: string;
  backupErrors: Record<BackupErrorCode, string>;
  // Print
  printTitle: string;
  printScopeCurrent: string;
  printScopeAll: string;
  printScopeRange: string;
  printRangePlaceholder: string;
  printAvailableHint: (ranges: string) => string;
  printIncludeNotes: string;
  printLanguage: string;
  printStart: string;
  printPreparing: (done: number, total: number) => string;
  printError: string;
  printRangeErrors: Record<Exclude<PageRangeErrorCode, 'unavailable_pages'>, string> & {
    unavailable_pages: (missing: number[]) => string;
  };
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
    pageShort: 'S.',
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
    layoutSingle: 'Einzel',
    layoutDouble: 'Doppel',
    settings: 'Einstellungen',
    appearanceLabel: 'Darstellung',
    moreButton: 'Mehr',
    done: 'Fertig',
    goToSubmit: 'Los',
    themeLabel: 'Darstellung',
    translateLabels: 'Beschriftungen in Zeichnungen übersetzen',
    wholeSentence: 'Ganzer Satz',
    hideSentence: 'Satz ausblenden',
    closeBubble: 'Schließen',
    emptyPageHint: 'Leere Seite',
    themes: {
      white: 'Hell',
      sepia: 'Sepia',
      dark: 'Dunkel',
    },
    tocButton: 'Inhalt',
    drawingMode: 'S-Pen-Notizen',
    bookmarkAdd: 'Lesezeichen setzen',
    bookmarkRemove: 'Lesezeichen entfernen',
    bookmarkSelectPage: 'Lesezeichen umschalten',
    printButton: 'Drucken / PDF',
    pageOfTotal: (page, total) => `Seite ${page} von ${total}`,
    pagesOfTotal: (left, right, total) => `Seiten ${left}–${right} von ${total}`,
    pageScrubberLabel: 'Seitenauswahl',
    pageUnavailableShort: 'Noch nicht verfügbar',
    toolPen: 'Stift',
    toolMarker: 'Textmarker',
    toolEraser: 'Radierer',
    penWidthThin: 'Dünn',
    penWidthMedium: 'Mittel',
    penWidthThick: 'Dick',
    strokeWidthLabel: 'Strichstärke',
    colorPaletteLabel: 'Farbauswahl',
    undo: 'Rückgängig',
    redo: 'Wiederholen',
    clearPage: 'Seite leeren',
    clearPageConfirm: (page) => `Alle Notizen auf Seite ${page} löschen?`,
    confirmDelete: 'Löschen',
    cancel: 'Abbrechen',
    allowTouchDrawing: 'Mit Finger/Maus zeichnen',
    closeToolbar: 'Zeichenmodus beenden',
    colorNames: {
      ink: 'Schwarz',
      blue: 'Blau',
      red: 'Rot',
      green: 'Grün',
      orange: 'Orange',
      purple: 'Violett',
      yellow: 'Gelb',
      pink: 'Rosa',
    },
    tocTitle: 'Navigation',
    tabContents: 'Inhalt',
    tabBookmarks: 'Lesezeichen',
    tabNotes: 'Notizen',
    coverPage: 'Titelseite',
    noBookmarks: 'Noch keine Lesezeichen gesetzt.',
    noNotes: 'Noch keine Notizen vorhanden.',
    strokeCount: (count) => (count === 1 ? '1 Strich' : `${count} Striche`),
    removeBookmark: 'Lesezeichen entfernen',
    closePanel: 'Schließen',
    backupSection: 'Sicherung (Notizen & Einstellungen)',
    backupExport: 'Notizen exportieren',
    backupImport: 'Notizen importieren',
    backupExportDone: 'Backup-Datei wurde heruntergeladen.',
    backupPreviewTitle: 'Backup importieren',
    backupExportedAt: 'Exportiert am',
    backupPagesWithNotes: 'Seiten mit Notizen',
    backupTotalStrokes: 'Striche gesamt',
    backupBookmarksCount: 'Lesezeichen',
    backupMerge: 'Zusammenführen',
    backupReplace: 'Ersetzen',
    backupImportDone: 'Backup wurde importiert.',
    backupErrors: {
      invalid_json: 'Die ausgewählte Datei enthält kein gültiges JSON.',
      invalid_structure: 'Ungültige Backup-Struktur.',
      invalid_format: 'Unbekanntes Dateiformat (erwartet: nk-backup).',
      unsupported_version: 'Diese Backup-Version wird nicht unterstützt.',
      invalid_bookmarks: 'Die Lesezeichen im Backup sind beschädigt.',
      invalid_strokes: 'Die Notizen im Backup sind beschädigt.',
      invalid_settings: 'Die Einstellungen im Backup sind ungültig.',
      read_failed: 'Die Datei konnte nicht gelesen werden.',
    },
    printTitle: 'Drucken / Als PDF speichern',
    printScopeCurrent: 'Aktuelle Seite',
    printScopeAll: 'Alle Seiten',
    printScopeRange: 'Seitenbereich',
    printRangePlaceholder: 'z. B. 1-5, 8, 12-14',
    printAvailableHint: (ranges) => `Verfügbare Seiten: ${ranges}`,
    printIncludeNotes: 'Eigene Notizen & Markierungen mitdrucken',
    printLanguage: 'Drucksprache',
    printStart: 'Drucken / PDF',
    printPreparing: (done, total) => `Seiten werden vorbereitet (${done}/${total}) …`,
    printError: 'Fehler beim Vorbereiten der Druckansicht.',
    printRangeErrors: {
      empty: 'Bitte einen Seitenbereich eingeben (z. B. 1-5, 8).',
      syntax: 'Ungültiges Format. Erlaubt sind Zahlen und Bereiche wie 1-5, 8, 12-14.',
      reversed_range: 'Ungültiger Bereich: Startseite ist größer als Endseite.',
      unavailable_pages: (missing) =>
        `Nicht verfügbare Seite(n): ${missing.slice(0, 8).join(', ')}${missing.length > 8 ? ' …' : ''}.`,
      no_matching_pages: 'Keine passenden Seiten gefunden.',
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
    pageShort: 'Psl.',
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
    layoutSingle: 'Vienas',
    layoutDouble: 'Du',
    settings: 'Nustatymai',
    appearanceLabel: 'Išvaizda',
    moreButton: 'Daugiau',
    done: 'Atlikta',
    goToSubmit: 'Eiti',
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
    tocButton: 'Turinys',
    drawingMode: 'S-Pen užrašai',
    bookmarkAdd: 'Pridėti žymę',
    bookmarkRemove: 'Pašalinti žymę',
    bookmarkSelectPage: 'Perjungti žymę',
    printButton: 'Spausdinti / PDF',
    pageOfTotal: (page, total) => `${page} psl. iš ${total}`,
    pagesOfTotal: (left, right, total) => `${left}–${right} psl. iš ${total}`,
    pageScrubberLabel: 'Puslapių juosta',
    pageUnavailableShort: 'Dar neprieinamas',
    toolPen: 'Rašiklis',
    toolMarker: 'Žymeklis',
    toolEraser: 'Trintukas',
    penWidthThin: 'Plonas',
    penWidthMedium: 'Vidutinis',
    penWidthThick: 'Storas',
    strokeWidthLabel: 'Linijos storis',
    colorPaletteLabel: 'Spalvų paletė',
    undo: 'Atšaukti',
    redo: 'Pakartoti',
    clearPage: 'Išvalyti puslapį',
    clearPageConfirm: (page) => `Ištrinti visus užrašus ${page} puslapyje?`,
    confirmDelete: 'Ištrinti',
    cancel: 'Atšaukti',
    allowTouchDrawing: 'Piešti pirštu / pele',
    closeToolbar: 'Baigti piešimą',
    colorNames: {
      ink: 'Juoda',
      blue: 'Mėlyna',
      red: 'Raudona',
      green: 'Žalia',
      orange: 'Oranžinė',
      purple: 'Violetinė',
      yellow: 'Geltona',
      pink: 'Rožinė',
    },
    tocTitle: 'Navigacija',
    tabContents: 'Turinys',
    tabBookmarks: 'Žymės',
    tabNotes: 'Užrašai',
    coverPage: 'Viršelis',
    noBookmarks: 'Dar nėra pažymėtų puslapių.',
    noNotes: 'Dar nėra užrašų.',
    strokeCount: (count) => (count === 1 ? '1 brūkšnys' : `${count} brūkšniai`),
    removeBookmark: 'Pašalinti žymę',
    closePanel: 'Uždaryti',
    backupSection: 'Atsarginė kopija (užrašai ir nustatymai)',
    backupExport: 'Eksportuoti užrašus',
    backupImport: 'Importuoti užrašus',
    backupExportDone: 'Atsarginės kopijos failas atsisiųstas.',
    backupPreviewTitle: 'Importuoti atsarginę kopiją',
    backupExportedAt: 'Eksportuota',
    backupPagesWithNotes: 'Puslapių su užrašais',
    backupTotalStrokes: 'Iš viso brūkšnių',
    backupBookmarksCount: 'Žymių',
    backupMerge: 'Sujungti',
    backupReplace: 'Pakeisti',
    backupImportDone: 'Atsarginė kopija sėkmingai importuota.',
    backupErrors: {
      invalid_json: 'Pasirinktas failas nėra galiojantis JSON.',
      invalid_structure: 'Neteisinga atsarginės kopijos struktūra.',
      invalid_format: 'Neatpažintas failo formatas (tikėtasi: nk-backup).',
      unsupported_version: 'Ši atsarginės kopijos versija nepalaikoma.',
      invalid_bookmarks: 'Žymių duomenys faile yra pažeisti.',
      invalid_strokes: 'Užrašų duomenys faile yra pažeisti.',
      invalid_settings: 'Nustatymų duomenys faile yra neteisingi.',
      read_failed: 'Nepavyko perskaityti failo.',
    },
    printTitle: 'Spausdinti / Išsaugoti kaip PDF',
    printScopeCurrent: 'Dabartinis puslapis',
    printScopeAll: 'Visi puslapiai',
    printScopeRange: 'Puslapių intervalas',
    printRangePlaceholder: 'pvz., 1-5, 8, 12-14',
    printAvailableHint: (ranges) => `Galimi puslapiai: ${ranges}`,
    printIncludeNotes: 'Spausdinti kartu su mano užrašais ir žymėjimais',
    printLanguage: 'Spausdinimo kalba',
    printStart: 'Spausdinti / PDF',
    printPreparing: (done, total) => `Ruošiami puslapiai (${done}/${total}) …`,
    printError: 'Nepavyko paruošti spausdinimo peržiūros.',
    printRangeErrors: {
      empty: 'Įveskite puslapių intervalą (pvz., 1-5, 8).',
      syntax: 'Neteisingas formatas. Galimi skaičiai ir intervalai, pvz., 1-5, 8, 12-14.',
      reversed_range: 'Neteisingas intervalas: pradžios puslapis didesnis už pabaigos.',
      unavailable_pages: (missing) =>
        `Neprieinami puslapiai: ${missing.slice(0, 8).join(', ')}${missing.length > 8 ? ' …' : ''}.`,
      no_matching_pages: 'Nerasta tinkamų puslapių.',
    },
  },
};
