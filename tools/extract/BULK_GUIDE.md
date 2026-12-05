# Massen-Auslese (ergänzt EXTRACT_GUIDE.md, hat bei Widerspruch Vorrang)

## Eingabe
- Lies die Seite aus **`assets_plain/pages/pNNN_full.png`**. Das ist die schon entzerrte Seite; der Bildrand ist der Seitenrand.
- Koordinaten misst du **direkt in diesem Bild**: Pixel geteilt durch Bildbreite bzw. -höhe (1600 × 2270). Es gibt keine Schätzung „wie läge die Seite flach“ mehr.
- Ist eine Stelle im entzerrten Bild unleserlich, darfst du zusätzlich das Originalfoto öffnen, aber nur zum Lesen des Textes, nie für Koordinaten. Pfad: `raw_scans/<sourcePhoto>`. Der Dateiname ist Eintrag Nr. N−1 (0-basiert, Feld 2) in `raw_scans/_drive_index.json`.
- `meta.sourcePhoto` = dieser Dateiname. `meta.extractedBy` = `"claude-haiku"`.

## Einheitlichkeit
- Vorbild für Aufbau, Rollen, Schriftgrößen, Terms, Labels und Stil ist **`content_plain/pages/p041.json`**. Diese Datei nur lesen, nicht ändern.
- Typografie-Werte **exakt** aus der Tabelle in EXTRACT_GUIDE Abschnitt 3 übernehmen, auch wenn die Schrift minimal anders wirkt.
- Kopfzeile, Seitenzahl und „DWA“ auf jeder normalen Seite wie in p041. Gerade Seiten: Seitenzahl links, Kopfzeile links. Ungerade Seiten: beides rechts.
- Glossar `content_plain/glossary.json` lesen. Vorhandene Begriffe genau so übersetzen. Neue Begriffe nur in `content_plain/glossary_new/pNNN.json`, nie in glossary.json.

## Bildblöcke
- `bbox` = `crop` = Rechteck um die ganze Zeichnung bzw. das Foto inkl. Beschriftungen und Formelzeichen, mit 0.005 Luft (Koordinaten im entzerrten Bild).
- Labels: `bbox` relativ zum Bildblock (0..1), Rechteck um das gedruckte Wort.
- `asset`: Zeichnung `img/pNNN_<kurzname>.png`, Foto `img/pNNN_<kurzname>.webp`. Kurzname klein, ASCII, Unterstriche.

## Indizes, Formeln, Tabellen
- Indizes und Exponenten (BSB5, Qzu, NH4-N, m³): Text ohne Index schreiben und `styles` mit `sub` bzw. `sup` genau auf die tiefgestellten Zeichen legen. Das ist mitten im Wort erlaubt, der Validator prüft dort keine Wortgrenzen.
- Abgesetzte Formeln (eigene Zeile): als Bildblock `kind: "drawing"`, Asset `img/pNNN_formel_<n>.png`. Keine Labels.
- Tabellen: als **Bildblock** `kind: "drawing"`, Asset `img/pNNN_tabelle<n>.png`. Jeder Zelltext, der übersetzt werden muss, wird ein Label (`de` wie gedruckt, `lt` übersetzt, bbox relativ zum Bildblock). Reine Zahlen und Einheiten sind keine Labels. Die Tabellenüberschrift „Tabelle N: …“ ist ein normaler `caption`-Block.

## Sonderseiten
- **Leere Seite**: `"blocks": []`. In `meta.notes` steht „leer“.
- **Umschlag, Titelseite, Impressum**: Text als Blöcke (Rolle `chapterTitle`, `heading` oder `body`, passend zur Größe). Logos und Fotos als Bildblock. Impressum-Kleingedrucktes als `footnote` (fontSize 2.2).
- **Inhaltsverzeichnis**: jede Zeile ein Absatz in einem `body`-Block, `align: "left"`, Text wie gedruckt inkl. Seitenzahl am Ende (z. B. „2.3 Regenbecken 40“). Zusätzlich schreibst du `content_plain/toc_raw/pNNN.json`: `[{"level":1,"de":"…","lt":"…","page":40}, …]`.
- **Kapitelanfang**: Kapitelnummer und -titel als `chapterTitle`.
- **Ganzseitiges Bild**: ein Bildblock, dazu Kopf- und Fußzeile, falls vorhanden.

## Ablauf pro Seite
1. Seite lesen und `content_plain/pages/pNNN.json` schreiben.
2. `content_plain/glossary_new/pNNN.json` schreiben (auch `{}`, wenn nichts neu ist).
3. `uv run --with jsonschema tools/extract/validate.py content_plain/pages/pNNN.json`. Muss OK sein, sonst korrigieren.

Antwort am Ende: eine Zeile pro Seite im Format aus EXTRACT_GUIDE. Keine Seiteninhalte.
