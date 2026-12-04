# Auslese-Leitfaden (verbindlich für jeden Extraktions-Subagenten)

Ziel: Jede Buchseite wird als JSON nach `schema/page.schema.json` beschrieben, **bei allen Seiten gleich**. Abweichungen von diesen Regeln nur, wenn die Seite es zwingend verlangt; dann in `meta.notes` begründen.

## 1. Arbeitsweise
- Du bekommst **eine** Seite (Foto in `raw_scans/`). Öffne nur dieses Foto (Read-Werkzeug). Keine anderen Fotos.
- Schreibe genau zwei Dateien:
  - `content_plain/pages/pNNN.json` (NNN = Buchseite, 3-stellig)
  - `content_plain/glossary_new/pNNN.json` (neue Fachbegriffe, siehe 6)
- Lies vorher `schema/page.schema.json` und `content_plain/glossary.json` (Start-Glossar). Verwende vorhandene Glossar-IDs und deren Übersetzungen **unverändert**.
- Prüfe am Ende: `uv run --with jsonschema tools/extract/validate.py content_plain/pages/pNNN.json` muss `OK` melden. Bei Fehlern korrigieren.
- Antworte nur mit einer Zeile: `pNNN OK – <Anzahl Blöcke> Blöcke, <Anzahl Terms> Terms, <Anzahl neue Glossarbegriffe> neu` (oder `pNNN FEHLER – Grund`). Keine Seiteninhalte in der Antwort.

## 2. Koordinaten
- Bezugsrahmen ist **die Papierseite selbst** (ihre vier Kanten), nicht das Foto. Oben links = (0,0), unten rechts = (1,1). Das Foto ist schräg und gewölbt: Schätze, wo ein Element auf der flach liegenden Seite wäre.
- Hintergrund, Nachbarseite und Finger ignorieren.
- Werte mit 3 Nachkommastellen. Boxen eher knapp um den sichtbaren Inhalt, Textboxen bis zum rechten Satzspiegelrand (Blocksatz!).
- Für `image`-Blöcke: `bbox` = Position auf der Seite, `crop` = derselbe Bereich (wird später auf der entzerrten Seite ausgeschnitten).

## 3. Blöcke und Typografie (einheitliche Standardwerte)
IDs fortlaufend `b1`, `b2`, … in Lesereihenfolge (oben → unten).

| Element im Buch | role / type | fontSize (cqw) | fontWeight | weitere Felder |
|---|---|---|---|---|
| Kopfzeile „Abwassertechnik verstehen“ | `runningHead` | 2.9 | 400 | `align`: links auf geraden, rechts auf ungeraden Seiten; `color: "muted"` |
| Fließtext | `body` | 2.75 | 400 | `align: "justify"`, `lineHeight: 1.42` |
| Aufzählung | `list` | 2.75 | 400 | `listStyle: "bar"`, jeder Punkt = eigener Absatz |
| Bildunterschrift „Bild NN: …“ | `caption` | 2.75 | 700 | `align: "left"` |
| Kapitelüberschrift | `chapterTitle` | 4.6 | 700 | `color: "accent"` |
| Zwischenüberschrift | `heading` / `subheading` | 3.4 / 3.0 | 700 | |
| Fußzeile Seitenzahl | `pageNumber` | 2.9 | 700 | z. B. Text „40“ |
| Fußzeile „DWA“ | `runningHead` | 2.9 | 400 | eigener Block neben der Seitenzahl |
| Infokasten | `infobox` | 2.6 | 400 | `fill` passend |

