"""Begradigt schief übernommene Blockränder (Fotos waren leicht schräg/trapezförmig).

Je Seite wird der linke Satzspiegelrand als Gerade x = a + b*y aus den breiten Fließtextblöcken
geschätzt. Jeder Block wird um die Abweichung dieser Geraden vom Soll-Rand TEXT_L verschoben;
Blöcke, die fast auf dem Rand liegen, werden exakt auf TEXT_L gesetzt (echte Einzüge bleiben).
Breite Textblöcke enden exakt bei TEXT_R. Kopf- und Fußzeilen werden auf Standardpositionen gesetzt.

uv run tools/extract/straighten_layout.py [Seiten …] [--dry]
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PAGES = ROOT / "content_plain/pages"
TEXT_L, TEXT_R = 0.095, 0.905
HEAD_Y, FOOT_Y = 0.050, 0.942
FLOW = {"body", "list", "source", "caption", "infobox", "footnote", "heading", "subheading", "chapterTitle"}
WIDE = {"body", "list", "source", "footnote", "infobox"}
SNAP = 0.018
R = lambda v: round(v, 4)


def fit(points: list[tuple[float, float]]) -> tuple[float, float]:
    """Kleinste Quadrate x = a + b*y; Ausreißer (Einzüge) werden einmal verworfen."""
    def ls(pts):
        n = len(pts)
        if n == 1:
            return pts[0][1], 0.0
        my = sum(p[0] for p in pts) / n
        mx = sum(p[1] for p in pts) / n
        vy = sum((p[0] - my) ** 2 for p in pts)
        b = sum((p[0] - my) * (p[1] - mx) for p in pts) / vy if vy > 1e-6 else 0.0
        return mx - b * my, b
    a, b = ls(points)
    if len(points) > 2:
        keep = [p for p in points if abs(p[1] - (a + b * p[0])) < 0.012]
        # Einzüge liegen rechts vom Rand: lieber den linken Kern behalten
        if len(keep) >= 2:
            a, b = ls(keep)
    if abs(b) > 0.15:
        b = 0.0
    return a, b


def footer(page: dict) -> None:
    n = page["page"]
    even = n % 2 == 0
    digits = len(str(n))
    for b in page["blocks"]:
        role, bb = b.get("role"), b["bbox"]
        if role not in ("runningHead", "pageNumber"):
            continue
        top = bb["y"] < 0.15
        bottom = bb["y"] > 0.85
        if role == "runningHead" and top:
            bb.update(y=HEAD_Y, w=0.5, x=TEXT_L if even else R(TEXT_R - 0.5))
            b["align"] = "left" if even else "right"
        elif bottom and role == "pageNumber":
            w = R(0.041 + 0.008 * (digits - 1))
            bb.update(y=FOOT_Y, w=w, x=TEXT_L if even else R(TEXT_R - w))
            b["align"] = "left" if even else "right"
        elif bottom and role == "runningHead":
            off = 0.045 + 0.008 * (digits - 1)
            if even:
                bb.update(y=FOOT_Y, w=0.12, x=R(TEXT_L + off))
            else:
                bb.update(y=FOOT_Y, w=0.12, x=R(TEXT_R - off - 0.12))
            b["align"] = "left" if even else "right"


def run(path: Path, dry: bool) -> str:
    page = json.loads(path.read_text(encoding="utf-8"))
    blocks = page["blocks"]
    wide = [b for b in blocks if b["type"] == "text" and b.get("role") in WIDE and b["bbox"]["w"] > 0.5]
    msg = ""
    if wide:
        pts = [(b["bbox"]["y"] + b["bbox"]["h"] / 2, b["bbox"]["x"]) for b in wide]
        a, s = fit(pts)
        xl = lambda y: a + s * y
        for b in blocks:
            bb = b["bbox"]
            if b.get("role") in ("runningHead", "pageNumber"):
                continue
            yc = bb["y"] + bb["h"] / 2
            shift = xl(yc) - TEXT_L
            r = bb["x"] + bb["w"]
            if b["type"] == "text" and b.get("role") in FLOW:
                off = bb["x"] - xl(yc)
                x = TEXT_L if abs(off) < SNAP else TEXT_L + off
                is_wide = (b.get("role") in WIDE and r - shift > TEXT_R - 0.06) or (b.get("role") in ("heading", "subheading", "chapterTitle") and x < 0.5)
                r2 = TEXT_R if (is_wide or r - shift > TEXT_R - 0.03) else min(TEXT_R, r - shift)
                x = max(0.0, x)
                bb["x"], bb["w"] = R(x), R(max(0.05, r2 - x))
            else:
                x = min(max(0.0, bb["x"] - shift), 1 - bb["w"])
                bb["x"] = R(x)
        # Text neben Bildern darf nicht unter das Bild laufen
        imgs = [b for b in blocks if b["type"] in ("image", "svg")]
        for im in imgs:  # Bilder am Rand bündig an den Satzspiegel
            ib = im["bbox"]
            if ib["w"] < 0.7 and ib["x"] > 0.4 and ib["x"] + ib["w"] > TEXT_R - 0.08:
                ib["x"] = R(min(TEXT_R, 1.0) - ib["w"])
            elif ib["w"] < 0.7 and ib["x"] + ib["w"] < 0.6 and ib["x"] < TEXT_L + 0.05:
                ib["x"] = TEXT_L
        for b in blocks:
            if b["type"] != "text" or b.get("role") not in FLOW:
                continue
            bb = b["bbox"]
            for im in imgs:
                ib = im["bbox"]
                oy = min(bb["y"] + bb["h"], ib["y"] + ib["h"]) - max(bb["y"], ib["y"])
                if oy < 0.3 * bb["h"]:
                    continue
                if ib["x"] > bb["x"] + 0.3 and ib["x"] < bb["x"] + bb["w"]:
                    bb["w"] = R(ib["x"] - 0.02 - bb["x"])
                elif ib["x"] + ib["w"] < bb["x"] + 0.3 and ib["x"] + ib["w"] > bb["x"]:
                    r = bb["x"] + bb["w"]
                    bb["x"] = R(ib["x"] + ib["w"] + 0.02)
                    bb["w"] = R(r - bb["x"])
        msg = f"Rand a={a:.3f} Neigung={s:+.3f}"
    footer(page)
    if not dry:
        path.write_text(json.dumps(page, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return msg


if __name__ == "__main__":
    dry = "--dry" in sys.argv
    nums = [int(a) for a in sys.argv[1:] if a.isdigit()]
    files = [PAGES / f"p{n:03d}.json" for n in nums] if nums else sorted(PAGES.glob("p*.json"))
    for f in files:
        m = run(f, dry)
        print(f"{f.stem}: {m or 'kein Fließtext, nur Kopf/Fuß'}")
