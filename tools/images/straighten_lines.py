"""Zweiter Entzerrungsschritt: richtet die Textzeilen auf der entzerrten Seite waagerecht aus.

Idee: Die Seite wird in schmale senkrechte Streifen geteilt. In mehreren Höhenbändern wird
das Zeilenprofil (dunkle Pixel je Bildzeile) jedes Streifens mit dem Nachbarstreifen
verglichen (Kreuzkorrelation, kleiner Suchbereich < halber Zeilenabstand). Die
aufsummierten Versätze von der Mitte nach außen ergeben ein Verschiebungsfeld dy(x, y).
Das Feld wird geglättet (Polynom 2. Grades in x je Band, linear in y) und die Seite wird
spaltenweise senkrecht verschoben. Zwei Durchgänge.

Bilder/Zeichnungen stören wenig: Bänder/Streifen mit schwachem oder unsicherem Signal
werden verworfen. Seiten ohne genug Text bleiben unverändert.

uv run --project tools/images python tools/images/straighten_lines.py 10 28 42   (oder --all)
Schreibt in place (assets_plain/pages/pNNN_full.png); Original einmalig nach pNNN_full_orig.png.
"""
from __future__ import annotations

import shutil
import sys
from pathlib import Path

import cv2
import numpy as np

PAGES = Path("assets_plain/pages")
NSTRIP = 12
NBAND = 6
SEARCH = 14


def _xcorr_shift(a: np.ndarray, b: np.ndarray) -> tuple[float, float]:
    a = a - a.mean(); b = b - b.mean()
    na, nb = np.linalg.norm(a), np.linalg.norm(b)
    if na < 1e-6 or nb < 1e-6:
        return 0.0, 0.0
    scores = []
    for s in range(-SEARCH, SEARCH + 1):
        if s >= 0:
            scores.append(float(np.dot(a[s:], b[: len(b) - s])))
        else:
            scores.append(float(np.dot(a[:s], b[-s:])))
    scores = np.array(scores) / (na * nb)
    i = int(np.argmax(scores))
    q = float(scores[i])
    # subpixel (Parabel)
    off = 0.0
    if 0 < i < len(scores) - 1:
        d = scores[i - 1] - 2 * scores[i] + scores[i + 1]
        if abs(d) > 1e-9:
            off = 0.5 * (scores[i - 1] - scores[i + 1]) / d
    return (i - SEARCH) + off, q


def estimate_field(gray: np.ndarray) -> np.ndarray | None:
    """Liefert dy für ein Gitter (NBAND x NSTRIP) oder None, wenn zu wenig Text."""
    h, w = gray.shape
    ink = cv2.GaussianBlur((gray < 150).astype(np.float32), (1, 5), 0)
    x0, x1 = int(w * 0.07), int(w * 0.93)
    xs = np.linspace(x0, x1, NSTRIP + 1).astype(int)
    ys = np.linspace(int(h * 0.04), int(h * 0.97), NBAND + 1).astype(int)
    field = np.full((NBAND, NSTRIP), np.nan)
    mid = NSTRIP // 2
    for bi in range(NBAND):
        ya, yb = ys[bi], ys[bi + 1]
        prof = [ink[ya:yb, xs[i]:xs[i + 1]].sum(1) for i in range(NSTRIP)]
        rel = np.full(NSTRIP, np.nan)
        rel[mid] = 0.0
        for direction in (1, -1):
            i = mid
            while 0 <= i + direction < NSTRIP:
                j = i + direction
                if np.isnan(rel[i]) or prof[j].std() < 1.5 or prof[i].std() < 1.5:
                    break
                s, q = _xcorr_shift(prof[j], prof[i])
                if q < 0.45:
                    break
                rel[j] = rel[i] + s
                i = j
        if np.count_nonzero(~np.isnan(rel)) >= max(5, NSTRIP // 2):
            field[bi] = rel
    good = ~np.isnan(field).all(1)
    if good.sum() < 2:
        return None
    return field


def smooth_field(field: np.ndarray) -> np.ndarray:
    xs = np.arange(NSTRIP) - NSTRIP // 2
    out = np.full(field.shape, np.nan)
    for bi in range(field.shape[0]):
        r = field[bi]
        m = ~np.isnan(r)
        if m.sum() >= 5:
            deg = 2 if m.sum() >= 7 else 1
            c = np.polyfit(xs[m], r[m], deg)
            out[bi] = np.polyval(c, xs)
    # fehlende Bänder linear auffüllen
    ok = ~np.isnan(out).all(1)
    idx = np.where(ok)[0]
    for bi in range(out.shape[0]):
        if not ok[bi]:
            k = np.clip(np.searchsorted(idx, bi), 1, len(idx) - 1) if len(idx) > 1 else 0
            if len(idx) == 1:
                out[bi] = out[idx[0]]
            else:
                a, b = idx[k - 1], idx[k]
                t = (bi - a) / (b - a)
                out[bi] = out[a] * (1 - t) + out[b] * t
    return out


def apply_field(img: np.ndarray, field: np.ndarray) -> np.ndarray:
    h, w = img.shape[:2]
    x0, x1 = int(w * 0.07), int(w * 0.93)
    cx = (np.linspace(x0, x1, NSTRIP + 1)[:-1] + np.linspace(x0, x1, NSTRIP + 1)[1:]) / 2
    ys = np.linspace(int(h * 0.04), int(h * 0.97), NBAND + 1)
    cy = (ys[:-1] + ys[1:]) / 2
    # Gitter auf volle Auflösung interpolieren (bikubisch über cv2.resize auf Stützstellen)
    small = field.astype(np.float32)
    # Stützstellen gleichmäßig -> resize; Ränder per Extrapolation konstant
    full_x = np.interp(np.arange(w), cx, np.arange(NSTRIP)).astype(np.float32)
    full_y = np.interp(np.arange(h), cy, np.arange(NBAND)).astype(np.float32)
    gx, gy = np.meshgrid(full_x, full_y)
    dy = cv2.remap(small, gx, gy, interpolation=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    mapx, mapy = np.meshgrid(np.arange(w, dtype=np.float32), np.arange(h, dtype=np.float32))
    mapy = mapy + dy
    return cv2.remap(img, mapx, mapy, interpolation=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)


def straighten(n: int, passes: int = 2) -> str:
    p = PAGES / f"p{n:03d}_full.png"
    orig = PAGES / f"p{n:03d}_full_orig.png"
    if not p.exists():
        return f"p{n:03d} FEHLT"
    if not orig.exists():
        shutil.copyfile(p, orig)
    img = cv2.imread(str(orig), cv2.IMREAD_UNCHANGED)
    total = 0.0
    for _ in range(passes):
        g = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY) if img.ndim == 3 else img
        f = estimate_field(g)
        if f is None:
            break
        sf = smooth_field(f)
        amp = float(np.nanmax(np.abs(sf)))
        total += amp
        if amp < 1.0:
            break
        img = apply_field(img, sf)
    cv2.imwrite(str(p), img)
    return f"p{n:03d} korrigiert (max. Verschiebung {total:.1f} px)"


def main() -> None:
    args = sys.argv[1:]
    if args == ["--all"]:
        pages = sorted(int(q.name[1:4]) for q in PAGES.glob("p???_full.png"))
    else:
        pages = [int(a) for a in args]
    for n in pages:
        print(straighten(n))


if __name__ == "__main__":
    main()
