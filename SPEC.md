# SPEC – nuoteku-knyga

Private, tablet-optimierte PWA: das Fachbuch **„Abwassertechnik verstehen – ein kleines 1 x 1 für Einsteiger und interessierte Laien“** (DWA, ca. 135 Seiten) als interaktives, zweisprachiges Buch (Deutsch ↔ Litauisch) für eine Bauzeichnerin.

Stand: 04.12.2026 · Status: Phase 0 (Spezifikation), noch kein App-Code.

---

## 1. Ziele und Nicht-Ziele

**Ziele**
- Jede Buchseite 1:1 im Original-Layout lesen, umschaltbar DE (Original) ↔ LT.
- Fachbegriffe per Antippen kontextgenau übersetzen, ganzer Satz auf Wunsch.
- Mit dem S Pen direkt auf die Seiten schreiben und markieren, Notizen bleiben lokal.
- Offline nutzbar nach einmaligem Entsperren, Drucken/PDF einzelner Seiten.
- Buchinhalte liegen öffentlich **nur verschlüsselt** vor.

**Nicht-Ziele**
- Kein Server, kein Login-Backend, keine Cloud-Synchronisation (Austausch nur per Export/Import-Datei).
- Kein freies Nachzeichnen komplexer technischer Zeichnungen.
- Keine Weitergabe an Dritte, keine Suchmaschinen-Indexierung.

## 2. Zielgeräte

