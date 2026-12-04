# Layout-Vermessung auf der entzerrten Seite

Eingabe: `assets_plain/pages/pNNN_full.png` (entzerrte Seite; Bildrand = Seitenrand) und `content_plain/pages/pNNN.json` (nur lesen, NICHT ändern).

Ausgabe: `content_plain/layout/pNNN.json`:
```json
{ "page": 40,
  "blocks": { "b1": {"bbox": {"x":0,"y":0,"w":0,"h":0}, "crop": {...nur bei image...}},
              "b3": {"bbox": {...}, "crop": {...}, "labels": {"l1": {"x":0,"y":0,"w":0,"h":0}}} } }
```
Regeln:
- Koordinaten relativ zum Bild der entzerrten Seite: (0,0) oben links, (1,1) unten rechts, 3 Nachkommastellen. Miss Pixel und teile durch Bildbreite/-höhe.
- Jeder Block aus der Seiten-JSON (gleiche IDs) bekommt eine bbox um seinen sichtbaren Inhalt. Textblöcke: links an der ersten Buchstabenkante, rechts bis zum Ende der längsten Zeile (Blocksatz = rechte Satzspiegelkante), oben Oberkante erste Zeile, unten Unterkante letzte Zeile.
- Bildblöcke: bbox = crop = Rechteck um die ganze Zeichnung inkl. ihrer Beschriftungen und Formelzeichen, 0.005 Luft.
- Labels: Rechteck um das gedruckte Wort, relativ zur bbox des Bildblocks (0..1 innerhalb des Bildblocks).
- Finger, Schatten, dunkle Ecken ignorieren.
- Prüfe: `python -c "import json;json.load(open('content_plain/layout/pNNN.json',encoding='utf-8'))"`.
- Antwort nur eine Zeile: `pNNN Layout OK – <Anzahl> Blöcke`.
