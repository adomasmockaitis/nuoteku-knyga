"""Entzerrung und Beleuchtungsausgleich von Buchseiten-Fotos (OpenCV + Pillow + NumPy)."""

from __future__ import annotations

import argparse
import json
import math
import sys
from pathlib import Path
from typing import Any

import cv2
import numpy as np
from PIL import Image, ImageOps

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from page_index import page_side, resolve_page_photo  # noqa: E402

TARGET_WIDTH = 1600
# Kalibriertes Seitenverhaeltnis (Mittelwert aus S. 40=0.6399, S. 41=0.6833, S. 42=0.6176;
# Median=0.6399; Referenz Buchformat ca. 17x24 cm = 0.708).
DEFAULT_PAGE_ASPECT = 0.7048  # A5 14,8 x 21 cm (Nutzer 05.12.2026)
SAMPLE_PAGES = (40, 41, 42)


def load_image_bgr(path: Path) -> np.ndarray:
    """Laedt ein Foto EXIF-korrigiert als BGR-NumPy-Array (uint8)."""
    if not path.exists():
        raise FileNotFoundError(f"Bilddatei nicht gefunden: {path}")
    with Image.open(path) as img:
        transposed = ImageOps.exif_transpose(img)
        rgb = np.asarray(transposed.convert("RGB"), dtype=np.uint8)
    return cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)


