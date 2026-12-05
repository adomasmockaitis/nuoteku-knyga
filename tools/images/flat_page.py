"""Gerade Perspektiv-Entzerrung für flach liegende Seiten (z. B. Umschlag) über vier Ecken.
Keine Krümmungskorrektur, also keine Wellen. Farbe bleibt erhalten.

uv run --project tools/images python tools/images/flat_page.py --page 1 \
    --corners 212,576 2056,480 2248,3376 84,3304
Ecken in Originalfoto-Pixeln: oben links, oben rechts, unten rechts, unten links.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import cv2
import numpy as np

OUT_W = 1600
ASPECT = 0.7048


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--page", type=int, required=True)
    ap.add_argument("--corners", nargs=4, required=True, help="x,y x,y x,y x,y (TL TR BR BL)")
    ap.add_argument("--raw-dir", type=Path, default=Path("raw_scans"))
    ap.add_argument("--out-dir", type=Path, default=Path("assets_plain/pages"))
    ap.add_argument("--keep-aspect", action="store_true",
                    help="Seitenverhältnis aus den Ecken (wenn das Foto nur einen Teil der Seite zeigt)")
    a = ap.parse_args()

    name = json.loads((a.raw_dir / "_drive_index.json").read_text(encoding="utf-8"))[a.page - 1][1]
    img = cv2.imread(str(a.raw_dir / name))
    src = np.array([[float(v) for v in c.split(",")] for c in a.corners], dtype=np.float32)
    if a.keep_aspect:
        wd = (np.linalg.norm(src[1] - src[0]) + np.linalg.norm(src[2] - src[3])) / 2
        ht = (np.linalg.norm(src[3] - src[0]) + np.linalg.norm(src[2] - src[1])) / 2
        out_h = round(OUT_W * ht / wd)
    else:
        out_h = round(OUT_W / ASPECT)
    dst = np.array([[0, 0], [OUT_W - 1, 0], [OUT_W - 1, out_h - 1], [0, out_h - 1]], dtype=np.float32)
    warped = cv2.warpPerspective(img, cv2.getPerspectiveTransform(src, dst), (OUT_W, out_h),
                                 flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    a.out_dir.mkdir(parents=True, exist_ok=True)
    out = a.out_dir / f"p{a.page:03d}_full.png"
    cv2.imwrite(str(out), warped)
    (a.out_dir / f"p{a.page:03d}_meta.json").write_text(json.dumps(
        {"page": a.page, "source": name, "method": "perspective", "corners": src.tolist(),
         "size": [OUT_W, out_h]}, indent=1), encoding="utf-8")
    print(f"p{a.page:03d}: {out} ({OUT_W}x{out_h}, perspektivisch)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
