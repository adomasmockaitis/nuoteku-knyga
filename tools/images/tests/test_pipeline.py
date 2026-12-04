"""Unit-Tests fuer Seiten-Zuordnung, Alpha-Freistellung und Asset-Ausschnitt."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import cv2
import numpy as np
import pytest
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from cut_assets import extract_drawing_rgba, main as cut_main
from page_index import (
    index_to_page,
    page_side,
    page_to_index,
    resolve_page_photo,
)


def test_page_index_mapping() -> None:
    assert page_to_index(1) == 0
    assert page_to_index(40) == 39
    assert page_to_index(41) == 40
    assert page_to_index(42) == 41

    assert index_to_page(0) == 1
    assert index_to_page(39) == 40
    assert index_to_page(40) == 41
    assert index_to_page(41) == 42

    assert page_side(40) == "left"
    assert page_side(41) == "right"
    assert page_side(42) == "left"

    with pytest.raises(ValueError):
        page_to_index(0)
    with pytest.raises(ValueError):
        page_to_index(-3)
    with pytest.raises(ValueError):
        index_to_page(-1)


def test_resolve_page_photo_with_temp_index(tmp_path: Path) -> None:
    raw_dir = tmp_path / "raw_scans"
    raw_dir.mkdir()
    entries = [
        [f"id_{i}", f"scan_{i + 1:03d}.jpg", "12345"] for i in range(42)
    ]
    (raw_dir / "_drive_index.json").write_text(json.dumps(entries), encoding="utf-8")
    (raw_dir / "scan_040.jpg").write_bytes(b"jpg")

    resolved = resolve_page_photo(40, raw_dir, must_exist=True)
    assert resolved == raw_dir / "scan_040.jpg"

    resolved_41 = resolve_page_photo(41, raw_dir, must_exist=False)
    assert resolved_41 == raw_dir / "scan_041.jpg"

    with pytest.raises(FileNotFoundError):
        resolve_page_photo(41, raw_dir, must_exist=True)

    with pytest.raises(IndexError):
        resolve_page_photo(43, raw_dir, must_exist=False)


def test_resolve_real_sample_pages_if_present() -> None:
    repo_root = Path(__file__).resolve().parents[3]
    raw_dir = repo_root / "raw_scans"
    index_path = raw_dir / "_drive_index.json"
    if not index_path.exists():
        pytest.skip("raw_scans/_drive_index.json lokal nicht vorhanden")

    assert resolve_page_photo(40, raw_dir, index_path, must_exist=False).name == "20260924_221302.jpg"
    assert resolve_page_photo(41, raw_dir, index_path, must_exist=False).name == "20260924_221305.jpg"
    assert resolve_page_photo(42, raw_dir, index_path, must_exist=False).name == "20260924_221314.jpg"


def test_extract_drawing_rgba_synthetic() -> None:
    # Synthetische Zeichnung (RGB -> BGR fuer OpenCV):
    # - Papierhintergrund nahezu weiss (248, 250, 247)
    # - Dunkelgraue Linie mit weichgezeichneten Kanten
    # - Kraeftige DWA-Blauflaeche (0, 83, 159) und hellblaue Flaeche (175, 210, 240)
    # - Label-Bereich mit geschuetztem Inhalt
    h, w = 160, 240
    rgb = np.full((h, w, 3), (248, 250, 247), dtype=np.uint8)

    # Dunkelgraue Linie + weicher Rand (Anti-Aliasing simulieren)
    line_layer = rgb.copy()
    cv2.line(line_layer, (20, 40), (140, 40), (65, 68, 70), thickness=7, lineType=cv2.LINE_AA)
    blurred_line = cv2.GaussianBlur(line_layer, (5, 5), sigmaX=1.2)
    rgb[28:53, 10:150] = blurred_line[28:53, 10:150]

    # Kraeftiges Blau und helles Blau
    rgb[70:110, 20:80] = (0, 83, 159)
    rgb[70:110, 100:160] = (175, 210, 240)

    # Label-Box rechts unten mit Text-Dummy in neutralem Hellgrau
    rgb[115:145, 170:225] = (232, 232, 232)
    rgb[125:135, 180:215] = (90, 90, 90)

    bgr = cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)
    labels = [
        {
            "id": "lbl1",
            "bbox": {"x": 170 / w, "y": 115 / h, "w": 55 / w, "h": 30 / h},
            "de": "Zulauf",
            "lt": "Itekas",
        }
    ]

    rgba = extract_drawing_rgba(bgr, labels=labels, preserve_labels=False)
    assert rgba.shape == (h, w, 4)
    assert rgba.dtype == np.uint8

    # 1. Papier -> voll transparent
    assert int(np.max(rgba[5:20, 10:200, 3])) == 0

    # 2. Linienkern -> opak und auf echtes Dunkelgrau/Schwarz normalisiert
    core_patch = rgba[39:42, 40:120]
    assert int(np.min(core_patch[:, :, 3])) >= 240
    assert float(np.mean(core_patch[:, :, :3])) <= 50.0

    # 3. Linienkanten -> Zwischenwerte im Alpha (sanfte Anti-Aliasing-Uebergaenge)
    band_alpha = rgba[33:48, 60:100, 3]
    assert np.any((band_alpha > 0) & (band_alpha < 255))

    # 4. Farbflaechen (Dunkelblau und Hellblau) bleiben deckend und behalten Blau-Dominanz
    dark_blue = rgba[75:105, 25:75]
    assert int(np.min(dark_blue[:, :, 3])) >= 245
    assert float(np.mean(dark_blue[:, :, 2])) > float(np.mean(dark_blue[:, :, 0])) + 80.0

    light_blue = rgba[75:105, 105:155]
    assert int(np.min(light_blue[:, :, 3])) >= 245
    assert float(np.mean(light_blue[:, :, 2])) > float(np.mean(light_blue[:, :, 0])) + 40.0

    # 5. Mit preserve_labels=True bleibt die Label-Box pixelgenau unveraendert und Alpha=255
    rgba_masked = extract_drawing_rgba(bgr, labels=labels, preserve_labels=True)
    lbl_patch = rgba_masked[115:145, 170:225]
    assert np.array_equal(lbl_patch[:, :, :3], rgb[115:145, 170:225])
    assert int(np.min(lbl_patch[:, :, 3])) == 255


def test_cut_assets_missing_json_returns_clean_error(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    rc = cut_main(
        [
            "--page",
            "40",
            "--content-dir",
            str(tmp_path / "content_plain"),
            "--out-dir",
            str(tmp_path / "assets_plain"),
        ]
    )
    assert rc == 2
    captured = capsys.readouterr()
    assert "Seiten-JSON nicht gefunden" in captured.err


def test_cut_assets_end_to_end_temp(tmp_path: Path) -> None:
    # Synthetische Seite 200x300 erstellen
    page_w, page_h = 200, 300
    page_rgb = np.full((page_h, page_w, 3), (252, 252, 250), dtype=np.uint8)
    # Photo-Bereich oben (bbox ohne crop)
    page_rgb[20:100, 20:180] = (60, 120, 170)
    # Drawing-Bereich unten (crop + rotation + labels-mask)
    page_rgb[150:260, 30:170] = (250, 250, 250)
    page_rgb[170:200, 50:150] = (40, 40, 40)
    page_rgb[210:240, 50:110] = (0, 90, 170)

    pages_dir = tmp_path / "assets_out" / "pages"
    pages_dir.mkdir(parents=True)
    page_img_path = pages_dir / "p041_full.png"
    Image.fromarray(page_rgb).save(page_img_path)

    page_json = {
        "schemaVersion": 1,
        "page": 41,
        "blocks": [
            {
                "id": "b1",
                "type": "image",
                "kind": "photo",
                "bbox": {"x": 0.1, "y": 20 / page_h, "w": 0.8, "h": 80 / page_h},
                "asset": "img/p041_foto.webp",
            },
            {
                "id": "b2",
                "type": "image",
                "kind": "drawing",
                "bbox": {"x": 0.15, "y": 0.5, "w": 0.7, "h": 110 / page_h},
                "crop": {"x": 0.15, "y": 0.5, "w": 0.7, "h": 110 / page_h},
                "rotation": 1.0,
                "asset": "img/p041_schema.png",
                "labels": [
                    {
                        "id": "l1",
                        "bbox": {"x": 0.05, "y": 0.05, "w": 0.2, "h": 0.15},
                        "de": "Test",
                        "lt": "Testas",
                    }
                ],
            },
        ],
    }
    json_path = tmp_path / "p041.json"
    json_path.write_text(json.dumps(page_json), encoding="utf-8")

    out_dir = tmp_path / "assets_out"
    rc = cut_main(
        [
            "--page",
            "41",
            "--page-json",
            str(json_path),
            "--page-image",
            str(page_img_path),
            "--out-dir",
            str(out_dir),
            "--labels-mask",
        ]
    )
    assert rc == 0

    webp_path = out_dir / "img" / "p041_foto.webp"
    png_path = out_dir / "img" / "p041_schema.png"
    assert webp_path.exists()
    assert png_path.exists()

    with Image.open(webp_path) as im_w:
        assert im_w.format == "WEBP"
        assert max(im_w.size) <= 1600

    with Image.open(png_path) as im_p:
        assert im_p.mode == "RGBA"
        arr = np.asarray(im_p)
        assert int(arr[:, :, 3].min()) == 0
        assert int(arr[:, :, 3].max()) == 255
