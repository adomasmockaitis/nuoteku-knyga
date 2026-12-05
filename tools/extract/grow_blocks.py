"""Textblöcke nach unten bis kurz vor den nächsten Block (bzw. die Fußzeile) verlängern,
damit längerer LT-Text ohne Schriftverkleinerung passt. Nur freier Platz wird genutzt.
uv run tools/extract/grow_blocks.py [seiten…]  (ohne Angabe: alle; nur einmal je Seite laufen lassen)"""
import json, pathlib
ROOT = pathlib.Path(__file__).resolve().parents[2]
GAP, FOOT = 0.006, 0.945
ROLES = ("body", "list", "caption", "infobox", "heading", "subheading", "footnote", "source")
n = 0
import sys
sel = {f"p{int(a):03d}" for a in sys.argv[1:]}
for f in sorted((ROOT / "content_plain/pages").glob("p*.json")):
    if sel and f.stem not in sel:
        continue
    p = json.loads(f.read_text(encoding="utf-8")); d = False
    bl = p["blocks"]
    for b in bl:
        if b.get("type") != "text" or b.get("role") not in ROLES:
            continue
        bb = b["bbox"]; bottom = bb["y"] + bb["h"]
        below = [o["bbox"]["y"] for o in bl if o is not b and o["bbox"]["y"] >= bottom - 0.002
                 and o["bbox"]["x"] < bb["x"] + bb["w"] and bb["x"] < o["bbox"]["x"] + o["bbox"]["w"]
                 and o.get("role") not in ("pageNumber",) and not (o.get("role") == "runningHead" and o["bbox"]["y"] > 0.9)]
        limit = min(below + [FOOT]) - GAP
        # nicht mehr als 60 % der eigenen Höhe dazu
        newh = min(limit - bb["y"], bb["h"] * 1.6 + 0.01)
        if newh > bb["h"] + 0.002:
            bb["h"] = round(newh, 4); d = True; n += 1
    if d:
        f.write_text(json.dumps(p, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print(n, "Textblöcke verlängert")