def segment_paper_mask(bgr: np.ndarray) -> np.ndarray:
    """Trennt helle Papierflaeche vom dunklen Hintergrund und liefert eine uint8-Maske (0/255)."""
    h, w = bgr.shape[:2]
    scale = 0.25
    sw = max(1, int(round(w * scale)))
    sh = max(1, int(round(h * scale)))
    small = cv2.resize(bgr, (sw, sh), interpolation=cv2.INTER_AREA)

    lab = cv2.cvtColor(small, cv2.COLOR_BGR2LAB)
    hsv = cv2.cvtColor(small, cv2.COLOR_BGR2HSV)
    l_chan = lab[:, :, 0]
    s_chan = hsv[:, :, 1]

    th_l, _ = cv2.threshold(l_chan, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    raw_mask = ((l_chan > max(int(th_l), 95)) & (s_chan < 90)).astype(np.uint8) * 255

    k_close = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9))
    k_open = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
    closed = cv2.morphologyEx(raw_mask, cv2.MORPH_CLOSE, k_close)
    opened = cv2.morphologyEx(closed, cv2.MORPH_OPEN, k_open)

    num_labels, labels, stats, _ = cv2.connectedComponentsWithStats(opened)
    if num_labels <= 1:
        raise RuntimeError("Keine helle Papierflaeche im Bild erkannt.")
    largest_idx = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
    comp_mask = np.where(labels == largest_idx, np.uint8(255), np.uint8(0))

    contours, _ = cv2.findContours(comp_mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    filled = np.zeros_like(comp_mask)
    if contours:
        cv2.drawContours(filled, contours, -1, 255, thickness=cv2.FILLED)

    return cv2.resize(filled, (w, h), interpolation=cv2.INTER_NEAREST)


def _fit_line_ransac_xy(
    ys: np.ndarray,
    xs: np.ndarray,
    thresh: float = 8.0,
    max_abs_slope: float = 0.20,
    iters: int = 200,
    seed: int = 42,
    prefer_outer_side: str | None = None,
) -> tuple[float, float, np.ndarray]:
    """Robuster RANSAC-Fit x = a * y + b mit deterministischem Seed."""
    n = len(ys)
    if n < 2:
        raise ValueError("Mindestens 2 Punkte fuer Linienfit erforderlich.")
    rng = np.random.default_rng(seed)

    best_score = -1e18
    best_inliers = np.zeros(n, dtype=bool)
    best_model = (0.0, float(np.median(xs)))

    for _ in range(iters):
        i, j = rng.choice(n, size=2, replace=False)
        dy = float(ys[j] - ys[i])
        if abs(dy) < 20.0:
            continue
        a = float(xs[j] - xs[i]) / dy
        if abs(a) > max_abs_slope:
            continue
        b = float(xs[i]) - a * float(ys[i])
        pred = a * ys + b
        resid = xs - pred
        inliers = np.abs(resid) <= thresh
        cnt = int(inliers.sum())
        if cnt < 2:
            continue

        score = float(cnt)
        # Bei Aussenkanten helfen Daumen-Einbuchtungen oft nach innen; bewerte
        # Hypothesen leicht besser, wenn moeglichst wenig Punkte weiter aussen liegen.
        if prefer_outer_side == "left":
            beyond = int((resid < -thresh).sum())
            score -= 0.7 * beyond
        elif prefer_outer_side == "right":
            beyond = int((resid > thresh).sum())
            score -= 0.7 * beyond

        if score > best_score:
            best_score = score
            best_inliers = inliers
            best_model = (a, b)

    if int(best_inliers.sum()) >= 2:
        yi = ys[best_inliers]
        xi = xs[best_inliers]
        a, b = np.polyfit(yi, xi, 1)
        if abs(a) <= max_abs_slope:
            inliers = np.abs(xs - (a * ys + b)) <= thresh
            return float(a), float(b), inliers

    return best_model[0], best_model[1], best_inliers


def _determine_spine_side(mask: np.ndarray, page: int | None) -> str | None:
    """Bestimmt die Falzseite ('left' oder 'right') oder None, falls kein Nachbarstreifen sichtbar."""
    h, w = mask.shape
    left_touch = float((mask[:, :5].mean(axis=1) > 0.5).mean())
    right_touch = float((mask[:, w - 5 :].mean(axis=1) > 0.5).mean())

    expected = "right" if (page is not None and page_side(page) == "left") else (
        "left" if page is not None else None
    )

    if expected == "right" and right_touch > 0.45:
        return "right"
    if expected == "left" and left_touch > 0.45:
        return "left"

    if right_touch > 0.60 and right_touch > left_touch + 0.15:
        return "right"
    if left_touch > 0.60 and left_touch > right_touch + 0.15:
        return "left"
    if expected is not None and (right_touch > 0.45 or left_touch > 0.45):
        return expected
    return None


def detect_spine_line(
    bgr: np.ndarray,
    mask: np.ndarray,
    page: int | None = None,
) -> tuple[str | None, tuple[float, float] | None, np.ndarray]:
    """Erkennt den Buchfalz (Trennlinie zur Nachbarseite) und schneidet die Maske zu."""
    h, w = mask.shape
    spine_side = _determine_spine_side(mask, page)
    if spine_side is None:
        return None, None, mask.copy()

    border_pad = 15
    strip_w = max(60, int(round(0.25 * w)))
    if spine_side == "right":
        x0 = max(border_pad, w - strip_w)
        x1 = w - border_pad
    else:
        x0 = border_pad
        x1 = min(w - border_pad, strip_w)

    top_ys: list[int] = []
    bot_ys: list[int] = []
    xs_col: list[int] = []
    for x in range(x0, x1):
        col = np.where(mask[:, x] > 0)[0]
        if len(col) > h // 5:
            xs_col.append(x)
            top_ys.append(int(col[0]))
            bot_ys.append(int(col[-1]))

    if len(xs_col) < 10:
        return None, None, mask.copy()

    xs_arr = np.asarray(xs_col, dtype=np.float64)
    top_arr = np.asarray(top_ys, dtype=np.float64)
    bot_arr = np.asarray(bot_ys, dtype=np.float64)

    # Glaettung verhindert Ausreisser durch Einzelpixel-Kanten
    if len(top_arr) >= 7:
        k = 7
        pad = k // 2
        top_s = np.median(np.lib.stride_tricks.sliding_window_view(np.pad(top_arr, pad, mode="edge"), k), axis=1)
        bot_s = np.median(np.lib.stride_tricks.sliding_window_view(np.pad(bot_arr, pad, mode="edge"), k), axis=1)
    else:
        top_s, bot_s = top_arr, bot_arr

    idx_top_notch = int(np.argmax(top_s))
    idx_bot_notch = int(np.argmin(bot_s))
    x_top_notch = float(xs_arr[idx_top_notch])
    y_top_notch = float(top_s[idx_top_notch])
    x_bot_notch = float(xs_arr[idx_bot_notch])
    y_bot_notch = float(bot_s[idx_bot_notch])

    y_span = max(1.0, y_bot_notch - y_top_notch)
    y_start = int(round(y_top_notch + 0.10 * y_span))
    y_end = int(round(y_bot_notch - 0.10 * y_span))

    lab = cv2.cvtColor(bgr, cv2.COLOR_BGR2LAB)
    l_chan = lab[:, :, 0]

    n_bands = 20
    band_edges = np.linspace(y_start, y_end, n_bands + 1, dtype=int)
    pts_y: list[float] = []
    pts_x: list[float] = []
    for b_idx in range(n_bands):
        yb0, yb1 = int(band_edges[b_idx]), int(band_edges[b_idx + 1])
        if yb1 <= yb0 + 5:
            continue
        yc = 0.5 * (yb0 + yb1)
        t = (yc - y_top_notch) / y_span
        x_est = x_top_notch + t * (x_bot_notch - x_top_notch)
        cx0 = max(border_pad, int(round(x_est - 65)))
        cx1 = min(w - border_pad, int(round(x_est + 65)))
        if cx1 <= cx0 + 10:
            continue

        band_l = l_chan[yb0:yb1, cx0:cx1]
        prof = np.median(band_l, axis=0).astype(np.float32)
        prof_smooth = cv2.GaussianBlur(prof.reshape(1, -1), (15, 1), 0).ravel()
        ix = int(np.argmin(prof_smooth))
        pts_y.append(yc)
        pts_x.append(float(cx0 + ix))

    # Kerben oben/unten als schwache Zusatzstuetzpunkte ergaenzen, falls Bandpunkte knapp sind
    if len(pts_y) < 4:
        pts_y.extend([y_top_notch, y_bot_notch])
        pts_x.extend([x_top_notch, x_bot_notch])

    a, b, _ = _fit_line_ransac_xy(
        np.asarray(pts_y, dtype=np.float64),
        np.asarray(pts_x, dtype=np.float64),
        thresh=8.0,
        max_abs_slope=0.12,
        iters=250,
        seed=42,
    )

    # Maske auf der Nachbarseite abschneiden
    cut_mask = mask.copy()
    yy = np.arange(h, dtype=np.float64)[:, None]
    xx = np.arange(w, dtype=np.float64)[None, :]
    x_line = a * yy + b
    if spine_side == "right":
        cut_mask[xx > x_line] = 0
    else:
        cut_mask[xx < x_line] = 0

    return spine_side, (a, b), cut_mask


def fit_outer_edge_line(
    mask: np.ndarray,
    side: str,
    y_min: int,
    y_max: int,
) -> tuple[float, float]:
    """Passt eine robuste Gerade x = a * y + b an die aeussere Seitenkante an."""
    h, w = mask.shape
    span = max(1, y_max - y_min)
    ys_sample = np.arange(
        int(round(y_min + 0.08 * span)),
        int(round(y_max - 0.08 * span)),
        10,
        dtype=int,
    )

    valid_y: list[float] = []
    valid_x: list[float] = []
    for y in ys_sample:
        if y < 0 or y >= h:
            continue
        xs = np.where(mask[y, :] > 0)[0]
        if len(xs) < 20:
            continue
        x_val = int(xs[0]) if side == "left" else int(xs[-1])
        if side == "left" and x_val <= 2:
            continue
        if side == "right" and x_val >= w - 3:
            continue
        valid_y.append(float(y))
        valid_x.append(float(x_val))

    if len(valid_y) < 15 or (max(valid_y) - min(valid_y)) < 0.12 * span:
        default_x = 0.0 if side == "left" else float(w - 1)
        return 0.0, default_x

    y_arr = np.asarray(valid_y, dtype=np.float64)
    x_arr = np.asarray(valid_x, dtype=np.float64)

    a, b, _ = _fit_line_ransac_xy(
        y_arr,
        x_arr,
        thresh=8.0,
        max_abs_slope=0.20,
        iters=250,
        seed=42,
        prefer_outer_side=side,
    )

    # Eckpunkte gegen extremes Weglaufen begrenzen
    x_top = a * y_min + b
    x_bot = a * y_max + b
    if (
        x_top < -0.15 * w
        or x_top > 1.15 * w
        or x_bot < -0.15 * w
        or x_bot > 1.15 * w
    ):
        x_top = float(np.clip(x_top, -0.15 * w, 1.15 * w))
        x_bot = float(np.clip(x_bot, -0.15 * w, 1.15 * w))
        a = (x_bot - x_top) / float(span)
        b = x_top - a * float(y_min)

    return float(a), float(b)


def _eval_poly_clamped(poly_info: tuple[np.ndarray, float, float], x: float | np.ndarray) -> float | np.ndarray:
    """Wertet normiertes Polynom y(u) aus, mit C1-Tangentenfortsetzung ausserhalb [0, 1]."""
    coeffs, x_start, x_end = poly_info
    dx = max(1.0, x_end - x_start)
    u = (np.asarray(x, dtype=np.float64) - x_start) / dx

    dcoeffs = np.polyder(coeffs)
    y0 = float(np.polyval(coeffs, 0.0))
    dy0 = float(np.polyval(dcoeffs, 0.0))
    y1 = float(np.polyval(coeffs, 1.0))
    dy1 = float(np.polyval(dcoeffs, 1.0))

    val_inside = np.polyval(coeffs, np.clip(u, 0.0, 1.0))
    out = np.where(u < 0.0, y0 + dy0 * u, np.where(u > 1.0, y1 + dy1 * (u - 1.0), val_inside))
    if np.ndim(x) == 0:
        return float(out)
    return out


def fit_horizontal_edge_poly(
    mask: np.ndarray,
    is_top: bool,
    left_line: tuple[float, float],
    right_line: tuple[float, float],
    spine_side: str | None,
    deg: int = 3,
) -> tuple[tuple[np.ndarray, float, float], dict[str, float]]:
    """Passt ein Polynom 3. Grades per RANSAC + Huber-IRLS an den oberen/unteren Rand an."""
    h, w = mask.shape
    ys_nonzero = np.where(mask.any(axis=1))[0]
    y_ref = float(ys_nonzero[0] if is_top else ys_nonzero[-1])

    x_left_ref = left_line[0] * y_ref + left_line[1]
    x_right_ref = right_line[0] * y_ref + right_line[1]

    pad_left = 55.0 if spine_side == "left" else 50.0
    pad_right = 55.0 if spine_side == "right" else 50.0

    x_start = max(5.0, x_left_ref + pad_left)
    x_end = min(float(w - 6), x_right_ref - pad_right)
    if x_end <= x_start + 100.0:
        x_start = max(5.0, min(x_left_ref, x_right_ref) + 20.0)
        x_end = min(float(w - 6), max(x_left_ref, x_right_ref) - 20.0)

    xs_list: list[float] = []
    ys_list: list[float] = []
    for x in range(int(round(x_start)), int(round(x_end)) + 1, 5):
        col = np.where(mask[:, x] > 0)[0]
        if len(col) < h // 6:
            continue
        y_edge = int(col[0]) if is_top else int(col[-1])
        # Direkt am Bildrand abgeschnittene Spalten ueberspringen
        if (is_top and y_edge <= 2) or ((not is_top) and y_edge >= h - 3):
            continue
        xs_list.append(float(x))
        ys_list.append(float(y_edge))

    if len(xs_list) < deg + 4:
        raise RuntimeError(
            f"Zu wenige Randpunkte fuer {'obere' if is_top else 'untere'} Kante ({len(xs_list)})."
        )

    x_arr = np.asarray(xs_list, dtype=np.float64)
    y_arr = np.asarray(ys_list, dtype=np.float64)
    x_start = float(x_arr[0])
    x_end = float(x_arr[-1])

    # 5-Punkt-Medianfilter gegen Einzelpixel-Spruenge
    if len(y_arr) >= 5:
        padded = np.pad(y_arr, 2, mode="edge")
        y_arr = np.median(np.lib.stride_tricks.sliding_window_view(padded, 5), axis=1)

    u = (x_arr - x_start) / max(1.0, x_end - x_start)
    rng = np.random.default_rng(42)

    # Stratifizierte Quartile fuer gut konditioniertes 4-Punkt-Sampling
    q_indices = [np.where((u >= q * 0.25) & (u <= (q + 1) * 0.25))[0] for q in range(4)]
    valid_quartiles = [idx for idx in q_indices if len(idx) > 0]

    best_inliers = np.ones(len(u), dtype=bool)
    best_count = -1
    best_err_sum = 1e18
    best_coeffs = np.polyfit(u, y_arr, deg)

    for _ in range(250):
        if len(valid_quartiles) == 4:
            sample = np.array([int(rng.choice(q)) for q in valid_quartiles], dtype=int)
        else:
            sample = rng.choice(len(u), size=deg + 1, replace=False)
        try:
            coeffs = np.polyfit(u[sample], y_arr[sample], deg)
        except np.linalg.LinAlgError:
            continue
        pred = np.polyval(coeffs, u)
        resid = np.abs(y_arr - pred)
        mad = float(np.median(resid))
        thresh = max(10.0, 2.5 * 1.4826 * mad)
        inliers = resid <= thresh
        cnt = int(inliers.sum())
        err_sum = float(resid[inliers].sum()) if cnt > 0 else 1e18
        if cnt > best_count or (cnt == best_count and err_sum < best_err_sum):
            best_count = cnt
            best_err_sum = err_sum
            best_inliers = inliers
            best_coeffs = coeffs

    # Huber-IRLS-Refit auf Inliern
    inlier_mask = best_inliers if int(best_inliers.sum()) >= deg + 2 else np.ones(len(u), dtype=bool)
    u_in = u[inlier_mask]
    y_in = y_arr[inlier_mask]
    coeffs = best_coeffs
    weights = np.ones_like(u_in)
    huber_delta = 6.0
    for _ in range(8):
        coeffs = np.polyfit(u_in, y_in, deg, w=np.sqrt(weights))
        resid_in = np.abs(y_in - np.polyval(coeffs, u_in))
        weights = np.where(resid_in <= huber_delta, 1.0, huber_delta / np.maximum(resid_in, 1e-6))

    final_resid = np.abs(y_in - np.polyval(coeffs, u_in))
    stats = {
        "rmse": float(np.sqrt(np.mean(final_resid**2))),
        "maxResidual": float(np.max(final_resid)),
        "inliers": int(len(u_in)),
        "total": int(len(u)),
    }
    return (coeffs, x_start, x_end), stats


def _intersect_line_poly(
    line: tuple[float, float],
    poly_info: tuple[np.ndarray, float, float],
    h: int,
) -> tuple[float, float]:
    """Berechnet den Schnittpunkt von x = a * y + b und y = poly(x) per Fixpunktiteration."""
    a, b = line
    coeffs, x_start, x_end = poly_info
    x = 0.5 * (x_start + x_end) if abs(a) < 1e-6 else b
    y = float(np.clip(_eval_poly_clamped(poly_info, x), 0.0, float(h - 1)))
    for _ in range(5):
        x = a * y + b
        y = float(np.clip(_eval_poly_clamped(poly_info, x), 0.0, float(h - 1)))
    x = a * y + b
    return float(x), float(y)


def _curve_arc_length(
    poly_info: tuple[np.ndarray, float, float],
    x0: float,
    x1: float,
    samples: int = 400,
) -> tuple[np.ndarray, np.ndarray, float]:
    """Berechnet (xs, ys, kumulierte Bogenlaenge) entlang der Kante von x0 nach x1."""
    xs = np.linspace(x0, x1, samples, dtype=np.float64)
    ys = np.asarray(_eval_poly_clamped(poly_info, xs), dtype=np.float64)
    dx = np.diff(xs)
    dy = np.diff(ys)
    seg_len = np.hypot(dx, dy)
    cum = np.concatenate(([0.0], np.cumsum(seg_len)))
    return xs, ys, float(cum[-1])


def build_coons_remap(
    corners: dict[str, tuple[float, float]],
    top_poly: tuple[np.ndarray, float, float],
    bot_poly: tuple[np.ndarray, float, float],
    out_w: int,
    out_h: int,
    src_w: int,
    src_h: int,
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Erstellt Coons-Patch-Remap-Tabellen (map_x, map_y) und OOB-Maske."""
    tl = corners["tl"]
    tr = corners["tr"]
    bl = corners["bl"]
    br = corners["br"]

    top_xs, top_ys, top_len = _curve_arc_length(top_poly, tl[0], tr[0], samples=max(600, out_w))
    bot_xs, bot_ys, bot_len = _curve_arc_length(bot_poly, bl[0], br[0], samples=max(600, out_w))

    u_grid = np.linspace(0.0, 1.0, out_w, dtype=np.float64)
    # Bogenlaengen-Parametrisierung entzerrt auch Perspektiv-/Woelbungsstauchung
    _, _, _ = top_len, bot_len, 0
    s_top = np.linspace(0.0, top_len, len(top_xs))
    dx_t = np.diff(top_xs)
    dy_t = np.diff(top_ys)
    cum_top = np.concatenate(([0.0], np.cumsum(np.hypot(dx_t, dy_t))))
    cum_top_norm = cum_top / max(1e-6, cum_top[-1])

    dx_b = np.diff(bot_xs)
    dy_b = np.diff(bot_ys)
    cum_bot = np.concatenate(([0.0], np.cumsum(np.hypot(dx_b, dy_b))))
    cum_bot_norm = cum_bot / max(1e-6, cum_bot[-1])

    tx = np.interp(u_grid, cum_top_norm, top_xs)
    ty = np.interp(u_grid, cum_top_norm, top_ys)
    bx = np.interp(u_grid, cum_bot_norm, bot_xs)
    by = np.interp(u_grid, cum_bot_norm, bot_ys)

    v_grid = np.linspace(0.0, 1.0, out_h, dtype=np.float64)[:, None]
    map_x = (1.0 - v_grid) * tx[None, :] + v_grid * bx[None, :]
    map_y = (1.0 - v_grid) * ty[None, :] + v_grid * by[None, :]

    oob_mask = (
        (map_x < 0.0)
        | (map_x > float(src_w - 1))
        | (map_y < 0.0)
        | (map_y > float(src_h - 1))
    )
    return map_x.astype(np.float32), map_y.astype(np.float32), oob_mask


def level_illumination(
    bgr: np.ndarray,
    oob_mask: np.ndarray | None = None,
) -> np.ndarray:
    """Schaetzt ungleichmaessiges Papierlicht ueber helle Papierpixel und gleicht es aus."""
    h, w = bgr.shape[:2]
    scale = 0.25
    sw = max(1, int(round(w * scale)))
    sh = max(1, int(round(h * scale)))
    small = cv2.resize(bgr, (sw, sh), interpolation=cv2.INTER_AREA)

    lab = cv2.cvtColor(small, cv2.COLOR_BGR2LAB)
    hsv = cv2.cvtColor(small, cv2.COLOR_BGR2HSV)
    l_chan = lab[:, :, 0]
    s_chan = hsv[:, :, 1]

    k_close = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (31, 31))
    l_hi = cv2.morphologyEx(l_chan, cv2.MORPH_CLOSE, k_close)
    paper = ((l_chan.astype(np.float32) > l_hi.astype(np.float32) - 18.0) & (s_chan < 58)).astype(
        np.float32
    )

    if oob_mask is not None:
        oob_small = cv2.resize(
            oob_mask.astype(np.uint8), (sw, sh), interpolation=cv2.INTER_NEAREST
        ) > 0
        paper[oob_small] = 0.0

    small_f = small.astype(np.float32)
    den_near = cv2.GaussianBlur(paper, (0, 0), sigmaX=12.0, sigmaY=20.0)
    den_far = cv2.GaussianBlur(paper, (0, 0), sigmaX=50.0, sigmaY=50.0)

    bg_small = np.zeros_like(small_f)
    for c in range(3):
        num_near = cv2.GaussianBlur(small_f[:, :, c] * paper, (0, 0), sigmaX=12.0, sigmaY=20.0)
        num_far = cv2.GaussianBlur(small_f[:, :, c] * paper, (0, 0), sigmaX=50.0, sigmaY=50.0)
        est_near = num_near / np.maximum(den_near, 1e-4)
        est_far = num_far / np.maximum(den_far, 1e-4)
        blend = np.clip(den_near / 0.08, 0.0, 1.0)
        bg_small[:, :, c] = blend * est_near + (1.0 - blend) * est_far

    bg_full = cv2.resize(bg_small, (w, h), interpolation=cv2.INTER_LINEAR)
    out = np.clip((bgr.astype(np.float32) / np.maximum(bg_full, 30.0)) * 255.0, 0.0, 255.0).astype(
        np.uint8
    )

    if oob_mask is not None and bool(oob_mask.any()):
        # Sanfter Uebergang in Reinweiss ausserhalb des aufgenommenen Kamerabereichs
        dist = cv2.distanceTransform((~oob_mask).astype(np.uint8), cv2.DIST_L2, 3)
        alpha_valid = np.clip(dist / 5.0, 0.0, 1.0)[:, :, None]
        out = np.clip(out.astype(np.float32) * alpha_valid + 255.0 * (1.0 - alpha_valid), 0, 255).astype(
            np.uint8
        )
    return out


def _draw_debug_edges(
    bgr: np.ndarray,
    corners: dict[str, tuple[float, float]],
    top_poly: tuple[np.ndarray, float, float],
    bot_poly: tuple[np.ndarray, float, float],
    left_line: tuple[float, float],
    right_line: tuple[float, float],
    spine_line: tuple[float, float] | None,
) -> np.ndarray:
    """Zeichnet Randkurven, Eckpunkte und Falzlinie auf das Originalfoto (Hoehe 1000 px)."""
    vis = bgr.copy()
    h, w = vis.shape[:2]

    def _clamp_pt(px: float, py: float) -> tuple[int, int]:
        return int(round(np.clip(px, 0, w - 1))), int(round(np.clip(py, 0, h - 1)))

    # Oben (Gruen) und Unten (Cyan)
    for poly_info, color in ((top_poly, (0, 230, 0)), (bot_poly, (230, 230, 0))):
        x0 = corners["tl"][0] if poly_info is top_poly else corners["bl"][0]
        x1 = corners["tr"][0] if poly_info is top_poly else corners["br"][0]
        xs = np.linspace(x0, x1, 200)
        ys = np.asarray(_eval_poly_clamped(poly_info, xs))
        pts = np.array([[int(round(x)), int(round(y))] for x, y in zip(xs, ys)], dtype=np.int32)
        cv2.polylines(vis, [pts], isClosed=False, color=color, thickness=6, lineType=cv2.LINE_AA)

    # Links (Rot) und Rechts (Blau)
    cv2.line(vis, _clamp_pt(*corners["tl"]), _clamp_pt(*corners["bl"]), (0, 0, 240), 6, cv2.LINE_AA)
    cv2.line(vis, _clamp_pt(*corners["tr"]), _clamp_pt(*corners["br"]), (240, 80, 0), 6, cv2.LINE_AA)

    if spine_line is not None:
        sa, sb = spine_line
        p1 = _clamp_pt(sa * 0 + sb, 0)
        p2 = _clamp_pt(sa * (h - 1) + sb, h - 1)
        cv2.line(vis, p1, p2, (0, 235, 255), 4, cv2.LINE_AA)

    for key in ("tl", "tr", "br", "bl"):
        cx, cy = _clamp_pt(*corners[key])
        cv2.circle(vis, (cx, cy), 18, (255, 0, 255), -1, cv2.LINE_AA)

    target_h = 1000
    target_w = max(1, int(round(w * (target_h / float(h)))))
    return cv2.resize(vis, (target_w, target_h), interpolation=cv2.INTER_AREA)


def process_page(
    page: int,
    src_path: Path,
    out_dir: Path,
    page_aspect: float = DEFAULT_PAGE_ASPECT,
    debug: bool = False,
) -> dict[str, Any]:
    """Entzerrt eine Buchseite und schreibt PNG + Meta-JSON (+ optional Debug-JPG)."""
    bgr = load_image_bgr(src_path)
    src_h, src_w = bgr.shape[:2]

    mask_full = segment_paper_mask(bgr)
    spine_side, spine_line, page_mask = detect_spine_line(bgr, mask_full, page=page)

    ys_nz = np.where(page_mask.any(axis=1))[0]
    if len(ys_nz) < 100:
        raise RuntimeError(f"Seitenmaske fuer Seite {page} zu klein nach Falzschnitt.")
    y_min, y_max = int(ys_nz[0]), int(ys_nz[-1])

    if spine_side == "right" and spine_line is not None:
        left_line = fit_outer_edge_line(page_mask, "left", y_min, y_max)
        right_line = spine_line
    elif spine_side == "left" and spine_line is not None:
        left_line = spine_line
        right_line = fit_outer_edge_line(page_mask, "right", y_min, y_max)
    else:
        left_line = fit_outer_edge_line(page_mask, "left", y_min, y_max)
        right_line = fit_outer_edge_line(page_mask, "right", y_min, y_max)

    top_poly, top_stats = fit_horizontal_edge_poly(
        page_mask, is_top=True, left_line=left_line, right_line=right_line, spine_side=spine_side, deg=3
    )
    bot_poly, bot_stats = fit_horizontal_edge_poly(
        page_mask, is_top=False, left_line=left_line, right_line=right_line, spine_side=spine_side, deg=3
    )

    tl = _intersect_line_poly(left_line, top_poly, src_h)
    tr = _intersect_line_poly(right_line, top_poly, src_h)
    bl = _intersect_line_poly(left_line, bot_poly, src_h)
    br = _intersect_line_poly(right_line, bot_poly, src_h)
    corners = {"tl": tl, "tr": tr, "br": br, "bl": bl}

    _, _, w_top = _curve_arc_length(top_poly, tl[0], tr[0], samples=400)
    _, _, w_bot = _curve_arc_length(bot_poly, bl[0], br[0], samples=400)
    h_left = math.hypot(bl[0] - tl[0], bl[1] - tl[1])
    h_right = math.hypot(br[0] - tr[0], br[1] - tr[1])
    xs_mid = np.linspace(max(tl[0], bl[0]), min(tr[0], br[0]), 200)
    h_curve = float(
        np.mean(
            np.asarray(_eval_poly_clamped(bot_poly, xs_mid))
            - np.asarray(_eval_poly_clamped(top_poly, xs_mid))
        )
    )
    mean_w = 0.5 * (w_top + w_bot)
    mean_h = 0.5 * (h_left + h_right)
    measured_aspect = mean_w / max(1.0, mean_h)
    measured_aspect_mid = mean_w / max(1.0, h_curve)

    out_w = TARGET_WIDTH
    out_h = int(round(out_w / page_aspect))

    map_x, map_y, oob_mask = build_coons_remap(
        corners, top_poly, bot_poly, out_w=out_w, out_h=out_h, src_w=src_w, src_h=src_h
    )
    warped = cv2.remap(bgr, map_x, map_y, interpolation=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    leveled = level_illumination(warped, oob_mask=oob_mask)

    pages_dir = out_dir / "pages"
    pages_dir.mkdir(parents=True, exist_ok=True)
    out_png = pages_dir / f"p{page:03d}_full.png"
    out_meta = pages_dir / f"p{page:03d}_meta.json"

    Image.fromarray(cv2.cvtColor(leveled, cv2.COLOR_BGR2RGB)).save(out_png, format="PNG")

    meta: dict[str, Any] = {
        "page": page,
        "src": src_path.as_posix(),
        "width": out_w,
        "height": out_h,
        "pageAspect": round(page_aspect, 4),
        "measuredPageAspect": round(measured_aspect, 4),
        "measuredPageAspectMid": round(measured_aspect_mid, 4),
        "spineSide": spine_side,
        "corners": {
            k: [round(float(v[0]), 2), round(float(v[1]), 2)] for k, v in corners.items()
        },
        "fitResiduals": {
            "top": top_stats,
            "bottom": bot_stats,
        },
    }
    out_meta.write_text(json.dumps(meta, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    if debug:
        debug_dir = out_dir / "debug"
        debug_dir.mkdir(parents=True, exist_ok=True)
        debug_img = _draw_debug_edges(
            bgr, corners, top_poly, bot_poly, left_line, right_line, spine_line
        )
        debug_jpg = debug_dir / f"p{page:03d}_edges.jpg"
        cv2.imwrite(str(debug_jpg), debug_img, [cv2.IMWRITE_JPEG_QUALITY, 85])

    return meta


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Entzerrt Buchseitenfotos per Coons-Patch und gleicht Beleuchtung aus."
    )
    parser.add_argument("--page", type=int, help="Buchseite (1-basiert), z. B. 40.")
    parser.add_argument("--src", type=Path, help="Optionaler Pfad zum Quellfoto.")
    parser.add_argument(
        "--all-samples",
        action="store_true",
        help="Verarbeitet die drei Beispielseiten 40, 41 und 42.",
    )
    parser.add_argument(
        "--debug",
        action="store_true",
        help="Schreibt Debug-Overlay nach assets_plain/debug/pNNN_edges.jpg.",
    )
    parser.add_argument("--out-dir", type=Path, default=Path("assets_plain"), help="Zielordner.")
    parser.add_argument("--raw-dir", type=Path, default=Path("raw_scans"), help="Scan-Ordner.")
    parser.add_argument(
        "--aspect",
        type=float,
        default=DEFAULT_PAGE_ASPECT,
        help=f"Seitenverhaeltnis Breite/Hoehe (Standard: {DEFAULT_PAGE_ASPECT}).",
    )
    args = parser.parse_args(argv)
    if not args.all_samples and args.page is None:
        parser.error("Bitte --page <N> oder --all-samples angeben.")
    if args.all_samples and args.src is not None:
        parser.error("--src kann nicht zusammen mit --all-samples verwendet werden.")
    return args


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    pages = list(SAMPLE_PAGES) if args.all_samples else [args.page]
    metas: list[dict[str, Any]] = []

    for pg in pages:
        try:
            src_path = (
                args.src
                if args.src is not None
                else resolve_page_photo(pg, raw_scans_dir=args.raw_dir)
            )
            meta = process_page(
                page=pg,
                src_path=src_path,
                out_dir=args.out_dir,
                page_aspect=args.aspect,
                debug=args.debug,
            )
            metas.append(meta)
            print(
                f"Seite {pg:03d}: {src_path.name} -> {meta['width']}x{meta['height']} "
                f"(measuredAspect={meta['measuredPageAspect']:.4f}, "
                f"rmse_top={meta['fitResiduals']['top']['rmse']:.2f}px, "
                f"rmse_bot={meta['fitResiduals']['bottom']['rmse']:.2f}px)"
            )
        except Exception as exc:
            print(f"Fehler bei Seite {pg}: {exc}", file=sys.stderr)
            return 2

    if len(metas) > 1:
        aspects = [m["measuredPageAspect"] for m in metas]
        print(
            f"Zusammenfassung ({len(metas)} Seiten): "
            f"measuredAspect min={min(aspects):.4f}, median={float(np.median(aspects)):.4f}, "
            f"mean={float(np.mean(aspects)):.4f}, max={max(aspects):.4f}"
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