| Gerät | Nutzung | Konsequenz |
|---|---|---|
| Samsung Galaxy Tab S7 FE (12,4", 2560×1600, S Pen), Chrome | Hauptgerät, installierte PWA, Vollbild | Touch-Ziele ≥ 44 px, Pointer Events mit `pen`, Hoch- und Querformat |
| Laptop (Chrome/Edge/Firefox) | Nebengerät | Maus-Hover für Sprechblasen, Tastatur (←/→, Pos1/Ende) |

## 3. Tech-Stack (Vorschlag, schlank und wartungsarm)

| Bereich | Wahl | Begründung |
|---|---|---|
| App | **React 19 + TypeScript + Vite** | Standard, schneller Build, statisch auf GitHub Pages |
| PWA | **vite-plugin-pwa** (Workbox, `generateSW`) | Manifest + Offline-Cache der verschlüsselten Pakete ohne eigenen Service-Worker-Code |
| Zustand | **Zustand** | klein, kein Boilerplate |
| Lokale Daten | **idb** (IndexedDB-Wrapper) | Notizen, Lesezeichen, Einstellungen, gemerkter Schlüssel |
| Kryptografie | **Web Crypto API** (Browser) / **Node `crypto`** (Build) | keine Fremdbibliothek, AES-256-GCM + PBKDF2-SHA-256 |
| Stift | eigene Canvas-Ebene + **perfect-freehand** | druckabhängige, glatte Striche als Vektorpfade |
| Blättern | eigene **CSS-3D-Animation** (transform/`rotateY`) | StPageFlip kollidiert mit eigener Zeichen-Ebene und Pointer-Events; eigene Lösung lässt sich im Zeichenmodus sauber abschalten |
| Druck | eigene Druckansicht + `@media print` + `window.print()` | „Als PDF speichern“ geht auf Tablet und Laptop ohne Bibliothek |
| Bildpipeline | **Python 3** + OpenCV + Pillow + NumPy, über `uv` | Entzerren, Freistellen, Hintergrund transparent |
| Tests | Vitest (Krypto-Roundtrip, Schema, Seitenbereich-Parser), Playwright für Smoke-Test | |
| Deploy | GitHub Actions → GitHub Pages | Phase 1 unter `/nuoteku-knyga/`, Phase 2 unter Subdomain |

## 4. Architektur

```
raw_scans/          (lokal, gitignored)  Fotos aus Google Drive
   │  tools/images/process_page.py   Entzerren, Licht, Ausschnitte
   ▼
assets_plain/       (lokal, gitignored)  zugeschnittene Fotos/Zeichnungen (WebP/PNG)
content_plain/      (lokal, gitignored)  pages/p001.json …, glossary.json, toc.json
   │  tools/extract/  Batch-Extraktion (OCR + Layout + Übersetzung) mit progress.json
   │  tools/crypto/encrypt.mjs   Passwort aus .env
   ▼
public/book/        (im Repo, NUR verschlüsselt)  manifest.bin, <hash>.bin …
   │  GitHub Actions: npm ci && vite build (kein Passwort in CI!)
   ▼
GitHub Pages        index.html, JS/CSS, verschlüsselte .bin-Pakete
```

**Wichtig:** Die Verschlüsselung läuft **lokal**, weil Klartext und Passwort nie auf GitHub liegen dürfen. Ins Repo kommen nur die fertigen verschlüsselten Pakete; die Action baut nur die App und kopiert sie mit.

## 5. Verschlüsselung

### 5.1 Build-Zeit (`tools/crypto/encrypt.mjs`, Node `crypto`)
- Passwort aus `.env` (`BOOK_PASSWORD`), nie aus Argumenten oder Logs.
- **PBKDF2-HMAC-SHA-256**, 2 000 000 Iterationen (erhöht, weil der Nutzer am 04.12.2026 bewusst ein kurzes Passwort gewählt hat; `encrypt` warnt dann nur), 16-Byte-Salt → `encrypt.mjs` leitet daraus 64 Byte ab: die ersten 32 Byte als **AES-256-GCM**-Schlüssel, die letzten 32 Byte separat als **HMAC-SHA-256**-Schlüssel für die Dateinamen-Verschleierung. Der Browser leitet per Web Crypto nur den 256-Bit-AES-Schlüssel (erste 32 Byte, identisch zum ersten PBKDF2-Block) als nicht extrahierbaren `CryptoKey` ab. Salt, KDF und Iterationen stehen unverschlüsselt in `public/book/params.json` (das ist unkritisch).
- **AES-256-GCM** pro Datei, zufälliger 12-Byte-IV, 16-Byte-Tag.
- Paketformat `.bin`: `"NK1" (3 B) | Version (1 B) | IV (12 B) | Ciphertext + Tag`.
- Dateinamen sind nicht sprechend: `<HMAC-SHA-256(key, Originalpfad)[0..16]>.bin`. Zuordnung nur im verschlüsselten `manifest.bin`.
- `manifest.bin` enthält: Buchtitel, Seitenzahl, Seitenformat, Liste Seite → Paketname, Asset-Pfad → Paketname, Inhaltsverzeichnis, Build-Datum.
- `verify.bin`: kleiner bekannter Klartext, um ein falsches Passwort sofort zu erkennen.
- Inkrementell: lokaler Cache `.cache/encrypt-index.json` (gitignored) mit SHA-256 des Klartexts → unveränderte Dateien werden nicht neu verschlüsselt (kein Git-Rauschen).
- Nach dem Lauf prüft ein Guard-Skript (`tools/crypto/guard.mjs`), dass in `public/` und `dist/` keine `.json`, `.jpg`, `.png`, `.webp`, `.svg` aus dem Buch liegen (Allowlist für App-Icons).

### 5.2 Browser
- Passwort-Bildschirm → PBKDF2 per Web Crypto → `CryptoKey` (AES-GCM, **nicht extrahierbar**).
- Entschlüsselung bei Bedarf, Seiten-JSON als Objekt im Speicher, Bilder als `Blob` → `URL.createObjectURL`, beim Verlassen der Nachbarseiten wieder freigeben (LRU, ca. 8 Seiten).
- **„Auf diesem Gerät angemeldet bleiben“:** Der nicht extrahierbare `CryptoKey` wird in IndexedDB gespeichert (strukturiert klonbar). Das Passwort selbst wird nie gespeichert. „Abmelden“ löscht den Schlüssel.
- Service Worker cacht nur verschlüsselte `.bin`-Dateien und die App-Hülle → offline lesbar, aber ohne Schlüssel nutzlos.

### 5.3 Ehrliche Einordnung
Das schützt vor Zufallsfunden, Crawlern und neugierigen Besuchern. Die Stärke hängt am Passwort, weil jeder die `.bin`-Dateien herunterladen und offline Passwörter durchprobieren kann. Der Nutzer hat sich bewusst für ein kurzes Passwort entschieden (Restrisiko akzeptiert); ausgeglichen wird teilweise durch 2 Mio. PBKDF2-Iterationen.

### 5.4 Weitere Schutzmaßnahmen
- `<meta name="robots" content="noindex, nofollow">`, `public/robots.txt` mit `Disallow: /`.
- Kein Inhalt (Titel, Kapitel, Seitenbilder) im unverschlüsselten HTML, Manifest-Namen der PWA neutral („Kniga“).
- `.gitignore`: `raw_scans/`, `content_plain/`, `assets_plain/`, `.env`, `.cache/`, `*.plain.*`.

## 6. Datenmodell

- Seiten-Schema: [`schema/page.schema.json`](schema/page.schema.json).
- Koordinaten aller Blöcke, Overlays und Notizen sind **relativ zur Seite (0.0–1.0)**, Ursprung oben links.
- Text ist in **Sätze** gegliedert; jeder Satz hat `de`, `lt` und `terms` (Zeichenbereiche in beiden Sprachen + Fachübersetzung). Damit funktionieren Sprechblase (Begriff) und „ganzer Satz“ ohne Laufzeit-KI.
- Wörter ohne eigenen `term`-Eintrag: Nachschlagen im buchweiten `glossary.json` (Grundform → Übersetzung, Fachgebiet). Kein Treffer → nur Satzübersetzung anbieten.
- Seitenformat buchweit im Manifest (`pageAspect`, wird an den ersten Fotos gemessen, voraussichtlich ca. 17 × 24 cm).

## 7. Funktionen

### A. Seitenlayout und Zweisprachigkeit
- Seite = Container mit festem Seitenverhältnis; Blöcke absolut positioniert nach `bbox`.
- Schriftgrößen in Einheiten der Seitenbreite (`cqw` via Container Queries) → skaliert verlustfrei mit.
- **Auto-Fit pro Textblock:** Beginnt mit `fontScale` 1.0; wenn der LT-Text höher als die `bbox` ist, wird in Schritten von 2 % bis minimal `minFontScale` (Standard 0.82) verkleinert, danach Zeilenhöhe bis 1.15. Das Ergebnis wird pro Seite/Sprache/Viewport-Breite gecacht.
- Sprachschalter global oben (DE | LT), Zustand wird gemerkt.
- **Sprechblase:** Antippen/Klick auf Begriff → Bubble mit Übersetzung in die andere Sprache, optional Kurz-Erklärung; Button „Ganzer Satz“ zeigt die Satzübersetzung. Am Laptop zusätzlich Hover mit 400 ms Verzögerung. Schließt bei Tipp daneben, beim Blättern und im Zeichenmodus.
- Mehrwort-Begriffe (z. B. „biologische Reinigungsstufe“) sind als ein Begriff markiert und werden als Ganzes hervorgehoben.

### B. Bildaufbereitung (Python)
`tools/images/process_page.py <foto> --page 12`:
1. Seitenkontur finden, Perspektive entzerren (4-Punkt-Transformation).
2. Wölbung am Falz: Textzeilen-Kurven schätzen und zylindrisch begradigen (leichtes Dewarping; bei Fehlschlag nur Perspektive).
3. Beleuchtung ausgleichen (Hintergrund per großem Median/Morphologie schätzen und herausdividieren).
4. Ganzseiten-Vorschau `assets_plain/pages/p012_full.webp` (nur als Referenz für Extraktion und Kontrolle, wird nicht ausgeliefert).
5. Ausschnitte nach `bbox` aus dem Seiten-JSON:
   - **Foto:** zuschneiden, geradeziehen, leichtes Auto-Kontrast/Sättigung, WebP q≈82, max. 1600 px lange Kante.
   - **Zeichnung:** zuschneiden, Papier entfernen (adaptive Schwelle + Alpha aus Helligkeit), Linien leicht schärfen (Unsharp Mask), PNG mit Alpha, Farben nicht verfälschen. Im Dark Mode per CSS-Filter (`invert` + `hue-rotate`) auf dunklen Grund gebracht, farbige Flächen bleiben erkennbar; je Zeichnung im JSON abschaltbar (`darkMode: "invert" | "keep" | "plate"`, „plate“ = heller, abgerundeter Hintergrund nur für Fotos/Ausnahmen).
   - **Einfaches Schema:** darf als SVG 1:1 nachgebaut werden (`kind: "svg"`), nur Kästen, Pfeile, Text.
6. **Text-Overlays** in Zeichnungen: Beschriftungen als `labels` mit `bbox` und DE/LT; im LT-Modus wird die deutsche Beschriftung mit einer kleinen Fläche in Papierfarbe überdeckt und LT darübergelegt. Schalter „Beschriftungen übersetzen“ global.

### C. Lesen, Themes, Navigation
- **Hochformat:** eine Seite, so groß wie möglich. **Querformat:** Doppelseite (gerade links, ungerade rechts, Titelseite allein), manuell umschaltbar.
- **Blättern:** Wischen (nur im Lesemodus), Tippen an den Seitenrand (äußere 12 %), Pfeiltasten. 3D-CSS-Umblättern ca. 450 ms, `prefers-reduced-motion` → Überblenden. Im Zeichenmodus aus.
- **Pinch-Zoom** auf die Seite (Lesemodus), Doppeltipp = Zoom auf Stelle; Notizen zoomen mit (relative Koordinaten).
- **Themes** über CSS-Variablen:
  - *White:* Papier #FFFFFF, Text #1B1F24, Akzent DWA-Blau ca. #00539F, grüner Akzent ca. #7AB800 (an Cover angleichen, sobald Foto vorliegt).
  - *Sepia:* Papier #F4ECD8, Text #3B2F22, Zeichnungen leicht warm getönt.
  - *Dark:* Papier #232629, Fläche #1A1C1E, Text #E3E1DC (kein reines Schwarz/Weiß).
- **Merken:** letzte Seite, Sprache, Theme, Ein-/Doppelseite.
- **Lesezeichen** (Band-Symbol an der Seite), **Inhaltsverzeichnis** als ausklappbares Seitenpanel, **Seiteneingabe** („Gehe zu Seite“), Lesezeichen-Liste.

### D. S-Pen-Notizen
- Stift-Symbol in der Leiste → Werkzeugleiste klappt auf, Seite bleibt optisch unverändert.
- Werkzeuge: **Stift** (6 Farben, 3 Stärken), **Textmarker** (4 Farben, halbtransparent, `mix-blend-mode: multiply`, im Dark Mode `screen`), **Radierer** (ganze Striche, Trefferprüfung über Pfadabstand), **Rückgängig/Wiederholen** (pro Seite), **Seite leeren** (mit Rückfrage).
- **Palm Rejection:** Im Zeichenmodus malt nur `pointerType === 'pen'`; Finger-Touch dient weiter zum Scrollen/Zoomen. Schalter „Mit Finger/Maus zeichnen“. Die S-Pen-Seitentaste (`buttons === 2`/`button === 5`) schaltet auf Radierer, sofern der Browser sie meldet.
- `touch-action: none` nur auf der Zeichenebene und nur im Zeichenmodus.
- Speicherung: pro Seite eine Liste von Strichen `{id, tool, color, width (relativ zur Seitenbreite), points: [x, y, pressure][] (0..1), createdAt}`. Textmarker liegt **unter** dem Text (eigene Ebene), Stift darüber.
- Speichern entprellt (500 ms) in IndexedDB.

### E. Speicherung, Backup, Druck
- IndexedDB-Stores: `settings`, `bookmarks`, `strokes` (Schlüssel = Seitennummer), `auth` (CryptoKey).
- **Export:** `nuoteku-knyga-backup-JJJJ-MM-TT.json` mit `{format: "nk-backup", version: 1, exportedAt, settings, bookmarks, lastPage, strokes}` – **ohne** Buchinhalt und ohne Schlüssel.
- **Import:** Datei wählen → Vorschau (Anzahl Seiten mit Notizen, Lesezeichen) → „Zusammenführen“ oder „Ersetzen“.
- **Druck/PDF-Modal:** Alle Seiten / Aktuelle Seite / Bereich (`1-5, 8, 12-14`, Validierung mit Fehlermeldung), Checkbox „Eigene Notizen & Markierungen mitdrucken“, Sprache DE/LT. Rendert die Seiten in eine Druckansicht (eine Buchseite pro Blatt, `@page` passend zum Seitenformat, immer White-Theme, Bilder in voller Auflösung, Notizen als SVG-Pfade für scharfen Druck) und ruft `window.print()` auf. Bei vielen Seiten Fortschrittsanzeige während des Entschlüsselns.

## 8. Extraktion der ~135 Seiten (Token-sparend)

- **Nie Opus** für OCR, Layout oder Übersetzung. Nie alle Fotos auf einmal in einen Kontext.
- Pipeline `tools/extract/run_batch.py --from 1 --to 5`:
  1. liest `tools/extract/progress.json` (`pending | extracted | translated | reviewed | failed` je Seite), überspringt Erledigtes,
  2. gibt pro Seite das entzerrte Foto + Prompt + Glossar-Auszug an das gewählte Modell,
  3. validiert die Antwort gegen `schema/page.schema.json`, bei Fehler ein Wiederholungsversuch, dann `failed`,
  4. schreibt `content_plain/pages/pNNN.json`, ergänzt `glossary.json` um neue Begriffe,
  5. Batches à 3–5 Seiten, wiederaufnehmbar.
- **Begriffskonsistenz:** buchweites Glossar wird jedem Batch mitgegeben (nur relevante Einträge), damit „Rechen“ immer *grotelės* (Abwasser-Rechen) und nie Gartenrechen wird.
- Stichprobenkontrolle: Seitenvorschau DE/LT nebeneinander, auffällige Seiten (`confidence < 0.8`) markiert.
- **Modellwahl (entschieden 04.12.2026): Claude-Haiku-Subagenten.** Je Subagent ein Batch von 3–5 Seiten; er liest nur die entzerrten Fotos seines Batches, schreibt die Seiten-JSONs selbst nach `content_plain/pages/` und meldet nur eine kurze Statuszeile zurück (keine Seiteninhalte in den Hauptkontext). Der Hauptkontext steuert nur `progress.json`, Schema-Validierung und Stichproben. Höchstens 2–3 Haiku-Subagenten parallel, jeder mit eigenen Seiten (keine gemeinsamen Dateien); neue Glossar-Begriffe schreibt jeder in `content_plain/glossary_new/<batch>.json`, das Zusammenführen ins Glossar macht der Hauptkontext.

## 9. Deployment

### Phase 1 – Test
- Repo `nuoteku-knyga` (GitHub-Konto `adomasmockaitis`, **öffentlich**, entschieden 04.12.2026; daher liegen dort nur verschlüsselte Buchdaten), Workflow `.github/workflows/deploy.yml` (`actions/upload-pages-artifact` + `actions/deploy-pages`).
- URL: `https://adomasmockaitis.github.io/nuoteku-knyga/`, **keine `CNAME`-Datei**.
- `base` kommt aus der Umgebungsvariable `BASE_PATH` (Workflow-Variable `vars.BASE_PATH`, Standard `/nuoteku-knyga/`). Alle Pfade im Code über `import.meta.env.BASE_URL`, PWA-`scope`/`start_url` ebenfalls daraus.

### Phase 2 – eigene Subdomain (erst nach Go)
- Repo-Variable `BASE_PATH=/` setzen, `public/CNAME` mit `nuoteku-knyga.adomas-mockaitis.de` anlegen.
- Netcup: `CNAME`-Eintrag `nuoteku-knyga` → `adomasmockaitis.github.io.`
- GitHub → Settings → Pages: Custom domain eintragen, „Enforce HTTPS“ aktivieren (Tutorial folgt dann).
- Achtung: Neue Origin ⇒ IndexedDB (Notizen, gemerkter Schlüssel) ist dort leer → vorher **Export**, danach **Import**. Das wird im Tutorial erklärt.

## 10. Meilensteine

1. **M0** Spezifikation (diese Datei, CLAUDE.md, Schema) ✔
2. **M1** Repo + Grundgerüst + Krypto-Skripte + Passwort-Bildschirm + Deploy (mit Dummy-Seite)
3. **M2** Bildpipeline + Extraktion von 2–3 echten Beispielseiten → verschlüsselt deployen
4. **M3** Leser komplett: Layout/Auto-Fit, Sprechblasen, Themes, Navigation, Blättern
5. **M4** S-Pen-Notizen, IndexedDB, Export/Import, Druck/PDF
6. **Test durch Nutzer auf dem Tab S7 FE** → Go
7. **M5** Restliche Seiten im Batch, Glossar-Review
8. **M6** Phase 2: Subdomain

## 11. Abnahme-Kriterien (Auszug)
- `git ls-files` enthält keine Datei aus `raw_scans/`, `content_plain/`, `assets_plain/`, kein `.env`, keine Buchbilder; Guard-Skript läuft in CI und lokal vor jedem Commit.
- Falsches Passwort → klare Meldung, kein Absturz; richtiges Passwort + „angemeldet bleiben“ → nach Neustart der PWA direkt lesbar.
- Flugmodus nach erstem Entsperren → alle bereits geladenen bzw. vorab gecachten Seiten lesbar.
- Handballen auf dem Display erzeugt im Zeichenmodus keine Striche.
- Notizen liegen nach Drehen des Tablets und nach Zoom exakt an derselben Stelle.
- LT-Text läuft auf keiner Seite über seine Box hinaus (automatischer Check im Dev-Modus mit Warnliste).

## 12. Beobachtungen an den Fotos (04.12.2026)
- Quelle: Google Drive, Ordner „Mama-Kniga“, 135 Fotos (`20260924_220719.jpg` … `20260924_222621.jpg`, 2252×4000 px), Reihenfolge der Dateinamen = Seitenreihenfolge. Index Drive-ID → Dateiname lokal in `raw_scans/_drive_index.json`.
- **Beispielseiten für M2: S. 40, 41, 42** (`20260924_221302/221305/221314.jpg`), selbst gewählt, weil sie zusammen alles abdecken: fetter Begriff im Fließtext, Aufzählung, einfaches Schema mit Formelzeichen (S. 40, Q<sub>zu</sub>/Q<sub>Dr</sub>), farbiges Schema-Raster mit 12 Beschriftungen (S. 41), komplexe Bauzeichnung Grundriss/Schnitt (S. 42), Bildunterschriften, Kopf- und Fußzeile, Doppelseite 40/41.
- Fotos sind schräg aufgenommen, teils mit Finger am Rand und Wölbung → Entzerrung ist Pflicht.
- Typografie Original: DIN-artige Grotesk (Kopfzeile „Abwassertechnik verstehen“, Fußzeile „40 DWA“ / „DWA 41“, Seitenzahl fett). Ersatzschrift frei lizenziert, z. B. **Barlow** oder **D-DIN**; Blocksatz im Fließtext, fette Begriffe, Bildunterschrift fett „Bild NN: …“.
- Anforderung des Nutzers: Seiten sollen **genau so aussehen wie im Buch**.
