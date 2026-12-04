# CLAUDE.md – nuoteku-knyga

Private PWA: DWA-Fachbuch „Abwassertechnik verstehen“ (~135 S.) zweisprachig DE ↔ LT, für das Samsung Galaxy Tab S7 FE mit S Pen. Vollständige Spezifikation: [SPEC.md](SPEC.md). Seiten-Schema: [schema/page.schema.json](schema/page.schema.json).

## 1. Sicherheit und Urheberrecht (höchste Priorität)

- **Niemals Klartext-Buchinhalte committen oder deployen**: keine Seitenfotos, keine Ausschnitte, keine unverschlüsselten Seiten-JSONs, kein Glossar im Klartext, kein Inhaltsverzeichnis im Klartext.
- Klartext lebt nur lokal in `raw_scans/`, `assets_plain/`, `content_plain/` (alle gitignored). Ins Repo darf aus dem Buch nur `public/book/*.bin` + `public/book/params.json`.
- Vor jedem Commit: `npm run guard` (prüft `git ls-files` und `dist/` auf verbotene Dateien). Schlägt er an: nicht committen, Ursache beheben.
- Passwort nur in `.env` (`BOOK_PASSWORD=…`), nie im Chat, in Logs, Argumenten, Commits, CI-Secrets oder Prompts an Subagenten. `.env` nie lesen und ausgeben; Skripte lesen es selbst.
- Verschlüsselung läuft **nur lokal** (`npm run encrypt`), nie in GitHub Actions.
- Krypto-Parameter nicht ohne Grund ändern: PBKDF2-SHA-256, 2 000 000 Iterationen (kurzes Passwort, Nutzerentscheidung 04.12.2026), AES-256-GCM, 12-Byte-IV, Format `NK1|ver|IV|ct+tag`. Eine Änderung macht alle gemerkten Schlüssel auf den Geräten ungültig → Version erhöhen und Nutzer warnen.
- Keine sprechenden Dateinamen, Titel oder Kapitelnamen im unverschlüsselten HTML/Manifest. `noindex, nofollow` + `robots.txt Disallow: /` bleiben immer drin.
- Buchinhalte nicht an die **Gemini-Free-API** oder die Gemini CLI mit Free-Key schicken (Free-Tier-Eingaben darf Google auswerten). Erlaubt: agy (Google-AI-Pro-Abo) und eigene Claude-Subagenten.

## 2. Token-Sparen bei der Digitalisierung

- **Nie Opus** für OCR, Layout-Extraktion oder Übersetzung der Buchseiten.
- **Extraktion mit Claude-Haiku-Subagenten** (Entscheidung des Nutzers vom 04.12.2026): Agent-Tool mit `model: "haiku"`, ein Batch (3–5 Seiten) pro Subagent, max. 2–3 parallel. Der Subagent schreibt die Dateien selbst und meldet nur Status zurück. Neue Glossar-Begriffe kommen nach `content_plain/glossary_new/<batch>.json`, zusammenführen macht der Hauptkontext.
- Nie mehrere Seitenfotos in den Hauptkontext laden. Höchstens eine Seite zur Kontrolle ansehen.
- Extraktion nur über `tools/extract/` mit `progress.json` in Batches à 3–5 Seiten; erledigte Seiten nie erneut verarbeiten (außer Nutzer verlangt es).
- Jede Antwort gegen das Schema validieren; Subagenten-Ergebnisse sind Hypothesen → Stichprobe gegen das Seitenfoto, bevor eine Seite `reviewed` wird.
- Erst die 2–3 Beispielseiten, kompletter Rest **erst nach ausdrücklichem Go des Nutzers**.

## 3. Architektur-Regeln

- Stack: React + TypeScript + Vite, vite-plugin-pwa, Zustand, idb, perfect-freehand, Web Crypto. Keine weiteren schweren Abhängigkeiten ohne Grund.
- Alle Pfade über `import.meta.env.BASE_URL`; nie `/nuoteku-knyga/` fest im Code. `base` kommt aus `BASE_PATH` (Standard `/nuoteku-knyga/`, Phase 2 `/`).
- Koordinaten (Blöcke, Overlays, Striche) immer relativ **0.0–1.0** zur Seite, Ursprung oben links.
- Schriftgrößen in Container-Einheiten (`cqw`) relativ zur Seitenbreite, nie feste px für Buchtext.
- Entschlüsselte Bilder als Object-URLs, LRU-freigeben; entschlüsselte Daten nie in Cache Storage, localStorage oder IndexedDB schreiben (nur der nicht extrahierbare `CryptoKey`).
- Zeichenmodus: nur `pointerType === 'pen'` malt (außer Finger-Schalter an); Blättern und Wischgesten sind dort aus.
- Themes ausschließlich über CSS-Variablen (`--paper`, `--ink`, `--accent`, …) auf `[data-theme]`.

## 4. Inhalts- und Übersetzungsregeln

- Deutsch ist Original, Text wortgetreu inkl. Silbentrennung aufgelöst, Seitenumbrüche im Satz über `continuesFrom`/`continuesOn`.
- Litauisch: fachlich korrekte Abwasser-/Bautechnik-Terminologie (z. B. Rechen → *grotelės*, Nachklärbecken → *antrinis nusodintuvas*, Belebungsbecken → *aerotankas*, Kanalisation → *nuotekų tinklas*, Schacht → *šulinys*). Bei Unsicherheit Glossar-Eintrag mit `confidence` < 0.8 und `note`.
- Glossar `content_plain/glossary.json` ist die Quelle der Wahrheit; neue Begriffe dort ergänzen, Konflikte melden statt überschreiben.
- Komplexe Zeichnungen nie nachzeichnen; nur einfache Kästchen-/Pfeil-Schemata als SVG.

## 5. Deployment

- Phase 1: `https://adomasmockaitis.github.io/nuoteku-knyga/`, **keine `CNAME`-Datei**.
- Phase 2 (nur nach Go des Nutzers): `public/CNAME` = `nuoteku-knyga.adomas-mockaitis.de`, Repo-Variable `BASE_PATH=/`, Netcup-CNAME → `adomasmockaitis.github.io.`; Nutzer vorher an Export/Import der Notizen erinnern (neue Origin = leere IndexedDB).
- Deploy nur über GitHub Actions (`.github/workflows/deploy.yml`). Push nur auf Wunsch des Nutzers.

## 6. Befehle (sobald angelegt)

| Befehl | Zweck |
|---|---|
| `npm run dev` | Dev-Server (entschlüsselt lokal aus `public/book/`) |
| `npm run encrypt` | `content_plain/` + `assets_plain/` → `public/book/*.bin` |
| `npm run guard` | Prüft Repo und `dist/` auf Klartext-Buchdaten |
| `npm run build` | Produktionsbuild |
| `npm test` | Vitest |
| `uv run tools/images/process_page.py <foto> --page N` | Bildaufbereitung |
| `uv run tools/extract/run_batch.py --from A --to B` | Batch-Extraktion |

## 7. Arbeitsweise

- Sprache mit dem Nutzer: Deutsch. UI-Texte der App: Deutsch und Litauisch (UI-Sprache folgt dem Sprachschalter).
- Große, klar abgegrenzte Coding-Aufgaben an Subagent `agy` (Gemini) auslagern, Ergebnis prüfen (Diff, Tests, Guard).
- Vor Abschluss einer UI-Änderung im eingebauten Browser prüfen (Tablet-Größe 1280×800 quer und 800×1280 hoch).
