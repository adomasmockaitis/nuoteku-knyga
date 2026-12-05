"""Misst, wie gerade die Textzeilen auf den entzerrten Seiten liegen.
Die Seite wird in 4 senkrechte Streifen geteilt (links..rechts) und in 3 Höhenbereiche.
Für jeden Bereich wird das Zeilenprofil (dunkle Pixel pro Zeile) jedes Streifens
mit dem des mittleren Streifens verglichen; der Versatz (px), bei dem sie am besten
passen, zeigt Schräglage oder Welle. Ausgabe: max. Versatz und Krümmung je Seite.
uv run --project tools/images python tools/images/check_straight.py [seiten…]
"""
from __future__ import annotations

import sys
from pathlib import Path

import cv2
import numpy as np

PAGES = Path("assets_plain/pages")
MAXS = 40  # gesuchter Versatz in px (bei 2270 px Seitenhöhe)


def shift(a: np.ndarray, b: np.ndarray) -> tuple[int, float]:
    a = a - a.mean(); b = b - b.mean()
    best, bs = 0, -1e18
    for s in range(-MAXS, MAXS + 1):
        if s >= 0:
            v = float(np.dot(a[s:], b[: len(b) - s]))
        else:
            v = float(np.dot(a[: s], b[-s:]))
        if v > bs:
            best, bs = s, v
    denom = float(np.linalg.norm(a) * np.linalg.norm(b)) or 1.0
    return best, bs / denom


def measure(path: Path) -> dict:
    g = cv2.imread(str(path), cv2.IMREAD_GRAYSCALE)
    h, w = g.shape
    ink = (g < 150).astype(np.float32)
    x0, x1 = int(w * 0.10), int(w * 0.90)
    edges = np.linspace(x0, x1, 5).astype(int)
    rows = []
    for (y0, y1) in [(0.06, 0.36), (0.36, 0.66), (0.66, 0.94)]:
        ya, yb = int(h * y0), int(h * y1)
        prof = [ink[ya:yb, edges[i]:edges[i + 1]].sum(1) for i in range(4)]
        ref = (prof[1] + prof[2]) / 2
        if ref.std() < 2:  # kaum Text in diesem Bereich
            continue
        shifts = []
        for p in prof:
            if p.std() < 2:
                shifts.append(None); continue
            s, q = shift(p, ref)
            shifts.append(s if q > 0.35 else None)
        rows.append(shifts)
    vals = [s for r in rows for s in r if s is not None]
    skew = max((abs(r[3] - r[0]) for r in rows if r[0] is not None and r[3] is not None), default=0)
    # Welle: äußere Streifen weichen in dieselbe Richtung vom Mittel ab
    bow = max((abs((r[0] + r[3]) / 2) for r in rows if r[0] is not None and r[3] is not None), default=0)
    return {"rows": rows, "max": max((abs(v) for v in vals), default=0), "skew": skew, "bow": bow}


def main() -> None:
    pages = [int(a) for a in sys.argv[1:]] or sorted(
        int(p.name[1:4]) for p in PAGES.glob("p???_full.png"))
    for n in pages:
        p = PAGES / f"p{n:03d}_full.png"
        if not p.exists():
            print(f"p{n:03d} FEHLT"); continue
        m = measure(p)
        flag = "  <-- prüfen" if m["skew"] > 8 or m["bow"] > 5 else ""
        print(f"p{n:03d} schräg={m['skew']:>3} welle={m['bow']:>5.1f} max={m['max']:>3} {m['rows']}{flag}")


if __name__ == "__main__":
    main()
