"""Schneidet Bild-Bloecke aus entzerrten Buchseiten aus und stellt Zeichnungen frei."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

import cv2
import numpy as np
from PIL import Image

MAX_PHOTO_LONG_EDGE = 1600
WEBP_QUALITY = 82


def _norm_rect_to_pixels(rect: dict[str, Any], width: int, height: int) -> tuple[int, int, int, int]:
    """Rechnet relative Koordinaten {x, y, w, h} in Pixelgrenzen [x0, y0, x1, y1] um."""
    x = float(rect["x"])
    y = float(rect["y"])
    w = float(rect["w"])
    h = float(rect["h"])
    x0 = max(0, min(width - 1, int(round(x * width))))
    y0 = max(0, min(height - 1, int(round(y * height))))
    x1 = max(x0 + 1, min(width, int(round((x + w) * width))))
    y1 = max(y0 + 1, min(height, int(round((y + h) * height))))
    return x0, y0, x1, y1


def crop_and_rotate(
    bgr: np.ndarray,
    rect: dict[str, Any],
    rotation: float = 0.0,
    border_value: tuple[int, int, int] = (255, 255, 255),
) -> np.ndarray:
    """Schneidet rect (relativ 0..1) aus und dreht um rotation Grad (gegen den Uhrzeigersinn)."""
    h, w = bgr.shape[:2]
    x0, y0, x1, y1 = _norm_rect_to_pixels(rect, w, h)
    crop = bgr[y0:y1, x0:x1].copy()
    if abs(float(rotation)) <= 1e-3:
        return crop

    ch, cw = crop.shape[:2]
    center = (cw * 0.5, ch * 0.5)
    mat = cv2.getRotationMatrix2D(center, float(rotation), 1.0)
    return cv2.warpAffine(
        crop,
        mat,
        (cw, ch),
        flags=cv2.INTER_CUBIC,
        borderMode=cv2.BORDER_CONSTANT,
        borderValue=border_value,
    )


def _apply_labels_mask_bgr(
    processed_bgr: np.ndarray,
    original_bgr: np.ndarray,
    labels: list[dict[str, Any]] | None,
) -> np.ndarray:
    """Stellt in label.bbox-Bereichen die unveraenderten Originalpixel (BGR) wieder her."""
    if not labels:
        return processed_bgr
    out = processed_bgr.copy()
    h, w = out.shape[:2]
    for lbl in labels:
        bbox = lbl.get("bbox")
        if not bbox:
            continue
        x0, y0, x1, y1 = _norm_rect_to_pixels(bbox, w, h)
        out[y0:y1, x0:x1] = original_bgr[y0:y1, x0:x1]
    return out


def _apply_labels_mask_rgba(
    rgba: np.ndarray,
    original_bgr: np.ndarray,
    labels: list[dict[str, Any]] | None,
) -> np.ndarray:
    """Stellt in label.bbox-Bereichen die Original-RGB-Pixel mit Alpha=255 wieder her."""
    if not labels:
        return rgba
    out = rgba.copy()
    h, w = out.shape[:2]
    orig_rgb = cv2.cvtColor(original_bgr, cv2.COLOR_BGR2RGB)
    for lbl in labels:
        bbox = lbl.get("bbox")
        if not bbox:
            continue
        x0, y0, x1, y1 = _norm_rect_to_pixels(bbox, w, h)
        out[y0:y1, x0:x1, :3] = orig_rgb[y0:y1, x0:x1]
        out[y0:y1, x0:x1, 3] = 255
    return out


def process_photo(
    bgr: np.ndarray,
    labels: list[dict[str, Any]] | None = None,
    preserve_labels: bool = False,
) -> Image.Image:
    """Bereitet Foto-Bloecke auf: sanftes Auto-Kontrast, Saettigung +5 %, max. 1600 px."""
    lab = cv2.cvtColor(bgr, cv2.COLOR_BGR2LAB).astype(np.float32)
    l_chan = lab[:, :, 0]
    p_low, p_high = np.percentile(l_chan, (0.5, 99.5))
    if p_high > p_low + 4.0:
        stretched = np.clip((l_chan - p_low) * ((250.0 - 8.0) / (p_high - p_low)) + 8.0, 0.0, 255.0)
        lab[:, :, 0] = 0.4 * l_chan + 0.6 * stretched
    bgr_contrast = cv2.cvtColor(np.clip(lab, 0.0, 255.0).astype(np.uint8), cv2.COLOR_LAB2BGR)

    hsv = cv2.cvtColor(bgr_contrast, cv2.COLOR_BGR2HSV).astype(np.float32)
    hsv[:, :, 1] = np.clip(hsv[:, :, 1] * 1.05, 0.0, 255.0)
    bgr_sat = cv2.cvtColor(hsv.astype(np.uint8), cv2.COLOR_HSV2BGR)

    if preserve_labels:
        bgr_sat = _apply_labels_mask_bgr(bgr_sat, bgr, labels)

    rgb = cv2.cvtColor(bgr_sat, cv2.COLOR_BGR2RGB)
    pil_img = Image.fromarray(rgb)
    w, h = pil_img.size
    long_edge = max(w, h)
    if long_edge > MAX_PHOTO_LONG_EDGE:
        scale = MAX_PHOTO_LONG_EDGE / float(long_edge)
        new_size = (max(1, int(round(w * scale))), max(1, int(round(h * scale))))
        pil_img = pil_img.resize(new_size, Image.Resampling.LANCZOS)
    return pil_img


def extract_drawing_rgba(
    bgr: np.ndarray,
    labels: list[dict[str, Any]] | None = None,
    preserve_labels: bool = False,
) -> np.ndarray:
    """Stellt Zeichnungen frei: Papier -> transparent, Linien geschwaerzt/geschaerft, Farben deckend."""
    rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB).astype(np.float32)

    # Papierhelligkeit lokal schaetzen (Linien per Dilatation entfernen, dann weichzeichnen)
    # und herausdividieren -> Papier wird gleichmaessig weiss, Schatten/Textur verschwinden.
    gray0 = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    paper = cv2.dilate(gray0, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15)))
    paper = cv2.GaussianBlur(paper.astype(np.float32), (0, 0), sigmaX=25.0)
    rgb = np.clip(rgb * (255.0 / np.maximum(paper, 60.0))[:, :, None], 0.0, 255.0)

    blurred = cv2.GaussianBlur(rgb, (0, 0), sigmaX=1.0, sigmaY=1.0)
    sharp = np.clip(1.35 * rgb - 0.35 * blurred, 0.0, 255.0)

    lum = 0.299 * sharp[:, :, 0] + 0.587 * sharp[:, :, 1] + 0.114 * sharp[:, :, 2]
    chroma = np.max(sharp, axis=2) - np.min(sharp, axis=2)

    alpha_lum = np.clip((222.0 - lum) / (222.0 - 130.0), 0.0, 1.0)
    alpha_col = np.clip((chroma - 22.0) / (48.0 - 22.0), 0.0, 1.0)
    alpha = np.maximum(alpha_lum, alpha_col)
    alpha[alpha < 0.06] = 0.0

    # Einzelne Staubpunkte entfernen (kleine isolierte Flecken)
    n, lab, stats, _ = cv2.connectedComponentsWithStats((alpha > 0.25).astype(np.uint8), connectivity=8)
    small = np.zeros(n, dtype=bool)
    small[1:] = stats[1:, cv2.CC_STAT_AREA] < 10
    speck = small[lab]
    soft_only = (alpha > 0) & (alpha <= 0.25)
    alpha[speck] = 0.0
    alpha[soft_only & (cv2.dilate((alpha > 0.25).astype(np.uint8), np.ones((3, 3), np.uint8)) == 0)] = 0.0

    # Achromatische Pixel entmischen (weisser Papieranteil) und auf Dunkelgrau/Schwarz normalisieren
    w_gray = 1.0 - np.clip((chroma - 12.0) / 24.0, 0.0, 1.0)
    lum_decontam = np.where(
        alpha > 0.03,
        (lum - (1.0 - alpha) * 255.0) / np.maximum(alpha, 0.15),
        lum,
    )
    lum_decontam = np.clip(lum_decontam, 0.0, 255.0)
    lum_norm = np.clip((lum_decontam - 40.0) * (255.0 / 195.0), 0.0, 255.0)

    out_rgb = sharp * (1.0 - w_gray[:, :, None]) + lum_norm[:, :, None] * w_gray[:, :, None]
    out_rgb = np.clip(out_rgb, 0.0, 255.0).astype(np.uint8)
    out_a = np.clip(np.round(alpha * 255.0), 0.0, 255.0).astype(np.uint8)

    rgba = np.dstack([out_rgb, out_a])
    if preserve_labels:
        rgba = _apply_labels_mask_rgba(rgba, bgr, labels)
    return rgba


def process_page_assets(
    page: int,
    page_json_path: Path,
    page_image_path: Path,
    out_dir: Path,
    preserve_labels: bool = False,
) -> list[Path]:
    """Extrahiert alle image-Bloecke einer Seite und gibt die erzeugten Dateipfade zurueck."""
    if not page_json_path.exists():
        raise FileNotFoundError(f"Seiten-JSON nicht gefunden: {page_json_path}")
    if not page_image_path.exists():
        raise FileNotFoundError(f"Entzerrtes Seitenbild nicht gefunden: {page_image_path}")

    data = json.loads(page_json_path.read_text(encoding="utf-8"))
    blocks = data.get("blocks", [])

    bgr = cv2.imread(str(page_image_path), cv2.IMREAD_COLOR)
    if bgr is None:
        raise RuntimeError(f"Seitenbild konnte nicht gelesen werden: {page_image_path}")

    written: list[Path] = []
    for block in blocks:
        if block.get("type") != "image":
            continue
        asset_rel = block.get("asset")
        if not asset_rel:
            raise ValueError(f"Bildblock '{block.get('id', '?')}' auf Seite {page} hat kein 'asset'-Feld.")
        rect = block.get("crop") or block.get("bbox")
        if not rect:
            raise ValueError(f"Bildblock '{block.get('id', '?')}' auf Seite {page} hat weder 'crop' noch 'bbox'.")

        rotation = float(block.get("rotation", 0.0))
        labels = block.get("labels", [])
        kind = block.get("kind")

        cropped = crop_and_rotate(bgr, rect, rotation=rotation)
        target_path = out_dir / asset_rel
        target_path.parent.mkdir(parents=True, exist_ok=True)

        if kind == "photo":
            img = process_photo(cropped, labels=labels, preserve_labels=preserve_labels)
            img.save(target_path, format="WEBP", quality=WEBP_QUALITY, method=6)
        elif kind == "drawing":
            rgba = extract_drawing_rgba(cropped, labels=labels, preserve_labels=preserve_labels)
            Image.fromarray(rgba, mode="RGBA").save(target_path, format="PNG")
        else:
            raise ValueError(f"Unbekannter image-kind '{kind}' in Block '{block.get('id', '?')}'.")

        written.append(target_path)

    return written


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Schneidet Bild-Bloecke aus pNNN_full.png anhand des Seiten-JSONs aus."
    )
    parser.add_argument("--page", type=int, required=True, help="Buchseite (1-basiert), z. B. 40.")
    parser.add_argument("--page-json", type=Path, help="Optionaler Pfad zum Seiten-JSON.")
    parser.add_argument("--page-image", type=Path, help="Optionaler Pfad zu pNNN_full.png.")
    parser.add_argument("--out-dir", type=Path, default=Path("assets_plain"), help="Basis-Zielordner.")
    parser.add_argument(
        "--content-dir",
        type=Path,
        default=Path("content_plain"),
        help="Basis-Ordner fuer Seiten-JSONs (Standard: content_plain).",
    )
    parser.add_argument(
        "--labels-mask",
        action="store_true",
        help="Bereiche aus labels[].bbox im Bild nicht veraendern.",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    page_json = (
        args.page_json
        if args.page_json is not None
        else args.content_dir / "pages" / f"p{args.page:03d}.json"
    )
    page_image = (
        args.page_image
        if args.page_image is not None
        else args.out_dir / "pages" / f"p{args.page:03d}_full.png"
    )

    try:
        written = process_page_assets(
            page=args.page,
            page_json_path=page_json,
            page_image_path=page_image,
            out_dir=args.out_dir,
            preserve_labels=args.labels_mask,
        )
    except FileNotFoundError as exc:
        print(f"Fehler: {exc}", file=sys.stderr)
        return 2
    except Exception as exc:
        print(f"Fehler bei Seite {args.page}: {exc}", file=sys.stderr)
        return 2

    print(f"Seite {args.page:03d}: {len(written)} Asset(s) erstellt.")
    for path in written:
        print(f"  -> {path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