- Nur wenn die Schrift deutlich anders ist, `fontSize` abweichend setzen.
- Jeder Absatz im Buch = ein Eintrag in `paragraphs`. Jeder Satz = ein `sentence`.
- Silbentrennung am Zeilenende auflösen („übli-cherweise“ → „üblicherweise“). Echte Bindestriche behalten („Fang- als auch“).
- Fettgedrucktes im Fließtext → `styles` mit `style: "bold"` (für `de` **und** die entsprechende Stelle in `lt`).
- Formelzeichen mit Index (Q<sub>zu</sub>) → Text „Qzu“ mit `styles` `sub` auf „zu“.
- Seitenumbruch mitten im Satz: Satz nur mit dem Teil dieser Seite, `continuesOn` bzw. `continuesFrom` mit der vermuteten Satz-ID der Nachbarseite. Die LT-Übersetzung übersetzt nur den Teil auf dieser Seite, so dass sie für sich verständlich ist.

## 4. Bilder und Zeichnungen
- Fotos: `type: "image"`, `kind: "photo"`, `darkMode: "keep"`, `asset: "img/pNNN_<kurzname>.webp"`.
- Zeichnungen/Schemata: `kind: "drawing"`, `darkMode: "invert"`, `asset: "img/pNNN_<kurzname>.png"`.
- **Niemals nachzeichnen.** Kein `svg`-Block, auch nicht bei einfachen Schemata (Entscheidung für einheitliches Aussehen; SVG nur nach ausdrücklicher Freigabe).
- Mehrere Teilbilder, die zu **einem** „Bild NN“ gehören, als **ein** Bildblock (eine Box um alles), außer sie stehen räumlich getrennt neben Text.
- Beschriftungen **in** der Zeichnung (z. B. „Querschnitt“, „Spülkippe“, „Rührwerke an der Beckensohle befestigt“) → `labels[]`; `bbox` relativ **zum Bildblock** (0..1), `de` exakt wie gedruckt, `lt` übersetzt, `fontSize` in % der Bildbreite (gemessen), `id` `l1`, `l2`, …. Reine Formelzeichen (Qzu, QDr) **nicht** als Label (bleiben im Bild).
- `alt` kurz zweisprachig.

## 5. Übersetzung Deutsch → Litauisch
- Fachsprache Abwassertechnik/Siedlungswasserwirtschaft, sachlich, wie ein litauisches Fachbuch. Keine wörtlichen Fehlübersetzungen (Rechen = *grotelės*, nicht Gartenrechen).
- Glossar-Begriffe **genau** so übersetzen wie im Glossar (richtige Fallendung anpassen).
- Litauische Rechtschreibung mit allen Diakritika (ą č ę ė į š ų ū ž).
- `terms`: alle Fachbegriffe des Satzes (auch Mehrwortbegriffe wie „tangentiale Einleitung“), mit Zeichenbereichen `[start, end)` in `de` und `lt` (JavaScript-Indizes, also UTF-16; Umlaute zählen als 1). **Bereiche genau nachzählen** – das Validierungsskript prüft, dass der Bereich nicht mitten in einem Wort beginnt/endet.
- `ltGloss`/`deGloss` = Grundform (Nominativ Singular) für die Sprechblase. `glossaryId` setzen, wenn es den Begriff im Glossar gibt oder du ihn neu anlegst.
- `technical: false` für Allgemeinwörter, die trotzdem eine Sprechblase bekommen sollen (sparsam).

## 6. Neue Glossarbegriffe
`content_plain/glossary_new/pNNN.json`:
```json
{ "<id>": { "de": "Grundform DE", "lt": "Grundform LT", "hint": { "de": "…", "lt": "…" }, "confidence": 0.9 } }
```
- `id`: kleingeschrieben, Umlaute ersetzt (ä→ae, ö→oe, ü→ue, ß→ss), Wörter mit `-`: `nachklaerbecken`, `tangentiale-einleitung`.
- `confidence` < 0.8, wenn du dir bei der litauischen Fachübersetzung nicht sicher bist.
- `hint` optional, ein kurzer Satz.

## 7. meta
`meta: { "sourcePhoto": "<dateiname>", "extractedBy": "haiku", "extractedAt": "<ISO-Zeit>", "confidence": <0..1>, "reviewed": false, "notes": "…" }`
